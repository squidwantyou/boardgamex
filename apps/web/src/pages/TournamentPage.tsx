import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { TournamentFixtureView } from '@bgx/protocol';
import { api, errorMessage } from '../lib/api';
import type { GameOptionValues, TournamentView } from '../lib/api';
import { useMe } from '../hooks/useMe';
import { usePageMeta } from '../hooks/usePageMeta';
import { useToast } from '../hooks/useToast';
import { Toast } from '../components/Toast';
import { AuthDialog } from '../components/AuthDialog';
import { GameOptions, defaultOptionValues } from '../components/GameOptions';
import { listGameUis } from '../games';
import {
  FIXTURE_STATUS_LABEL,
  FORMAT_LABEL,
  PARTICIPANT_LABEL,
  STAGE_LABEL,
} from '../lib/tournamentFormat';
import '../styles/tournaments.css';

interface EditingFixture {
  fixtureId: string;
  gameId: string;
  options: GameOptionValues;
  note: string;
}

interface RankDraft {
  key: string;
  name: string;
  rank: string;
  note: string;
}

function rankTargets(view: TournamentView): { key: string; name: string }[] {
  if (view.participantType === 'team' && (view.format === 'team_arena' || view.format === 'free')) {
    return view.teams.map((team) => ({ key: team.id, name: team.name }));
  }
  return view.entries.map((entry) => ({ key: entry.id, name: entry.name }));
}

