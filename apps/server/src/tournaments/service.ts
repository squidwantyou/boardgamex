import { randomBytes, randomInt } from 'node:crypto';
import type {
  GameOptionValues,
  MatchSummary,
  TournamentConfig,
  TournamentFinalRank,
  TournamentFixtureStatus,
  TournamentFixtureView,
  TournamentFormat,
  TournamentListView,
  TournamentParticipantRef,
  TournamentParticipantType,
  TournamentStage,
  TournamentSummary,
  TournamentTeam,
  TournamentView,
  Visibility,
} from '@bgx/protocol';
import { db, getUser, tx, type UserRow } from '../db.js';
import { AppError } from '../errors.js';
import { getGame } from '../games/registry.js';
import * as matches from '../matches.js';
import {
  buildDoubleElimination,
  buildSingleElimination,
  FORMAT_META,
  swissPairings,
  swissRankings,
  swissRoundCount,
  bracketRankings,
  type FixturePlan,
  type SwissFixtureData,
} from './formats.js';

/** 唯一拥有比赛管理权限的账号（主人 m00351 / 两轮问答确认）。服务端校验。 */
export const TOURNAMENT_ADMIN_USER_ID = 'ugtbkV8Ab3IS';

export function isTournamentAdmin(user: Pick<UserRow, 'id'> | null | undefined): boolean {
  return !!user && user.id === TOURNAMENT_ADMIN_USER_ID;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TEXT_LIMITS = { name: 120, description: 5000, note: 2000, team: 60 } as const;
const MAX_TEAMS = 64;
const MAX_ENTRIES = 512;

interface TournamentRow {
  id: string;
  code: string;
  name: string;
  description: string;
  format: TournamentFormat;
  participant_type: TournamentParticipantType;
  stage: TournamentStage;
  auto_create: number;
  default_game_id: string;
  default_options: string;
  match_note: string;
  config: string;
  final_ranks: string;
  created_by: string;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
}

interface TeamRow {
  id: string;
  tournament_id: string;
  name: string;
  created_at: number;
}

export interface EntryRow {
  id: string;
  tournament_id: string;
  user_id: string;
  name: string;
  team_id: string | null;
  created_at: number;
}

interface FixtureRow {
  id: string;
  tournament_id: string;
  seq: number;
  round: number;
  stage: string;
  label: string;
  home_id: string | null;
  away_id: string | null;
  home_src: string | null;
  away_src: string | null;
  winner_id: string | null;
  auto_winner_id: string | null;
  override_winner_id: string | null;
  status: TournamentFixtureStatus;
  match_id: string | null;
  game_id: string | null;
  options: string;
  note: string;
  created_at: number;
  updated_at: number;
}

const processing = new Set<string>();
let subscribed = false;

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString('hex')}`;
}

function makeCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

function uniqueCode(): string {
  for (let i = 0; i < 60; i++) {
    const code = makeCode();
    if (!db.prepare('SELECT 1 FROM tournaments WHERE code = ?').get(code)) return code;
  }
  throw new AppError('tournament_code_failed', '生成比赛代码失败，请重试', 500);
}

function cleanText(raw: unknown, max: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  // 去掉控制字符；保留普通文本（名字/描述/备注）。
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return cleaned.slice(0, max);
}

function cleanMultiline(raw: unknown, max: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  // 说明/长文本保留换行与缩进，只去掉其它控制字符。
  const normalized = raw.replace(/\r\n?/g, '\n');
  const cleaned = normalized.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  return cleaned.slice(0, max);
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseConfig(raw: string): TournamentConfig {
  const value = parseJson<Record<string, unknown>>(raw, {});
  const config: TournamentConfig = {};
  if (typeof value.swissRounds === 'number' && Number.isInteger(value.swissRounds) && value.swissRounds > 0) {
    config.swissRounds = value.swissRounds;
  }
  if (typeof value.thirdPlace === 'boolean') config.thirdPlace = value.thirdPlace;
  return config;
}

function requireAdmin(user: UserRow | null | undefined): UserRow {
  if (!user || !isTournamentAdmin(user)) {
    throw new AppError('not_tournament_admin', '只有比赛管理员可以操作', 403);
  }
  return user;
}

function getTournamentRow(id: string): TournamentRow | null {
  return (db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id) as TournamentRow | undefined) ?? null;
}

function getTournamentByCode(code: string): TournamentRow | null {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;
  return (
    (db.prepare('SELECT * FROM tournaments WHERE code = ?').get(normalized) as TournamentRow | undefined) ?? null
  );
}

function requireTournament(id: string): TournamentRow {
  const row = getTournamentRow(id);
  if (!row) throw new AppError('tournament_not_found', '比赛不存在', 404);
  return row;
}

function requireStage(tournament: TournamentRow, stage: TournamentStage, message: string): void {
  if (tournament.stage !== stage) throw new AppError('wrong_stage', message, 409);
}

function listTeamRows(tournamentId: string): TeamRow[] {
  return db
    .prepare('SELECT * FROM tournament_teams WHERE tournament_id = ? ORDER BY created_at ASC, rowid ASC')
    .all(tournamentId) as unknown as TeamRow[];
}

function listEntryRows(tournamentId: string): EntryRow[] {
  return db
    .prepare(
      `SELECT e.id, e.tournament_id, e.user_id, COALESCE(u.name, e.user_id) AS name, e.team_id, e.created_at
         FROM tournament_entries e LEFT JOIN users u ON u.id = e.user_id
        WHERE e.tournament_id = ? ORDER BY e.created_at ASC, e.rowid ASC`,
    )
    .all(tournamentId) as unknown as EntryRow[];
}

function listFixtureRows(tournamentId: string): FixtureRow[] {
  return db
    .prepare('SELECT * FROM tournament_fixtures WHERE tournament_id = ? ORDER BY seq ASC, rowid ASC')
    .all(tournamentId) as unknown as FixtureRow[];
}

function getFixtureRow(tournamentId: string, fixtureId: string): FixtureRow | null {
  return (
    (db
      .prepare('SELECT * FROM tournament_fixtures WHERE tournament_id = ? AND id = ?')
      .get(tournamentId, fixtureId) as FixtureRow | undefined) ?? null
  );
}

function updateFixtureRow(fixtureId: string, fields: Partial<Record<keyof FixtureRow, unknown>>): void {
  const allowed: Array<keyof FixtureRow> = [
    'home_id',
    'away_id',
    'winner_id',
    'auto_winner_id',
    'override_winner_id',
    'status',
    'match_id',
    'game_id',
    'options',
    'note',
  ];
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const key of allowed) {
    if (key in fields) {
      sets.push(`${key} = ?`);
      values.push(fields[key]);
    }
  }
  sets.push('updated_at = ?');
  values.push(Date.now());
  values.push(fixtureId);
  if (sets.length === 0) return;
  db.prepare(`UPDATE tournament_fixtures SET ${sets.join(', ')} WHERE id = ?`).run(...(values as never[]));
}

function defaultGameName(gameId: string): string {
  try {
    return getGame(gameId).meta.name;
  } catch {
    return gameId;
  }
}

function summaryOf(row: TournamentRow): TournamentSummary {
  const entryCount = (
    db.prepare('SELECT COUNT(*) AS n FROM tournament_entries WHERE tournament_id = ?').get(row.id) as { n: number }
  ).n;
  const teamCount = (
    db.prepare('SELECT COUNT(*) AS n FROM tournament_teams WHERE tournament_id = ?').get(row.id) as { n: number }
  ).n;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    format: row.format,
    participantType: row.participant_type,
    stage: row.stage,
    autoCreate: row.auto_create !== 0,
    defaultGameId: row.default_game_id as TournamentSummary['defaultGameId'],
    defaultGameName: defaultGameName(row.default_game_id),
    defaultOptions: parseJson<GameOptionValues>(row.default_options, {}),
    matchNote: row.match_note,
    config: parseConfig(row.config),
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    entryCount,
    teamCount,
  };
}

function validateScheduleGame(gameId: string, rawOptions: unknown): { gameId: string; options: GameOptionValues } {
  const engine = getGame(gameId);
  const options = matches.validateOptions(engine, rawOptions);
  const players = matches.expectedPlayersOf(engine, {
    expected_players: null,
    options: JSON.stringify(options),
  });
  if (players !== 2) {
    throw new AppError('invalid_game', '赛程对局必须是恰好 2 人对战的游戏', 400);
  }
  return { gameId, options };
}

function validateFormatConfig(format: TournamentFormat, config: TournamentConfig): TournamentConfig {
  const out: TournamentConfig = {};
  if (config.thirdPlace !== undefined) {
    if (typeof config.thirdPlace !== 'boolean') throw new AppError('invalid_config', '季军赛设置不合法', 400);
    out.thirdPlace = config.thirdPlace;
  }
  if (config.swissRounds !== undefined) {
    if (!Number.isInteger(config.swissRounds) || config.swissRounds < 1 || config.swissRounds > 30) {
      throw new AppError('invalid_config', '瑞士轮轮数须为 1–30 的整数', 400);
    }
    out.swissRounds = config.swissRounds;
  }
  if (format !== 'single_elimination' && format !== 'double_elimination' && out.thirdPlace !== undefined) {
    throw new AppError('invalid_config', '只有淘汰赛支持季军赛', 400);
  }
  if (format !== 'swiss' && out.swissRounds !== undefined) {
    throw new AppError('invalid_config', '只有瑞士轮支持自定义轮数', 400);
  }
  return out;
}

function formatParticipantType(format: TournamentFormat, participantType: TournamentParticipantType): void {
  if (!FORMAT_META[format]) throw new AppError('invalid_format', '未知赛制', 400);
  if (format === 'free') return; // 自由模式支持个人/团队
  if (format === 'team_arena') {
    if (participantType !== 'team') throw new AppError('invalid_participant_type', '擂台赛必须是团队赛', 400);
    return;
  }
  if (participantType !== 'solo') throw new AppError('invalid_participant_type', '该赛制只支持个人赛', 400);
}

export interface CreateTournamentInput {
  name: unknown;
  description?: unknown;
  format: unknown;
  participantType?: unknown;
  autoCreate?: unknown;
  defaultGameId: unknown;
  defaultOptions?: unknown;
  matchNote?: unknown;
  config?: unknown;
  teams?: unknown;
}

export function createTournament(user: UserRow, input: CreateTournamentInput): TournamentSummary {
  requireAdmin(user);
  const name = cleanText(input.name, TEXT_LIMITS.name);
  if (!name) throw new AppError('invalid_name', '请填写比赛名称', 400);
  const format = input.format as TournamentFormat;
  const participantType = (input.participantType ?? 'solo') as TournamentParticipantType;
  if (participantType !== 'solo' && participantType !== 'team') {
    throw new AppError('invalid_participant_type', '参赛类型不合法', 400);
  }
  formatParticipantType(format, participantType);
  const defaultGameId = String(input.defaultGameId ?? '');
  if (!defaultGameId) throw new AppError('invalid_game', '请选择默认游戏', 400);
  const schedule = format === 'free'
    ? { gameId: defaultGameId, options: matches.validateOptions(getGame(defaultGameId), input.defaultOptions) }
    : validateScheduleGame(defaultGameId, input.defaultOptions);
  const config = validateFormatConfig(format, (input.config ?? {}) as TournamentConfig);
  const description = cleanMultiline(input.description, TEXT_LIMITS.description);
  const matchNote = cleanText(input.matchNote, TEXT_LIMITS.note);
  const autoCreate = input.autoCreate === undefined ? true : input.autoCreate === true || input.autoCreate === 'true';

  const teamNames: string[] = [];
  if (input.teams !== undefined) {
    if (!Array.isArray(input.teams)) throw new AppError('invalid_teams', '队伍名单不合法', 400);
    for (const raw of input.teams) {
      const teamName = cleanText(typeof raw === 'string' ? raw : (raw as { name?: unknown } | null)?.name, TEXT_LIMITS.team);
      if (!teamName) continue;
      if (!teamNames.includes(teamName)) teamNames.push(teamName);
    }
    if (teamNames.length > MAX_TEAMS) throw new AppError('invalid_teams', '队伍过多', 400);
  }
  if (participantType === 'solo' && teamNames.length > 0) {
    throw new AppError('invalid_teams', '个人赛不能设置队伍', 400);
  }

  const now = Date.now();
  const id = newId('trn');
  const code = uniqueCode();
  tx(() => {
    db.prepare(
      `INSERT INTO tournaments
         (id, code, name, description, format, participant_type, stage, auto_create,
          default_game_id, default_options, match_note, config, final_ranks, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'registration', ?, ?, ?, ?, ?, '[]', ?, ?)`,
    ).run(
      id,
      code,
      name,
      description,
      format,
      participantType,
      autoCreate ? 1 : 0,
      schedule.gameId,
      JSON.stringify(schedule.options),
      matchNote,
      JSON.stringify(config),
      user.id,
      now,
    );
    for (const teamName of teamNames) {
      db.prepare(
        'INSERT INTO tournament_teams (id, tournament_id, name, created_at) VALUES (?, ?, ?, ?)',
      ).run(newId('ttm'), id, teamName, now);
    }
  });
  return summaryOf(requireTournament(id));
}

export interface UpdateTournamentInput {
  name?: unknown;
  description?: unknown;
  autoCreate?: unknown;
  defaultGameId?: unknown;
  defaultOptions?: unknown;
  matchNote?: unknown;
  config?: unknown;
}

export function updateTournament(user: UserRow, id: string, input: UpdateTournamentInput): TournamentSummary {
  requireAdmin(user);
  const row = requireTournament(id);
  const now = Date.now();
  const sets: string[] = [];
  const values: unknown[] = [];
  if (input.name !== undefined) {
    const name = cleanText(input.name, TEXT_LIMITS.name);
    if (!name) throw new AppError('invalid_name', '请填写比赛名称', 400);
    sets.push('name = ?');
    values.push(name);
  }
  if (input.description !== undefined) {
    sets.push('description = ?');
    values.push(cleanMultiline(input.description, TEXT_LIMITS.description));
  }
  if (input.matchNote !== undefined) {
    sets.push('match_note = ?');
    values.push(cleanText(input.matchNote, TEXT_LIMITS.note));
  }
  if (input.autoCreate !== undefined) {
    if (row.stage !== 'registration') throw new AppError('wrong_stage', '比赛已开始，不能改建房方式', 409);
    sets.push('auto_create = ?');
    values.push(input.autoCreate === true || input.autoCreate === 'true' ? 1 : 0);
  }
  if (input.defaultGameId !== undefined || input.defaultOptions !== undefined) {
    if (row.stage !== 'registration') throw new AppError('wrong_stage', '比赛已开始，不能改默认游戏', 409);
    const gameId = String(input.defaultGameId ?? row.default_game_id);
    const raw =
      input.defaultOptions !== undefined
        ? input.defaultOptions
        : parseJson<GameOptionValues>(row.default_options, {});
    if (row.format === 'free') {
      sets.push('default_game_id = ?', 'default_options = ?');
      values.push(gameId, JSON.stringify(matches.validateOptions(getGame(gameId), raw)));
    } else {
      const schedule = validateScheduleGame(gameId, raw);
      sets.push('default_game_id = ?', 'default_options = ?');
      values.push(schedule.gameId, JSON.stringify(schedule.options));
    }
  }
  if (input.config !== undefined) {
    if (row.stage !== 'registration') throw new AppError('wrong_stage', '比赛已开始，不能改赛制设置', 409);
    const config = validateFormatConfig(row.format, input.config as TournamentConfig);
    sets.push('config = ?');
    values.push(JSON.stringify(config));
  }
  if (sets.length > 0) {
    values.push(id);
    db.prepare(`UPDATE tournaments SET ${sets.join(', ')} WHERE id = ?`).run(...(values as never[]));
  }
  return summaryOf(requireTournament(id));
}

export function deleteTournament(user: UserRow, id: string): { ok: true } {
  requireAdmin(user);
  const row = requireTournament(id);
  requireStage(row, 'registration', '只有报名阶段的比赛可以删除');
  const matchesCount = db.prepare('SELECT COUNT(*) AS n FROM matches WHERE tournament_id = ?').get(id) as {
    n: number;
  };
  if (matchesCount.n > 0) throw new AppError('wrong_stage', '这场比赛已经产生对局，不能删除', 409);
  db.prepare('DELETE FROM tournaments WHERE id = ?').run(id);
  return { ok: true };
}

export function listTournaments(user: UserRow | null): TournamentListView {
  const rows = db.prepare('SELECT * FROM tournaments ORDER BY created_at DESC, rowid DESC').all() as unknown as TournamentRow[];
  return { tournaments: rows.map(summaryOf), isAdmin: isTournamentAdmin(user) };
}

export function addTeam(user: UserRow, tournamentId: string, rawName: unknown): TournamentView {
  requireAdmin(user);
  const row = requireTournament(tournamentId);
  requireStage(row, 'registration', '只有报名阶段可以调整队伍');
  const name = cleanText(rawName, TEXT_LIMITS.team);
  if (!name) throw new AppError('invalid_team', '请填写队伍名', 400);
  const teams = listTeamRows(tournamentId);
  if (teams.length >= MAX_TEAMS) throw new AppError('invalid_team', '队伍过多', 400);
  if (teams.some((team) => team.name === name)) throw new AppError('invalid_team', '队伍名重复', 400);
  db.prepare('INSERT INTO tournament_teams (id, tournament_id, name, created_at) VALUES (?, ?, ?, ?)').run(
    newId('ttm'),
    tournamentId,
    name,
    Date.now(),
  );
  return getTournamentView(user, tournamentId);
}

export function renameTeam(user: UserRow, tournamentId: string, teamId: string, rawName: unknown): TournamentView {
  requireAdmin(user);
  const row = requireTournament(tournamentId);
  requireStage(row, 'registration', '只有报名阶段可以调整队伍');
  const name = cleanText(rawName, TEXT_LIMITS.team);
  if (!name) throw new AppError('invalid_team', '请填写队伍名', 400);
  const teams = listTeamRows(tournamentId);
  if (!teams.some((team) => team.id === teamId)) throw new AppError('team_not_found', '队伍不存在', 404);
  if (teams.some((team) => team.id !== teamId && team.name === name)) {
    throw new AppError('invalid_team', '队伍名重复', 400);
  }
  db.prepare('UPDATE tournament_teams SET name = ? WHERE id = ? AND tournament_id = ?').run(name, teamId, tournamentId);
  return getTournamentView(user, tournamentId);
}

export function deleteTeam(user: UserRow, tournamentId: string, teamId: string): TournamentView {
  requireAdmin(user);
  const row = requireTournament(tournamentId);
  requireStage(row, 'registration', '只有报名阶段可以调整队伍');
  db.prepare('DELETE FROM tournament_teams WHERE id = ? AND tournament_id = ?').run(teamId, tournamentId);
  return getTournamentView(user, tournamentId);
}

export function assignEntryTeam(
  user: UserRow,
  tournamentId: string,
  entryId: string,
  teamId: string | null,
): TournamentView {
  requireAdmin(user);
  const row = requireTournament(tournamentId);
  requireStage(row, 'registration', '只有报名阶段可以分配队伍');
  if (row.participant_type !== 'team') throw new AppError('invalid_teams', '个人赛不能分配队伍', 400);
  const entry = listEntryRows(tournamentId).find((e) => e.id === entryId);
  if (!entry) throw new AppError('entry_not_found', '报名不存在', 404);
  if (teamId !== null) {
    const team = listTeamRows(tournamentId).find((t) => t.id === teamId);
    if (!team) throw new AppError('team_not_found', '队伍不存在', 404);
  }
  db.prepare('UPDATE tournament_entries SET team_id = ? WHERE id = ? AND tournament_id = ?').run(
    teamId,
    entryId,
    tournamentId,
  );
  return getTournamentView(user, tournamentId);
}

export function removeEntry(user: UserRow, tournamentId: string, entryId: string): TournamentView {
  requireAdmin(user);
  const row = requireTournament(tournamentId);
  requireStage(row, 'registration', '只有报名阶段可以移除报名');
  db.prepare('DELETE FROM tournament_entries WHERE id = ? AND tournament_id = ?').run(entryId, tournamentId);
  return getTournamentView(user, tournamentId);
}

export function registerForTournament(
  user: UserRow,
  tournamentId: string,
  rawTeamId: unknown,
): TournamentView {
  const row = requireTournament(tournamentId);
  requireStage(row, 'registration', '报名已截止');
  if (!user.username) throw new AppError('account_required', '报名需要注册账号', 403);
  const teamId = typeof rawTeamId === 'string' && rawTeamId ? rawTeamId : null;
  const entries = listEntryRows(tournamentId);
  if (entries.some((entry) => entry.user_id === user.id)) {
    throw new AppError('already_registered', '你已经报名了这个比赛', 409);
  }
  if (entries.length >= MAX_ENTRIES) throw new AppError('too_many_entries', '报名人数已满', 409);
  if (teamId !== null) {
    if (row.participant_type !== 'team') throw new AppError('invalid_teams', '个人赛不能选队伍', 400);
    if (!listTeamRows(tournamentId).some((team) => team.id === teamId)) {
      throw new AppError('team_not_found', '队伍不存在', 404);
    }
  }
  db.prepare(
    'INSERT INTO tournament_entries (id, tournament_id, user_id, team_id, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(newId('ten'), tournamentId, user.id, teamId, Date.now());
  return getTournamentView(user, tournamentId);
}

export function withdrawFromTournament(user: UserRow, tournamentId: string): TournamentView {
  const row = requireTournament(tournamentId);
  requireStage(row, 'registration', '报名已截止，不能退赛');
  const entry = listEntryRows(tournamentId).find((e) => e.user_id === user.id);
  if (!entry) throw new AppError('not_registered', '你还没有报名这个比赛', 404);
  db.prepare('DELETE FROM tournament_entries WHERE id = ?').run(entry.id);
  return getTournamentView(user, tournamentId);
}

function insertFixture(
  tournament: TournamentRow,
  seq: number,
  plan: FixturePlan,
  overrides: { gameId?: string; options?: unknown; note?: string } = {},
): void {
  const now = Date.now();
  const gameId = overrides.gameId ?? tournament.default_game_id;
  const options =
    overrides.options !== undefined
      ? JSON.stringify(overrides.options)
      : tournament.default_options;
  db.prepare(
    `INSERT INTO tournament_fixtures
       (id, tournament_id, seq, round, stage, label, home_id, away_id, home_src, away_src,
        winner_id, auto_winner_id, override_winner_id, status, match_id, game_id, options, note,
        created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 'pending', NULL, ?, ?, ?, ?, ?)`,
  ).run(
    plan.id,
    tournament.id,
    seq,
    plan.round,
    plan.stage,
    plan.label,
    plan.homeId,
    plan.awayId,
    plan.homeSrc,
    plan.awaySrc,
    gameId,
    options,
    overrides.note ?? tournament.match_note,
    now,
    now,
  );
}

function nextSeq(fixtures: FixtureRow[]): number {
  return fixtures.reduce((max, fixture) => Math.max(max, fixture.seq), 0) + 1;
}

function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** 给没有队伍的「接受调剂」报名者按人数均衡分配到现有队伍（开始比赛时调用）。 */
function assignFlexibleEntries(tournamentId: string): void {
  const teams = listTeamRows(tournamentId);
  if (teams.length === 0) return;
  const entries = listEntryRows(tournamentId);
  const counts = new Map<string, number>(teams.map((team) => [team.id, 0]));
  for (const entry of entries) {
    if (entry.team_id && counts.has(entry.team_id)) {
      counts.set(entry.team_id, (counts.get(entry.team_id) ?? 0) + 1);
    }
  }
  for (const entry of entries) {
    if (entry.team_id) continue;
    const target = teams.slice().sort((a, b) => {
      const diff = (counts.get(a.id) ?? 0) - (counts.get(b.id) ?? 0);
      if (diff !== 0) return diff;
      return a.created_at - b.created_at;
    })[0]!;
    db.prepare('UPDATE tournament_entries SET team_id = ? WHERE id = ?').run(target.id, entry.id);
    counts.set(target.id, (counts.get(target.id) ?? 0) + 1);
  }
}

export function startTournament(user: UserRow, id: string): TournamentView {
  requireAdmin(user);
  const row = requireTournament(id);
  requireStage(row, 'registration', '比赛已经开始或结束');
  const rawEntries = listEntryRows(id);
  if (rawEntries.length < 2) throw new AppError('not_enough_entries', '至少需要 2 名参赛者', 400);

  if (row.participant_type === 'team') {
    const teams = listTeamRows(id);
    if (teams.length === 0) throw new AppError('no_teams', '团队赛需要先创建队伍', 400);
    assignFlexibleEntries(id);
    const entries = listEntryRows(id);
    if (entries.some((entry) => !entry.team_id)) {
      // 正常情况下已全部分配；兜底提示。
      throw new AppError('unassigned_entries', '还有参赛者没有分配队伍', 400);
    }
    if (row.format === 'team_arena') {
      if (teams.length !== 2) throw new AppError('invalid_teams', '擂台赛必须恰好 2 支队伍', 400);
      for (const team of teams) {
        if (!entries.some((entry) => entry.team_id === team.id)) {
          throw new AppError('invalid_teams', '每支队伍至少需要 1 名参赛者', 400);
        }
      }
    } else if (teams.length < 2) {
      throw new AppError('invalid_teams', '团队赛至少需要 2 支队伍', 400);
    }
  }

  const entries = listEntryRows(id);
  const entryIds = entries.map((entry) => entry.id);
  const nextId = () => newId('fix');
  const plans: FixturePlan[] = [];
  if (row.format === 'single_elimination') {
    plans.push(...buildSingleElimination(entryIds, { thirdPlace: parseConfig(row.config).thirdPlace }, nextId));
  } else if (row.format === 'double_elimination') {
    plans.push(...buildDoubleElimination(entryIds, nextId));
  } else if (row.format === 'swiss') {
    const plan = swissPairings(entryIds, [], 1);
    for (const [home, away] of plan.pairs) {
      plans.push({
        id: nextId(),
        round: 1,
        stage: 'main',
        label: '第 1 轮',
        homeId: home,
        awayId: away,
        homeSrc: null,
        awaySrc: null,
      });
    }
    if (plan.bye) {
      plans.push({
        id: nextId(),
        round: 1,
        stage: 'main',
        label: '第 1 轮 · 轮空',
        homeId: plan.bye,
        awayId: null,
        homeSrc: null,
        awaySrc: null,
      });
    }
  } else if (row.format === 'team_arena') {
    const teams = listTeamRows(id);
    const firstOf = (teamId: string) => entries.filter((entry) => entry.team_id === teamId)[0]!;
    plans.push({
      id: nextId(),
      round: 1,
      stage: 'arena',
      label: '擂台 第 1 场',
      homeId: firstOf(teams[0]!.id).id,
      awayId: firstOf(teams[1]!.id).id,
      homeSrc: null,
      awaySrc: null,
    });
  }

  const now = Date.now();
  tx(() => {
    let seq = 1;
    for (const plan of plans) insertFixture(row, seq++, plan);
    db.prepare("UPDATE tournaments SET stage = 'running', started_at = ? WHERE id = ?").run(now, id);
  });
  reconcileTournament(id);
  return getTournamentView(user, id);
}

export function finishTournament(user: UserRow, id: string): TournamentView {
  requireAdmin(user);
  const row = requireTournament(id);
  requireStage(row, 'running', '比赛当前不在进行中');
  const entries = listEntryRows(id);
  const fixtures = listFixtureRows(id);
  if (row.format === 'free') {
    const stored = parseRankInput(row.final_ranks, row.id, entries, listTeamRows(id));
    if (stored.length === 0) throw new AppError('final_ranks_required', '请先填写最终名次', 400);
    db.prepare("UPDATE tournaments SET stage = 'finished', finished_at = ? WHERE id = ?").run(Date.now(), id);
    return getTournamentView(user, id);
  }
  const ranks = computeRanks(row, entries, fixtures);
  db.prepare("UPDATE tournaments SET stage = 'finished', finished_at = ?, final_ranks = ? WHERE id = ?").run(
    Date.now(),
    JSON.stringify(ranks.map((name, index) => ({ key: name, rank: index + 1, note: '' }))),
    id,
  );
  return getTournamentView(user, id);
}

function parseRankInput(
  raw: string,
  tournamentId: string,
  entries: EntryRow[],
  teams: TeamRow[],
): Array<{ key: string; rank: number; note: string }> {
  const parsed = parseJson<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  const teamKeys = new Set(teams.map((team) => team.id));
  const entryKeys = new Set(entries.map((entry) => entry.id));
  const valid = (key: string) => (teamKeys.size > 0 ? teamKeys.has(key) : entryKeys.has(key));
  const out: Array<{ key: string; rank: number; note: string }> = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const value = item as Record<string, unknown>;
    if (typeof value.key !== 'string' || !valid(value.key)) continue;
    if (typeof value.rank !== 'number' || !Number.isInteger(value.rank) || value.rank < 1) continue;
    if (out.some((existing) => existing.key === value.key)) continue;
    out.push({
      key: value.key,
      rank: value.rank,
      note: typeof value.note === 'string' ? value.note.slice(0, TEXT_LIMITS.note) : '',
    });
  }
  out.sort((a, b) => a.rank - b.rank);
  return out;
}

function computeRanks(row: TournamentRow, entries: EntryRow[], fixtures: FixtureRow[]): string[] {
  const ids = entries.map((entry) => entry.id);
  if (row.format === 'swiss') {
    return swissRankings(
      ids,
      fixtures.map((fixture) => ({
        homeId: fixture.home_id,
        awayId: fixture.away_id,
        winnerId: fixture.winner_id,
      })),
    );
  }
  if (row.format === 'single_elimination' || row.format === 'double_elimination') {
    const ordered = bracketRankings(
      ids,
      fixtures.map((fixture) => ({
        homeId: fixture.home_id,
        awayId: fixture.away_id,
        winnerId: fixture.winner_id,
        round: fixture.round,
        stage: fixture.stage,
      })),
      row.format,
    );
    return ordered;
  }
  if (row.format === 'team_arena') {
    const teams = listTeamRows(row.id);
    const last = fixtures.slice().reverse().find((fixture) => fixture.status === 'finished' && fixture.winner_id);
    const entryById = new Map(entries.map((entry) => [entry.id, entry]));
    const championTeam = last && last.winner_id ? entryById.get(last.winner_id)?.team_id ?? null : null;
    return teams
      .slice()
      .sort((a, b) => {
        if (a.id === championTeam) return -1;
        if (b.id === championTeam) return 1;
        return a.created_at - b.created_at;
      })
      .map((team) => team.id);
  }
  return [];
}

export function setFinalRanks(
  user: UserRow,
  tournamentId: string,
  raw: unknown,
): TournamentView {
  requireAdmin(user);
  const row = requireTournament(tournamentId);
  if (row.format !== 'free') throw new AppError('invalid_format', '只有自由模式可以填写最终名次', 400);
  requireStage(row, 'running', '只有比赛进行中可以填写最终名次');
  const entries = listEntryRows(tournamentId);
  const teams = listTeamRows(tournamentId);
  const keys = row.participant_type === 'team' ? teams.map((team) => team.id) : entries.map((entry) => entry.id);
  const list = Array.isArray(raw) ? raw : [];
  const cleaned: Array<{ key: string; rank: number; note: string }> = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const value = item as Record<string, unknown>;
    if (typeof value.key !== 'string' || !keys.includes(value.key)) {
      throw new AppError('invalid_ranks', '名次里的参赛者不存在', 400);
    }
    if (typeof value.rank !== 'number' || !Number.isInteger(value.rank) || value.rank < 1) {
      throw new AppError('invalid_ranks', '名次必须是正整数', 400);
    }
    if (cleaned.some((existing) => existing.key === value.key)) {
      throw new AppError('invalid_ranks', '同一个参赛者重复填写名次', 400);
    }
    cleaned.push({
      key: value.key,
      rank: value.rank,
      note: cleanText(value.note, TEXT_LIMITS.note),
    });
  }
  cleaned.sort((a, b) => a.rank - b.rank);
  db.prepare('UPDATE tournaments SET final_ranks = ? WHERE id = ?').run(JSON.stringify(cleaned), tournamentId);
  return getTournamentView(user, tournamentId);
}

/** 管理员在比赛页强制终止某场对局（之后需手动填结果 / 改判）。 */
export function abortFixtureMatch(user: UserRow, tournamentId: string, fixtureId: string): TournamentView {
  requireAdmin(user);
  const row = requireTournament(tournamentId);
  requireStage(row, 'running', '比赛不在进行中');
  const fixture = getFixtureRow(tournamentId, fixtureId);
  if (!fixture) throw new AppError('fixture_not_found', '场次不存在', 404);
  if (!fixture.match_id) throw new AppError('no_match', '这场还没有对局', 409);
  matches.forceAbortMatch(fixture.match_id);
  reconcileTournament(tournamentId);
  return getTournamentView(user, tournamentId);
}

export function updateFixtureSettings(
  user: UserRow,
  tournamentId: string,
  fixtureId: string,
  input: { gameId?: unknown; options?: unknown; note?: unknown },
): TournamentView {
  requireAdmin(user);
  const row = requireTournament(tournamentId);
  requireStage(row, 'running', '只有比赛进行中可以调整场次');
  const fixture = getFixtureRow(tournamentId, fixtureId);
  if (!fixture) throw new AppError('fixture_not_found', '场次不存在', 404);
  if (fixture.match_id) throw new AppError('fixture_started', '这场已经创建了对局，不能再改设置', 409);
  if (fixture.status === 'finished' || fixture.status === 'void') {
    throw new AppError('fixture_finished', '这场的赛果已经确定', 409);
  }
  const gameId = input.gameId !== undefined ? String(input.gameId) : fixture.game_id ?? row.default_game_id;
  const rawOptions =
    input.options !== undefined
      ? input.options
      : parseJson<GameOptionValues>(fixture.options, parseJson<GameOptionValues>(row.default_options, {}));
  const schedule = validateScheduleGame(gameId, rawOptions);
  const fields: Partial<Record<keyof FixtureRow, unknown>> = {
    game_id: schedule.gameId,
    options: JSON.stringify(schedule.options),
  };
  if (input.note !== undefined) fields.note = cleanText(input.note, TEXT_LIMITS.note);
  updateFixtureRow(fixtureId, fields);
  return getTournamentView(user, tournamentId);
}

/** 管理员手动判胜/改判。winnerEntryId 为 null 表示清除改判。 */
export function setFixtureResult(
  user: UserRow,
  tournamentId: string,
  fixtureId: string,
  winnerEntryId: string | null,
): TournamentView {
  requireAdmin(user);
  const row = requireTournament(tournamentId);
  requireStage(row, 'running', '只有比赛进行中可以改判');
  const fixture = getFixtureRow(tournamentId, fixtureId);
  if (!fixture) throw new AppError('fixture_not_found', '场次不存在', 404);
  if (winnerEntryId !== null) {
    if (!fixture.home_id || !fixture.away_id) {
      throw new AppError('fixture_not_ready', '这场的双方还没有确定', 409);
    }
    if (winnerEntryId !== fixture.home_id && winnerEntryId !== fixture.away_id) {
      throw new AppError('invalid_winner', '胜者必须是这场的两名选手之一', 400);
    }
    // 终止还没结束的对局（管理员在比赛页「终止对局并手动判胜」）。
    if (fixture.match_id) {
      const match = matches.getMatchRow(fixture.match_id);
      if (match && match.status !== 'finished') matches.forceAbortMatch(fixture.match_id);
    }
  }
  updateFixtureRow(fixtureId, { override_winner_id: winnerEntryId });
  updateFixtureRow(fixtureId, { winner_id: winnerEntryId });
  rollbackDependents(row, fixture);
  reconcileTournament(tournamentId);
  return getTournamentView(user, tournamentId);
}

function abortOrDetachMatch(matchId: string | null): void {
  if (!matchId) return;
  const match = matches.getMatchRow(matchId);
  if (!match) return;
  if (match.status !== 'finished') matches.forceAbortMatch(matchId);
  matches.detachTournamentMatch(matchId);
}

/** 清除某个场次的全部下游结果（改判后回滚用）。 */
function rollbackDependents(tournament: TournamentRow, changed: FixtureRow): void {
  const fixtures = listFixtureRows(tournament.id);
  if (tournament.format === 'swiss' || tournament.format === 'team_arena') {
    const toDelete =
      tournament.format === 'swiss'
        ? fixtures.filter((fixture) => fixture.round > changed.round)
        : fixtures.filter((fixture) => fixture.seq > changed.seq);
    for (const fixture of toDelete) {
      abortOrDetachMatch(fixture.match_id);
      db.prepare('DELETE FROM tournament_fixtures WHERE id = ?').run(fixture.id);
    }
    return;
  }
  // 淘汰/双败：按来源递归找出所有下游场次，清空其人名与赛果（保留结构）。
  const ids = new Set<string>([changed.id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const fixture of fixtures) {
      if (ids.has(fixture.id)) continue;
      const refs = [fixture.home_src, fixture.away_src].filter((src): src is string => !!src).map((src) => src.slice(2));
      if (refs.some((ref) => ids.has(ref))) {
        ids.add(fixture.id);
        grew = true;
      }
    }
  }
  for (const fixture of fixtures) {
    if (fixture.id === changed.id || !ids.has(fixture.id)) continue;
    abortOrDetachMatch(fixture.match_id);
    const homeId = fixture.home_src ? null : fixture.home_id;
    const awayId = fixture.away_src ? null : fixture.away_id;
    updateFixtureRow(fixture.id, {
      match_id: null,
      home_id: homeId,
      away_id: awayId,
      auto_winner_id: null,
      override_winner_id: null,
      winner_id: null,
      status: 'pending',
    });
  }
}

function resolveSource(
  src: string,
  fixturesById: Map<string, FixtureRow>,
): { resolved: boolean; value: string | null } {
  const kind = src.slice(0, 1);
  const id = src.slice(2);
  const upstream = fixturesById.get(id);
  if (!upstream) return { resolved: false, value: null };
  if (upstream.status === 'void') return { resolved: true, value: null };
  if (upstream.status !== 'finished' || !upstream.winner_id) return { resolved: false, value: null };
  if (kind === 'W') return { resolved: true, value: upstream.winner_id };
  const loser = upstream.winner_id === upstream.home_id ? upstream.away_id : upstream.home_id;
  return { resolved: true, value: loser };
}

function winnerEntryOfMatch(matchId: string, entries: EntryRow[]): string | null {
  const match = matches.getMatchRow(matchId);
  if (!match || match.status !== 'finished' || match.winner_seat == null || match.winner_known === 0) return null;
  const seats = matches.listSeats(matchId);
  const seat = seats.find((item) => item.seat === match.winner_seat);
  if (!seat) return null;
  return entries.find((entry) => entry.user_id === seat.user_id)?.id ?? null;
}

function matchOfRow(matchId: string): matches.MatchRow | null;
function matchOfRow(matchId: string | null): matches.MatchRow | null {
  if (!matchId) return null;
  return matches.getMatchRow(matchId);
}

export function reconcileTournament(tournamentId: string): void {
  if (processing.has(tournamentId)) return;
  processing.add(tournamentId);
  try {
    for (let pass = 0; pass < 24; pass++) {
      const tournament = getTournamentRow(tournamentId);
      if (!tournament || tournament.format === 'free') return;
      if (tournament.stage === 'registration') return;
      const entries = listEntryRows(tournamentId);
      let fixtures = listFixtureRows(tournamentId);
      let byId = new Map(fixtures.map((fixture) => [fixture.id, fixture]));
      let changed = false;

      // 1. 解析来源并把已确定的赛果落位。
      for (const fixture of fixtures) {
        const homeSrc = fixture.home_src
          ? resolveSource(fixture.home_src, byId)
          : { resolved: true, value: fixture.home_id };
        const awaySrc = fixture.away_src
          ? resolveSource(fixture.away_src, byId)
          : { resolved: true, value: fixture.away_id };
        if (!homeSrc.resolved || !awaySrc.resolved) {
          if (
            fixture.status !== 'pending' ||
            fixture.auto_winner_id !== null ||
            (fixture.winner_id !== null && fixture.override_winner_id === null)
          ) {
            updateFixtureRow(fixture.id, {
              status: 'pending',
              auto_winner_id: null,
              winner_id: fixture.override_winner_id,
            });
            changed = true;
            break;
          }
          continue;
        }
        const home = homeSrc.value;
        const away = awaySrc.value;
        if (home !== fixture.home_id || away !== fixture.away_id) {
          if (fixture.match_id) abortOrDetachMatch(fixture.match_id);
          updateFixtureRow(fixture.id, {
            home_id: home,
            away_id: away,
            auto_winner_id: null,
            winner_id: fixture.override_winner_id,
            match_id: null,
            status: fixture.override_winner_id ? 'finished' : 'pending',
          });
          changed = true;
          break;
        }
        let auto: string | null = null;
        let status: TournamentFixtureStatus;
        if (home === null && away === null) {
          status = 'void';
        } else if (home === null || away === null) {
          status = 'finished';
          auto = home ?? away;
        } else if (fixture.match_id) {
          const match = matchOfRow(fixture.match_id);
          if (!match) {
            updateFixtureRow(fixture.id, { match_id: null });
            changed = true;
            break;
          }
          if (match.status === 'finished') {
            auto = winnerEntryOfMatch(match.id, entries);
            status = auto || fixture.override_winner_id ? 'finished' : 'awaiting';
          } else {
            status = 'active';
          }
        } else {
          status = fixture.override_winner_id ? 'finished' : 'ready';
        }
        const winner = fixture.override_winner_id ?? auto;
        if (
          status !== fixture.status ||
          auto !== fixture.auto_winner_id ||
          winner !== fixture.winner_id
        ) {
          updateFixtureRow(fixture.id, { status, auto_winner_id: auto, winner_id: winner });
          changed = true;
          break;
        }
      }
      if (changed) continue;

      // 2. 赛制特定的推进。
      fixtures = listFixtureRows(tournamentId);
      byId = new Map(fixtures.map((fixture) => [fixture.id, fixture]));
      const config = parseConfig(tournament.config);
      if (tournament.format === 'double_elimination') {
        const gf = fixtures.find((fixture) => fixture.stage === 'grand_final');
        const reset = fixtures.find((fixture) => fixture.stage === 'grand_final_reset');
        const needReset =
          !!gf && gf.status === 'finished' && !!gf.winner_id && gf.winner_id === gf.away_id;
        if (needReset && !reset) {
          insertFixture(tournament, nextSeq(fixtures), {
            id: newId('fix'),
            round: gf.round,
            stage: 'grand_final_reset',
            label: '总决赛加赛',
            homeId: null,
            awayId: null,
            homeSrc: `W:${gf.id}`,
            awaySrc: `L:${gf.id}`,
          });
          continue;
        }
        if (!needReset && reset) {
          abortOrDetachMatch(reset.match_id);
          db.prepare('DELETE FROM tournament_fixtures WHERE id = ?').run(reset.id);
          continue;
        }
      }
      if (tournament.format === 'swiss') {
        const maxRound = fixtures.reduce((max, fixture) => Math.max(max, fixture.round), 0);
        const current = fixtures.filter((fixture) => fixture.round === maxRound);
        const allResolved =
          current.length > 0 && current.every((fixture) => fixture.status === 'finished' || fixture.status === 'void');
        const total = swissRoundCount(entries.length, config.swissRounds);
        if (allResolved && maxRound < total) {
          const previous: SwissFixtureData[] = fixtures.map((fixture) => ({
            homeId: fixture.home_id,
            awayId: fixture.away_id,
            winnerId: fixture.winner_id,
          }));
          const plan = swissPairings(entries.map((entry) => entry.id), previous, maxRound + 1);
          let seq = nextSeq(fixtures);
          for (const [home, away] of plan.pairs) {
            insertFixture(tournament, seq++, {
              id: newId('fix'),
              round: maxRound + 1,
              stage: 'main',
              label: `第 ${maxRound + 1} 轮`,
              homeId: home,
              awayId: away,
              homeSrc: null,
              awaySrc: null,
            });
          }
          if (plan.bye) {
            insertFixture(tournament, seq++, {
              id: newId('fix'),
              round: maxRound + 1,
              stage: 'main',
              label: `第 ${maxRound + 1} 轮 · 轮空`,
              homeId: plan.bye,
              awayId: null,
              homeSrc: null,
              awaySrc: null,
            });
          }
          continue;
        }
      }
      if (tournament.format === 'team_arena') {
        const latest = fixtures[fixtures.length - 1];
        if (latest && latest.status === 'finished' && latest.winner_id) {
          const eliminated = new Set<string>();
          for (const fixture of fixtures) {
            if (fixture.winner_id && fixture.home_id && fixture.away_id) {
              eliminated.add(fixture.winner_id === fixture.home_id ? fixture.away_id : fixture.home_id);
            }
          }
          const loserId = latest.winner_id === latest.home_id ? latest.away_id : latest.home_id;
          const entryById = new Map(entries.map((entry) => [entry.id, entry]));
          const loserTeam = loserId ? entryById.get(loserId)?.team_id ?? null : null;
          const nextPlayer = entries
            .filter((entry) => entry.team_id === loserTeam && !eliminated.has(entry.id))
            .sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id))[0];
          if (nextPlayer) {
            insertFixture(tournament, nextSeq(fixtures), {
              id: newId('fix'),
              round: latest.round + 1,
              stage: 'arena',
              label: `擂台 第 ${fixtures.length + 1} 场`,
              homeId: latest.winner_id,
              awayId: nextPlayer.id,
              homeSrc: null,
              awaySrc: null,
            });
            continue;
          }
        }
      }

      // 3. 自动建房（auto_create）。
      if (tournament.auto_create) {
        fixtures = listFixtureRows(tournamentId);
        const ready = fixtures.find((fixture) => fixture.status === 'ready' && !fixture.match_id);
        if (ready) {
          createMatchForFixture(tournament, ready);
          continue;
        }
      }
      return;
    }
  } finally {
    processing.delete(tournamentId);
  }
}

function createMatchForFixture(
  tournament: TournamentRow,
  fixture: FixtureRow,
  creator?: UserRow,
  override?: { gameId?: string; options?: unknown },
): MatchSummary {
  if (!fixture.home_id || !fixture.away_id) {
    throw new AppError('fixture_not_ready', '这场还没有确定双方', 409);
  }
  const entries = listEntryRows(tournament.id);
  const home = entries.find((entry) => entry.id === fixture.home_id);
  const away = entries.find((entry) => entry.id === fixture.away_id);
  if (!home || !away) throw new AppError('fixture_not_ready', '参赛者不存在', 409);
  const homeUser = getUser(home.user_id);
  const awayUser = getUser(away.user_id);
  if (!homeUser || !awayUser) throw new AppError('fixture_not_ready', '参赛者账号不存在', 409);
  const gameId = override?.gameId ?? fixture.game_id ?? tournament.default_game_id;
  const rawOptions = override?.options ?? parseJson<GameOptionValues>(fixture.options, {});
  const schedule = validateScheduleGame(gameId, rawOptions);
  const options = schedule.options;
  const hostEntry = creator
    ? home.user_id === creator.id
      ? home
      : away.user_id === creator.id
        ? away
        : home
    : home;
  const host = hostEntry.id === home.id ? homeUser : awayUser;
  const other = hostEntry.id === home.id ? awayUser : homeUser;
  const summary = matches.createMatch(gameId, host, 'public', options, {
    id: tournament.id,
    fixtureId: fixture.id,
    note: fixture.note || tournament.match_note,
  });
  matches.seatTournamentPlayer(summary.id, other, true);
  updateFixtureRow(fixture.id, {
    match_id: summary.id,
    game_id: gameId,
    options: JSON.stringify(options),
    status: 'active',
  });
  return summary;
}

export interface TournamentMatchInput {
  user: UserRow;
  gameId: string;
  visibility?: Visibility;
  options?: unknown;
  tournamentCode?: string;
  tournamentFixtureId?: string;
  tournamentId?: string;
}

/** 大厅/比赛页建房入口：带比赛代码时归入比赛（可选绑定场次）。 */
export function createTournamentMatch(input: TournamentMatchInput): MatchSummary {
  const { user } = input;
  let tournament: TournamentRow | null = null;
  if (input.tournamentId) tournament = requireTournament(input.tournamentId);
  else if (input.tournamentCode) {
    tournament = getTournamentByCode(input.tournamentCode);
    if (!tournament) throw new AppError('invalid_tournament_code', '比赛代码不存在', 404);
  }
  if (!tournament) throw new AppError('invalid_tournament_code', '缺少比赛代码', 400);
  if (tournament.stage !== 'running') throw new AppError('wrong_stage', '比赛不在进行中', 409);
  const entries = listEntryRows(tournament.id);
  const myEntry = entries.find((entry) => entry.user_id === user.id) ?? null;

  if (input.tournamentFixtureId) {
    if (tournament.format === 'free') throw new AppError('invalid_fixture', '自由模式不需要指定场次', 400);
    if (tournament.auto_create) throw new AppError('manual_create_disabled', '这场比赛由系统自动建房', 409);
    const fixture = getFixtureRow(tournament.id, input.tournamentFixtureId);
    if (!fixture) throw new AppError('fixture_not_found', '场次不存在', 404);
    if (fixture.match_id) throw new AppError('fixture_taken', '这场已经有对局了', 409);
    if (fixture.status !== 'ready') throw new AppError('fixture_not_ready', '这场还没有到可以建房的状态', 409);
    const isParticipant =
      !!myEntry && (fixture.home_id === myEntry.id || fixture.away_id === myEntry.id);
    if (!isParticipant && !isTournamentAdmin(user)) {
      throw new AppError('not_participant', '只有这场对局的选手可以创建', 403);
    }
    // 手动建房时若选手临时选了不同游戏/选项，用本次选择覆盖场次默认值。
    return createMatchForFixture(tournament, fixture, myEntry ? user : undefined, {
      gameId: input.gameId,
      options: input.options,
    });
  }

  if (tournament.format !== 'free') {
    throw new AppError('fixture_required', '有赛程的比赛请从比赛页面选择具体场次', 409);
  }
  if (!myEntry) throw new AppError('not_registered', '只有参赛者可以在比赛里建房', 403);
  const options = matches.validateOptions(getGame(input.gameId), input.options);
  return matches.createMatch(input.gameId, user, 'public', options, {
    id: tournament.id,
    fixtureId: null,
    note: tournament.match_note,
  });
}

export function getTournamentView(user: UserRow | null, id: string): TournamentView {
  const row = requireTournament(id);
  if (row.stage === 'running' && row.format !== 'free') reconcileTournament(id);
  const fresh = requireTournament(id);
  const entries = listEntryRows(id);
  const teams = listTeamRows(id);
  const fixtures = listFixtureRows(id);
  const summary = summaryOf(fresh);
  const isAdmin = isTournamentAdmin(user);
  const myEntry = user ? entries.find((entry) => entry.user_id === user.id) ?? null : null;
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));

  const participantRef = (key: string | null): TournamentParticipantRef | null => {
    if (!key) return null;
    const entry = entryById.get(key);
    if (!entry) return null;
    const team = entry.team_id ? teamById.get(entry.team_id) : undefined;
    return { key: entry.id, name: entry.name, teamName: team?.name ?? null };
  };

  const fixtureViews: TournamentFixtureView[] = fixtures.map((fixture) => {
    const gameId = fixture.game_id ?? fresh.default_game_id;
    const game = (() => {
      try {
        return getGame(gameId);
      } catch {
        return null;
      }
    })();
    const home = participantRef(fixture.home_id);
    const away = participantRef(fixture.away_id);
    const canEditSettings =
      isAdmin &&
      fresh.stage === 'running' &&
      !fixture.match_id &&
      (fixture.status === 'pending' || fixture.status === 'ready');
    const canCreateMatch =
      fresh.stage === 'running' &&
      fresh.format !== 'free' &&
      !fresh.auto_create &&
      !fixture.match_id &&
      fixture.status === 'ready' &&
      (isAdmin || (!!myEntry && (fixture.home_id === myEntry.id || fixture.away_id === myEntry.id)));
    return {
      id: fixture.id,
      seq: fixture.seq,
      round: fixture.round,
      stage: fixture.stage,
      label: fixture.label,
      home,
      away,
      status: fixture.status,
      winnerKey: fixture.winner_id,
      autoWinnerKey: fixture.auto_winner_id,
      overrideWinnerKey: fixture.override_winner_id,
      matchId: fixture.match_id,
      gameId: gameId as TournamentFixtureView['gameId'],
      gameName: game?.meta.name ?? gameId,
      options: parseJson<GameOptionValues>(fixture.options, parseJson<GameOptionValues>(fresh.default_options, {})),
      note: fixture.note,
      canEditSettings,
      canCreateMatch,
    };
  });

  const matchesList = (
    db
      .prepare('SELECT id FROM matches WHERE tournament_id = ? ORDER BY created_at DESC, rowid DESC')
      .all(id) as Array<{ id: string }>
  )
    .map((item) => matches.getSummary(item.id))
    .filter((item): item is MatchSummary => item !== null);

  const storedRanks = parseJson<Array<{ key: string; rank: number; note?: string }>>(fresh.final_ranks, []);
  const normalizedRanks: Array<{ key: string; rank: number; note: string }> = storedRanks
    .filter((item) => item && typeof item.key === 'string')
    .map((item) => ({ key: item.key, rank: item.rank, note: typeof item.note === 'string' ? item.note : '' }));
  const finalRanks: TournamentFinalRank[] = normalizedRanks
    .map((item) => {
      const entry = entryById.get(item.key);
      const team = teamById.get(item.key);
      return {
        key: item.key,
        name: entry?.name ?? team?.name ?? item.key,
        rank: item.rank,
        note: item.note,
      };
    })
    .sort((a, b) => a.rank - b.rank);

  const teamViews: TournamentTeam[] = teams.map((team) => ({
    id: team.id,
    name: team.name,
    members: entries
      .filter((entry) => entry.team_id === team.id)
      .map((entry) => ({ userId: entry.user_id, name: entry.name })),
  }));

  return {
    ...summary,
    isAdmin,
    isParticipant: !!myEntry,
    myEntryId: myEntry?.id ?? null,
    myTeamId: myEntry?.team_id ?? null,
    teams: teamViews,
    entries: entries.map((entry) => ({
      id: entry.id,
      userId: entry.user_id,
      name: entry.name,
      teamId: entry.team_id,
      flexible: entry.team_id === null,
      createdAt: entry.created_at,
    })),
    fixtures: fixtureViews,
    matches: matchesList,
    finalRanks,
  };
}

/** 订阅对局终局事件；幂等推进比赛赛程。 */
export function subscribeTournamentBus(): void {
  if (subscribed) return;
  subscribed = true;
  matches.bus.on('update', (payload: { matchId?: string }) => {
    if (!payload?.matchId) return;
    const link = db
      .prepare('SELECT tournament_id FROM tournament_fixtures WHERE match_id = ? LIMIT 1')
      .get(payload.matchId) as { tournament_id: string } | undefined;
    if (!link) return;
    try {
      reconcileTournament(link.tournament_id);
    } catch (error) {
      console.error('[tournaments] reconcile failed', error);
    }
  });
}
