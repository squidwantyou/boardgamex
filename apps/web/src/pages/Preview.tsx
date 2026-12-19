import { useEffect, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import type { GameOptionDefinition } from '@bgx/protocol';
import { FeedbackDialog } from '../components/FeedbackDialog';
import { Leaderboards } from '../components/Leaderboards';
import { Toast } from '../components/Toast';
import { hueOf, timeAgo } from '../lib/format';
import { usePageMeta } from '../hooks/usePageMeta';
import { useLobby } from './lobby/useLobby';
import '../styles/preview.css';
import { ThemeSwitch } from '../lib/theme';

const SEAT_CN = ['一', '二', '三', '四', '五', '六'];

function OptionRow({
  def,
  value,
  disabled,
  onChange,
}: {
  def: GameOptionDefinition;
  value: unknown;
  disabled: boolean;
  onChange: (patch: Record<string, unknown>) => void;
}) {
  const isMulti = def.type === 'multi';
  const selected = Array.isArray(value) ? value : value ? [String(value)] : [];

  if (isMulti) {
    return (
      <div className="pv-option">
        <span className="pv-option-label">{def.label}</span>
        <div className="pv-checks">
          {def.choices.map((choice) => {
            const checked = selected.includes(choice.value);
            const locked = Boolean(choice.disabled && !checked);
            return (
              <label className="pv-check" key={choice.value} title={locked ? choice.description : undefined}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled || locked}
                  onChange={() => {
                    const next = checked
                      ? selected.filter((item) => item !== choice.value)
                      : [...selected, choice.value];
                    onChange({ [def.id]: next });
                  }}
                />
                <span>{choice.label}</span>
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="pv-option">
      <label className="pv-option-label" htmlFor={`pv-option-${def.id}`}>
        {def.label}
      </label>
      <select
        id={`pv-option-${def.id}`}
        value={typeof value === 'string' ? value : ''}
        disabled={disabled}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => onChange({ [def.id]: event.target.value })}
      >
        {def.choices.map((choice) => (
          <option key={choice.value} value={choice.value} disabled={choice.disabled && choice.value !== value}>
            {choice.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Preview() {
  const {
    me,
    sorted,
    leaderboards,
    mine,
    loaded,
    pollError,
    refresh,
    pickerGames,
    selectedGame,
    setSelectedGame,
    selectedUi,
    selectedSolo,
    createOptions,
    setCreateOptions,
    creating,
    create,
    code,
    setCode,
    joinByCode,
    joining,
    enter,
    busyId,
    toast,
  } = useLobby();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // 预览页是浅色纸主题，页面底色也要跟着换（全局 body 是深色）。
  usePageMeta('BGX · 弈·趣', '开一桌四季物语，或黑白棋、炸飞机。不用注册，入席即开局。');

  // 视口进入时让下方段落浮起（首屏已有 CSS 入场动画，这里只管折叠线以下）。
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.pv-reveal'));
    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((node) => node.classList.add('is-in'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    document.body.classList.add('pv-body');
    return () => document.body.classList.remove('pv-body');
  }, []);

  const options = selectedUi?.meta.options ?? [];
  const gameTitle = selectedUi?.meta.title ?? '桌游';

  return (
    <div className="pv" data-theme="paper">
      <div className="pv-frame">
        <div className="pv-band" aria-hidden />
        <div className="pv-page">
          <header className="pv-top">
            <Link to="/preview" className="pv-brand" aria-label="BGX 大厅">
              <span className="pv-seal" aria-hidden>
                BG
              </span>
              <span className="pv-brand-name">BGX</span>
              <span className="pv-brand-sub">弈·趣</span>
            </Link>
            <nav className="pv-nav">
              <a href="#pv-rooms" className="pv-nav-keep">
                公开房间
              </a>
              {me && (
                <Link to="/friends" className="pv-nav-keep">
                  好友
                </Link>
              )}
              {me && (
                <Link to={`/p/${me.id}`} className="pv-nav-keep pv-me">
                  <span className="pv-me-dot" aria-hidden />
                  {me.name}
                </Link>
              )}
              <ThemeSwitch className="pv-theme" />
            </nav>
          </header>

          <section className="pv-hero">
            <div className="pv-file-meta" aria-hidden>
              <span>FILE 001 · REVACHOL</span>
              <span>灰域 / 夜海</span>
              <span>ARCHIVE 77</span>
            </div>
            <span className="pv-hero-glyph" aria-hidden>
              極
            </span>
            <div className="pv-hero-copy">
              <p className="pv-label">{selectedSolo ? 'A solo game, open or quiet' : 'A quiet game, together'}</p>
              <h1 className="pv-h1">
                <span>入席，</span>
                <span>开局。</span>
              </h1>

              <div className="pv-actions">
                {selectedSolo ? (
                  <>
                    <button
                      type="button"
                      className="pv-btn pv-btn-primary"
                      onClick={() => void create('public')}
                      disabled={creating !== null}
                    >
                      {creating === 'public' ? '正在准备…' : `开始${gameTitle} ↗`}
                    </button>
                    <button
                      type="button"
                      className="pv-btn pv-btn-ghost"
                      onClick={() => void create('private')}
                      disabled={creating !== null}
                    >
                      {creating === 'private' ? '正在准备…' : '私密挑战 ↗'}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="pv-btn pv-btn-primary"
                      onClick={() => void create('public')}
                      disabled={creating !== null}
                    >
                      {creating === 'public' ? '正在开桌…' : `开一桌${gameTitle}`}
                    </button>
                    <button
                      type="button"
                      className="pv-btn pv-btn-ghost"
                      onClick={() => void create('private')}
                      disabled={creating !== null}
                    >
                      {creating === 'private' ? '正在开桌…' : '私密房间 ↗'}
                    </button>
                  </>
                )}
              </div>

              <form className="pv-code" onSubmit={joinByCode}>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="输入房间号"
                  maxLength={32}
                  aria-label="房间号"
                />
                <button type="submit" disabled={joining || !code.trim()}>
                  {joining ? '进入中' : '进入 ↗'}
                </button>
              </form>
            </div>

            <aside className="pv-art" aria-hidden>
              <div className="pv-art-inner">
                <span className="pv-art-vertical">一桌一局</span>
                <span className="pv-art-aside">
                  <span className="pv-art-rule" />
                  <span className="pv-art-latin">Yi · Qu</span>
                  <span className="pv-art-caption">四季物语 · 黑白棋 · 炸飞机 · 骰戏</span>
                </span>
              </div>
            </aside>

            <figure className="pv-suspect" aria-hidden>
              <span className="pv-suspect-tape" />
              <img className="pv-suspect-img" src="/bgx/ji/v5/portrait.jpg" alt="" loading="lazy" />
              <figcaption className="pv-suspect-cap">
                <span>SUBJECT 001</span>
                <span>夜海目击者 · 在逃</span>
              </figcaption>
            </figure>
          </section>

          <section className="pv-games-block pv-reveal" aria-labelledby="pv-games-title">
            <div className="pv-games-head">
              <p className="pv-label">Games</p>
              <h2 id="pv-games-title">选一桌</h2>
            </div>
            <div className="pv-games-panel">
              {pickerGames.map((item, index) => (
                <div key={item.id} className={`pv-game${selectedGame === item.id ? ' is-active' : ''}`}>
                  <button
                    type="button"
                    onClick={() => setSelectedGame(item.id)}
                    aria-pressed={selectedGame === item.id}
                  >
                    <span className="pv-game-idx">{String(index + 1).padStart(2, '0')}</span>
                    <span className="pv-game-name">{item.name}</span>
                    <span className="pv-game-note">{selectedGame === item.id ? '已选' : '点选'}</span>
                  </button>
                </div>
              ))}
            </div>
          </section>

          <details className="pv-fold pv-reveal">
            <summary>《{gameTitle}》· 规则与设置</summary>
            <div className="pv-fold-body">
              <ul className="pv-rules">
                {(selectedUi?.meta.rules ?? []).map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
                {selectedGame === 'seasons' && (
                  <li className="pv-rules-ext">
                    DIY 卡牌：
                    <a href="https://thinktwice.top/seasons-card-maker/" target="_blank" rel="noreferrer">
                      四季物语卡牌工具 ↗
                    </a>
                  </li>
                )}
              </ul>
              {options.length > 0 && (
                <div className="pv-options">
                  {options.map((def) => (
                    <OptionRow
                      key={def.id}
                      def={def}
                      value={createOptions[def.id] ?? def.default}
                      disabled={creating !== null}
                      onChange={(patch) =>
                        setCreateOptions((prev) => ({ ...prev, ...patch }) as typeof prev)
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          </details>

          <Leaderboards boards={leaderboards} />

          {mine.length > 0 && (
            <section className="pv-mine" aria-labelledby="pv-mine-title">
              <p className="pv-label" id="pv-mine-title">
                你的对局
                <span className="pv-mine-hint">关掉页面也能从这里回去</span>
              </p>
              <ul className="pv-mine-list">
                {mine.map((match) => {
                  const waiting = match.status === 'waiting';
                  const names = match.players.map((p) => p.name).join(' · ');
                  return (
                    <li key={match.id}>
                      <Link to={`/m/${match.id}`} className="pv-mine-chip" title={names || undefined}>
                        <i className={`pv-dot${waiting ? '' : ' is-live'}`} aria-hidden />
                        <b>{match.gameName}</b>
                        <span>
                          {waiting ? `等人 ${match.playerCount}/${match.expectedPlayers}` : '进行中'}
                          {match.visibility === 'private' ? ' · 私密' : ''}
                        </span>
                        <em>{waiting ? '回到房间 ↗' : '回到对局 ↗'}</em>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="pv-rooms pv-reveal" id="pv-rooms" aria-labelledby="pv-rooms-title">
            <div className="pv-rooms-head">
              <div>
                <p className="pv-label">Open Tables</p>
                <h2 className="pv-rooms-title" id="pv-rooms-title">
                  公开房间
                </h2>
              </div>
              <button type="button" className="pv-refresh" onClick={() => void refresh()}>
                刷新 ↻
              </button>
            </div>

            {pollError && (
              <p className="pv-error" role="status">
                连接中断，重试中
              </p>
            )}

            {!loaded && <p className="pv-empty">读取中…</p>}

            {loaded && sorted.length === 0 && (
              <div className="pv-empty">
                还没有开桌。
                <br />
                <button type="button" onClick={() => void create('public')} disabled={creating !== null}>
                  {selectedSolo ? '开始单人挑战 ↗' : '开一桌 ↗'}
                </button>
              </div>
            )}

            <ul className="pv-room-list">
              {sorted.map((match) => {
                const joined = me ? match.players.some((p) => p.userId === me.id) : false;
                const isHost = me ? match.hostId === me.id : false;
                const full = match.playerCount >= match.maxPlayers;
                const waiting = match.status === 'waiting';
                const label = waiting
                  ? joined
                    ? '回到房间 ↗'
                    : full
                      ? '旁观 ↗'
                      : '入座 ↗'
                  : joined
                    ? '回到对局 ↗'
                    : '旁观 ↗';
                const names = match.players.map((p) => p.name).join(' · ');
                return (
                  <li key={match.id}>
                    <div className="pv-room">
                      <span className={`pv-room-state${waiting ? '' : ' is-live'}`}>
                        <i className="pv-dot" aria-hidden />
                        {waiting
                          ? `等人 ${match.playerCount}/${match.expectedPlayers}`
                          : '进行中'}
                      </span>
                      <Link to={`/m/${match.id}`} className="pv-room-name" title="进入房间旁观">
                        {isHost ? '我的房间' : `${match.hostName} 的房间`}
                        <small>
                          {match.gameName} · {names || '还没有人入座'}
                        </small>
                        {match.optionSummary.length > 0 && (
                          <small className="pv-room-rules" title="本局规则">
                            {match.optionSummary.join(' · ')}
                          </small>
                        )}
                      </Link>
                      <span
                        className="pv-seats"
                        aria-label={`${match.playerCount} / ${match.maxPlayers} 席 · 本局 ${match.expectedPlayers} 人`}
                      >
                        {Array.from({ length: match.maxPlayers }).map((_, seat) => {
                          const player = match.players.find((entry) => entry.seat === seat) ?? null;
                          if (player && !player.bot) {
                            return (
                              <Link
                                key={seat}
                                to={`/p/${player.userId}`}
                                className="pv-seat-link"
                                title={`${player.name} · 座位${SEAT_CN[seat] ?? seat + 1}`}
                                aria-label={`查看 ${player.name} 的主页`}
                              >
                                <i
                                  className="pv-seat is-taken is-player"
                                  style={{ background: `hsl(${hueOf(player.userId)} 52% 40%)` }}
                                >
                                  {player.name.slice(0, 1)}
                                </i>
                              </Link>
                            );
                          }
                          return (
                            <i
                              key={seat}
                              className={`pv-seat${player ? ' is-taken' : ''}`}
                              title={`座位${SEAT_CN[seat] ?? seat + 1}`}
                            />
                          );
                        })}
                      </span>
                      <span className="pv-room-age">{timeAgo(match.createdAt)}</span>
                      <span className="pv-room-actions">
                        <button
                          type="button"
                          className="pv-room-go"
                          disabled={busyId === match.id || !me}
                          onClick={() => void enter(match)}
                        >
                          {busyId === match.id ? '进入中…' : label}
                        </button>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <p className="pv-contact">
            遇到问题，或想给框架提建议？
            <button type="button" className="pv-contact-link" onClick={() => setFeedbackOpen(true)}>
              报告问题
            </button>
            <span aria-hidden>·</span>
            <a
              className="pv-contact-link"
              href={`${import.meta.env.BASE_URL}progress/`}
              target="_blank"
              rel="noreferrer"
            >
              开发进度
            </a>
          </p>

          <footer className="pv-foot">
            <span>BGX · 弈·趣</span>
            <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer">
              京ICP备2025114848号-1
            </a>
          </footer>
        </div>
      </div>
      <Toast toast={toast} />
      {feedbackOpen && (
        <FeedbackDialog gameId="bgx" onClose={() => setFeedbackOpen(false)} />
      )}
    </div>
  );
}
