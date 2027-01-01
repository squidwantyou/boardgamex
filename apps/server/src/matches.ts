import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { isSoloGame } from '@bgx/protocol';
import type {
  ChatMessage,
  GameEvent,
  GameOptionValues,
  MatchStatus,
  MatchSummary,
  MatchTournamentInfo,
  MatchView,
  MatchReplay,
  PlayerInfo,
  TeamInfo,
  Visibility,
} from '@bgx/protocol';
import { db, tx, type UserRow } from './db.js';
import { getGame } from './games/registry.js';
import type { AnyGamePlugin } from './games/types.js';
import { createRng } from './random.js';
import { AppError } from './errors.js';
import { hasReplayFrames, recordReplayFrame, replayFrame } from './replay.js';
import { isUserInRoom } from './presence.js';
import {
  ratingChangesForMatch,
  ratingsForGame,
  settleMatchRatings,
} from './ratings.js';

export interface MatchRow {
  id: string;
  game_id: string;
  host_id: string;
  status: MatchStatus;
  visibility: Visibility;
  options: string;
  /** 本局设定人数（#134）；旧行为 NULL，读取时按 minPlayers */
  expected_players: number | null;
  /** 分队结果 JSON（TeamInfo[]）；未分队为 NULL */
  teams: string | null;
  seed: string;
  aborted: number;
  winner_seat: number | null;
  winner_known: number;
  state: string;
  version: number;
  seq: number;
  created_at: number;
  started_at: number | null;
  ended_at: number | null;
  tournament_id: string | null;
  tournament_fixture_id: string | null;
  note: string;
}

export interface SeatRow {
  match_id: string;
  seat: number;
  user_id: string;
  name: string;
  joined_at: number;
  /** 玩家点了「暂离」（反馈 #87）；任意操作/聊天后自动清除 */
  away: boolean;
  /** 等待页点了「准备」（反馈 #135）；开局前其他玩家都要准备好 */
  ready: boolean;
}

/** 领域事件总线：socket 层订阅后按每个连接重新裁剪视图再推送 */
export const bus = new EventEmitter();

/** 未结束的对局超过一天没有任何动静，就当成废弃房间清掉。 */
export const STALE_MATCH_MS = 24 * 60 * 60 * 1000;

/**
 * 大厅只展示「还活着」的房间（反馈 #101）：没人连着、又有一段时间没有活动的
 * waiting/active 房，视为已被丢弃（关页、测试残留），不再进公开列表。
 * 活动时间取最近的建房/开局/入座/对局事件/聊天时间；在线 socket 仍然算活着。
 * 等待房单独给足找人时间（反馈 #145：房主走回大厅几分钟后房间就从列表消失了）。
 * 房间本身不删——凭链接仍可进，有人连上或再有活动就自动回到列表。
 */
export const LIST_GRACE_MS = 5 * 60 * 1000;
/** 等待房没有 socket 时，从最后一次活动起还能在大厅挂多久（反馈 #145）。 */
export const WAITING_IDLE_MS = 60 * 60 * 1000;

/** matchId → 当前连着的 socket 数；由 realtime 在 join/leave/disconnect 时维护。 */
const liveSockets = new Map<string, number>();

export function addLiveSocket(matchId: string): void {
  liveSockets.set(matchId, (liveSockets.get(matchId) ?? 0) + 1);
  lobbyChanged();
}

export function removeLiveSocket(matchId: string): void {
  const next = (liveSockets.get(matchId) ?? 0) - 1;
  if (next > 0) liveSockets.set(matchId, next);
  else liveSockets.delete(matchId);
  lobbyChanged();
}

/**
 * 大厅列表只看“房间集合/成员/状态”的变化，发一条轻量信号。
 * 对局内的每一步动作（'update'）不能转成大厅推送，否则看大厅的人会跟着每步动作刷新。
 */
function lobbyChanged(): void {
  bus.emit('lobby');
}

export function liveSocketCount(matchId: string): number {
  return liveSockets.get(matchId) ?? 0;
}

/** 只给测试用：清空在线表，避免用例间互相影响。 */
export function resetLiveSockets(): void {
  liveSockets.clear();
}

export function deleteStaleMatches(now = Date.now(), maxAgeMs = STALE_MATCH_MS): number {
  const cutoff = now - maxAgeMs;
  const result = db
    .prepare(
      `DELETE FROM matches
        WHERE status IN ('waiting', 'active')
          AND NOT EXISTS (
            SELECT 1 FROM tournaments t
             WHERE t.id = matches.tournament_id AND t.stage <> 'finished'
          )
          AND MAX(
            COALESCE((SELECT MAX(created_at) FROM match_events WHERE match_id = matches.id), 0),
            COALESCE((SELECT MAX(joined_at) FROM match_seats WHERE match_id = matches.id), 0),
            COALESCE((SELECT MAX(created_at) FROM chat_messages WHERE match_id = matches.id), 0),
            COALESCE(started_at, 0),
            created_at
          ) < ?`,
    )
    .run(cutoff);
  const changes = Number(result.changes);
  if (changes > 0) lobbyChanged();
  return changes;
}

const BOT_USER_PREFIX = 'bot:';

export function isBotUserId(userId: string): boolean {
  return userId.startsWith(BOT_USER_PREFIX);
}

const newMatchId = () => randomBytes(6).toString('base64url');
/** 只保存在服务端；客户端只拿到由它派生出的状态，永远看不到种子。 */
const newSeed = () => randomBytes(16).toString('hex');

/** 事件分级：开局/结束/中止/设置变更属于 major，其余是 info。 */
const MAJOR_EVENTS = new Set([
  'match_started',
  'game_over',
  'match_aborted',
  'options_changed',
  'expected_changed',
  'teams_changed',
  'seats_reordered',
]);
function withEventLevels(events: GameEvent[]): GameEvent[] {
  return events.map((event) => ({
    ...event,
    level: event.level ?? (MAJOR_EVENTS.has(event.type) ? 'major' : 'info'),
  }));
}

/**
 * AI 座位的调度：同一房间同一时间只允许一个定时器，避免玩家动作、
 * 开局和 AI 自己的动作互相触发多轮并发的机器人循环。
 */
const botTimers = new Map<string, NodeJS.Timeout>();
const BOT_STEP_LIMIT = 40;

export function scheduleBots(matchId: string, delay = 250): void {
  if (botTimers.has(matchId)) return;
  const row = getMatchRow(matchId);
  if (!row || row.status !== 'active') return;
  const engine = getGame(row.game_id);
  if (!engine.botAction) return;
  if (!listSeats(matchId).some((seat) => isBotUserId(seat.user_id))) return;

  const timer = setTimeout(() => {
    botTimers.delete(matchId);
    runBotTurn(matchId);
  }, Math.max(0, delay));
  timer.unref?.();
  botTimers.set(matchId, timer);
}

function runBotTurn(matchId: string): void {
  const row = getMatchRow(matchId);
  if (!row || row.status !== 'active') return;
  const engine = getGame(row.game_id);
  if (!engine.botAction) return;
  const bots = listSeats(matchId).filter((seat) => isBotUserId(seat.user_id));

  for (const bot of bots) {
    for (let step = 0; step < BOT_STEP_LIMIT; step += 1) {
      const fresh = getMatchRow(matchId);
      if (!fresh || fresh.status !== 'active') return;
      let action: unknown;
      try {
        action = engine.botAction(JSON.parse(fresh.state), bot.seat, {
          now: Date.now(),
          // 每个动作都用新的派生种子，但 AI 决策本身是确定性的；这里主要
          // 满足 GameEngine 的上下文契约，且不把种子暴露给客户端。
          rng: createRng(`${fresh.seed || fresh.id}:bot:${bot.seat}:${fresh.seq}`),
        });
      } catch (error) {
        console.error('[bgx] bot decision failed', { matchId, seat: bot.seat, error });
        break;
      }
      if (!action) break;
      try {
        applyAction(
          matchId,
          { id: bot.user_id, name: bot.name, username: null, bio: null },
          action,
          `bot:${bot.user_id}:${fresh.seq}:${step}`,
        );
      } catch (error) {
        // 正常情况下不会发生；一旦出现，停掉这个 bot，避免同一条非法动作
        // 在定时器里无限重试。保留日志便于线上定位。
        console.error('[bgx] bot action failed', { matchId, seat: bot.seat, error });
        break;
      }
    }
  }

  // applyAction 通常已经安排了下一轮；这里再兜一次，防止最后一个动作
  // 没有触发（例如 bot 刚好在等待其他人）时停在半空。
  scheduleBots(matchId, 250);
}

/** 服务重启后，把已经开局、且仍带 AI 座位的房间接回调度器。 */
export function resumeBotMatches(): number {
  const rows = db
    .prepare(
      `SELECT DISTINCT m.id
         FROM matches m
         JOIN match_seats s ON s.match_id = m.id
        WHERE m.status = 'active' AND s.user_id LIKE 'bot:%'`,
    )
    .all() as { id: string }[];
  for (const row of rows) scheduleBots(row.id, 400);
  return rows.length;
}

