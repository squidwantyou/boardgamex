import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import {
  acceptFriendRequest,
  declineFriendRequest,
  listFriends,
  relationOf,
  removeFriend,
  sendFriendRequest,
} from './friends.js';
import { addUserSocket, resetPresence } from './presence.js';
import { getPlayerProfile } from './profiles.js';

describe('好友（反馈 #148）', () => {
  beforeEach(() => resetPresence());

  it('申请后进入 outgoing/incoming，接受后双向成为好友', () => {
    const a = createUser('甲');
    const b = createUser('乙');

    expect(sendFriendRequest(a.id, b.id)).toBe('outgoing');
    expect(relationOf(a.id, b.id)).toBe('outgoing');
    expect(relationOf(b.id, a.id)).toBe('incoming');
    expect(listFriends(a.id).outgoing.map((row) => row.id)).toEqual([b.id]);
    expect(listFriends(b.id).incoming.map((row) => row.id)).toEqual([a.id]);

    expect(acceptFriendRequest(b.id, a.id)).toBe('friends');
    expect(relationOf(a.id, b.id)).toBe('friends');
    expect(relationOf(b.id, a.id)).toBe('friends');
    expect(listFriends(a.id).friends.map((row) => row.id)).toEqual([b.id]);
    expect(listFriends(b.id).friends.map((row) => row.id)).toEqual([a.id]);
    expect(listFriends(a.id).friends[0]!.since).toBeGreaterThan(0);
    expect(listFriends(b.id).incoming).toEqual([]);
  });

  it('对方已经申请我时，再点申请直接成为好友', () => {
    const a = createUser('甲');
    const b = createUser('乙');

    sendFriendRequest(a.id, b.id);
    expect(sendFriendRequest(b.id, a.id)).toBe('friends');
    expect(relationOf(a.id, b.id)).toBe('friends');
    expect(listFriends(a.id).incoming).toEqual([]);
    expect(listFriends(b.id).outgoing).toEqual([]);
  });

  it('重复申请幂等，不会产生第二条', () => {
    const a = createUser('甲');
    const b = createUser('乙');
    sendFriendRequest(a.id, b.id);
    expect(sendFriendRequest(a.id, b.id)).toBe('outgoing');
    expect(listFriends(b.id).incoming).toHaveLength(1);
  });

  it('拒绝后关系回到 none，解除好友会删掉双向边', () => {
    const a = createUser('甲');
    const b = createUser('乙');

    sendFriendRequest(a.id, b.id);
    declineFriendRequest(b.id, a.id);
    expect(relationOf(a.id, b.id)).toBe('none');

    sendFriendRequest(a.id, b.id);
    acceptFriendRequest(b.id, a.id);
    removeFriend(a.id, b.id);
    expect(relationOf(a.id, b.id)).toBe('none');
    expect(relationOf(b.id, a.id)).toBe('none');
    expect(listFriends(a.id).friends).toEqual([]);
  });

  it('不能加自己，目标不存在时报 404', () => {
    const a = createUser('甲');
    expect(() => sendFriendRequest(a.id, a.id)).toThrowError(/不能加自己/);
    expect(() => sendFriendRequest(a.id, 'nobody')).toThrowError(/玩家不存在/);
    expect(() => acceptFriendRequest(a.id, 'nobody')).toThrowError(/没有收到/);
  });

  it('在线状态只对本人和好友可见', () => {
    const a = createUser('甲');
    const b = createUser('乙');
    addUserSocket(b.id);

    expect(getPlayerProfile(b.id, a.id).online).toBe(false);
    expect(getPlayerProfile(b.id, null).online).toBe(false);
    expect(getPlayerProfile(b.id, b.id).online).toBe(true);

    sendFriendRequest(a.id, b.id);
    acceptFriendRequest(b.id, a.id);
    expect(getPlayerProfile(b.id, a.id).online).toBe(true);
    expect(getPlayerProfile(b.id, a.id).relation).toBe('friends');
  });

  it('好友列表按在线优先排序，并带注册标记', () => {
    const a = createUser('甲');
    const offline = createUser('离线');
    const online = createUser('在线');
    sendFriendRequest(a.id, offline.id);
    acceptFriendRequest(offline.id, a.id);
    sendFriendRequest(a.id, online.id);
    acceptFriendRequest(online.id, a.id);
    addUserSocket(online.id);

    const rows = listFriends(a.id).friends;
    expect(rows.map((row) => row.id)).toEqual([online.id, offline.id]);
    expect(rows.every((row) => row.registered === false)).toBe(true);
  });
});
