import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { FriendRelation, ProfileMatch, ProfileResult, PlayerProfile, RatingHistoryPoint } from '@bgx/protocol';
import { api, ApiError, errorMessage, setCachedMe } from '../lib/api';
import { useMe } from '../hooks/useMe';
import { usePageMeta } from '../hooks/usePageMeta';
import { hueOf, timeAgo } from '../lib/format';

const RESULT_LABEL: Record<ProfileResult, string> = {
  win: '胜',
  loss: '负',
  draw: '和',
  solo: '单人',
  playing: '进行中',
  waiting: '等待中',
  aborted: '中止',
};

const STATUS_LABEL: Record<ProfileMatch['status'], string> = {
  waiting: '等待对手',
  active: '正在进行',
  finished: '已结束',
};

function statusLabel(match: ProfileMatch): string {
  if (match.aborted) return '已中止';
  if (match.solo && match.status === 'waiting') return '等待开始';
  return STATUS_LABEL[match.status];
}

function profileDescription(profile: PlayerProfile | null): string {
  if (!profile) return 'BGX 玩家主页：查看玩家资料和历史对局。';
  const solo = profile.stats.solo > 0 ? `，${profile.stats.solo} 次单人挑战` : '';
  const aborted = profile.stats.aborted > 0 ? `，${profile.stats.aborted} 局中止` : '';
  return `${profile.user.name} 的 BGX 主页：共 ${profile.stats.total} 局，${profile.stats.wins} 胜 ${profile.stats.losses} 负 ${profile.stats.draws} 和${solo}${aborted}。`;
}

/** 个人主页 Elo 走势小图：至少 2 个结算点才显示，宽度固定，桌面/手机都能放在游戏名下面。 */
function EloSparkline({ points }: { points: RatingHistoryPoint[] }) {
  if (points.length < 2) return null;
  const width = 112;
  const height = 26;
  const pad = 3;
  const values = points.map((point) => point.rating);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = points.map((point, index) => ({
    x: pad + (index / (points.length - 1)) * (width - pad * 2),
    y: pad + (1 - (point.rating - min) / span) * (height - pad * 2),
  }));
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const lastCoord = coords[coords.length - 1]!;
  const trend = last.rating >= first.rating ? 'is-up' : 'is-down';
  const path = coords
    .map((coord, index) => `${index === 0 ? 'M' : 'L'}${coord.x.toFixed(1)} ${coord.y.toFixed(1)}`)
    .join(' ');
  const label = `近 ${points.length} 场 Elo 走势：${first.rating} → ${last.rating}`;
  return (
    <svg
      className={`elo-spark ${trend}`}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      <path d={path} />
      <circle cx={lastCoord.x.toFixed(1)} cy={lastCoord.y.toFixed(1)} r="2" />
    </svg>
  );
}

interface HistoryGroup {
  gameId: string;
  gameName: string;
  matches: ProfileMatch[];
  /** 等待 / 进行中的局 */
  ongoing: ProfileMatch[];
  /** 正常结束（含单人挑战） */
  normal: ProfileMatch[];
  /** 中止 / 解散等非正常结束 */
  aborted: ProfileMatch[];
  wins: number;
  losses: number;
  draws: number;
}

/**
 * 历史按游戏分组，组内再分「未结束 / 正常结束 / 非正常结束」。
 * 输入已按最近活动倒序，Map 保序让最近玩过的游戏排在前面。
 */
function groupHistory(matches: ProfileMatch[]): HistoryGroup[] {
  const groups = new Map<string, HistoryGroup>();
  for (const match of matches) {
    let group = groups.get(match.gameId);
    if (!group) {
      group = {
        gameId: match.gameId,
        gameName: match.gameName,
        matches: [],
        ongoing: [],
        normal: [],
        aborted: [],
        wins: 0,
        losses: 0,
        draws: 0,
      };
      groups.set(match.gameId, group);
    }
    group.matches.push(match);
    if (match.status !== 'finished') group.ongoing.push(match);
    else if (match.aborted) group.aborted.push(match);
    else group.normal.push(match);
    if (match.result === 'win') group.wins += 1;
    else if (match.result === 'loss') group.losses += 1;
    else if (match.result === 'draw') group.draws += 1;
  }
  return Array.from(groups.values());
}

