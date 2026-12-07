import Fastify, { LogController } from 'fastify';
import { gzipSync } from 'node:zlib';
import cookie from '@fastify/cookie';
import { Server } from 'socket.io';
import { ZodError } from 'zod';
import { config } from './config.js';
import { db, deleteExpiredSessions } from './db.js';
import { registerDiscoveredGames } from './games/loader.js';
import { registerHttp } from './http.js';
import { backfillWinners, deleteStaleMatches, resumeBotMatches } from './matches.js';
import { backfillRatings } from './ratings.js';
import { attachRealtime } from './realtime.js';
import { AppError } from './errors.js';

const gameIds = await registerDiscoveredGames();

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL ?? 'info' },
  // 默认的请求日志会把每次大厅轮询写成两行（incoming/completed），
  // 3 秒一轮的 /api/matches 能在一小时内刷出上千行，真正的错误反而被淹没。
  logController: new LogController({ disableRequestLogging: true }),
  trustProxy: true,
});

// 只记“需要人看”的请求：5xx、非 404 的 4xx、以及明显变慢的请求。
// 404 只在 debug 级别保留（爬虫/扫描器会大量制造 404）。
const SLOW_REQUEST_MS = 1000;
app.addHook('onResponse', async (request, reply) => {
  const status = reply.statusCode;
  const ms = Math.round(reply.elapsedTime);
  const line = { status, ms, method: request.method, url: request.url };
  if (status >= 500) request.log.error(line, 'request failed');
  else if (status >= 400 && status !== 404) request.log.warn(line, 'request rejected');
  else if (status === 404) request.log.debug(line, 'request not found');
  else if (ms >= SLOW_REQUEST_MS) request.log.warn(line, 'slow request');
});

await app.register(cookie);

// Apache 的 /bgx/api 反代不会自动压缩；大于 1KB 的 JSON 在进程内 gzip，
// 一次 /api/progress（50KB）可降到约 7KB，且对客户端完全透明。
app.addHook('onSend', async (request, reply, payload) => {
  if (typeof payload !== 'string' || payload.length < 1024) return payload;
  if (!String(reply.getHeader('content-type') ?? '').includes('application/json')) return payload;
  const accept = request.headers['accept-encoding'];
  if (typeof accept !== 'string' || !/\bgzip\b/.test(accept)) return payload;
  reply.header('content-encoding', 'gzip');
  reply.header('vary', 'Accept-Encoding');
  return gzipSync(payload);
});

await registerHttp(app);

app.setErrorHandler((err, request, reply) => {
  if (err instanceof AppError) {
    return reply.status(err.status).send({ error: { code: err.code, message: err.message } });
  }
  if (err instanceof ZodError) {
    return reply
      .status(400)
      .send({ error: { code: 'invalid_input', message: '请求参数不正确' } });
  }
  request.log.error({ err }, 'unhandled http error');
  return reply.status(500).send({ error: { code: 'internal', message: '服务器开小差了' } });
});

const io = new Server(app.server, {
  path: '/socket.io',
  serveClient: false,
  maxHttpBufferSize: 256 * 1024,
  // 四季一局 55KB 的 view 压缩后约 7KB；14 个连接时省下的带宽远大于压缩开销。
  perMessageDeflate: { threshold: 2048 },
});
attachRealtime(io);

deleteExpiredSessions();
setInterval(deleteExpiredSessions, 6 * 60 * 60 * 1000).unref();

function cleanupStaleMatches(): void {
  const removed = deleteStaleMatches();
  if (removed > 0) app.log.info({ removed }, 'removed stale matches');
}

cleanupStaleMatches();
const backfilledWinners = backfillWinners();
if (backfilledWinners > 0) app.log.info({ backfilledWinners }, 'backfilled match winners');
// Elo 是后加的：历史对局按结束时间补算一次。已结算的局会被幂等跳过。
const settledRatings = backfillRatings();
if (settledRatings > 0) app.log.info({ settledRatings }, 'backfilled Elo ratings');
const resumedBots = resumeBotMatches();
if (resumedBots > 0) app.log.info({ resumedBots }, 'resumed bot matches');
setInterval(cleanupStaleMatches, 60 * 60 * 1000).unref();

await app.listen({ port: config.port, host: config.host });
app.log.info(
  { port: config.port, host: config.host, db: config.dbPath, base: config.basePath, games: gameIds },
  'bgx server ready',
);

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  app.log.info({ signal }, 'shutting down');
  io.close();
  await app.close();
  db.close();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
