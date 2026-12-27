import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { FriendNotice, MatchInvite } from '@bgx/protocol';
import { connectSocket } from '../lib/socket';
import { useMe } from '../hooks/useMe';

/**
 * B45：全站只保留一条「在线 / 收好友邀请」用的 socket。
 * 以前只有大厅与对局页连 socket，导致在好友页、个人页的人被显示成离线。
 * B46：同一条 socket 再收好友动态（申请/通过/拒绝/解除），右下角提醒，
 * 并广播 `bgx:friends` 让开着的好友页立刻重新拉列表。
 */
export function NoticeWatcher() {
  const { me } = useMe();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<MatchInvite | null>(null);
  const [friendNotice, setFriendNotice] = useState<FriendNotice | null>(null);

  useEffect(() => {
    if (!me) return;
    const socket = connectSocket();
    const onInvite = (payload: { t?: string; invite?: MatchInvite }) => {
      if (payload.invite) setInvite(payload.invite);
    };
    const onFriend = (payload: { t?: string; notice?: FriendNotice }) => {
      if (!payload.notice) return;
      setFriendNotice(payload.notice);
      window.dispatchEvent(new Event('bgx:friends'));
    };
    socket.on('invite', onInvite);
    socket.on('friend', onFriend);
    socket.connect();
    return () => {
      socket.off('invite', onInvite);
      socket.off('friend', onFriend);
      socket.disconnect();
    };
  }, [me?.id]);

  if (!invite && !friendNotice) return null;

  return (
    <div className="notice-stack">
      {invite && (
        <div className="notice-card" role="status" aria-live="polite">
          <div className="notice-card-text">
            <strong>{invite.fromName}</strong> 邀请你加入《{invite.gameName}》
          </div>
          <div className="notice-card-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                const matchId = invite.matchId;
                setInvite(null);
                navigate(`/m/${matchId}`);
              }}
            >
              去看看
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="忽略邀请"
              onClick={() => setInvite(null)}
            >
              忽略
            </button>
          </div>
        </div>
      )}
      {friendNotice && (
        <div className="notice-card" role="status" aria-live="polite">
          <div className="notice-card-text">
            <strong>{friendNotice.fromName}</strong> {friendNoticeText(friendNotice)}
          </div>
          <div className="notice-card-actions">
            {(friendNotice.kind === 'request' || friendNotice.kind === 'accepted') && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setFriendNotice(null);
                  navigate('/friends');
                }}
              >
                去好友页
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="忽略好友提醒"
              onClick={() => setFriendNotice(null)}
            >
              {friendNotice.kind === 'request' ? '忽略' : '知道了'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function friendNoticeText(notice: FriendNotice): string {
  switch (notice.kind) {
    case 'request':
      return '想加你为好友';
    case 'accepted':
      return '通过了你的好友申请';
    case 'declined':
      return '拒绝了你的好友申请';
    case 'removed':
      return '解除了和你的好友关系';
  }
}
