import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  cookieFingerprint,
  parseCookieValues,
  setSessionCookie,
  startGuestSession,
  userFromCookieHeader,
  userFromRequest,
  SESSION_COOKIE,
} from './auth.js';
import { listGames } from './games/registry.js';
import * as matches from './matches.js';
import { AppError } from './errors.js';
import {
  addFeedback,
  BIO_MAX,
  countFeedback,
  deleteSession,
  findAccountByUsername,
  normalizeUsername,
  renameUser,
  sanitizeName,
  setUserBio,
  upgradeToAccount,
  usernameTaken,
  createSession,
} from './db.js';
import { hashPassword, verifyPassword } from './password.js';
import { config } from './config.js';
import { getPlayerProfile } from './profiles.js';
import { listLeaderboards } from './leaderboards.js';
import {
  acceptFriendRequest,
  declineFriendRequest,
  listFriends,
  removeFriend,
  sendFriendRequest,
} from './friends.js';
import { attachInbox, buildProgress, readRecentFeedback } from './progress.js';
import * as invites from './invites.js';
import { createTournamentMatch } from './tournaments/service.js';
import { registerTournamentRoutes } from './tournaments/http.js';

const createMatchBody = z.object({
  gameId: z.string().min(1).max(32),
  visibility: z.enum(['public', 'private']).default('public'),
  options: z.record(z.union([z.string(), z.array(z.string())])).optional(),
  /** 比赛代码：大厅建房归属比赛，见 docs/bgx-tournaments.md。 */
  tournamentCode: z.string().min(1).max(32).optional(),
  /** 从比赛页进入并指定场次时带上。 */
  tournamentFixtureId: z.string().min(1).max(64).optional(),
});

const friendTargetBody = z.object({
  userId: z.string().min(1).max(64),
});

const feedbackBody = z.object({
  gameId: z.string().max(32).optional(),
  category: z.enum(['bug', 'confusing', 'idea', 'other']).default('other'),
  message: z.string().min(1).max(2000),
  contact: z.string().max(120).optional(),
  matchId: z.string().max(64).optional(),
});

/** 反馈限流：按 IP，每分钟最多 5 条 */
const feedbackAttempts = new Map<string, { count: number; resetAt: number }>();

const optionValueSchema = z.union([z.string(), z.array(z.string())]);
const updateOptionsBody = z.object({
  options: z.record(optionValueSchema),
});

const expectedPlayersBody = z.object({
  // 具体上下界按游戏 meta 在 matches.setExpectedPlayers 里校验。
  count: z.number().int().min(1).max(16),
});

// 「暂离」开关（反馈 #87）：true 标暂离，false 手动回来；任意操作/聊天也会自动清除。
const awayBody = z.object({ away: z.boolean() });
// 等待页「准备」（反馈 #135）与房主踢人。
const readyBody = z.object({ ready: z.boolean() });
const kickBody = z.object({ userId: z.string().min(1).max(64) });

const nameBody = z.object({ name: z.string().min(1).max(32) });

// 自我介绍：100 字上限按码点算（中文/emoji 都算 1），这里只挡住明显超长的请求体。
const bioBody = z.object({ bio: z.string().max(1000).nullable() });

const seatOrderBody = z.object({
  order: z.array(z.string().min(1).max(64)).min(1).max(16),
});

const teamsBody = z.object({
  teams: z
    .array(
      z.object({
        name: z.string().max(40).optional(),
        seats: z.array(z.number().int().min(0).max(15)).min(1).max(8),
      }),
    )
    .max(8)
    .nullable(),
});

const authBody = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(256),
  name: z.string().max(64).optional(),
});

/** 登录失败限流：按 IP，5 分钟最多 10 次 */
const LOGIN_WINDOW_MS = 5 * 60_000;
const LOGIN_MAX_ATTEMPTS = 10;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function allowLoginAttempt(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return true;
  }
  if (entry.count >= LOGIN_MAX_ATTEMPTS) return false;
  entry.count += 1;
  return true;
}