export function getMatchRow(id: string): MatchRow | null {
  const row = db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as
    | (Record<string, unknown> & MatchRow)
    | undefined;
  return row ? toMatchRow(row) : null;
}

function toMatchRow(row: Record<string, unknown>): MatchRow {
  return {
    id: String(row.id),
    game_id: String(row.game_id),
    host_id: String(row.host_id),
    status: row.status as MatchStatus,
    visibility: row.visibility as Visibility,
    options: String(row.options ?? '{}'),
    expected_players: row.expected_players == null ? null : Number(row.expected_players),
    teams: row.teams == null ? null : String(row.teams),
    seed: String(row.seed ?? ''),
    aborted: Number(row.aborted ?? 0),
    winner_seat: row.winner_seat == null ? null : Number(row.winner_seat),
    winner_known: Number(row.winner_known ?? 0),
    state: String(row.state),
    version: Number(row.version),
    seq: Number(row.seq),
    created_at: Number(row.created_at),
    started_at: row.started_at == null ? null : Number(row.started_at),
    ended_at: row.ended_at == null ? null : Number(row.ended_at),
    tournament_id: row.tournament_id == null ? null : String(row.tournament_id),
    tournament_fixture_id:
      row.tournament_fixture_id == null ? null : String(row.tournament_fixture_id),
    note: String(row.note ?? ''),
  };
}

export function listSeats(matchId: string): SeatRow[] {
  return db
    .prepare('SELECT * FROM match_seats WHERE match_id = ? ORDER BY seat ASC')
    .all(matchId)
    .map((r) => {
      const row = r as Record<string, unknown>;
      return {
        match_id: String(row.match_id),
        seat: Number(row.seat),
        user_id: String(row.user_id),
        name: String(row.name),
        joined_at: Number(row.joined_at),
        away: Number(row.away ?? 0) !== 0,
        ready: Number(row.ready ?? 0) !== 0,
      };
    });
}

export function seatOf(matchId: string, userId: string): SeatRow | null {
  const row = db
    .prepare('SELECT * FROM match_seats WHERE match_id = ? AND user_id = ?')
    .get(matchId, userId) as (Record<string, unknown> & SeatRow) | undefined;
  if (!row) return null;
  return {
    match_id: String(row.match_id),
    seat: Number(row.seat),
    user_id: String(row.user_id),
    name: String(row.name),
    joined_at: Number(row.joined_at),
    away: Number(row.away ?? 0) !== 0,
    ready: Number(row.ready ?? 0) !== 0,
  };
}

function optionInput(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

/** 校验并补全选项；未知选项/非法值直接 400。 */
export function validateOptions(engine: AnyGamePlugin, raw: unknown): GameOptionValues {
  const parsed = engine.optionSchema.safeParse({
    ...engine.defaultOptions,
    ...optionInput(raw),
  });
  if (!parsed.success) {
    throw new AppError('invalid_options', '对局设置不合法', 400);
  }
  return parsed.data as GameOptionValues;
}

/**
 * 本局设定人数（反馈 #134）：房主希望在开局前说清“这局几个人”。
 * 老房间没有该列时回落到 minPlayers；越界值按 min/max 夹住，避免脏数据锁死房间。
 */
export function expectedPlayersOf(
  engine: AnyGamePlugin,
  row: Pick<MatchRow, 'expected_players' | 'options'>,
): number {
  // 支持组队的游戏人数由 teamSizes 决定（如 2v2 固定 4 人），不接受房主另设。
  const teamTotal = teamTotalOf(engine, storedOptions(engine, row));
  const fallback = teamTotal ?? engine.meta.minPlayers;
  const raw = row.expected_players;
  if (raw == null || !Number.isFinite(raw)) return fallback;
  if (teamTotal !== null) return teamTotal;
  return Math.min(engine.meta.maxPlayers, Math.max(engine.meta.minPlayers, Math.floor(raw)));
}

/**
 * 本局队伍人数：优先使用引擎按 options 动态给出的 teamSizes（如「个人赛 / 2v2」
 * 二选一的游戏），否则回落到 catalog 的静态声明。返回 null 表示个人赛。
 */
function teamSizesOf(engine: AnyGamePlugin, options: GameOptionValues): number[] | null {
  // 实现动态钩子时以它的返回值为准：null 明确表示本局个人赛，不能回落到静态声明。
  const sizes = engine.teamSizes ? engine.teamSizes(options) : engine.meta.teamSizes;
  if (!sizes || sizes.length === 0) return null;
  return sizes;
}

/** teamSizes 之和（夹在 min/max 内）；不支持组队时返回 null。 */
function teamTotalOf(engine: AnyGamePlugin, options: GameOptionValues): number | null {
  const sizes = teamSizesOf(engine, options);
  if (!sizes) return null;
  const total = sizes.reduce((sum, size) => sum + size, 0);
  return Math.min(engine.meta.maxPlayers, Math.max(engine.meta.minPlayers, total));
}

/**
 * 读取分队结果。格式非法/空队伍时视为未分队，避免一条坏 JSON 卡死房间。
 * 队伍名做一次清洗，防止控制字符进入广播与页面。
 */
export function teamsOf(
  engine: AnyGamePlugin,
  row: Pick<MatchRow, 'teams' | 'options'>,
): TeamInfo[] | null {
  if (!row.teams) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.teams);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  const teams: TeamInfo[] = [];
  for (const [index, raw] of parsed.entries()) {
    const entry = (raw ?? {}) as Record<string, unknown>;
    const seats = Array.isArray(entry.seats)
      ? entry.seats
          .map((seat) => Number(seat))
          .filter((seat) => Number.isInteger(seat) && seat >= 0)
          .sort((a, b) => a - b)
      : [];
    const name =
      typeof entry.name === 'string' && entry.name.trim()
        ? entry.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16)
        : `队伍 ${index + 1}`;
    teams.push({ id: index, name, seats });
  }
  if (teams.some((team) => team.seats.length === 0)) return null;
  if (!teamSizesOf(engine, storedOptions(engine, row))) return null;
  return teams;
}

/** 读取库里已存的选项；旧对局没有该字段时回落到默认值。 */
export function storedOptions(
  engine: AnyGamePlugin,
  row: Pick<MatchRow, 'options'>,
): GameOptionValues {
  try {
    return validateOptions(engine, JSON.parse(row.options));
  } catch {
    return { ...engine.defaultOptions };
  }
}

export function createMatch(
  gameId: string,
  host: UserRow,
  visibility: Visibility,
  rawOptions: unknown = {},
  tournament?: { id: string; fixtureId: string | null; note: string },
): MatchSummary {
  const engine = getGame(gameId);
  const options = validateOptions(engine, rawOptions);
  const now = Date.now();
  const id = newMatchId();
  const seed = newSeed();
  // 单人游戏也可以公开围观，按玩家选择的可见性创建；不再强制私密。
  // waiting 阶段没有引擎状态；房主点开始后才按实际人数 setup。
  const state = 'null';

  tx(() => {
    db.prepare(
      `INSERT INTO matches
         (id, game_id, host_id, status, visibility, options, expected_players, seed, state,
          version, seq, created_at, tournament_id, tournament_fixture_id, note)
       VALUES (?, ?, ?, 'waiting', ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`,
    ).run(
      id,
      gameId,
      host.id,
      visibility,
      JSON.stringify(options),
      expectedPlayersOf(engine, { expected_players: null, options: JSON.stringify(options) }),
      seed,
      state,
      now,
      tournament?.id ?? null,
      tournament?.fixtureId ?? null,
      tournament?.note ?? '',
    );
    db.prepare(
      'INSERT INTO match_seats (match_id, seat, user_id, name, joined_at) VALUES (?, 0, ?, ?, ?)',
    ).run(id, host.id, host.name, now);
  });

  lobbyChanged();
  return getSummary(id)!;
}

/**
 * 比赛对局：把指定玩家直接放进下一座位（自动建房/手动绑定时用）。
 * 不走大厅加入流程，因此不受 kicked/等待阶段准备限制；重复入座是幂等的。
 */
export function seatTournamentPlayer(matchId: string, user: UserRow, ready = true): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.status === 'finished') throw new AppError('match_finished', '这局已经结束了', 409);
  if (seatOf(matchId, user.id)) return getSummary(matchId)!;
  const engine = getGame(row.game_id);
  const seats = listSeats(matchId);
  if (seats.length >= engine.meta.maxPlayers) {
    throw new AppError('match_full', '房间已满', 409);
  }
  const seat = seats.length;
  const now = Date.now();
  const hadTeams = row.teams !== null;
  const nextSeq = row.seq + 1;
  tx(() => {
    db.prepare(
      'INSERT INTO match_seats (match_id, seat, user_id, name, joined_at, ready) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, seat, user.id, user.name, now, ready ? 1 : 0);
    db.prepare('UPDATE matches SET teams = NULL, version = version + 1, seq = ? WHERE id = ?').run(nextSeq, matchId);
  });
  const events: GameEvent[] = [{ type: 'player_joined', seat }];
  if (hadTeams) events.push({ type: 'teams_cleared' });
  bus.emit('update', {
    matchId,
    events: withEventLevels(events),
    seq: nextSeq,
  });
  lobbyChanged();
  return getSummary(matchId)!;
}