function HistoryRow({ match }: { match: ProfileMatch }) {
  const opponent = match.players.find((player) => player.seat !== match.mySeat);
  const when = match.endedAt ?? match.startedAt ?? match.createdAt;
  const delta = match.ratingDelta;
  return (
    <li className="history-row">
      <Link className={`history-result result-${match.result}`} to={`/m/${match.matchId}`}>
        {RESULT_LABEL[match.result]}
      </Link>
      {match.solo ? (
        <span
          className="avatar avatar-sm avatar-solo"
          style={{ background: 'var(--accent)' }}
          aria-hidden
        >
          单
        </span>
      ) : opponent ? (
        <Link
          to={`/p/${opponent.userId}`}
          className="history-avatar-link"
          title={`查看 ${opponent.name} 的主页`}
          aria-label={`查看 ${opponent.name} 的主页`}
        >
          <span
            className="avatar avatar-sm"
            style={{ background: `hsl(${hueOf(opponent.userId)} 52% 40%)` }}
            aria-hidden
          >
            {opponent.name.slice(0, 1)}
          </span>
        </Link>
      ) : (
        <span className="avatar avatar-sm" aria-hidden>
          ?
        </span>
      )}
      <Link className="history-body" to={`/m/${match.matchId}`}>
        <span className="history-title">
          {match.gameName}
          <span className="history-vs">·</span>
          <span className="history-opponent">
            {match.solo ? '单人挑战' : (match.opponentName ?? '等待对手')}
          </span>
          {match.solo && <span className="private-tag solo-tag">单人</span>}
          {match.visibility === 'private' && <span className="private-tag">私密</span>}
        </span>
        <span className="history-meta">
          {timeAgo(when)} · {match.moveCount} 个动作 · #{match.matchId}
          {delta !== null && (
            <span
              className={`history-elo${delta > 0 ? ' is-up' : delta < 0 ? ' is-down' : ''}`}
              title="本局 Elo 变化"
            >
              {delta > 0 ? `+${delta}` : delta}
            </span>
          )}
        </span>
      </Link>
      <span className="history-actions">
        {match.replay && (
          <Link className="history-replay" to={`/m/${match.matchId}/replay`} title="观看本局回放">
            回放
          </Link>
        )}
        <span className={`history-status status-${match.status}`}>{statusLabel(match)}</span>
      </span>
    </li>
  );
}