/** 账号不存在时也跑一次 scrypt，避免用响应时间探测用户名 */
const DUMMY_HASH = hashPassword('not-a-real-password-42');

export async function registerHttp(app: FastifyInstance): Promise<void> {
  // 允许 Content-Type: application/json 但 body 为空（加入/重开等无参数 POST）
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    const raw = typeof body === 'string' ? body.trim() : '';
    if (!raw) return done(null, {});
    try {
      done(null, JSON.parse(raw));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  app.get('/healthz', async () => ({ ok: true }));

  app.get('/api/me', async (request, reply) => {
    const user = userFromRequest(request, reply);
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    reply.header('Pragma', 'no-cache');
    return { user };
  });

  const debugSession = async (request: FastifyRequest) => {
    const cookies = parseCookieValues(request.headers.cookie, SESSION_COOKIE);
    const user = userFromCookieHeader(request.headers.cookie);
    return {
      user: user ? { id: user.id.slice(0, 6) } : null,
      cookieCount: cookies.length,
      cookieFingerprints: cookies.map(cookieFingerprint),
      headerFingerprint: cookieFingerprint(request.headers.cookie),
    };
  };
  app.get('/api/debug/session', debugSession);
  app.post('/api/debug/session', debugSession);

  app.post('/api/me/name', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const body = nameBody.parse(request.body ?? {});
    const clean = sanitizeName(body.name);
    if (!clean) throw new AppError('invalid_name', '名字不能为空，最多 16 个字符', 400);
    return { user: renameUser(user.id, clean) };
  });

  app.post('/api/me/bio', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const body = bioBody.parse(request.body ?? {});
    if (body.bio !== null && Array.from(body.bio.trim()).length > BIO_MAX) {
      throw new AppError('invalid_bio', `自我介绍最多 ${BIO_MAX} 个字`, 400);
    }
    const saved = setUserBio(user.id, body.bio);
    return { user: saved };
  });


  /* ------------------------------ 账号 ------------------------------ */

  app.post('/api/auth/register', async (request, reply) => {
    const current = userFromRequest(request, reply);
    const body = authBody.parse(request.body ?? {});
    const username = normalizeUsername(body.username);
    if (!username) {
      throw new AppError('invalid_username', '用户名需以字母开头，3-24 位字母、数字或下划线', 400);
    }
    if (body.password.length < 8) {
      throw new AppError('invalid_password', '密码至少 8 位', 400);
    }
    if (current.username) {
      throw new AppError('already_registered', '当前身份已经是注册账号，请先退出再注册', 409);
    }
    if (usernameTaken(username)) {
      throw new AppError('username_taken', '这个用户名已经被占用了', 409);
    }
    const user = upgradeToAccount(
      current.id,
      username,
      hashPassword(body.password),
      body.name,
    );
    return { user };
  });

  app.post('/api/auth/login', async (request, reply) => {
    const body = authBody.parse(request.body ?? {});
    if (!allowLoginAttempt(request.ip)) {
      throw new AppError('too_many_attempts', '尝试次数过多，请 5 分钟后再试', 429);
    }
    const username = normalizeUsername(body.username);
    const account = username ? findAccountByUsername(username) : null;
    const ok = verifyPassword(body.password, account?.password_hash ?? DUMMY_HASH) && Boolean(account);
    if (!account || !ok) {
      throw new AppError('invalid_credentials', '用户名或密码不正确', 401);
    }
    // 登录后换发新 session，避免会话固定攻击
    const oldSid = request.cookies[SESSION_COOKIE];
    if (oldSid) deleteSession(oldSid);
    const sid = createSession(account.id, config.sessionTtlMs);
    setSessionCookie(reply, sid);
    return {
      user: { id: account.id, name: account.name, username: account.username, bio: account.bio },
    };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const sid = request.cookies[SESSION_COOKIE];
    if (sid) deleteSession(sid);
    return { user: startGuestSession(reply) };
  });

  function queryNumber(value: string | undefined): number | undefined {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

app.get('/api/games', async () => ({ games: listGames() }));

  // 大厅公开榜单：只返回 Elo 汇总，默认每个游戏前 5 名。
  app.get('/api/leaderboards', async (request) => {
    const { limit } = request.query as { limit?: string };
    const parsed = typeof limit === 'string' && limit.trim() !== '' ? Number(limit) : undefined;
    return { boards: listLeaderboards(parsed) };
  });

  // 公开开发进度页的数据源：实时解析两份 bug 台账 + feedback 表里的「新收到」。
  // 这里声明 60 秒缓存，但线上 Apache 的 /bgx/api 统一改写成 no-store，所以实际是每次刷新都取最新。
  app.get('/api/progress', async (_request, reply) => {
    reply.header('cache-control', 'public, max-age=60');
    const payload = buildProgress();
    return attachInbox(payload, await readRecentFeedback());
  });

  app.get('/api/feedback/count', async (request) => {
    const { gameId } = request.query as { gameId?: string };
    return { count: countFeedback(typeof gameId === 'string' && gameId ? gameId.slice(0, 32) : undefined) };
  });

  app.post('/api/feedback', async (request, reply) => {
    const ip = request.ip ?? 'unknown';
    const now = Date.now();
    const entry = feedbackAttempts.get(ip);
    if (!entry || entry.resetAt <= now) feedbackAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
    else if (entry.count >= 5) throw new AppError('feedback_rate_limited', '反馈太频繁，请稍后再试', 429);
    else entry.count += 1;

    const parsed = feedbackBody.safeParse(request.body);
    if (!parsed.success) throw new AppError('invalid_feedback', '反馈内容不合法', 400);
    const message = parsed.data.message
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/\r\n/g, '\n')
      .trim();
    if (!message) throw new AppError('invalid_feedback', '反馈内容不能为空', 400);
    const user = userFromRequest(request, reply);
    const id = addFeedback({
      gameId: parsed.data.gameId ?? 'seasons',
      category: parsed.data.category,
      message: message.slice(0, 2000),
      contact: parsed.data.contact?.trim().slice(0, 120) ?? null,
      userId: user?.id ?? null,
      matchId: parsed.data.matchId?.slice(0, 64) ?? null,
    });
    return { ok: true, id };
  });


  app.get('/api/users/:id', async (request) => {
    const { id } = request.params as { id: string };
    const viewer = userFromCookieHeader(request.headers.cookie);
    const { limit, offset } = request.query as { limit?: string; offset?: string };
    return getPlayerProfile(id, viewer?.id ?? null, {
      limit: queryNumber(limit),
      offset: queryNumber(offset),
    });
  });

  /* ------------------------------ 好友 ------------------------------ */

  app.get('/api/friends', async (request, reply) => {
    const user = userFromRequest(request, reply);
    return listFriends(user.id);
  });

  app.post('/api/friends/request', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const body = friendTargetBody.parse(request.body ?? {});
    return { relation: sendFriendRequest(user.id, body.userId) };
  });

  app.post('/api/friends/accept', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const body = friendTargetBody.parse(request.body ?? {});
    return { relation: acceptFriendRequest(user.id, body.userId) };
  });

  app.post('/api/friends/decline', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const body = friendTargetBody.parse(request.body ?? {});
    declineFriendRequest(user.id, body.userId);
    return { ok: true };
  });

  app.delete('/api/friends/:userId', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { userId } = request.params as { userId: string };
    removeFriend(user.id, userId);
    return { ok: true };
  });

  app.get('/api/matches', async (request) => {
    const query = request.query as { status?: string };
    const status =
      query.status === 'active' || query.status === 'all' || query.status === 'waiting'
        ? query.status
        : 'all';
    // mine = 我坐着的 waiting/active 房间（含私密）；只认已有会话，不在这里发游客 cookie。
    const me = userFromCookieHeader(request.headers.cookie);
    return {
      matches: matches.listMatches(status),
      mine: me ? matches.listMatchesForUser(me.id) : [],
    };
  });

  app.post('/api/matches', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const body = createMatchBody.parse(request.body ?? {});
    const summary =
      body.tournamentCode || body.tournamentFixtureId
        ? createTournamentMatch({
            user,
            gameId: body.gameId,
            visibility: body.visibility,
            options: body.options,
            tournamentCode: body.tournamentCode,
            tournamentFixtureId: body.tournamentFixtureId,
          })
        : matches.createMatch(body.gameId, user, body.visibility, body.options ?? {});
    return { match: summary };
  });

  app.patch('/api/matches/:id/options', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = updateOptionsBody.parse(request.body ?? {});
    return { match: matches.updateMatchOptions(id, user, body.options) };
  });

  app.post('/api/matches/:id/expected', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = expectedPlayersBody.parse(request.body ?? {});
    return { match: matches.setExpectedPlayers(id, user, body.count) };
  });

  // 房间内「暂离」：只有坐着的玩家能设置，他人可见，任意操作自动解除。
  app.post('/api/matches/:id/away', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = awayBody.parse(request.body ?? {});
    return { match: matches.setAway(id, user, body.away) };
  });

  // 等待页「准备」（反馈 #135）：所有非房主玩家准备好后房主才能开始。
  app.post('/api/matches/:id/ready', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = readyBody.parse(request.body ?? {});
    return { match: matches.setReady(id, user, body.ready) };
  });

  // 房主在等待页移出玩家（反馈 #135）。
  app.post('/api/matches/:id/kick', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = kickBody.parse(request.body ?? {});
    return { match: matches.kickSeat(id, user, body.userId) };
  });

  // 房主调整座位顺序：body.order 是 userId 的新排列，必须与当前座位一一对应。
  app.put('/api/matches/:id/seats', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = seatOrderBody.parse(request.body ?? {});
    return { match: matches.reorderSeats(id, user, body.order) };
  });

  // 分队（组队玩法的框架接口）：teams=null 表示清除。
  app.put('/api/matches/:id/teams', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = teamsBody.parse(request.body ?? {});
    return { match: matches.setTeams(id, user, body.teams) };
  });

  app.get('/api/matches/:id', async (request) => {
    const { id } = request.params as { id: string };
    const summary = matches.getSummary(id);
    if (!summary) throw new AppError('match_not_found', '房间不存在', 404);
    return { match: summary };
  });

  app.get('/api/matches/:id/replay', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const query = z.object({
      step: z.coerce.number().int().min(0).max(1_000_000).default(0),
      seat: z.coerce.number().int().min(0).max(3).default(0),
    }).parse(request.query);
    reply.header('Cache-Control', 'private, no-store');
    return matches.buildReplay(id, user.id, query.step, query.seat);
  });

  app.post('/api/matches/:id/join', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    return { match: matches.joinMatch(id, user) };
  });

  app.post('/api/matches/:id/leave', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    return { ok: true, ...matches.leaveMatch(id, user) };
  });

  app.post('/api/matches/:id/start', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    return { match: matches.startMatch(id, user) };
  });

  app.post('/api/matches/:id/abort', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    return { match: matches.abortMatch(id, user) };
  });

  app.post('/api/matches/:id/rematch', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    return { matchId: matches.rematch(id, user) };
  });

  // 好友邀请进房（B45）：推一条实时邀请给在线好友，不落库。
  app.post('/api/matches/:id/invite', async (request, reply) => {
    const user = userFromRequest(request, reply);
    const { id } = request.params as { id: string };
    const body = friendTargetBody.parse(request.body ?? {});
    invites.inviteToMatch(id, user, body.userId);
    return { ok: true };
  });

  app.get('/api/matches/:id/chat', async (request) => {
    const { id } = request.params as { id: string };
    if (!matches.getMatchRow(id)) throw new AppError('match_not_found', '房间不存在', 404);
    return { messages: matches.listChat(id) };
  });

  await registerTournamentRoutes(app);
}
