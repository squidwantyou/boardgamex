import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import type { FriendNotice } from '@bgx/protocol';
import { createUser } from './db.js';
import {
  acceptFriendRequest,
  declineFriendRequest,
  friendBus,
  removeFriend,
  sendFriendRequest,
} from './friends.js';

type FriendEvent = { toUserId: string; notice: FriendNotice };

describe('好友动态通知（B46）', () => {
  const events: FriendEvent[] = [];
  const listener = (payload: FriendEvent) => events.push(payload);

  beforeEach(() => {
    events.length = 0;
    friendBus.on('friend', listener);
  });

  afterEach(() => {
    friendBus.off('friend', listener);
  });

  it('新申请只提醒接收方，重复申请不再提醒', () => {
    const a = createUser('甲');
    const b = createUser('乙');

    expect(sendFriendRequest(a.id, b.id)).toBe('outgoing');
    expect(events).toHaveLength(1);
    expect(events[0]!.toUserId).toBe(b.id);
    expect(events[0]!.notice).toMatchObject({ kind: 'request', fromId: a.id, fromName: '甲' });
    expect(events[0]!.notice.createdAt).toBeGreaterThan(0);

    expect(sendFriendRequest(a.id, b.id)).toBe('outgoing');
    expect(events).toHaveLength(1);
  });

  it('接受与拒绝都只提醒申请人', () => {
    const a = createUser('甲');
    const b = createUser('乙');

    sendFriendRequest(a.id, b.id);
    events.length = 0;
    expect(acceptFriendRequest(b.id, a.id)).toBe('friends');
    expect(events).toEqual([
      {
        toUserId: a.id,
        notice: expect.objectContaining({ kind: 'accepted', fromId: b.id, fromName: '乙' }),
      },
    ]);

    const c = createUser('丙');
    sendFriendRequest(a.id, c.id);
    events.length = 0;
    declineFriendRequest(c.id, a.id);
    expect(events).toEqual([
      {
        toUserId: a.id,
        notice: expect.objectContaining({ kind: 'declined', fromId: c.id, fromName: '丙' }),
      },
    ]);

    // 没有这条申请时静默成功，不产生通知。
    declineFriendRequest(c.id, a.id);
    expect(events).toHaveLength(1);
  });

  it('双向申请自动成为好友时提醒先申请人', () => {
    const a = createUser('甲');
    const b = createUser('乙');

    sendFriendRequest(a.id, b.id);
    events.length = 0;
    expect(sendFriendRequest(b.id, a.id)).toBe('friends');
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      toUserId: a.id,
      notice: expect.objectContaining({ kind: 'accepted', fromId: b.id, fromName: '乙' }),
    });
  });

  it('解除好友通知被解除的一方；取消未处理的申请不通知', () => {
    const a = createUser('甲');
    const b = createUser('乙');

    sendFriendRequest(a.id, b.id);
    acceptFriendRequest(b.id, a.id);
    events.length = 0;
    removeFriend(a.id, b.id);
    expect(events).toEqual([
      {
        toUserId: b.id,
        notice: expect.objectContaining({ kind: 'removed', fromId: a.id, fromName: '甲' }),
      },
    ]);

    const c = createUser('丙');
    sendFriendRequest(c.id, a.id);
    events.length = 0;
    removeFriend(c.id, a.id); // 未成为好友，只是取消待处理申请
    expect(events).toHaveLength(0);
  });
});
