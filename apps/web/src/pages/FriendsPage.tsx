import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { FriendLists } from '@bgx/protocol';
import { api, errorMessage } from '../lib/api';
import { useMe } from '../hooks/useMe';
import { usePageMeta } from '../hooks/usePageMeta';
import { hueOf, timeAgo } from '../lib/format';

const EMPTY: FriendLists = { friends: [], incoming: [], outgoing: [] };

export function FriendsPage() {
  usePageMeta('好友 · BGX', '查看你的好友、在线状态与好友申请。');
  const { me } = useMe();
  const [data, setData] = useState<FriendLists>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      setData(await api.friends());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!me) {
      setLoading(false);
      return;
    }
    void load();
    // B46：全站 socket 收到好友动态会广播 bgx:friends，这里立刻刷新；
    // 20 秒轮询留作兜底（错过通知或网络抖动时仍能收敛）。
    const onFriendsChanged = () => void load(true);
    window.addEventListener('bgx:friends', onFriendsChanged);
    const timer = window.setInterval(() => void load(true), 20_000);
    return () => {
      window.removeEventListener('bgx:friends', onFriendsChanged);
      window.clearInterval(timer);
    };
  }, [me, load]);

  async function act(userId: string, action: 'accept' | 'decline' | 'remove') {
    if (busyId) return;
    if (action === 'remove' && !window.confirm('解除这条好友关系？')) return;
    setBusyId(userId);
    setError('');
    try {
      if (action === 'accept') await api.acceptFriend(userId);
      else if (action === 'decline') await api.declineFriend(userId);
      else await api.removeFriend(userId);
      await load(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="page friends-page">
      <Link to="/" className="back-link">
        ← 回到大厅
      </Link>

      <div className="friends-head">
        <p className="eyebrow">好友</p>
        <h1>牌友</h1>
        <p className="muted">
          互相通过申请后成为好友；好友列表会显示此刻是否在线。在线状态只对本人和好友可见。
        </p>
      </div>

      {!me && (
        <div className="panel friends-empty">
          <p>登录或刷新页面后才能查看好友。</p>
        </div>
      )}

      {error && <p className="form-error friends-error">{error}</p>}

      {me && (
        <>
          {data.incoming.length > 0 && (
            <section className="panel friends-incoming">
              <div className="panel-head">
                <h2>收到的申请</h2>
                <span className="muted">{data.incoming.length} 条</span>
              </div>
              <ul className="friend-list">
                {data.incoming.map((row) => (
                  <li key={row.id} className="friend-row">
                    <span
                      className="avatar avatar-sm"
                      style={{ background: `hsl(${hueOf(row.id)} 55% 42%)` }}
                      aria-hidden
                    >
                      {row.name.slice(0, 1)}
                    </span>
                    <div className="friend-main">
                      <Link to={`/p/${row.id}`} className="friend-name">
                        {row.name}
                      </Link>
                      <span className="friend-sub">{timeAgo(row.createdAt)}申请</span>
                    </div>
                    <div className="friend-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void act(row.id, 'accept')}
                        disabled={busyId === row.id}
                      >
                        接受
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void act(row.id, 'decline')}
                        disabled={busyId === row.id}
                      >
                        拒绝
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel friends-list">
            <div className="panel-head">
              <h2>好友</h2>
              <span className="muted">{data.friends.length} 位</span>
            </div>
            {loading ? (
              <p className="muted friends-placeholder">正在读取好友…</p>
            ) : data.friends.length === 0 ? (
              <p className="muted friends-placeholder">
                还没有好友。去玩家主页点「加为好友」吧。
              </p>
            ) : (
              <ul className="friend-list">
                {data.friends.map((row) => (
                  <li key={row.id} className="friend-row">
                    <span
                      className="avatar avatar-sm"
                      style={{ background: `hsl(${hueOf(row.id)} 55% 42%)` }}
                      aria-hidden
                    >
                      {row.name.slice(0, 1)}
                    </span>
                    <div className="friend-main">
                      <Link to={`/p/${row.id}`} className="friend-name">
                        {row.name}
                        {row.online && (
                          <span className="online-tag">
                            <span className="online-dot" aria-hidden />
                            在线
                          </span>
                        )}
                      </Link>
                      <span className="friend-sub">
                        {row.bio ?? (row.registered ? '还没有写简介' : '游客玩家')}
                        <span className="footer-dot" aria-hidden>
                          ·
                        </span>
                        {timeAgo(row.since)}成为好友
                      </span>
                    </div>
                    <div className="friend-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void act(row.id, 'remove')}
                        disabled={busyId === row.id}
                      >
                        解除
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {data.outgoing.length > 0 && (
            <section className="panel friends-outgoing">
              <div className="panel-head">
                <h2>已发出</h2>
                <span className="muted">{data.outgoing.length} 条待回应</span>
              </div>
              <ul className="friend-list">
                {data.outgoing.map((row) => (
                  <li key={row.id} className="friend-row">
                    <span
                      className="avatar avatar-sm"
                      style={{ background: `hsl(${hueOf(row.id)} 55% 42%)` }}
                      aria-hidden
                    >
                      {row.name.slice(0, 1)}
                    </span>
                    <div className="friend-main">
                      <Link to={`/p/${row.id}`} className="friend-name">
                        {row.name}
                      </Link>
                      <span className="friend-sub">{timeAgo(row.createdAt)}发出</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
