import { EventEmitter } from 'node:events';
import type { MatchInvite } from '@bgx/protocol';
import { relationOf } from './friends.js';
import { isUserOnline } from './presence.js';
import * as matches from './matches.js';
import { AppError } from './errors.js';

/**
 * 好友邀请进房（B45）。
 *
 * 只做一次性的实时提醒，不落库、不排队：对方不在线就直说，避免「已发送」却永远收不到。
 * 邀请必须由已入座该等待房的人发出，且目标必须是自己好友。
 */
export const inviteBus = new EventEmitter();

const DEDUPE_MS = 5_000;
const lastSent = new Map<string, number>();

export function inviteToMatch(
  matchId: string,
  from: { id: string; name: string },
  toUserId: string,
  now = Date.now(),
): MatchInvite {
  const row = matches.getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.status !== 'waiting') {
    throw new AppError('match_started', '对局已经开始，不能再邀请入座', 409);
  }
  if (!matches.seatOf(matchId, from.id)) {
    throw new AppError('not_in_match', '先加入这个房间再邀请好友', 409);
  }
  if (relationOf(from.id, toUserId) !== 'friends') {
    throw new AppError('not_friends', '只能邀请好友', 403);
  }
  if (matches.seatOf(matchId, toUserId)) {
    throw new AppError('already_in_match', '对方已经在这个房间里', 409);
  }
  if (!isUserOnline(toUserId)) {
    throw new AppError('friend_offline', '对方现在不在线', 409);
  }
  const summary = matches.getSummary(matchId);
  if (!summary) throw new AppError('match_not_found', '房间不存在', 404);
  const invite: MatchInvite = {
    matchId,
    gameName: summary.gameName,
    fromId: from.id,
    fromName: from.name,
    createdAt: now,
  };
  // 连点/连发不重复弹窗：同一邀请人→同一好友→同一房间 5 秒内只推一次。
  const key = `${from.id}:${toUserId}:${matchId}`;
  const previous = lastSent.get(key);
  if (previous !== undefined && now - previous < DEDUPE_MS) return invite;
  lastSent.set(key, now);
  if (lastSent.size > 2000) {
    for (const [entry, at] of lastSent) {
      if (now - at >= DEDUPE_MS) lastSent.delete(entry);
    }
  }
  inviteBus.emit('invite', { toUserId, invite });
  return invite;
}

/** 仅供测试：清空去重记录。 */
export function resetInvites(): void {
  lastSent.clear();
}