export function ProfilePage() {
  const { userId = '' } = useParams();
  const { me, setMe } = useMe();
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [renameOpen, setRenameOpen] = useState(false);
  const [nameValue, setNameValue] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState('');
  const [bioOpen, setBioOpen] = useState(false);
  const [bioValue, setBioValue] = useState('');
  const [savingBio, setSavingBio] = useState(false);
  const [bioError, setBioError] = useState('');
  const [relation, setRelation] = useState<FriendRelation>('none');
  const [friendBusy, setFriendBusy] = useState(false);
  const [friendError, setFriendError] = useState('');
  const [moreLoading, setMoreLoading] = useState(false);
  const [moreError, setMoreError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setMoreLoading(false);
    setMoreError('');
    api
      .profile(userId)
      .then((data) => {
        if (!alive) return;
        setProfile(data);
        setRelation(data.relation);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 404) setError('这个玩家不存在，可能链接已经失效。');
        else setError(errorMessage(err));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!renameOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRenameOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [renameOpen]);

  useEffect(() => {
    if (!bioOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBioOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bioOpen]);

  function openRename() {
    setNameValue(profile?.user.name ?? '');
    setNameError('');
    setRenameOpen(true);
  }

  async function submitRename(e: FormEvent) {
    e.preventDefault();
    if (savingName) return;
    const name = nameValue.trim();
    if (!name) {
      setNameError('名字不能为空');
      return;
    }
    setSavingName(true);
    setNameError('');
    try {
      const res = await api.rename(name);
      setCachedMe(res.user);
      setMe(res.user);
      setProfile((prev) =>
        prev ? { ...prev, user: { ...prev.user, name: res.user.name } } : prev,
      );
      setRenameOpen(false);
    } catch (err) {
      setNameError(errorMessage(err));
    } finally {
      setSavingName(false);
    }
  }

  function openBio() {
    setBioValue(profile?.user.bio ?? '');
    setBioError('');
    setBioOpen(true);
  }

  async function submitBio(e: FormEvent) {
    e.preventDefault();
    if (savingBio) return;
    setSavingBio(true);
    setBioError('');
    try {
      const res = await api.setBio(bioValue.trim() || null);
      setCachedMe(res.user);
      setMe(res.user);
      setProfile((prev) =>
        prev ? { ...prev, user: { ...prev.user, bio: res.user.bio } } : prev,
      );
      setBioOpen(false);
    } catch (err) {
      setBioError(errorMessage(err));
    } finally {
      setSavingBio(false);
    }
  }

  usePageMeta(
    profile ? `${profile.user.name} 的主页 · BGX` : '玩家主页 · BGX',
    profileDescription(profile),
  );

  if (loading) {
    return (
      <div className="page profile-page">
        <div className="notice-card">
          <p className="eyebrow">玩家主页</p>
          <p className="muted">正在读取资料…</p>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="page profile-page">
        <div className="notice-card">
          <p className="eyebrow">玩家主页</p>
          <h1>看不到这个主页</h1>
          <p className="muted">{error || '玩家不存在。'}</p>
          <Link to="/" className="btn btn-primary">
            回到大厅
          </Link>
        </div>
      </div>
    );
  }

  const isMe = me?.id === profile.user.id;
  const stats = profile.stats;
  const groups = groupHistory(profile.matches);
  const ratingHistoryByGame = new Map(
    profile.ratingHistory.map((entry) => [entry.gameId, entry.points]),
  );
  const hasMoreHistory = profile.matches.length < stats.total;

  async function loadMoreHistory() {
    if (moreLoading || !profile || !hasMoreHistory) return;
    const profileId = profile.user.id;
    const before = profile.matches.length;
    setMoreLoading(true);
    setMoreError('');
    try {
      const next = await api.profile(profileId, { offset: before, limit: 50 });
      setProfile((prev) => {
        if (!prev || prev.user.id !== profileId) return prev;
        const seen = new Set(prev.matches.map((match) => match.matchId));
        const appended = next.matches.filter((match) => !seen.has(match.matchId));
        return { ...prev, matches: [...prev.matches, ...appended] };
      });
    } catch (err) {
      setMoreError(errorMessage(err));
    } finally {
      setMoreLoading(false);
    }
  }

  async function actFriend(action: 'request' | 'accept' | 'decline' | 'remove') {
    if (!me || friendBusy) return;
    if (action === 'remove' && !window.confirm(`解除与 ${profile!.user.name} 的好友关系？`)) return;
    setFriendBusy(true);
    setFriendError('');
    try {
      if (action === 'request') {
        const res = await api.requestFriend(profile!.user.id);
        setRelation(res.relation);
      } else if (action === 'accept') {
        const res = await api.acceptFriend(profile!.user.id);
        setRelation(res.relation);
      } else if (action === 'decline') {
        await api.declineFriend(profile!.user.id);
        setRelation('none');
      } else {
        await api.removeFriend(profile!.user.id);
        setRelation('none');
      }
    } catch (err) {
      setFriendError(errorMessage(err));
    } finally {
      setFriendBusy(false);
    }
  }

  return (
    <div className="page profile-page">
      <Link to="/" className="back-link">
        ← 回到大厅
      </Link>

      <section className="panel profile-hero">
        <span
          className="avatar profile-avatar"
          style={{ background: `hsl(${hueOf(profile.user.id)} 55% 42%)` }}
          aria-hidden
        >
          {profile.user.name.slice(0, 1)}
        </span>
        <div className="profile-identity">
          <p className="eyebrow">玩家主页</p>
          <h1 className="profile-name">
            {profile.user.name}
            {isMe && <span className="you-tag">你</span>}
          </h1>
          <p className="profile-meta">
            {profile.user.username ? `@${profile.user.username}` : '游客玩家'}
            <span className="footer-dot" aria-hidden>
              ·
            </span>
            加入于 {timeAgo(profile.user.createdAt)}
            {profile.online && (
              <>
                <span className="footer-dot" aria-hidden>
                  ·
                </span>
                <span className="online-tag">
                  <span className="online-dot" aria-hidden />
                  在线
                </span>
              </>
            )}
          </p>
          <p className={`profile-bio${profile.user.bio ? '' : ' is-empty'}`}>
            {profile.user.bio ??
              (isMe ? '还没有自我介绍，写一句让牌友认识你。' : '这位玩家还没有写自我介绍。')}
          </p>
          {isMe && (
            <div className="profile-identity-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm profile-rename"
                onClick={openRename}
              >
                修改昵称
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm profile-rename"
                onClick={openBio}
              >
                编辑简介
              </button>
              <Link to="/friends" className="btn btn-ghost btn-sm profile-rename">
                我的好友
              </Link>
            </div>
          )}
          {!isMe && me && (
            <div className="profile-identity-actions friend-actions">
              {relation === 'friends' && (
                <span className="friend-badge">
                  <span className="online-dot" aria-hidden />
                  好友
                </span>
              )}
              {relation === 'none' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void actFriend('request')}
                  disabled={friendBusy}
                >
                  {friendBusy ? '发送中…' : '加为好友'}
                </button>
              )}
              {relation === 'outgoing' && (
                <span className="friend-hint">好友申请已发出，等对方回应</span>
              )}
              {relation === 'incoming' && (
                <>
                  <span className="friend-hint">对方想加你为好友</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void actFriend('accept')}
                    disabled={friendBusy}
                  >
                    接受
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm profile-rename"
                    onClick={() => void actFriend('decline')}
                    disabled={friendBusy}
                  >
                    拒绝
                  </button>
                </>
              )}
              {relation === 'friends' && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm profile-rename"
                  onClick={() => void actFriend('remove')}
                  disabled={friendBusy}
                >
                  解除好友
                </button>
              )}
              {friendError && <span className="friend-error">{friendError}</span>}
            </div>
          )}
        </div>

        <div className="profile-stats" aria-label="对局统计">
          <div className="profile-stat">
            <strong>{stats.total}</strong>
            <span>对局</span>
          </div>
          <div className="profile-stat stat-win">
            <strong>{stats.wins}</strong>
            <span>胜</span>
          </div>
          <div className="profile-stat stat-loss">
            <strong>{stats.losses}</strong>
            <span>负</span>
          </div>
          <div className="profile-stat stat-draw">
            <strong>{stats.draws}</strong>
            <span>和</span>
          </div>
          {stats.aborted > 0 && (
            <div className="profile-stat stat-aborted">
              <strong>{stats.aborted}</strong>
              <span>中止</span>
            </div>
          )}
          {stats.solo > 0 && (
            <div className="profile-stat stat-solo">
              <strong>{stats.solo}</strong>
              <span>单人</span>
            </div>
          )}
        </div>
      </section>

      <section className="panel profile-elo">
        <div className="panel-head">
          <h2>Elo 积分</h2>
          <span className="muted small">
            每个游戏独立计分 · 初始 1500 · K=40 · 按名次两两结算 · 组队局不计分
          </span>
        </div>
        <ul className="elo-list">
          {profile.ratings.map((rating) => (
            <li key={rating.gameId}>
              <span className="elo-name">
                <span className="elo-game">{rating.gameName}</span>
                <EloSparkline points={ratingHistoryByGame.get(rating.gameId) ?? []} />
              </span>
              <strong className={`elo-rating${rating.rating >= 1500 ? ' is-up' : ' is-down'}`}>
                {rating.rating}
              </strong>
              <span className="elo-record muted small">
                {rating.games > 0
                  ? `${rating.games} 局 · ${rating.wins} 胜 ${rating.losses} 负 ${rating.draws} 和`
                  : '还没结算过对局（组队局不计分）'}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel profile-history">
        <div className="panel-head">
          <h2>历史对局</h2>
          <span className="muted small">
            {stats.total} 局
            {hasMoreHistory ? `（已显示 ${profile.matches.length}）` : ''} · {groups.length} 个游戏
            {stats.active > 0 ? ` · ${stats.active} 局进行中` : ''}
          </span>
        </div>

        {profile.matches.length === 0 ? (
          <div className="profile-empty">
            <p>还没有历史对局。</p>
            {isMe && (
              <Link to="/" className="btn btn-primary btn-sm">
                去大厅开一局
              </Link>
            )}
          </div>
        ) : (
          <ul className="history-list history-groups">
            {groups.map((group) => (
              <li key={group.gameId} className="history-group">
                <div className="history-group-head">
                  <h3>{group.gameName}</h3>
                  <span className="muted small">
                    {group.matches.length} 局 · {group.wins} 胜 {group.losses} 负 {group.draws} 和
                    {group.aborted.length > 0
                      ? ` · ${group.aborted.length} 局非正常结束`
                      : ''}
                  </span>
                </div>

                {group.ongoing.length > 0 && (
                  <>
                    {group.ongoing.length < group.matches.length && (
                      <p className="history-subhead">未结束（等待 / 进行中）</p>
                    )}
                    <ul className="history-list history-rows">
                      {group.ongoing.map((match) => (
                        <HistoryRow key={match.matchId} match={match} />
                      ))}
                    </ul>
                  </>
                )}

                {group.normal.length > 0 && (
                  <>
                    {group.aborted.length > 0 && <p className="history-subhead">正常结束</p>}
                    <ul className="history-list history-rows">
                      {group.normal.map((match) => (
                        <HistoryRow key={match.matchId} match={match} />
                      ))}
                    </ul>
                  </>
                )}

                {group.aborted.length > 0 && (
                  <>
                    <p className="history-subhead">非正常结束（中止 / 解散）</p>
                    <ul className="history-list history-rows">
                      {group.aborted.map((match) => (
                        <HistoryRow key={match.matchId} match={match} />
                      ))}
                    </ul>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        {profile.matches.length > 0 && (
          <>
            {hasMoreHistory && (
              <div className="profile-history-more">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void loadMoreHistory()}
                  disabled={moreLoading}
                >
                  {moreLoading
                    ? '读取中…'
                    : `显示更多（还有 ${stats.total - profile.matches.length} 局）`}
                </button>
                {moreError && <span className="form-error small">{moreError}</span>}
              </div>
            )}
            <p className="muted small profile-history-foot">
              只展示公开对局，以及你作为参与者能看到的私密对局。已显示 {profile.matches.length} /{' '}
              {stats.total} 局。
            </p>
          </>
        )}
      </section>

      {renameOpen && (
        <div className="dialog-backdrop" onClick={() => setRenameOpen(false)}>
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label="修改昵称"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="dialog-title">修改昵称</h2>
            <p className="dialog-hint">其他玩家在房间里看到的名字，最多 16 个字符。</p>
            <form onSubmit={submitRename}>
              <input
                className="input"
                value={nameValue}
                maxLength={32}
                autoFocus
                onChange={(e) => setNameValue(e.target.value)}
                aria-label="昵称"
              />
              {nameError && <p className="form-error">{nameError}</p>}
              <div className="dialog-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setRenameOpen(false)}>
                  取消
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingName}>
                  {savingName ? '保存中…' : '保存'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {bioOpen && (
        <div className="dialog-backdrop" onClick={() => setBioOpen(false)}>
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label="编辑自我介绍"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="dialog-title">自我介绍</h2>
            <p className="dialog-hint">最多 100 字，展示在你的主页上。</p>
            <form onSubmit={submitBio}>
              <textarea
                className="input bio-input"
                value={bioValue}
                maxLength={100}
                rows={3}
                autoFocus
                placeholder="喜欢什么游戏、什么时候常在线……"
                onChange={(e) => setBioValue(e.target.value)}
                aria-label="自我介绍"
              />
              <p className="bio-count muted small">{Array.from(bioValue).length}/100</p>
              {bioError && <p className="form-error">{bioError}</p>}
              <div className="dialog-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setBioOpen(false)}>
                  取消
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingBio}>
                  {savingBio ? '保存中…' : '保存'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