/** 比赛回滚/管理终止用：无视房主权限中止房间（已结束的房不重复处理）。 */
export function forceAbortMatch(matchId: string): MatchSummary | null {
  const row = getMatchRow(matchId);
  if (!row) return null;
  if (row.status === 'finished') return getSummary(matchId);
  const now = Date.now();
  const nextSeq = row.seq + 1;
  const event = withEventLevels([
    { type: 'match_aborted', by: 'tournament', reason: '比赛赛程变更' } satisfies GameEvent,
  ])[0];
  tx(() => {
    db.prepare(
      `UPDATE matches
          SET status = 'finished', aborted = 1, winner_seat = NULL, winner_known = 0,
              ended_at = ?, version = version + 1, seq = ?
        WHERE id = ?`,
    ).run(now, nextSeq, matchId);
    db.prepare(
      'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, nextSeq, 0, 'match_aborted', JSON.stringify([event]), now);
  });
  bus.emit('update', { matchId, events: [event], seq: nextSeq, winner: null });
  lobbyChanged();
  return getSummary(matchId);
}

/** 解除对局与比赛的关联（改判回滚时保留已结束对局的历史，只断开比赛归属）。 */
export function detachTournamentMatch(matchId: string): void {
  db.prepare(
    'UPDATE matches SET tournament_id = NULL, tournament_fixture_id = NULL WHERE id = ?',
  ).run(matchId);
  lobbyChanged();
}

/** 房主在开局前修改选项；等待阶段没有引擎状态，只更新选项。 */
export function updateMatchOptions(
  matchId: string,
  user: UserRow,
  rawOptions: unknown,
): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.host_id !== user.id) throw new AppError('not_host', '只有房主可以修改对局设置', 403);
  if (row.status !== 'waiting') {
    throw new AppError('options_locked', '对局已经开始，设置已锁定', 409);
  }

  const engine = getGame(row.game_id);
  const current = storedOptions(engine, row);
  const options = validateOptions(engine, { ...current, ...optionInput(rawOptions) });
  // 选项可能改变本局的队伍结构（如「个人赛 → 2v2」）：旧的座位分队不再成立，
  // 必须清空并要求房主重新分队，否则开局会按错误的队伍启动。
  const previousSizes = teamSizesOf(engine, current);
  const nextSizes = teamSizesOf(engine, options);
  const clearsTeams = row.teams !== null &&
    JSON.stringify(previousSizes) !== JSON.stringify(nextSizes);
  const nextSeq = row.seq + 1;
  const now = Date.now();
  const events: GameEvent[] = [{ type: 'options_changed', options }];
  if (clearsTeams) events.push({ type: 'teams_cleared' });

  tx(() => {
    db.prepare(
      'UPDATE matches SET options = ?, teams = ?, version = version + 1, seq = ? WHERE id = ?',
    ).run(JSON.stringify(options), clearsTeams ? null : row.teams, nextSeq, matchId);
    db.prepare('UPDATE match_seats SET ready = 0 WHERE match_id = ?').run(matchId);
    db.prepare(
      'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, nextSeq, 0, 'options_changed', JSON.stringify(events), now);
  });

  const formatted = withEventLevels(events);
  bus.emit('update', { matchId, events: formatted, seq: nextSeq });
  lobbyChanged();
  return getSummary(matchId)!;
}

/**
 * 房主设定「本局人数」（反馈 #134）：等待阶段可把开局门槛从 minPlayers
 * 提高到 3/4 人，避免 2 人一进房就被开成 1v1。
 */
export function setExpectedPlayers(
  matchId: string,
  user: UserRow,
  rawCount: unknown,
): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.host_id !== user.id) {
    throw new AppError('not_host', '只有房主可以修改本局人数', 403);
  }
  if (row.status !== 'waiting') {
    throw new AppError('expected_locked', '对局已经开始，本局人数已锁定', 409);
  }

  const engine = getGame(row.game_id);
  const count = Number(rawCount);
  if (
    !Number.isInteger(count) ||
    count < engine.meta.minPlayers ||
    count > engine.meta.maxPlayers
  ) {
    throw new AppError(
      'invalid_expected_players',
      `本局人数需在 ${engine.meta.minPlayers}–${engine.meta.maxPlayers} 人之间`,
      400,
    );
  }
  if (teamTotalOf(engine, storedOptions(engine, row)) !== null) {
    throw new AppError(
      'expected_locked_by_teams',
      '这个游戏按队伍人数开局，本局人数由组队设置决定',
      409,
    );
  }
  if (count === expectedPlayersOf(engine, row)) return getSummary(matchId)!;

  const nextSeq = row.seq + 1;
  const now = Date.now();
  tx(() => {
    db.prepare(
      'UPDATE matches SET expected_players = ?, version = version + 1, seq = ? WHERE id = ?',
    ).run(count, nextSeq, matchId);
    db.prepare('UPDATE match_seats SET ready = 0 WHERE match_id = ?').run(matchId);
    db.prepare(
      'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      matchId,
      nextSeq,
      0,
      'expected_changed',
      JSON.stringify([{ type: 'expected_changed', expectedPlayers: count }]),
      now,
    );
  });

  const event = withEventLevels([
    { type: 'expected_changed', expectedPlayers: count } satisfies GameEvent,
  ])[0];
  bus.emit('update', { matchId, events: [event], seq: nextSeq });
  lobbyChanged();
  return getSummary(matchId)!;
}

/**
 * 房间内「暂离」（反馈 #87）：坐着的玩家可以标一个他人可见的「暂时离开」。
 * 只影响展示，不改对局状态；玩家做任意一步或发聊天时自动清除。
 * 不推进 seq/version：这不是对局动作，回放与幂等表也不该多一帧。
 */
export function setAway(matchId: string, user: UserRow, away: boolean): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.status === 'finished') throw new AppError('match_finished', '这局已经结束了', 409);
  const seat = seatOf(matchId, user.id);
  if (!seat) throw new AppError('not_a_player', '你不是这局的玩家', 403);

  const next = away === true;
  if (seat.away === next) return getSummary(matchId)!;
  db.prepare('UPDATE match_seats SET away = ? WHERE match_id = ? AND user_id = ?')
    .run(next ? 1 : 0, matchId, user.id);
  // 广播整份视图（events 为空、seq 不变），同桌/旁观者看到标签即时变化。
  bus.emit('update', { matchId, events: [] });
  lobbyChanged();
  return getSummary(matchId)!;
}

/**
 * 房间在场状态变化（B50）：有连接的 join/leave/disconnect 后调用。
 * 只广播整份视图（events 为空、seq 不变），与「暂离」同一机制；不写库、不推进对局。
 */
export function notifyPresenceChanged(matchId: string): void {
  if (!getMatchRow(matchId)) return;
  bus.emit('update', { matchId, events: [] });
}

/**
 * 等待页「准备」（反馈 #135）：其他玩家都点过准备，房主才能开始。
 * 只影响等待阶段的开局门槛；不推进 seq/version（不是对局动作）。
 */
export function setReady(matchId: string, user: UserRow, ready: boolean): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.status !== 'waiting') {
    throw new AppError('ready_locked', '对局已经开始，准备状态已锁定', 409);
  }
  const seat = seatOf(matchId, user.id);
  if (!seat) throw new AppError('not_a_player', '你不是这局的玩家', 403);

  const next = ready === true;
  if (seat.ready === next) return getSummary(matchId)!;
  db.prepare('UPDATE match_seats SET ready = ? WHERE match_id = ? AND user_id = ?')
    .run(next ? 1 : 0, matchId, user.id);
  // 跟「暂离」一样广播整份视图（events 为空、seq 不变），等待页即时更新。
  bus.emit('update', { matchId, events: [] });
  lobbyChanged();
  return getSummary(matchId)!;
}

/**
 * 房主在等待页移出玩家（反馈 #135）：被移出者不能再次入座这个房间。
 * 房主不能移出自己；座位重排，已分队时清空队伍。
 */
