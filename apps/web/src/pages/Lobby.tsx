import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Toast } from '../components/Toast';
import { FeedbackDialog } from '../components/FeedbackDialog';
import { hueOf, timeAgo } from '../lib/format';
import { getGameUi } from '../games';
import { GameOptions } from '../components/GameOptions';
import { useLobby } from './lobby/useLobby';

/**
 * 旧大厅的棋种图标：多数是 emoji（🍂），没有彩色 emoji 字体的机器会渲染成豆腐块。
 * 这里把「宽字符 emoji」换回棋种名字的首字，交给衬线字体，形成一枚字印。
 */
function gameIcon(icon: string | undefined, title: string): string {
  if (!icon) return title.slice(0, 1) || '◌';
  if (/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(icon)) return title.slice(0, 1);
  return icon;
}

export function Lobby() {
  const {
    me,
    pickerGames,
    sorted,
    loaded,
    pollError,
    refresh,
    selectedGame,
    setSelectedGame,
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
    selectedUi,
    selectedSolo,
    liveGame,
    toast,
  } = useLobby();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <div className="page lobby-page">
      <section className="hero">
        <div className="hero-copy">
          <h1>
            开一局{selectedUi?.meta.title ?? '桌游'}，
            <br />
            {selectedSolo ? '自己和自己比。' : '把朋友拉进来。'}
          </h1>
          <p className="hero-sub">
            {selectedSolo
              ? '不用注册，打开就能玩。每一局都独立结算，刷新页面也不会丢。'
              : '不用注册，打开就能玩。刷新页面、关掉浏览器再回来，棋局都还在。'}
          </p>

          <div className="game-picker" role="tablist" aria-label="选择游戏">
            {pickerGames.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selectedGame === item.id}
                className={`game-pick${selectedGame === item.id ? ' active' : ''}`}
                onClick={() => setSelectedGame(item.id)}
              >
                <span className="pick-icon" aria-hidden>
                  {gameIcon(item.icon, item.name)}
                </span>
                <span className="pick-text">
                  <span className="pick-name">{item.name}</span>
                  <span className="pick-tag">{item.tagline}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="hero-actions">
            {selectedSolo ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => void create('public')}
                  disabled={creating !== null}
                >
                  {creating === 'public' ? '准备中…' : '开始单人挑战'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-lg"
                  onClick={() => void create('private')}
                  disabled={creating !== null}
                >
                  {creating === 'private' ? '准备中…' : '私密挑战'}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => void create('public')}
                  disabled={creating !== null}
                >
                  {creating === 'public' ? '创建中…' : '创建公开房间'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-lg"
                  onClick={() => void create('private')}
                  disabled={creating !== null}
                >
                  {creating === 'private' ? '创建中…' : '创建私密房间'}
                </button>
              </>
            )}
          </div>
          <form className="code-join" onSubmit={joinByCode}>
            <input
              className="input"
              placeholder="有房间号？直接加入"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={32}
              aria-label="房间号"
            />
            <button type="submit" className="btn btn-ghost" disabled={joining || !code.trim()}>
              {joining ? '加入中…' : '加入'}
            </button>
          </form>
          <button type="button" className="hero-feedback" onClick={() => setFeedbackOpen(true)}>
            <span aria-hidden>✎</span>
            网站不好用，或想给框架提建议？<strong>告诉开发者</strong>
          </button>
          <a
            className="hero-feedback hero-progress"
            href={`${import.meta.env.BASE_URL}progress/`}
            target="_blank"
            rel="noreferrer"
          >
            <span aria-hidden>▤</span>
            修了哪些 bug、还剩什么？<strong>看开发进度</strong>
          </a>
        </div>

        <aside className="hero-side">
          <div className="hero-card">
            <div className="hero-card-head">
              <span className="hero-card-icon" aria-hidden>
                {gameIcon(selectedUi?.meta.icon, selectedUi?.meta.title ?? liveGame?.name ?? '桌游')}
              </span>
              <div>
                <h2>{liveGame?.name ?? selectedUi?.meta.title ?? '桌游'}</h2>
                <p className="muted small">{liveGame?.tagline ?? selectedUi?.meta.tagline ?? ''}</p>
              </div>
            </div>
            <ul className="rule-list">
              {(selectedUi?.meta.rules ?? []).map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
            {selectedUi && selectedUi.meta.options.length > 0 && (
              <div className="lobby-options">
                <p className="option-title">对局设置</p>
                <GameOptions
                  definitions={selectedUi.meta.options}
                  values={createOptions}
                  disabled={creating !== null}
                  onChange={(patch) => setCreateOptions((prev) => ({ ...prev, ...patch }))}
                />
              </div>
            )}
          </div>
        </aside>
      </section>

      <section className="rooms" aria-labelledby="rooms-title">
        <div className="section-head">
          <h2 id="rooms-title">
            公开房间
            <span className="live-dot" aria-hidden />
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refresh()}>
            刷新
          </button>
        </div>

        {pollError && (
          <p className="poll-error" role="status">
            暂时连不上服务器（{pollError}），正在重试…
          </p>
        )}

        {!loaded && <p className="muted">正在读取房间…</p>}

        {loaded && sorted.length === 0 && (
          <div className="empty-rooms">
            <p>还没有公开房间。</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void create('public')}
              disabled={creating !== null}
            >
              {selectedSolo ? '开始单人挑战' : '开第一局'}
            </button>
          </div>
        )}

        <div className="room-grid">
          {sorted.map((match) => {
            const joined = me ? match.players.some((p) => p.userId === me.id) : false;
            const isHost = me ? match.hostId === me.id : false;
            const full = match.playerCount >= match.maxPlayers;
            const label =
              match.status === 'waiting'
                ? joined
                  ? '进入房间'
                  : full
                    ? '观战'
                    : '加入对局'
                : joined
                  ? '返回对局'
                  : '观战';
            return (
              <article key={match.id} className="room-card">
                <div className="room-card-top">
                  <span className={`badge badge-${match.status}`}>
                    {match.status === 'waiting' ? '等待中' : '进行中'}
                  </span>
                  <span className="room-game">{match.gameName}</span>
                  <span className="room-age">{timeAgo(match.createdAt)}</span>
                </div>

                <h3 className="room-title">
                  <Link to={`/m/${match.id}`} className="room-title-link" title="进入房间旁观">
                    {isHost ? '我的房间' : `${match.hostName} 的房间`}
                  </Link>
                </h3>

                <div className="room-players">
                  {match.players.map((p) => (
                    <span key={p.userId} className="player-pill">
                      <Link
                        to={`/p/${p.userId}`}
                        className="avatar-link"
                        title={`查看 ${p.name} 的主页`}
                        aria-label={`查看 ${p.name} 的主页`}
                      >
                        <span
                          className="avatar avatar-xs"
                          style={{ background: `hsl(${hueOf(p.userId)} 52% 40%)` }}
                        >
                          {p.name.slice(0, 1)}
                        </span>
                      </Link>
                      {p.name}
                      <span className="seat-tag">{getGameUi(match.gameId)?.meta.seats[p.seat] ?? `座位 ${p.seat + 1}`}</span>
                    </span>
                  ))}
                  {Array.from({ length: Math.max(0, match.maxPlayers - match.playerCount) }).map(
                    (_, i) => (
                      <span key={`empty-${i}`} className="player-pill empty">
                        <span className="avatar avatar-xs avatar-empty">?</span>
                        等待玩家
                      </span>
                    ),
                  )}
                </div>

                <div className="room-card-bottom">
                  <span className="room-code" title="房间号">
                    #{match.id} ·{' '}
                    {match.playerCount}/
                    {match.status === 'waiting' ? match.expectedPlayers : match.maxPlayers}
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyId === match.id || !me}
                    onClick={() => void enter(match)}
                  >
                    {busyId === match.id ? '进入中…' : label}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <p className="rooms-note muted small">
          <Link to="/" className="inline-link">
            私密房间
          </Link>{' '}
          不会出现在这里。
        </p>
      </section>

      <Toast toast={toast} />
      {feedbackOpen && (
        <FeedbackDialog gameId="bgx" onClose={() => setFeedbackOpen(false)} />
      )}
    </div>
  );
}
