import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { registerHttp } from './http.js';
import { resetPresence } from './presence.js';

async function guest(app: FastifyInstance): Promise<{ id: string; cookie: string }> {
  const res = await app.inject({ method: 'GET', url: '/api/me' });
  expect(res.statusCode).toBe(200);
  const setCookie = res.cookies[0]!;
  return { id: res.json().user.id, cookie: `${setCookie.name}=${setCookie.value}` };
}

describe('好友 HTTP 接口（反馈 #148）', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    resetPresence();
    app = Fastify();
    await app.register(cookie);
    await registerHttp(app);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('完整的申请 → 接受 → 解除流程', async () => {
    const a = await guest(app);
    const b = await guest(app);

    const sent = await app.inject({
      method: 'POST',
      url: '/api/friends/request',
      headers: { cookie: a.cookie },
      payload: { userId: b.id },
    });
    expect(sent.statusCode).toBe(200);
    expect(sent.json()).toEqual({ relation: 'outgoing' });

    const inbox = await app.inject({
      method: 'GET',
      url: '/api/friends',
      headers: { cookie: b.cookie },
    });
    expect(inbox.json().incoming.map((row: { id: string }) => row.id)).toEqual([a.id]);

    const accepted = await app.inject({
      method: 'POST',
      url: '/api/friends/accept',
      headers: { cookie: b.cookie },
      payload: { userId: a.id },
    });
    expect(accepted.json()).toEqual({ relation: 'friends' });

    const profile = await app.inject({
      method: 'GET',
      url: `/api/users/${b.id}`,
      headers: { cookie: a.cookie },
    });
    expect(profile.json().relation).toBe('friends');
    expect(profile.json().online).toBe(false);

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/friends/${b.id}`,
      headers: { cookie: a.cookie },
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toEqual({ ok: true });

    const after = await app.inject({
      method: 'GET',
      url: '/api/friends',
      headers: { cookie: a.cookie },
    });
    expect(after.json().friends).toEqual([]);
  });

  it('没有 cookie 的访客会自动拿到空列表，错误目标返回 404', async () => {
    const anonymous = await app.inject({ method: 'GET', url: '/api/friends' });
    // 框架对所有请求自动发游客 session，所以这里是 200 + 空列表，而不是 401。
    expect(anonymous.statusCode).toBe(200);
    expect(anonymous.json()).toEqual({ friends: [], incoming: [], outgoing: [] });

    const a = await guest(app);
    const missing = await app.inject({
      method: 'POST',
      url: '/api/friends/request',
      headers: { cookie: a.cookie },
      payload: { userId: 'nobody' },
    });
    expect(missing.statusCode).toBe(404);
  });
});