export function kickSeat(
  matchId: string,
  user: UserRow,
  rawTarget: unknown,
): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.host_id !== user.id) throw new AppError('not_host', '只有房主可以移出玩家', 403);
  if (row.status !== 'waiting') {
    throw new AppError('match_started', '对局已经开始，不能移出玩家', 409);
  }
  const targetId = typeof rawTarget === 'string' ? rawTarget : '';
  const target = targetId ? seatOf(matchId, targetId) : null;
  if (!target) throw new AppError('not_a_player', '该玩家不在这个房间里', 404);
  if (target.user_id === row.host_id) {
    throw new AppError('cannot_kick_host', '房主不能移出自己', 400);
  }

  const seats = listSeats(matchId);
  const remaining = seats.filter((seat) => seat.user_id !== target.user_id);
  const clearsTeams = row.teams !== null;
  const nextSeq = row.seq + 1;
  const now = Date.now();
  const events = withEventLevels([
    { type: 'player_left', seat: target.seat, by: user.id } satisfies GameEvent,
    ...(clearsTeams ? [{ type: 'teams_cleared' } satisfies GameEvent] : []),
  ]);

  tx(() => {
    db.prepare('DELETE FROM match_seats WHERE match_id = ?').run(matchId);
    const insert = db.prepare(
      'INSERT INTO match_seats (match_id, seat, user_id, name, joined_at, ready) VALUES (?, ?, ?, ?, ?, ?)',
    );
    remaining.forEach((seat, index) =>
      insert.run(matchId, index, seat.user_id, seat.name, seat.joined_at, seat.ready ? 1 : 0),
    );
    db.prepare(
      'INSERT OR IGNORE INTO match_kicks (match_id, user_id, created_at) VALUES (?, ?, ?)',
    ).run(matchId, target.user_id, now);
    db.prepare(
      'UPDATE matches SET teams = ?, version = version + 1, seq = ? WHERE id = ?',
    ).run(clearsTeams ? null : row.teams, nextSeq, matchId);
    db.prepare(
      'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, nextSeq, 0, 'player_left', JSON.stringify(events), now);
  });

  bus.emit('update', { matchId, events, seq: nextSeq });
  lobbyChanged();
  return getSummary(matchId)!;
}

/**
 * 房主调整座位顺序（2026-12-07 升级）。
 *
 * 只允许等待阶段；`order` 是完整的新座位表（userId 数组，下标即新座位号），
 * 必须与当前玩家集合完全一致。已分好的队伍会按「玩家」重新映射到新座位，
 * 不会因为换座而失效。AI 不参与等待页，因此这里不接受 bot。
 */
export function reorderSeats(
  matchId: string,
  user: UserRow,
  rawOrder: unknown,
): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.host_id !== user.id) {
    throw new AppError('not_host', '只有房主可以调整座位顺序', 403);
  }
  if (row.status !== 'waiting') {
    throw new AppError('seats_locked', '对局已经开始，座位顺序已锁定', 409);
  }

  const seats = listSeats(matchId);
  if (!Array.isArray(rawOrder) || rawOrder.length !== seats.length) {
    throw new AppError('invalid_seat_order', '座位顺序必须包含所有玩家', 400);
  }
  const order = rawOrder.map((id) => String(id));
  const current = new Set(seats.map((seat) => seat.user_id));
  const next = new Set(order);
  if (next.size !== order.length || order.some((id) => !current.has(id))) {
    throw new AppError('invalid_seat_order', '座位顺序里出现了不在房间里的玩家', 400);
  }
  if (order.every((id, index) => seats[index]?.user_id === id)) {
    return getSummary(matchId)!;
  }

  const byUser = new Map(seats.map((seat) => [seat.user_id, seat]));
  const oldSeatOf = new Map(seats.map((seat) => [seat.user_id, seat.seat]));
  const newSeatOf = new Map(order.map((id, index) => [id, index]));

  // 队伍按玩家重映射：seats 里的旧座位号换成这些玩家现在的新座位号。
  const teams = teamsOf(getGame(row.game_id), row);
  const nextTeams =
    teams?.map((team) => ({
      ...team,
      seats: team.seats
        .map((seat) => seats.find((entry) => entry.seat === seat)?.user_id)
        .filter((id): id is string => Boolean(id))
        .map((id) => newSeatOf.get(id)!)
        .sort((a, b) => a - b),
    })) ?? null;

  const nextSeq = row.seq + 1;
  const now = Date.now();
  const event: GameEvent = { type: 'seats_reordered', order };

  tx(() => {
    db.prepare('DELETE FROM match_seats WHERE match_id = ?').run(matchId);
    const insert = db.prepare(
      'INSERT INTO match_seats (match_id, seat, user_id, name, joined_at, ready) VALUES (?, ?, ?, ?, ?, ?)',
    );
    order.forEach((id, index) => {
      const seat = byUser.get(id)!;
      insert.run(matchId, index, seat.user_id, seat.name, seat.joined_at, seat.ready ? 1 : 0);
    });
    db.prepare(
      `UPDATE matches
          SET teams = ?, version = version + 1, seq = ?
        WHERE id = ?`,
    ).run(nextTeams ? JSON.stringify(nextTeams) : null, nextSeq, matchId);
    db.prepare(
      'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, nextSeq, 0, 'seats_reordered', JSON.stringify([event]), now);
  });

  const formatted = withEventLevels([event])[0];
  bus.emit('update', { matchId, events: [formatted], seq: nextSeq });
  lobbyChanged();
  return getSummary(matchId)!;
}

/**
 * 房主在等待页分队（2026-12-07 升级，框架接口）。
 *
 * 只有 catalog 声明了 `teamSizes` 的游戏可调用；`teams` 必须完整覆盖当前
 * 所有座位、每队人数与 teamSizes 一一对应。传 null 表示清除分队。
 * 新玩家入座/玩家离席/改座位顺序时框架会维护队伍（入座即清除，离席即清除，
 * 换座按玩家重映射），所以队伍不会指向错误的人。
 */
export function setTeams(
  matchId: string,
  user: UserRow,
  rawTeams: unknown,
): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.host_id !== user.id) {
    throw new AppError('not_host', '只有房主可以分队', 403);
  }
  if (row.status !== 'waiting') {
    throw new AppError('teams_locked', '对局已经开始，分队已锁定', 409);
  }

  const engine = getGame(row.game_id);
  const sizes = teamSizesOf(engine, storedOptions(engine, row));
  if (!sizes) {
    throw new AppError('teams_unsupported', '这个游戏不支持组队', 400);
  }

  const seats = listSeats(matchId);
  let nextTeams: TeamInfo[] | null = null;

  if (rawTeams !== null && rawTeams !== undefined) {
    if (!Array.isArray(rawTeams) || rawTeams.length !== sizes.length) {
      throw new AppError(
        'invalid_teams',
        `需要分成 ${sizes.length} 队（每队 ${sizes.join('/')} 人）`,
        400,
      );
    }
    const used = new Set<number>();
    nextTeams = sizes.map((size, index) => {
      const entry = (rawTeams[index] ?? {}) as Record<string, unknown>;
      const teamSeats = Array.isArray(entry.seats)
        ? entry.seats.map((seat) => Number(seat))
        : [];
      if (
        teamSeats.length !== size ||
        teamSeats.some(
          (seat) =>
            !Number.isInteger(seat) ||
            seat < 0 ||
            seat >= seats.length ||
            used.has(seat),
        )
      ) {
        throw new AppError(
          'invalid_teams',
          `队伍 ${index + 1} 需要 ${size} 个不同座位`,
          400,
        );
      }
      for (const seat of teamSeats) used.add(seat);
      const name =
        typeof entry.name === 'string' && entry.name.trim()
          ? entry.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16)
          : `队伍 ${index + 1}`;
      return { id: index, name, seats: teamSeats.slice().sort((a, b) => a - b) };
    });
    if (used.size !== seats.length) {
      throw new AppError('invalid_teams', '所有座位都必须分到某一队', 400);
    }
  }

  const nextSeq = row.seq + 1;
  const now = Date.now();
  const event: GameEvent = { type: 'teams_changed', teams: nextTeams };

  tx(() => {
    db.prepare(
      'UPDATE matches SET teams = ?, version = version + 1, seq = ? WHERE id = ?',
    ).run(nextTeams ? JSON.stringify(nextTeams) : null, nextSeq, matchId);
    db.prepare(
      'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, nextSeq, 0, 'teams_changed', JSON.stringify([event]), now);
  });

  const formatted = withEventLevels([event])[0];
  bus.emit('update', { matchId, events: [formatted], seq: nextSeq });
  lobbyChanged();
  return getSummary(matchId)!;
}

export function joinMatch(matchId: string, user: UserRow): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);

  const existing = seatOf(matchId, user.id);
  if (existing) return getSummary(matchId)!;

  if (row.status === 'finished') throw new AppError('match_finished', '这局已经结束了', 409);
  if (row.status === 'active') throw new AppError('match_full', '对局已经开始，只能观战', 409);
  const kicked = db
    .prepare('SELECT 1 AS hit FROM match_kicks WHERE match_id = ? AND user_id = ?')
    .get(matchId, user.id);
  if (kicked) throw new AppError('kicked_from_match', '你已被房主移出这个房间', 403);

  const engine = getGame(row.game_id);
  const seats = listSeats(matchId);
  if (seats.length >= engine.meta.maxPlayers) {
    throw new AppError('match_full', '房间已满', 409);
  }

  const now = Date.now();
  const seat = seats.length;

  const clearsTeams = row.teams !== null;

  tx(() => {
    db.prepare(
      'INSERT INTO match_seats (match_id, seat, user_id, name, joined_at) VALUES (?, ?, ?, ?, ?)',
    ).run(matchId, seat, user.id, user.name, now);
    // 新玩家会让「所有座位必须分到某一队」不成立，直接清空，由房主重分。
    if (clearsTeams) {
      db.prepare(
        'UPDATE matches SET teams = NULL, version = version + 1, seq = ? WHERE id = ?',
      ).run(row.seq + 1, matchId);
    }
  });

  const joinEvent: GameEvent = { type: 'player_joined', seat };
  const joinEvents = withEventLevels([
    joinEvent,
    ...(clearsTeams ? [{ type: 'teams_cleared' } satisfies GameEvent] : []),
  ]);
  bus.emit('update', {
    matchId,
    events: joinEvents,
    seq: clearsTeams ? row.seq + 1 : row.seq,
  });
  lobbyChanged();
  return getSummary(matchId)!;
}