export function TournamentPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { me } = useMe();
  const { toast, show } = useToast();
  const [view, setView] = useState<TournamentView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [signupTeamId, setSignupTeamId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [editing, setEditing] = useState<EditingFixture | null>(null);
  const [rankDraft, setRankDraft] = useState<RankDraft[] | null>(null);
  usePageMeta(view ? `BGX · ${view.name}` : 'BGX · 比赛', view?.description || 'BGX 比赛页面');

  const gameUis = useMemo(() => listGameUis(), []);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const next = await api.tournament(id);
      setView(next);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!view || view.stage === 'finished') return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [view, load]);

  useEffect(() => {
    if (!view || view.format !== 'free' || !view.isAdmin || view.stage !== 'running') {
      setRankDraft(null);
      return;
    }
    if (view.finalRanks.length > 0) {
      setRankDraft(
        view.finalRanks.map((item) => ({
          key: item.key,
          name: item.name,
          rank: String(item.rank),
          note: item.note,
        })),
      );
      return;
    }
    setRankDraft(
      rankTargets(view).map((target, index) => ({
        key: target.key,
        name: target.name,
        rank: String(index + 1),
        note: '',
      })),
    );
    // 只在进入/刷新名次来源时初始化，避免轮询打断正在填写的内容。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.id, view?.format, view?.isAdmin, view?.stage, view?.finalRanks.length, view?.entries.length, view?.teams.length, view?.participantType]);

  async function run(key: string, action: () => Promise<{ tournament: TournamentView }>) {
    if (busy) return;
    setBusy(key);
    try {
      const res = await action();
      setView(res.tournament);
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function copyCode() {
    if (!view) return;
    try {
      await navigator.clipboard.writeText(view.code);
      show('比赛代码已复制', 'success');
    } catch {
      show(`比赛代码：${view.code}`, 'info');
    }
  }

  async function register() {
    if (!view) return;
    await run('register', () => api.registerTournament(view.id, signupTeamId || null));
  }

  async function remove() {
    if (!view || !window.confirm('确定删除这场比赛？')) return;
    setBusy('delete');
    try {
      await api.deleteTournament(view.id);
      navigate('/tournaments');
    } catch (err) {
      show(errorMessage(err), 'error');
      setBusy(null);
    }
  }

  function startEdit(fixture: TournamentFixtureView) {
    setEditing({
      fixtureId: fixture.id,
      gameId: fixture.gameId,
      options: fixture.options,
      note: fixture.note,
    });
  }

  async function saveEdit() {
    if (!view || !editing) return;
    const key = `edit-${editing.fixtureId}`;
    setBusy(key);
    try {
      const res = await api.updateTournamentFixture(view.id, editing.fixtureId, {
        gameId: editing.gameId,
        options: editing.options,
        note: editing.note,
      });
      setView(res.tournament);
      setEditing(null);
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  if (!view && !error) {
    return (
      <div className="page tn-page">
        <p className="tn-empty">读取中…</p>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="page tn-page">
        <p className="tn-error">{error}</p>
        <Link to="/tournaments" className="btn btn-primary">
          回到比赛列表
        </Link>
      </div>
    );
  }

  const editingUi = editing ? gameUis.find((ui) => ui.meta.id === editing.gameId) ?? null : null;
  const byRound = new Map<number, TournamentFixtureView[]>();
  for (const fixture of view.fixtures) {
    const list = byRound.get(fixture.round) ?? [];
    list.push(fixture);
    byRound.set(fixture.round, list);
  }
  const rounds = Array.from(byRound.entries()).sort((a, b) => a[0] - b[0]);
  const selectedTeam = view.teams.find((team) => team.id === signupTeamId);

  return (
    <div className="page tn-page">
      <div className="tn-head">
        <div>
          <Link to="/tournaments" className="tn-back">
            ← 全部比赛
          </Link>
          <p className="eyebrow">{FORMAT_LABEL[view.format]} · {PARTICIPANT_LABEL[view.participantType]}</p>
          <h1>{view.name}</h1>
          <p className="tn-sub">
            <span className={`tn-badge tn-stage-${view.stage}`}>{STAGE_LABEL[view.stage]}</span>
            <span>代码</span>
            <code className="tn-code">{view.code}</code>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyCode()}>
              复制
            </button>
            <span>{view.autoCreate ? '自动建房' : '手动建房'}</span>
          </p>
          {view.description && <p className="tn-desc">{view.description}</p>}
          <p className="tn-hint">
            默认对局：{view.defaultGameName} · 报名 {view.entryCount} 人
            {view.participantType === 'team' ? ` · ${view.teamCount} 队` : ''} · 对局备注：
            {view.matchNote || '（无）'}
          </p>
        </div>
        <div className="tn-head-actions">
          {view.isAdmin && view.stage === 'registration' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null || view.entryCount < 2}
              onClick={() => void run('start', () => api.startTournament(view.id))}
            >
              {busy === 'start' ? '开始中…' : '开始比赛'}
            </button>
          )}
          {view.isAdmin && view.stage === 'running' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() => {
                if (window.confirm('结束比赛后进入静态展示，确定结束？')) {
                  void run('finish', () => api.finishTournament(view.id));
                }
              }}
            >
              {busy === 'finish' ? '结束中…' : '结束比赛'}
            </button>
          )}
          {view.isAdmin && (
            <button type="button" className="btn btn-danger-ghost btn-sm" disabled={busy !== null} onClick={() => void remove()}>
              删除比赛
            </button>
          )}
        </div>
      </div>

      {error && <p className="tn-error">{error}</p>}

      {view.stage === 'registration' && (
        <section className="tn-card">
          <h2>报名</h2>
          {!me?.username ? (
            <div className="tn-signup">
              <p className="muted">报名比赛需要登录注册账号（游客身份不能参赛）。</p>
              <button type="button" className="btn btn-primary" onClick={() => setAuthOpen(true)}>
                登录 / 注册
              </button>
            </div>
          ) : view.myEntryId ? (
            <div className="tn-signup">
              <p>
                你已报名
                {view.myTeamId
                  ? `（${view.teams.find((team) => team.id === view.myTeamId)?.name ?? '队伍'}）`
                  : view.participantType === 'team'
                    ? '（等待组织者调剂）'
                    : ''}
                。
              </p>
              <button
                type="button"
                className="btn btn-danger-ghost btn-sm"
                disabled={busy !== null}
                onClick={() => void run('withdraw', () => api.withdrawTournament(view.id))}
              >
                退出报名
              </button>
            </div>
          ) : (
            <div className="tn-signup">
              <span>报名身份：{me.name}</span>
              {view.participantType === 'team' && (
                <label className="tn-field tn-field-inline">
                  <span>队伍</span>
                  <select value={signupTeamId} onChange={(e) => setSignupTeamId(e.target.value)}>
                    <option value="">接受调剂（由组织者分配）</option>
                    {view.teams.map((team) => (
                      <option key={team.id} value={team.id}>
                        {team.name}（{team.members.length} 人）
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy !== null}
                onClick={() => void register()}
              >
                {busy === 'register' ? '报名中…' : '报名参赛'}
              </button>
              {selectedTeam && selectedTeam.members.length > 0 && (
                <span className="muted small">
                  当前队伍成员：{selectedTeam.members.map((member) => member.name).join('、')}
                </span>
              )}
            </div>
          )}

          {view.isAdmin && view.participantType === 'team' && (
            <div className="tn-subsection">
              <h3>队伍</h3>
              <form
                className="tn-inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!teamName.trim()) return;
                  const value = teamName.trim();
                  setTeamName('');
                  void run('add-team', () => api.addTournamentTeam(view.id, value));
                }}
              >
                <input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="新队伍名称" maxLength={60} />
                <button type="submit" className="btn btn-ghost btn-sm" disabled={busy !== null || !teamName.trim()}>
                  添加队伍
                </button>
              </form>
              <ul className="tn-team-list">
                {view.teams.map((team) => (
                  <li key={team.id}>
                    <b>{team.name}</b>
                    <span className="muted small">
                      {team.members.length > 0 ? team.members.map((member) => member.name).join('、') : '还没有成员'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      disabled={busy !== null}
                      onClick={() => void run(`del-team-${team.id}`, () => api.deleteTournamentTeam(view.id, team.id))}
                    >
                      删除
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {view.entries.length > 0 && (
            <div className="tn-subsection">
              <h3>参赛者（{view.entries.length}）</h3>
              <ul className="tn-entry-list">
                {view.entries.map((entry) => (
                  <li key={entry.id}>
                    <b>{entry.name}</b>
                    {view.participantType === 'team' ? (
                      <select
                        value={entry.teamId ?? ''}
                        disabled={!view.isAdmin || busy !== null}
                        onChange={(e) =>
                          void run(`assign-${entry.id}`, () =>
                            api.assignTournamentEntry(view.id, entry.id, e.target.value || null),
                          )
                        }
                      >
                        <option value="">调剂</option>
                        {view.teams.map((team) => (
                          <option key={team.id} value={team.id}>
                            {team.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    {view.isAdmin && (
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        disabled={busy !== null}
                        onClick={() => void run(`remove-${entry.id}`, () => api.removeTournamentEntry(view.id, entry.id))}
                      >
                        移除
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {view.stage !== 'registration' && (
        <section className="tn-card">
          <div className="tn-section-head">
            <h2>{view.format === 'free' ? '自由对局' : '赛程'}</h2>
            {view.format === 'free' && view.stage === 'running' && (view.isParticipant || view.isAdmin) && (
              <Link
                to={`/?tournamentCode=${encodeURIComponent(view.code)}`}
                className="btn btn-primary btn-sm"
              >
                去大厅创建对局 ↗
              </Link>
            )}
          </div>
          {view.format === 'free' && (
            <p className="muted small">
              自由模式不排赛程，由选手手动创建对局；最终名次由组织者填写。
            </p>
          )}
          {rounds.length === 0 && <p className="tn-empty">还没有赛程。</p>}
          {rounds.map(([round, fixtures]) => (
            <div key={round} className="tn-round">
              <h3>第 {round} 轮</h3>
              <ul className="tn-fixture-list">
                {fixtures.map((fixture) => {
                  const home = fixture.home;
                  const away = fixture.away;
                  const status = FIXTURE_STATUS_LABEL[fixture.status];
                  const winnerName =
                    fixture.winnerKey
                      ? fixture.winnerKey === home?.key
                        ? home?.name
                        : fixture.winnerKey === away?.key
                          ? away?.name
                          : fixture.winnerKey
                      : null;
                  return (
                    <li key={fixture.id} className={`tn-fixture${editing?.fixtureId === fixture.id ? ' is-editing' : ''}`}>
                      <div className="tn-fixture-main">
                        <span className="tn-fixture-label">{fixture.label}</span>
                        <span className="tn-fixture-side">
                          {home ? `${home.name}${home.teamName ? `（${home.teamName}）` : ''}` : '待定'}
                        </span>
                        <span className="tn-vs">vs</span>
                        <span className="tn-fixture-side">
                          {away ? `${away.name}${away.teamName ? `（${away.teamName}）` : ''}` : '轮空'}
                        </span>
                        <span className={`tn-badge tn-status-${fixture.status}`}>{status}</span>
                        {winnerName && <span className="tn-winner">胜者：{winnerName}</span>}
                        <span className="tn-fixture-note">
                          {fixture.gameName}
                          {fixture.note ? ` · ${fixture.note}` : ''}
                        </span>
                      </div>
                      <div className="tn-fixture-actions">
                        {fixture.matchId && (
                          <Link to={`/m/${fixture.matchId}`} className="btn btn-ghost btn-sm">
                            进入对局 ↗
                          </Link>
                        )}
                        {view.stage === 'running' &&
                          !fixture.matchId &&
                          fixture.canCreateMatch &&
                          fixture.status === 'ready' && (
                            <Link
                              to={`/?tournamentCode=${encodeURIComponent(view.code)}&fixtureId=${encodeURIComponent(fixture.id)}`}
                              className="btn btn-primary btn-sm"
                            >
                              创建对局 ↗
                            </Link>
                          )}
                        {view.stage === 'running' && view.isAdmin && fixture.canEditSettings && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busy !== null}
                            onClick={() => (editing?.fixtureId === fixture.id ? setEditing(null) : startEdit(fixture))}
                          >
                            {editing?.fixtureId === fixture.id ? '收起设置' : '对局设置'}
                          </button>
                        )}
                        {view.stage === 'running' && view.isAdmin && home && away && (
                          <select
                            className="tn-result-select"
                            value={fixture.overrideWinnerKey ?? ''}
                            disabled={busy !== null}
                            onChange={(e) =>
                              void run(`result-${fixture.id}`, () =>
                                api.setTournamentFixtureResult(view.id, fixture.id, e.target.value || null),
                              )
                            }
                          >
                            <option value="">自动结算</option>
                            <option value={home.key}>判 {home.name} 胜</option>
                            <option value={away.key}>判 {away.name} 胜</option>
                          </select>
                        )}
                        {view.stage === 'running' && view.isAdmin && fixture.matchId && fixture.status === 'active' && (
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-sm"
                            disabled={busy !== null}
                            onClick={() => {
                              if (window.confirm('终止这场的对局并手动判定胜者？')) {
                                void run(`abort-${fixture.id}`, () => api.abortTournamentFixture(view.id, fixture.id));
                              }
                            }}
                          >
                            终止对局
                          </button>
                        )}
                      </div>
                      {editing?.fixtureId === fixture.id && (
                        <div className="tn-edit">
                          <div className="tn-form-row">
                            <label className="tn-field">
                              <span>游戏</span>
                              <select
                                value={editing.gameId}
                                onChange={(e) => {
                                  const nextId = e.target.value;
                                  const ui = gameUis.find((item) => item.meta.id === nextId);
                                  setEditing({
                                    ...editing,
                                    gameId: nextId,
                                    options: defaultOptionValues(ui?.meta.options ?? []),
                                  });
                                }}
                              >
                                {gameUis.map((ui) => (
                                  <option key={ui.meta.id} value={ui.meta.id}>
                                    {ui.meta.title}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="tn-field">
                              <span>对局备注</span>
                              <input
                                value={editing.note}
                                maxLength={2000}
                                onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                              />
                            </label>
                          </div>
                          {editingUi && editingUi.meta.options.length > 0 && (
                            <div className="tn-options">
                              <GameOptions
                                definitions={editingUi.meta.options}
                                values={editing.options}
                                onChange={(patch) => setEditing({ ...editing, options: { ...editing.options, ...patch } })}
                              />
                            </div>
                          )}
                          <div className="tn-edit-actions">
                            <button type="button" className="btn btn-primary btn-sm" disabled={busy !== null} onClick={() => void saveEdit()}>
                              保存设置
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
                              取消
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      )}

      {view.stage === 'running' && view.format === 'free' && view.isAdmin && rankDraft && (
        <section className="tn-card">
          <h2>填写最终名次</h2>
          <ul className="tn-rank-edit">
            {rankDraft.map((item, index) => (
              <li key={item.key}>
                <b>{item.name}</b>
                <label>
                  名次
                  <input
                    type="number"
                    min={1}
                    max={1024}
                    value={item.rank}
                    onChange={(e) => {
                      const next = rankDraft.slice();
                      next[index] = { ...item, rank: e.target.value };
                      setRankDraft(next);
                    }}
                  />
                </label>
                <label>
                  备注
                  <input
                    value={item.note}
                    maxLength={500}
                    onChange={(e) => {
                      const next = rankDraft.slice();
                      next[index] = { ...item, note: e.target.value };
                      setRankDraft(next);
                    }}
                  />
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy !== null}
            onClick={() => {
              const ranks = rankDraft
                .map((item) => ({
                  key: item.key,
                  rank: Number(item.rank),
                  note: item.note.trim() || undefined,
                }))
                .filter((item) => Number.isInteger(item.rank) && item.rank > 0);
              void run('ranks', () => api.setTournamentFinalRanks(view.id, ranks));
            }}
          >
            {busy === 'ranks' ? '保存中…' : '保存名次'}
          </button>
        </section>
      )}

      {view.finalRanks.length > 0 && (
        <section className="tn-card">
          <h2>最终名次</h2>
          <ol className="tn-ranks">
            {view.finalRanks.map((item) => (
              <li key={`${item.key}-${item.rank}`}>
                <span className="tn-rank-no">#{item.rank}</span>
                <b>{item.name}</b>
                {item.note && <span className="muted small">{item.note}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {view.stage === 'finished' && view.finalRanks.length === 0 && (
        <p className="tn-empty">比赛已结束（静态展示）。</p>
      )}

      <Toast toast={toast} />
      {authOpen && <AuthDialog initialMode="register" onClose={() => setAuthOpen(false)} />}
    </div>
  );
}
