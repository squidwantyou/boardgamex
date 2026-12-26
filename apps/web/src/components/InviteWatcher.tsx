import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MatchInvite } from '@bgx/protocol';
import { connectSocket } from '../lib/socket';
import { useMe } from '../hooks/useMe';

/**
 * B45：全站只保留一条「在线 / 收好友邀请」用的 socket。
 * 以前只有大厅与对局页连 socket，导致在好友页、个人页的人被显示成离线。
 * 这里收到邀请只负责提醒，点击后再由对局页自己走「加入」流程。
 */
export function InviteWatcher() {
  const { me } = useMe();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<MatchInvite | null>(null);

  useEffect(() => {
    if (!me) return;
    const socket = connectSocket();
    const onInvite = (payload: { t?: string; invite?: MatchInvite }) => {
      if (payload.invite) setInvite(payload.invite);
    };
    socket.on('invite', onInvite);
    socket.connect();
    return () => {
      socket.off('invite', onInvite);
      socket.disconnect();
    };
  }, [me?.id]);

  if (!invite) return null;

  return (
    <div className="invite-notice" role="status" aria-live="polite">
      <div className="invite-notice-text">
        <strong>{invite.fromName}</strong> 邀请你加入《{invite.gameName}》
      </div>
      <div className="invite-notice-actions">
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
  );
}