/**
 * 房主手动开局。入座人数达到 minPlayers 后才允许；
 * 开局时按实际人数重新 setup，因此 2-N 人的游戏能正确初始化。
 */
export function startMatch(matchId: string, user: UserRow): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.status === 'finished') throw new AppError('match_finished', '这局已经结束了', 409);
  if (row.host_id !== user.id) throw new AppError('not_host', '只有房主可以开始对局', 403);
  if (row.status === 'active') return getSummary(matchId)!;

  const engine = getGame(row.game_id);
  const seats = listSeats(matchId);
  if (seats.length < engine.meta.minPlayers) {
    throw new AppError(
      'not_enough_players',
      `至少需要 ${engine.meta.minPlayers} 名玩家才能开始`,
      409,
    );
  }
  const expected = expectedPlayersOf(engine, row);
  if (seats.length < expected) {
    throw new AppError(
      'expected_not_reached',
      `本局设置为 ${expected} 人，当前 ${seats.length} 人`,
      409,
    );
  }
  if (seats.length > engine.meta.maxPlayers) {
    throw new AppError('too_many_players', `最多 ${engine.meta.maxPlayers} 名玩家`, 409);
  }
  const options = storedOptions(engine, row);
  // AI 座位只在开局时加入：等待页保持“真人座位”，开局后按 room 的
  // 空位截断，避免 2 个真人 + 3 个 AI 超过 maxPlayers。
  const botCount = Math.min(
    Math.max(0, engine.botCount?.(options) ?? 0),
    Math.max(0, engine.meta.maxPlayers - seats.length),
  );
  const botSeats = Array.from({ length: botCount }, (_, index) => ({
    seat: seats.length + index,
    userId: `${BOT_USER_PREFIX}${matchId}:${seats.length + index}`,
    name: `AI 骰手 ${index + 1}`,
  }));

  // 组队游戏：开局前必须分好队，且每队人数与 teamSizes 一致。
  // 现在没有游戏支持「队伍 + AI」，先把拒绝路径写清楚，避免出现半成品状态。
  const teams = teamsOf(engine, row);
  const teamTotal = teamTotalOf(engine, options);
  if (teamTotal !== null) {
    if (!teams) {
      throw new AppError('teams_required', '这个游戏需要先在等待页分队才能开始', 409);
    }
    if (botSeats.length > 0) {
      throw new AppError('teams_with_bots_unsupported', '组队对局暂不支持 AI 补位', 409);
    }
    if (seats.length + botSeats.length !== teamTotal) {
      throw new AppError(
        'teams_incomplete',
        `组队对局需要 ${teamTotal} 名玩家，当前 ${seats.length} 人`,
        409,
      );
    }
  }

  // 反馈 #135：除房主外，坐着的玩家都要点过「准备」才能开局；房主点开始即视为自己已准备。
  // 放在分队校验之后：先把房间设置问题（分队/人数）报清楚，再看玩家准备状态。
  const notReady = seats.filter((seat) => seat.user_id !== row.host_id && !seat.ready);
  if (notReady.length > 0) {
    throw new AppError(
      'players_not_ready',
      `还有 ${notReady.length} 名玩家未准备`,
      409,
    );
  }

  let initialState: unknown;
  try {
    initialState = engine.setup(
      seats.length + botSeats.length,
      options,
      createRng(row.seed || row.id),
      teams ? { teams } : undefined,
    );
  } catch (error) {
    // A card-pool validation failure is a user-fixable room setting, not an
    // internal server failure. Keep unknown setup errors as 500.
    const detail = error instanceof Error ? error.message : '';
    if (detail.startsWith('卡池校验失败：')) {
      const firstUnsupported = detail.match(/#(\d+) 扩展卡「([^」]+)」效果尚未实现/);
      const example = firstUnsupported
        ? `（如 #${firstUnsupported[1]}「${firstUnsupported[2]}」）`
        : '';
      throw new AppError(
        'unsupported_card_pool',
        `当前牌池包含尚未完成规则实现的扩展卡${example}。请取消勾选扩展包，只保留“基础卡组”后重试。`,
        409,
      );
    }
    throw error;
  }
  const state = JSON.stringify(initialState);
  const now = Date.now();
  const nextSeq = row.seq + 1;

  tx(() => {
    for (const bot of botSeats) {
      db.prepare(
        'INSERT INTO match_seats (match_id, seat, user_id, name, joined_at) VALUES (?, ?, ?, ?, ?)',
      ).run(matchId, bot.seat, bot.userId, bot.name, now);
    }
    recordReplayFrame(matchId, nextSeq, engine, initialState);
    db.prepare(
      `UPDATE matches
          SET status = 'active', state = ?, aborted = 0, started_at = ?, version = version + 1, seq = ?
        WHERE id = ?`,
    ).run(state, now, nextSeq, matchId);
    db.prepare(
      'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      matchId,
      nextSeq,
      0,
      'match_started',
      JSON.stringify([{ type: 'match_started' }]),
      now,
    );
  });

  const startedEvent = withEventLevels([{ type: 'match_started' } satisfies GameEvent])[0];
  bus.emit('update', { matchId, events: [startedEvent], seq: nextSeq });
  lobbyChanged();
  scheduleBots(matchId, 500);
  return getSummary(matchId)!;
}

/**
 * 房主中止对局 / 解散房间：结束但不判断胜负，与平局区分。
 * 等待中的房间也允许，此时语义是「解散」。
 */
export function abortMatch(matchId: string, user: UserRow): MatchSummary {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.status === 'finished') throw new AppError('match_finished', '这局已经结束了', 409);
  if (row.host_id !== user.id) {
    throw new AppError(
      'not_host',
      row.status === 'waiting' ? '只有房主可以解散房间' : '只有房主可以中止对局',
      403,
    );
  }

  const now = Date.now();
  const nextSeq = row.seq + 1;
  const event = withEventLevels([{ type: 'match_aborted', by: user.id } satisfies GameEvent])[0];

  tx(() => {
    db.prepare(
      `UPDATE matches
          SET status = 'finished', aborted = 1, winner_seat = NULL, winner_known = 0,
              ended_at = ?, version = version + 1, seq = ?
        WHERE id = ?`,
    ).run(now, nextSeq, matchId);
    db.prepare(
      'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, nextSeq, 0, 'match_aborted', JSON.stringify([event]), now);
  });

  bus.emit('update', { matchId, events: [event], seq: nextSeq, winner: null });
  lobbyChanged();
  return getSummary(matchId)!;
}

/**
 * 等待中的玩家退出房间（反馈 #44）：清掉自己的座位并重排座位号，
 * 房主退出时把房主转给最早入座的人；最后一人退出则解散房间。
 */
