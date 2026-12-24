import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, SkipBack, SkipForward } from 'lucide-react';
import type { MatchReplay, MatchSummary } from '@bgx/protocol';
import { api, errorMessage } from '../lib/api';
import { useMe } from '../hooks/useMe';
import { usePageMeta } from '../hooks/usePageMeta';
import { getGameUi, loadGameUi } from '../games';
import type { GameUiPlugin, StartedMatchView } from '../games/types';
import '../styles/replay.css';

/**
 * 对局回放页：读取已有 GET /api/matches/:id/replay，按 step 重放引擎快照。
 * 回放是只读视图：Panel 的 disabled=true，onAction 为空操作，不连 socket。
 */
export function ReplayPage() {
  const { matchId = '' } = useParams();
  const { me } = useMe();
  const [summary, setSummary] = useState<MatchSummary | null>(null);
  const [summaryError, setSummaryError] = useState('');
  const [ui, setUi] = useState<GameUiPlugin | null>(null);
  const [uiError, setUiError] = useState(false);
  const [uiLoading, setUiLoading] = useState(false);
  const [replay, setReplay] = useState<MatchReplay<unknown> | null>(null);
  const [replayError, setReplayError] = useState('');
  const [replayLoading, setReplayLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [seat, setSeat] = useState(0);
  const autoSeatRef = useRef<string | null>(null);

  usePageMeta(
    summary ? `${summary.gameName} 回放 · BGX` : '对局回放 · BGX',
    summary
      ? `查看 ${summary.gameName} 对局 #${summary.id} 的回放：逐步前进、切换回合与玩家视角。`
      : '查看 BGX 对局回放。',
  );

  // 房间摘要 + 重置回放状态
  useEffect(() => {
    let alive = true;
    setSummary(null);
    setSummaryError('');
    setReplay(null);
    setReplayError('');
    setReplayLoading(true);
    setStep(0);
    setSeat(0);
    autoSeatRef.current = null;
    api
      .match(matchId)
      .then(({ match }) => {
        if (!alive) return;
        setSummary(match);
        if (match.status !== 'finished') {
          setSummaryError('只有已结束的对局可以观看回放。');
          setReplayLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setSummaryError(errorMessage(err));
        setReplayLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [matchId]);

  // 按需加载游戏前端插件（四季 Panel 体积大，懒加载）
  useEffect(() => {
    const gameId = summary?.gameId;
    if (!gameId) return;
    let alive = true;
    const cached = getGameUi(gameId);
    if (cached) {
      setUi(cached);
      setUiError(false);
      setUiLoading(false);
      return;
    }
    setUi(null);
    setUiError(false);
    setUiLoading(true);
    loadGameUi(gameId)
      .then((loaded) => {
        if (!alive) return;
        if (loaded) setUi(loaded);
        else setUiError(true);
      })
      .catch(() => {
        if (alive) setUiError(true);
      })
      .finally(() => {
        if (alive) setUiLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [summary?.gameId]);

  // 默认选自己的座位；游客或非参与者看 0 号座位。每个房间只自动选一次。
  useEffect(() => {
    if (!summary || autoSeatRef.current === summary.id) return;
    autoSeatRef.current = summary.id;
    const own = me ? summary.players.find((player) => player.userId === me.id) : undefined;
    if (own) setSeat(own.seat);
    else if (!summary.players.some((player) => player.seat === 0)) {
      setSeat(summary.players[0]?.seat ?? 0);
    }
  }, [summary, me]);

  // 拉当前 step / seat 的回放帧
  useEffect(() => {
    if (!summary || summary.status !== 'finished') return;
    let alive = true;
    setReplayLoading(true);
    api
      .replay<unknown>(matchId, step, seat)
      .then((frame) => {
        if (!alive) return;
        setReplay(frame);
        setReplayError('');
        if (frame.totalSteps > 0 && step >= frame.totalSteps) {
          setStep(frame.totalSteps - 1);
        }
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setReplayError(errorMessage(err));
      })
      .finally(() => {
        if (alive) setReplayLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [matchId, summary, step, seat]);

  const totalSteps = replay?.totalSteps ?? 0;
  const rounds = replay?.rounds ?? [];
  const players = replay?.view.players ?? summary?.players ?? [];
  const seats = ui?.meta.seats ?? [];
  const lastStep = Math.max(0, totalSteps - 1);
  const fullBleed = Boolean(ui?.meta.fullBleed);

  useEffect(() => {
    if (!fullBleed) return;
    document.body.classList.add('bgx-fullbleed');
    return () => document.body.classList.remove('bgx-fullbleed');
  }, [fullBleed]);

  // ←/→ 翻步；输入控件里不抢键
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setStep((current) => Math.max(0, current - 1));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setStep((current) => Math.min(lastStep, current + 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lastStep]);

  const replayView = useMemo(
    () => (replay ? (replay.view as StartedMatchView<unknown>) : null),
    [replay],
  );

  return (
    <div className={`page match-page replay-page${fullBleed ? ' replay-page-full' : ''}`}>
      <div className={`match-topbar${fullBleed ? ' match-topbar-fullbleed' : ''}`}>
        <Link to={`/m/${matchId}`} className="back-link">
          ← 对局房间
        </Link>
        <div className="topbar-mid">
          <span className="room-code">
            对局回放{summary ? ` · ${summary.gameName}` : ''} · #{matchId}
          </span>
        </div>
        <Link to="/" className="back-link">
          大厅 →
        </Link>
      </div>

      {summaryError ? (
        <div className="notice-card replay-message">
          <p className="eyebrow">回放</p>
          <h1>{summaryError}</h1>
          <p className="muted">回放只对已完整结束、且游戏支持记录的对局开放。</p>
          <div className="replay-message-actions">
            <Link to={`/m/${matchId}`} className="btn btn-primary">
              回到对局
            </Link>
            <Link to="/" className="btn btn-ghost">
              回到大厅
            </Link>
          </div>
        </div>
      ) : !summary ? (
        <div className="board-frame board-loading">
          <span className="muted">正在加载回放…</span>
        </div>
      ) : (
        <>
          <div className="replay-bar panel">
            <div className="replay-bar-row">
              <div className="replay-step-controls" role="group" aria-label="回放步骤">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={step <= 0}
                  onClick={() => setStep(0)}
                  title="回到开头"
                  aria-label="回到开头"
                >
                  <SkipBack size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={step <= 0}
                  onClick={() => setStep((current) => Math.max(0, current - 1))}
                  title="上一步（←）"
                >
                  <ChevronLeft size={14} />
                  上一步
                </button>
                <span className="replay-step-label" aria-live="polite">
                  第 <strong>{Math.min(step, lastStep) + 1}</strong> / {totalSteps || '…'} 步
                  {replayLoading && <span className="replay-loading">同步中…</span>}
                </span>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={!totalSteps || step >= lastStep}
                  onClick={() => setStep((current) => Math.min(lastStep, current + 1))}
                  title="下一步（→）"
                >
                  下一步
                  <ChevronRight size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={!totalSteps || step >= lastStep}
                  onClick={() => setStep(lastStep)}
                  title="跳到结尾"
                  aria-label="跳到结尾"
                >
                  <SkipForward size={14} />
                </button>
              </div>
              {rounds.length > 0 && (
                <label className="replay-round">
                  <span className="replay-bar-label">回合</span>
                  <select
                    className="input"
                    value={replay?.currentRound ?? 0}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      if (value === 0) {
                        setStep(0);
                        return;
                      }
                      const round = rounds.find((item) => item.round === value);
                      if (round) setStep(round.step);
                    }}
                  >
                    <option value={0}>轮抽与组牌</option>
                    {rounds.map((round) => (
                      <option key={round.round} value={round.round}>
                        第{round.round}回合（第{round.year}年{round.month}月）
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="replay-bar-row">
              <div className="replay-seat-group" role="group" aria-label="回放视角">
                <span className="replay-bar-label">视角</span>
                {players.map((player) => (
                  <button
                    key={player.seat}
                    type="button"
                    className={`btn btn-sm${player.seat === seat ? ' btn-primary' : ' btn-ghost'}`}
                    aria-pressed={player.seat === seat}
                    onClick={() => setSeat(player.seat)}
                    title="切换视角可查看该玩家的手牌与私密信息"
                  >
                    {seats[player.seat] ? `${seats[player.seat]} · ` : ''}
                    {player.name}
                  </button>
                ))}
              </div>
              <input
                className="replay-slider"
                type="range"
                min={0}
                max={lastStep}
                value={Math.min(step, lastStep)}
                disabled={!totalSteps}
                aria-label="回放进度"
                onChange={(event) => setStep(Number(event.target.value))}
              />
            </div>
          </div>

          {replayError ? (
            <div className="notice-card replay-message">
              <p className="eyebrow">回放</p>
              <h1>{replayError}</h1>
              <p className="muted">
                旧对局可能没有动作记录，或当前规则与记录不一致；这局暂时无法播放。
              </p>
              <div className="replay-message-actions">
                <Link to={`/m/${matchId}`} className="btn btn-primary">
                  回到对局
                </Link>
              </div>
            </div>
          ) : (
            <div className={`match-layout${fullBleed ? ' match-layout-full' : ''}`}>
              <main className="match-main">
                <section className={`panel game-panel${fullBleed ? ' game-panel-full' : ''}`}>
                  {replayView && ui ? (
                    <ui.Panel
                      view={replayView}
                      mySeat={seat}
                      disabled
                      onAction={() => {
                        // 回放是只读视图
                      }}
                    />
                  ) : uiError ? (
                    <div className="board-frame board-loading">
                      <span className="muted">这个游戏暂时无法显示回放</span>
                    </div>
                  ) : (
                    <div className="board-frame board-loading">
                      <span className="muted">
                        {uiLoading ? '正在加载棋盘…' : '正在同步回放…'}
                      </span>
                    </div>
                  )}
                </section>
              </main>
            </div>
          )}
        </>
      )}
    </div>
  );
}
