import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import { addUserSocket, removeUserSocket, resetPresence } from './presence.js';
import {
  createMatch,
  joinMatch,
  setExpectedPlayers,
  setReady,
  startMatch,
} from './matches.js';
import { acceptFriendRequest, sendFriendRequest } from './friends.js';
import { registerGame } from './games/registry.js';
import { plugin } from './games/yatzy/index.js';
import { resetInvites, inviteBus, inviteToMatch } from './invites.js';
import { AppError } from './errors.js';

registerGame(plugin);

function befriend(a: { id: string }, b: { id: string }): void {
  sendFriendRequest(a.id, b.id);
  acceptFriendRequest(b.id, a.id);
}

function expectCode(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe(code);
    return;
  }
  throw new Error(`expected error code ${code}`);
}

describe('好友邀请进房（B45）', () => {
  beforeEach(() => {
    resetPresence();
    resetInvites();
  });

  it('等待房中房主邀请在线好友，推一条邀请', () => {
    const host = createUser('房主');
    const friend = createUser('好友');
    befriend(host, friend);
    const match = createMatch('yatzy', host, 'public', {});
    addUserSocket(friend.id);
    const events: Array<{ toUserId: string; invite: { matchId: string; fromName: string } }> = [];
    const listener = (payload: (typeof events)[number]) => events.push(payload);
    inviteBus.on('invite', listener);

    const invite = inviteToMatch(match.id, host, friend.id, 1000);

    inviteBus.off('invite', listener);
    removeUserSocket(friend.id);
    expect(invite.matchId).toBe(match.id);
    expect(invite.fromName).toBe(host.name);
    expect(events).toHaveLength(1);
    expect(events[0]!.toUserId).toBe(friend.id);
  });

  it('只能邀请好友', () => {
    const host = createUser('房主');
    const stranger = createUser('路人');
    const match = createMatch('yatzy', host, 'public', {});
    expectCode(() => inviteToMatch(match.id, host, stranger.id), 'not_friends');
  });

  it('对方不在线时直接拒绝', () => {
    const host = createUser('房主');
    const friend = createUser('好友');
    befriend(host, friend);
    const match = createMatch('yatzy', host, 'public', {});
    expectCode(() => inviteToMatch(match.id, host, friend.id), 'friend_offline');
  });

  it('不在房间里的人不能发出邀请', () => {
    const host = createUser('房主');
    const outsider = createUser('旁观');
    const friend = createUser('好友');
    befriend(outsider, friend);
    addUserSocket(friend.id);
    const match = createMatch('yatzy', host, 'public', {});
    expectCode(() => inviteToMatch(match.id, outsider, friend.id), 'not_in_match');
    removeUserSocket(friend.id);
  });

  it('已经入座或已经开局都不能再邀请', () => {
    const host = createUser('房主');
    const seated = createUser('已入座');
    const friend = createUser('好友');
    befriend(host, seated);
    befriend(host, friend);
    addUserSocket(friend.id);

    const waiting = createMatch('yatzy', host, 'public', {});
    setExpectedPlayers(waiting.id, host, 2);
    joinMatch(waiting.id, seated);
    expectCode(() => inviteToMatch(waiting.id, host, seated.id), 'already_in_match');

    setReady(waiting.id, seated, true);
    startMatch(waiting.id, host);
    expectCode(() => inviteToMatch(waiting.id, host, friend.id), 'match_started');
    removeUserSocket(friend.id);
  });

  it('同一邀请 5 秒内只推一次', () => {
    const host = createUser('房主');
    const friend = createUser('好友');
    befriend(host, friend);
    const match = createMatch('yatzy', host, 'public', {});
    addUserSocket(friend.id);
    let count = 0;
    const listener = () => {
      count += 1;
    };
    inviteBus.on('invite', listener);

    inviteToMatch(match.id, host, friend.id, 1000);
    inviteToMatch(match.id, host, friend.id, 3000);
    expect(count).toBe(1);
    inviteToMatch(match.id, host, friend.id, 7000);
    expect(count).toBe(2);

    inviteBus.off('invite', listener);
    removeUserSocket(friend.id);
  });
});