export function leaveMatch(matchId: string, user: UserRow): { dissolved: boolean } {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.status !== 'waiting') {
    throw new AppError('match_started', '对局已经开始，不能退出房间', 409);
  }
  const mine = seatOf(matchId, user.id);
  if (!mine) throw new AppError('not_a_player', '你不在这个房间里', 403);

  const seats = listSeats(matchId);
  const now = Date.now();
  const nextSeq = row.seq + 1;

  if (seats.length <= 1) {
    const event = withEventLevels([{ type: 'match_aborted', by: user.id } satisfies GameEvent])[0];
    tx(() => {
      db.prepare(
        `UPDATE matches
            SET status = 'finished', aborted = 1, ended_at = ?, version = version + 1, seq = ?
          WHERE id = ?`,
      ).run(now, nextSeq, matchId);
      db.prepare('DELETE FROM match_seats WHERE match_id = ?').run(matchId);
      db.prepare(
        'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(matchId, nextSeq, 0, 'match_aborted', JSON.stringify([event]), now);
    });
    bus.emit('update', { matchId, events: [event], seq: nextSeq, winner: null });
    lobbyChanged();
    return { dissolved: true };
  }

  const remaining = seats.filter((seat) => seat.user_id !== user.id);
  const newHostId = row.host_id === user.id ? remaining[0]!.user_id : row.host_id;
  // 有人离席后座位号会重排，原来的队伍划分必然失效。
  const clearsTeams = row.teams !== null;
  const events = withEventLevels([
    {
      type: 'player_left',
      seat: mine.seat,
      by: user.id,
      ...(row.host_id === user.id ? { hostId: newHostId } : {}),
    } satisfies GameEvent,
    ...(clearsTeams ? [{ type: 'teams_cleared' } satisfies GameEvent] : []),
  ]);

  tx(() => {
    db.prepare('DELETE FROM match_seats WHERE match_id = ?').run(matchId);
    const insert = db.prepare(
      'INSERT INTO match_seats (match_id, seat, user_id, name, joined_at, ready) VALUES (?, ?, ?, ?, ?, ?)',
    );
    remaining.forEach((seat, index) =>
      insert.run(matchId, index, seat.user_id, seat.name, seat.joined_at, seat.ready ? 1 : 0),
    );
    db.prepare(
      'UPDATE matches SET host_id = ?, teams = NULL, version = version + 1, seq = ? WHERE id = ?',
    ).run(newHostId, nextSeq, matchId);
    db.prepare(
      'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, nextSeq, 0, 'player_left', JSON.stringify(events), now);
  });

  bus.emit('update', { matchId, events, seq: nextSeq });
  lobbyChanged();
  return { dissolved: false };
}

export function applyAction(
  matchId: string,
  user: UserRow,
  action: unknown,
  actionId: string,
): { view: MatchView; events: GameEvent[] } {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.status === 'waiting') throw new AppError('match_not_started', '对局还没开始', 409);
  if (row.status === 'finished') throw new AppError('match_finished', '这局已经结束了', 409);

  const seat = seatOf(matchId, user.id);
  if (!seat) throw new AppError('not_a_player', '你不是这局的玩家', 403);

  // 幂等：网络重发不会执行两次
  const dup = db
    .prepare('SELECT seq FROM match_actions WHERE match_id = ? AND action_id = ?')
    .get(matchId, actionId);
  if (dup) {
    return { view: buildView(matchId, user.id), events: [] };
  }

  const engine = getGame(row.game_id);
  const parsed = engine.actionSchema.safeParse(action);
  if (!parsed.success) {
    throw new AppError('bad_action', '动作格式不正确', 400);
  }
  const state = JSON.parse(row.state);
  const nextSeq = row.seq + 1;
  if (engine.actionType(parsed.data) === 'resign' && !engine.resignable(state, seat.seat)) {
    throw new AppError('resign_not_allowed', '现在不能认输', 409);
  }
  const result = engine.reduce(state, seat.seat, parsed.data, {
    now: Date.now(),
    rng: createRng(`${row.seed || row.id}:${nextSeq}`),
  });
  if (!result.ok) {
    throw new AppError(result.code, result.message, 409);
  }

  const now = Date.now();
  const finished = engine.finished(result.state);
  const winner = finished ? engine.winner(result.state) : null;
  const status: MatchStatus = finished ? 'finished' : row.status;
  const events = withEventLevels(result.events);

  tx(() => {
    db.prepare(
      'INSERT INTO match_actions (match_id, action_id, seat, seq, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, actionId, seat.seat, nextSeq, JSON.stringify(parsed.data), now);
    if (hasReplayFrames(matchId)) recordReplayFrame(matchId, nextSeq, engine, result.state, result.events);
    db.prepare(
      'INSERT INTO match_events (match_id, seq, actor, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(matchId, nextSeq, seat.seat, engine.actionType(parsed.data), JSON.stringify(events), now);
    db.prepare(
      `UPDATE matches
          SET state = ?, version = version + 1, seq = ?, status = ?, aborted = 0,
              winner_seat = ?, winner_known = ?, ended_at = ?
        WHERE id = ?`,
    ).run(
      JSON.stringify(result.state),
      nextSeq,
      status,
      finished ? winner : null,
      finished ? 1 : 0,
      finished ? now : null,
      matchId,
    );
    if (finished && engine.rankings) {
      const seatUsers = new Map(listSeats(matchId).map((seat) => [seat.seat, seat.user_id]));
      for (const entry of engine.rankings(result.state)) {
        const userId = seatUsers.get(entry.seat);
        if (!userId) continue;
        db.prepare(
          `INSERT OR REPLACE INTO match_rankings
             (match_id, user_id, seat, rank, score, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(matchId, userId, entry.seat, entry.rank, entry.score ?? null, now);
      }
    }
    // 「暂离」是房间内状态：玩家自己做了任意一步，就算回来了（反馈 #87）。
    if (seat.away) {
      db.prepare('UPDATE match_seats SET away = 0 WHERE match_id = ? AND user_id = ?')
        .run(matchId, user.id);
    }
  });

  if (finished) {
    // 先结算再广播：终局的 update 里就要带上 ratingChanges，否则所有 socket 看到的是没有 Elo 的终局。
    // 结算与对局写入分开：积分失败不能让已经结束的对局 500。
    try {
      settleMatchRatings(matchId);
    } catch (error) {
      console.error('[bgx] rating settle failed', { matchId, error });
    }
  }
  bus.emit('update', { matchId, events, seq: nextSeq, winner });
  // B51：行动权换到另一位真人玩家时点对点提醒「轮到你」。
  // 放在 update 之后：客户端先拿到新视图再弹提醒；同一玩家连续行动（轮次没换）、
  // 对局结束、轮到 AI 都不提醒。引擎 turn() 抛错不能影响已经提交的动作。
  if (!finished) {
    try {
      const beforeTurn = engine.turn(state);
      const afterTurn = engine.turn(result.state);
      if (afterTurn !== null && afterTurn !== beforeTurn) {
        const target = listSeats(matchId).find((entry) => entry.seat === afterTurn);
        if (target && !isBotUserId(target.user_id)) {
          bus.emit('turn', {
            matchId,
            userId: target.user_id,
            seat: afterTurn,
            gameId: row.game_id,
            gameName: engine.meta.name,
          });
        }
      }
    } catch (error) {
      console.error('[bgx] turn notice failed', { matchId, error });
    }
  }
  // 终局后会从大厅消失；每步动作本身不需要大厅推送。
  if (finished) lobbyChanged();
  scheduleBots(matchId, 250);
  return { view: buildView(matchId, user.id), events };
}

interface MatchViewContext {
  row: MatchRow;
  engine: AnyGamePlugin;
  seats: SeatRow[];
  state: unknown;
  active: boolean;
  started: boolean;
  players: Omit<PlayerInfo, 'isYou'>[];
  teams: TeamInfo[] | null;
  teamBySeat: Map<number, number>;
  /** 本局结束后的 Elo 变化；未结束/组队局为 null */
  ratingChanges: MatchView['ratingChanges'];
  options: GameOptionValues;
  winner: number | null;
  currentSeat: number | null;
  /** 懒计算并缓存：同一局广播给多名旁观者时只投影一次。 */
  games: Map<number | null, unknown>;
  resignable: Map<number, boolean>;
}

/**
 * 把「读库 + 解析 state + 算公共视图字段」集中一次。
 * buildView 对单个用户调用时等价于旧实现；广播时同一份 context 可投影给多个连接。
 */
function loadViewContext(matchId: string): MatchViewContext {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);

  const engine = getGame(row.game_id);
  const state: unknown = JSON.parse(row.state);
  const seats = listSeats(matchId);
  const active = row.status === 'active';
  // 「已结束」不等于「开过局」：等待中的房间被房主解散时 state 还是空的，
  // 不能拿去喂 engine.view/winner，否则 buildView 抛错、广播被吞，旁观者永远停在旧状态。
  const started = active || (row.status === 'finished' && row.started_at !== null);
  const teams = teamsOf(engine, row);
  const teamBySeat = new Map<number, number>();
  for (const team of teams ?? []) {
    for (const seat of team.seats) teamBySeat.set(seat, team.id);
  }

  // 玩家列表里显示「当前游戏的 Elo」；AI 座位没有账号，给 null。
  const humanIds = seats
    .map((seat) => seat.user_id)
    .filter((userId) => !isBotUserId(userId));
  const ratings = ratingsForGame(row.game_id, humanIds);
  const changes = row.status === 'finished' && row.started_at !== null
    ? ratingChangesForMatch(row.id)
    : [];
  const deltaBySeat = new Map(changes.map((change) => [change.seat, change.delta]));

  return {
    row,
    engine,
    seats,
    state,
    active,
    started,
    players: seats.map((s) => ({
      seat: s.seat,
      userId: s.user_id,
      name: s.name,
      team: teamBySeat.get(s.seat) ?? null,
      rating: isBotUserId(s.user_id) ? 1500 : (ratings.get(s.user_id) ?? 1500),
      ratingDelta: isBotUserId(s.user_id) ? null : (deltaBySeat.get(s.seat) ?? null),
      ...(isBotUserId(s.user_id) ? { bot: true } : {}),
      // B50：玩家是否正连着这个房间。AI 不带；真实玩家 false 表示已离开页面/断线。
      ...(isBotUserId(s.user_id) ? {} : { online: isUserInRoom(row.id, s.user_id) }),
      ...(s.away ? { away: true } : {}),
      ...(s.ready ? { ready: true } : {}),
    })),
    teams,
    teamBySeat,
    ratingChanges: changes.length
      ? changes.map((change) => ({
          userId: change.userId,
          seat: change.seat,
          before: change.before,
          after: change.after,
          delta: change.delta,
        }))
      : null,
    options: storedOptions(engine, row),
    winner: started ? engine.winner(state) : null,
    currentSeat: active ? engine.turn(state) : null,
    games: new Map(),
    resignable: new Map(),
  };
}

function gameFor(ctx: MatchViewContext, seat: number | null): unknown {
  if (!ctx.started) return null;
  if (!ctx.games.has(seat)) ctx.games.set(seat, ctx.engine.view(ctx.state, seat, ctx.active));
  return ctx.games.get(seat) ?? null;
}

function canResign(ctx: MatchViewContext, seat: number | null): boolean {
  if (!ctx.active || seat === null) return false;
  let value = ctx.resignable.get(seat);
  if (value === undefined) {
    value = ctx.engine.resignable(ctx.state, seat);
    ctx.resignable.set(seat, value);
  }
  return value;
}

function viewFromContext(ctx: MatchViewContext, userId: string): MatchView {
  const { row, engine } = ctx;
  const mine = ctx.seats.find((s) => s.user_id === userId) ?? null;
  const viewerSeat = mine ? mine.seat : null;

  return {
    matchId: row.id,
    gameId: row.game_id,
    gameName: engine.meta.name,
    status: row.status,
    visibility: row.visibility,
    seq: row.seq,
    version: row.version,
    players: ctx.players.map((player) => ({ ...player, isYou: player.userId === userId })),
    hostId: row.host_id,
    minPlayers: engine.meta.minPlayers,
    maxPlayers: engine.meta.maxPlayers,
    expectedPlayers: expectedPlayersOf(engine, row),
    solo: isSoloGame(engine.meta),
    teamSizes: teamSizesOf(engine, ctx.options),
    teams: ctx.teams,
    ratingChanges: ctx.ratingChanges,
    you: {
      userId,
      seat: viewerSeat,
      spectator: viewerSeat === null,
      team: viewerSeat === null ? null : (ctx.teamBySeat.get(viewerSeat) ?? null),
    },
    currentSeat: ctx.currentSeat,
    winner: ctx.winner,
    aborted: row.aborted !== 0,
    canResign: canResign(ctx, viewerSeat),
    createdAt: row.created_at,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    options: ctx.options,
    note: row.note,
    tournament: tournamentInfoOf(row),
    game: gameFor(ctx, viewerSeat),
  };
}

export function buildView(matchId: string, userId: string): MatchView {
  return viewFromContext(loadViewContext(matchId), userId);
}

/**
 * 广播专用：一次读库/解析，按 viewer seat 复用投影。
 * 单个用户投影失败时跳过该连接，不影响同一房间的其他连接。
 */
export function buildViews(matchId: string, userIds: readonly string[]): Map<string, MatchView> {
  const views = new Map<string, MatchView>();
  const ctx = loadViewContext(matchId);
  for (const userId of new Set(userIds)) {
    try {
      views.set(userId, viewFromContext(ctx, userId));
    } catch {
      // 与旧 broadcastUpdate 的单连接容错一致
    }
  }
  return views;
}

export function buildReplay(matchId: string, userId: string, step: number, seat: number): MatchReplay {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  const engine = getGame(row.game_id);
  const seats = listSeats(matchId);
  const frame = replayFrame(row, engine, seats.length, step, seat);
  const view = buildView(matchId, userId);
  return { ...frame, view: { ...view, game: frame.game,
    you: {
      userId,
      seat,
      spectator: false,
      team: view.teams?.find((team) => team.seats.includes(seat))?.id ?? null,
    },
    currentSeat: null, canResign: false,
    players: view.players.map((player) => ({ ...player, isYou: player.seat === seat })) } };
}

interface LobbyRow extends SummaryRow {
  /** 最近一次活动时间：建房、开局、入座、对局事件、聊天里最新的一个 */
  last_activity: number;
}

interface SummaryRow {
  id: string;
  game_id: string;
  host_id: string;
  status: MatchStatus;
  visibility: Visibility;
  created_at: number;
  started_at: number | null;
  ended_at: number | null;
  expected_players: number | null;
  options: string;
  teams: string | null;
  tournament_id: string | null;
  tournament_fixture_id: string | null;
  note: string;
  /** 仅「你的对局」查询会取：进行中房间的最新状态，用于算 yourTurn（B51） */
  state?: string;
}

/** 对局上挂的比赛信息；普通对局返回 null。 */
function tournamentInfoOf(row: {
  tournament_id?: string | null;
  tournament_fixture_id?: string | null;
  note?: string | null;
}): MatchTournamentInfo | null {
  if (!row.tournament_id) return null;
  const t = db
    .prepare('SELECT id, code, name FROM tournaments WHERE id = ?')
    .get(row.tournament_id) as { id: string; code: string; name: string } | undefined;
  if (!t) return null;
  const fixture = row.tournament_fixture_id
    ? (db
        .prepare('SELECT label FROM tournament_fixtures WHERE id = ?')
        .get(row.tournament_fixture_id) as { label: string } | undefined)
    : undefined;
  return {
    id: String(t.id),
    code: String(t.code),
    name: String(t.name),
    fixtureId: row.tournament_fixture_id ?? null,
    fixtureLabel: fixture?.label ?? null,
    note: row.note ?? '',
  };
}

/**
 * 大厅房间行用的「本局规则」摘要（反馈 #144）：只列与默认值不同的选项。
 * 标签去掉括号里的补充说明（如「五福季节（5 种 × 20 张）」→「五福季节」），
 * 房间行才放得下；没有改动默认值时返回空数组。
 */
function optionSummaryOf(engine: AnyGamePlugin, options: GameOptionValues): string[] {
  const summary: string[] = [];
  for (const def of engine.meta.options) {
    const raw = options[def.id] ?? def.default;
    const picked = Array.isArray(raw) ? raw : [raw];
    const defaults = new Set(Array.isArray(def.default) ? def.default : [def.default]);
    const changed = def.choices
      .filter((choice) => picked.includes(choice.value) && !defaults.has(choice.value))
      .map((choice) => shortOptionLabel(choice.label));
    if (changed.length) summary.push(changed.join(' · '));
  }
  return summary;
}

function shortOptionLabel(label: string): string {
  const stripped = label.replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '').trim();
  return stripped || label;
}

function summaryOf(row: SummaryRow, seats: SeatRow[]): MatchSummary {
  const engine = getGame(row.game_id);
  const options = storedOptions(engine, row);
  return {
    id: row.id,
    gameId: row.game_id,
    gameName: engine.meta.name,
    status: row.status,
    visibility: row.visibility,
    hostId: row.host_id,
    hostName: seats.find((s) => s.user_id === row.host_id)?.name ?? '—',
    playerCount: seats.length,
    minPlayers: engine.meta.minPlayers,
    maxPlayers: engine.meta.maxPlayers,
    expectedPlayers: expectedPlayersOf(engine, row),
    solo: isSoloGame(engine.meta),
    teamSizes: teamSizesOf(engine, options),
    teams: teamsOf(engine, row),
    optionSummary: optionSummaryOf(engine, options),
    players: seats.map((s) => ({
      seat: s.seat,
      userId: s.user_id,
      name: s.name,
      ...(isBotUserId(s.user_id) ? { bot: true } : {}),
    })),
    createdAt: row.created_at,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    note: row.note,
    tournament: tournamentInfoOf(row),
  };
}

/** SQLite 的变量上限远高于 400；分块只是为了不依赖具体编译参数。 */
const SEAT_CHUNK = 400;

function seatsForMatches(matchIds: readonly string[]): Map<string, SeatRow[]> {
  const byMatch = new Map<string, SeatRow[]>();
  for (let offset = 0; offset < matchIds.length; offset += SEAT_CHUNK) {
    const chunk = matchIds.slice(offset, offset + SEAT_CHUNK);
    if (!chunk.length) continue;
    const placeholders = chunk.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT * FROM match_seats WHERE match_id IN (${placeholders}) ORDER BY match_id, seat ASC`,
      )
      .all(...chunk) as Record<string, unknown>[];
    for (const raw of rows) {
      const seat: SeatRow = {
        match_id: String(raw.match_id),
        seat: Number(raw.seat),
        user_id: String(raw.user_id),
        name: String(raw.name),
        joined_at: Number(raw.joined_at),
        away: Number(raw.away ?? 0) !== 0,
        ready: Number(raw.ready ?? 0) !== 0,
      };
      const list = byMatch.get(seat.match_id);
      if (list) list.push(seat);
      else byMatch.set(seat.match_id, [seat]);
    }
  }
  return byMatch;
}

export function getSummary(matchId: string): MatchSummary | null {
  const row = getMatchRow(matchId);
  if (!row) return null;
  return summaryOf(row, listSeats(matchId));
}

export function listMatches(status: 'waiting' | 'active' | 'all'): MatchSummary[] {
  const rows = (
    status === 'all'
      ? db
          .prepare(
            `SELECT m.id, m.game_id, m.host_id, m.status, m.visibility, m.created_at, m.started_at,
                    m.ended_at, m.expected_players, m.options, m.teams,
                    m.tournament_id, m.tournament_fixture_id, m.note,
                    MAX(
                      m.created_at,
                      COALESCE(m.started_at, 0),
                      COALESCE((SELECT MAX(joined_at) FROM match_seats WHERE match_id = m.id), 0),
                      COALESCE((SELECT MAX(created_at) FROM match_events WHERE match_id = m.id), 0),
                      COALESCE((SELECT MAX(created_at) FROM chat_messages WHERE match_id = m.id), 0)
                    ) AS last_activity
               FROM matches m
              WHERE m.visibility = 'public' AND m.status IN ('waiting', 'active')
              ORDER BY m.created_at DESC LIMIT 60`,
          )
          .all()
      : db
          .prepare(
            `SELECT m.id, m.game_id, m.host_id, m.status, m.visibility, m.created_at, m.started_at,
                    m.ended_at, m.expected_players, m.options, m.teams,
                    m.tournament_id, m.tournament_fixture_id, m.note,
                    MAX(
                      m.created_at,
                      COALESCE(m.started_at, 0),
                      COALESCE((SELECT MAX(joined_at) FROM match_seats WHERE match_id = m.id), 0),
                      COALESCE((SELECT MAX(created_at) FROM match_events WHERE match_id = m.id), 0),
                      COALESCE((SELECT MAX(created_at) FROM chat_messages WHERE match_id = m.id), 0)
                    ) AS last_activity
               FROM matches m
              WHERE m.visibility = 'public' AND m.status = ?
              ORDER BY m.created_at DESC LIMIT 60`,
          )
          .all(status)
  ) as unknown as LobbyRow[];
  const now = Date.now();
  const visible = rows.filter((row) => {
    // 已结束/已解散的房本来就不在查询里；这里再滤掉「人已走光且久无活动」的 waiting/active 死房。
    if (liveSocketCount(row.id) > 0) return true;
    // 比赛对局豁免大厅闲置隐藏（比赛未结束前一直可见）。
    if (row.tournament_id) {
      const t = db
        .prepare('SELECT stage FROM tournaments WHERE id = ?')
        .get(row.tournament_id) as { stage: string } | undefined;
      if (t && t.stage !== 'finished') return true;
    }
    const idleFor = now - Number(row.last_activity);
    // 等待房给足找人时间（#145）；进行中的房按最近活动 5 分钟算，太久视为弃局。
    return idleFor <= (row.status === 'waiting' ? WAITING_IDLE_MS : LIST_GRACE_MS);
  });
  // 一次查出全部座位，替代原先每间房一次 listSeats（最多 60 次额外查询）。
  const seats = seatsForMatches(visible.map((row) => row.id));
  return visible.map((row) => summaryOf(row, seats.get(row.id) ?? []));
}

/**
 * 「你的对局」：我坐着的 waiting/active 房间，**含私密房**。
 * 大厅只列公开房，私密房关掉标签页就只剩分享链接能回去；这里按 user_id 反查座位。
 */
export function listMatchesForUser(userId: string, limit = 12): MatchSummary[] {
  const rows = db
    .prepare(
      `SELECT m.id, m.game_id, m.host_id, m.status, m.visibility, m.created_at, m.started_at, m.ended_at,
              m.expected_players, m.options, m.teams,
              CASE WHEN m.status = 'active' THEN m.state ELSE NULL END AS state,
              m.tournament_id, m.tournament_fixture_id, m.note
         FROM matches m
         JOIN match_seats s ON s.match_id = m.id
        WHERE s.user_id = ? AND m.status IN ('waiting', 'active')
        GROUP BY m.id
        ORDER BY CASE m.status WHEN 'active' THEN 0 ELSE 1 END, m.created_at DESC
        LIMIT ?`,
    )
    .all(userId, limit) as unknown as SummaryRow[];
  const seats = seatsForMatches(rows.map((row) => row.id));
  return rows.map((row) => {
    const matchSeats = seats.get(row.id) ?? [];
    const summary = summaryOf(row, matchSeats);
    markYourTurn(row, summary, matchSeats, userId);
    return summary;
  });
}

/**
 * B51：大厅「你的对局」里标出「轮到你」。
 * 只在进行中的房间、且引擎给出的当前行动座位就是自己时置 true；
 * 队内/坏状态/引擎抛错一律不标记，绝不影响大厅列表本身。
 */
function markYourTurn(
  row: SummaryRow,
  summary: MatchSummary,
  seats: SeatRow[],
  userId: string,
): void {
  if (row.status !== 'active' || !row.state) return;
  const seat = seats.find((entry) => entry.user_id === userId)?.seat;
  if (seat === undefined) return;
  try {
    const engine = getGame(row.game_id);
    if (engine.turn(JSON.parse(row.state)) === seat) summary.yourTurn = true;
  } catch {
    // 老局/坏状态/未知游戏：不标记即可，大厅列表照旧返回。
  }
}

/**
 * 老库补数据：把已结束对局的 winner 落到列上，主页就不必逐局 JSON.parse state。
 * 平局也写 winner_known=1（winner_seat 留 NULL），避免每次读取都重新解析大 state。
 */
export function backfillWinners(): number {
  const rows = db
    .prepare(
      `SELECT id, game_id, state FROM matches
        WHERE status = 'finished' AND started_at IS NOT NULL AND winner_known = 0`,
    )
    .all() as Array<{ id: string; game_id: string; state: string }>;
  if (!rows.length) return 0;
  const update = db.prepare('UPDATE matches SET winner_seat = ?, winner_known = 1 WHERE id = ?');
  let updated = 0;
  tx(() => {
    for (const row of rows) {
      try {
        const winner = getGame(row.game_id).winner(JSON.parse(row.state));
        update.run(winner, row.id);
        updated += 1;
      } catch {
        // 损坏/未知游戏的老局保持未标记，主页回退解析时同样会转成平局。
      }
    }
  });
  return updated;
}

export function rematch(matchId: string, user: UserRow): string {
  const row = getMatchRow(matchId);
  if (!row) throw new AppError('match_not_found', '房间不存在', 404);
  if (row.status !== 'finished') throw new AppError('match_not_finished', '对局还没结束', 409);
  if (!seatOf(matchId, user.id)) throw new AppError('not_a_player', '你不是这局的玩家', 403);

  const engine = getGame(row.game_id);
  const oldSeats = listSeats(matchId);
  const newId = newMatchId();
  const now = Date.now();
  const seed = newSeed();
  const options = storedOptions(engine, row);
  // 重开沿用原房间的可见性；单人房同样可以是公开或私密。
  const visibility = row.visibility;
  // 由发起重开的人担任新房主：结束页所有玩家都能点「再来一局」，
  // 若沿用旧 host，非房主点完会卡在等待页，无法开始。
  const newHostId = user.id;

  tx(() => {
    db.prepare(
      `INSERT INTO matches
         (id, game_id, host_id, status, visibility, options, expected_players, teams,
          seed, state, version, seq, created_at)
       VALUES (?, ?, ?, 'waiting', ?, ?, ?, ?, ?, ?, 0, 0, ?)`,
    ).run(
      newId,
      row.game_id,
      newHostId,
      visibility,
      JSON.stringify(options),
      expectedPlayersOf(engine, row),
      row.teams,
      seed,
      'null',
      now,
    );
    // AI 不复制到等待房；新房主开局时会按 options.opponents 重新补位。
    for (const [seat, s] of oldSeats.filter((s) => !isBotUserId(s.user_id)).entries()) {
      db.prepare(
        'INSERT INTO match_seats (match_id, seat, user_id, name, joined_at) VALUES (?, ?, ?, ?, ?)',
      ).run(newId, seat, s.user_id, s.name, now);
    }
  });

  bus.emit('rematch', { oldMatchId: matchId, newMatchId: newId });
  lobbyChanged();
  return newId;
}

/* ------------------------------- chat ------------------------------ */

export function addChat(matchId: string, user: UserRow, body: string): ChatMessage {
  const text = body.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
  if (!text) throw new AppError('empty_message', '消息不能为空', 400);
  const now = Date.now();
  const result = db
    .prepare(
      'INSERT INTO chat_messages (match_id, user_id, name, body, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(matchId, user.id, user.name, text, now);
  // 开口说话也算回到房间：清掉「暂离」并让同桌看到（反馈 #87）。
  const clearedAway = db
    .prepare('UPDATE match_seats SET away = 0 WHERE match_id = ? AND user_id = ? AND away = 1')
    .run(matchId, user.id).changes > 0;
  if (clearedAway) bus.emit('update', { matchId, events: [] });
  lobbyChanged();
  return {
    id: Number(result.lastInsertRowid),
    matchId,
    userId: user.id,
    name: user.name,
    body: text,
    createdAt: now,
  };
}

export function listChat(matchId: string, limit = 50): ChatMessage[] {
  const rows = db
    .prepare(
      'SELECT * FROM chat_messages WHERE match_id = ? ORDER BY id DESC LIMIT ?',
    )
    .all(matchId, limit) as Record<string, unknown>[];
  return rows
    .map((r) => ({
      id: Number(r.id),
      matchId: String(r.match_id),
      userId: String(r.user_id),
      name: String(r.name),
      body: String(r.body),
      createdAt: Number(r.created_at),
    }))
    .reverse();
}
