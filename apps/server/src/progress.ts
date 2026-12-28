// 公开开发进度：把每个游戏（含框架）的 bug 台账解析成前端可直接渲染的 JSON。
//
// 页面本身是 `apps/web/public/progress/index.html`，数据由 GET /api/progress 实时给出。
// 来源是「框架台账 + 每个已注册游戏一份」：游戏即使还没有台账文件，也会出现一张卡片，
// 用来展示 feedback 表里新收到的反馈；新增游戏不需要改这里，注册进 registry 就会自动出现。
import fs from 'node:fs';
import path from 'node:path';
import { listGames } from './games/registry.js';

export type ProgressStatusKey = 'done' | 'partial' | 'todo' | 'rejected' | 'moved' | 'other';

export interface ProgressStatus {
  key: ProgressStatusKey;
  label: string;
  detail: string;
}

export interface ProgressRow {
  id: string;
  time: string;
  kind: string;
  summary: string;
  status: ProgressStatus;
  note: string;
}

export interface ProgressGroup {
  section: string;
  rows: ProgressRow[];
}

export interface ProgressCounts {
  done: number;
  partial: number;
  todo: number;
  rejected: number;
  moved: number;
  other: number;
}

export interface ProgressSource {
  /** 页面内部标识：框架固定为 'framework'，游戏用 game id */
  id: string;
  /** 提交反馈时用的 gameId（框架是 'bgx'） */
  gameId: string;
  title: string;
  subtitle: string;
  groups: ProgressGroup[];
  counts: ProgressCounts;
  total: number;
  updatedAt: string | null;
  missing: boolean;
  /** 只在带上 inbox 时出现：这家来源里还没并进台账的原始反馈。 */
  inbox?: ProgressInboxItem[];
}

export interface ProgressPayload {
  generatedAt: string;
  total: number;
  totals: ProgressCounts;
  sources: ProgressSource[];
}

/** 玩家刚提交、还没并进台账的反馈（直接读 feedback 表）。 */
export interface ProgressInboxItem {
  id: number;
  gameId: string;
  time: string;
  category: string;
  message: string;
}

export interface ProgressInbox {
  /** 按来源 id 分组（'framework' / game id） */
  byGame: Record<string, ProgressInboxItem[]>;
  /** 兼容旧字段：页面与测试仍可直接取框架/四季两组 */
  framework: ProgressInboxItem[];
  seasons: ProgressInboxItem[];
  total: number;
}

export interface ProgressWithInbox extends ProgressPayload {
  inbox: ProgressInbox;
}

// 路径在调用时解析：测试与本地调试可以用环境变量指向别的台账。
function sourcePaths(): { framework: string; seasons: string } {
  const root = process.cwd();
  // 部署目录里插件副本是 /opt/bgx/app/bgx_seasons；源码目录里宿主与插件是兄弟目录。
  const deployedSeasons = path.join(root, 'bgx_seasons/docs/games/seasons-feedback-triage.md');
  return {
    framework: process.env.PROGRESS_FRAMEWORK_TRIAGE ?? path.join(root, 'docs/bgx-feedback-triage.md'),
    seasons:
      process.env.PROGRESS_SEASONS_TRIAGE ??
      (fs.existsSync(deployedSeasons)
        ? deployedSeasons
        : path.join(root, '..', 'bgx_seasons/docs/games/seasons-feedback-triage.md')),
  };
}

const STATUS_RULES: { key: ProgressStatusKey; words: string[] }[] = [
  { key: 'done', words: ['完成', '已修复', '已删', '已删除'] },
  { key: 'partial', words: ['部分', '修复中'] },
  { key: 'todo', words: ['未处理', '待处理'] },
  { key: 'rejected', words: ['已拒', '搁置'] },
  { key: 'moved', words: ['转四季班', '转 GPT', '转框架班'] },
];

function splitRow(line: string): string[] {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return body.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

function isSeparator(cells: string[]): boolean {
  return cells.every((cell) => /^:?-{2,}:?$/.test(cell.replace(/\s/g, '')));
}

interface ParsedTable {
  section: string;
  header: string[];
  rows: string[][];
}

interface ParsedFile {
  tables: ParsedTable[];
  updatedAt: string | null;
}

function parseMarkdown(file: string): ParsedFile | null {
  let text: string;
  let updatedAt: string | null = null;
  try {
    text = fs.readFileSync(file, 'utf8');
    updatedAt = fs.statSync(file).mtime.toISOString();
  } catch {
    return null;
  }

  const tables: ParsedTable[] = [];
  let current: ParsedTable | null = null;
  let lastHeading = '';

  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('#')) {
      lastHeading = line.replace(/^#+\s*/, '');
      continue;
    }
    if (line.startsWith('|')) {
      const cells = splitRow(line);
      if (!current) current = { section: lastHeading, header: cells, rows: [] };
      else if (isSeparator(cells)) continue;
      else current.rows.push(cells);
    } else if (current) {
      tables.push(current);
      current = null;
    }
  }
  if (current) tables.push(current);
  return { tables, updatedAt };
}

function classify(raw: string): ProgressStatus {
  const cell = (raw ?? '').trim();
  const label = cell.split(/[（(]/)[0].trim();
  const detail = cell
    .slice(label.length)
    .replace(/^[（(]/, '')
    .replace(/[）)]$/, '')
    .trim();
  const hit = STATUS_RULES.find((rule) => rule.words.some((word) => label.startsWith(word)));
  return { key: hit ? hit.key : 'other', label: label || '—', detail };
}

interface RowSpec {
  pick: (table: ParsedTable) => boolean;
  cols: {
    id: number;
    time?: number;
    kind?: number;
    status: number;
    summary?: number;
    note?: number;
  };
  section: string;
}

const hasHeader = (table: ParsedTable, words: string[]): boolean =>
  table.header.some((header) => words.some((word) => header.includes(word)));

const hasSection = (table: ParsedTable, words: string[]): boolean =>
  words.some((word) => table.section.includes(word));

function rowsFrom(parsed: ParsedFile, spec: RowSpec): ProgressRow[] {
  const table = parsed.tables.find(spec.pick);
  if (!table) return [];
  return table.rows
    .filter((cells) => cells.some((cell) => cell && cell !== '—'))
    .map((cells) => {
      const get = (index: number | undefined): string =>
        index === undefined ? '' : (cells[index] ?? '');
      const status = classify(get(spec.cols.status));
      const note = [get(spec.cols.note), status.detail].filter(Boolean).join(' · ');
      const hasSummary = spec.cols.summary !== undefined;
      return {
        id: get(spec.cols.id),
        time: get(spec.cols.time),
        kind: get(spec.cols.kind),
        summary: hasSummary ? get(spec.cols.summary) : note,
        status,
        note: hasSummary ? note : '',
      };
    });
}

const emptyCounts = (): ProgressCounts => ({
  done: 0,
  partial: 0,
  todo: 0,
  rejected: 0,
  moved: 0,
  other: 0,
});

function loadSource(
  id: 'framework' | 'seasons',
  gameId: string,
  title: string,
  subtitle: string,
  file: string,
): ProgressSource {
  const parsed = parseMarkdown(file);
  const groups: ProgressGroup[] = [];

  if (parsed) {
    if (id === 'framework') {
      groups.push({
        section: '框架反馈',
        rows: rowsFrom(parsed, {
          pick: (table) => hasHeader(table, ['处理记录']),
          cols: { id: 0, time: 1, kind: 2, summary: 3, status: 5, note: 6 },
          section: '框架反馈',
        }),
      });
    } else {
      groups.push({
        section: '玩家反馈',
        rows: rowsFrom(parsed, {
          pick: (table) => hasSection(table, ['当前条目']),
          cols: { id: 0, time: 1, kind: 2, summary: 3, status: 4, note: 5 },
          section: '玩家反馈',
        }),
      });
      groups.push({
        section: '自查条目',
        rows: rowsFrom(parsed, {
          pick: (table) => hasSection(table, ['自查条目']),
          cols: { id: 0, time: 1, kind: 2, summary: 3, status: 4, note: 5 },
          section: '自查条目',
        }),
      });
      groups.push({
        section: '验收与历史建议',
        rows: rowsFrom(parsed, {
          pick: (table) => hasSection(table, ['其他验收与历史建议']),
          cols: { id: 0, status: 1, note: 2 },
          section: '验收与历史建议',
        }),
      });
    }
  }

  // 台账按时间正序维护，页面上按「最新的在上面」展示：编号是数字的组倒序，其余（H01…）保持原顺序。
  const kept = groups
    .filter((group) => group.rows.length > 0)
    .map((group) => ({
      ...group,
      rows: group.rows.every((row) => /^#?\d+$/.test(row.id))
        ? [...group.rows].sort(
            (a, b) =>
              Number.parseInt(b.id.replace(/^#/, ''), 10) - Number.parseInt(a.id.replace(/^#/, ''), 10),
          )
        : group.rows,
    }));
  const counts = emptyCounts();
  for (const group of kept) for (const row of group.rows) counts[row.status.key] += 1;
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);

  return {
    id,
    gameId,
    title,
    subtitle,
    groups: kept,
    counts,
    total,
    updatedAt: parsed ? parsed.updatedAt : null,
    missing: !parsed,
  };
}


/** 进度页里额外出现的游戏（注册表里除了四季以外的所有游戏）。 */
export interface ProgressGame {
  id: string;
  name: string;
  tagline?: string;
}

/** 默认从注册表取「除四季以外」的游戏；注册进 registry 的新游戏会自动出现。 */
function registeredGames(): ProgressGame[] {
  try {
    return listGames()
      .filter((game) => game.id !== 'seasons')
      .map((game) => ({ id: game.id, name: game.name, tagline: game.tagline }));
  } catch {
    return [];
  }
}

/** 每个游戏可选的台账文件：docs/games/<id>-feedback-triage.md 或 docs/<id>-feedback-triage.md。 */
function gameTriagePath(gameId: string): string {
  const envKey = `PROGRESS_${gameId.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_TRIAGE`;
  const override = process.env[envKey];
  if (override) return override;
  const root = process.cwd();
  const candidates = [
    path.join(root, 'docs/games', `${gameId}-feedback-triage.md`),
    path.join(root, 'docs', `${gameId}-feedback-triage.md`),
  ];
  return candidates.find((file) => fs.existsSync(file)) ?? candidates[0]!;
}

const HEADER_COLUMNS: { key: 'id' | 'time' | 'kind' | 'summary' | 'status' | 'note'; words: string[] }[] = [
  { key: 'id', words: ['#', '编号', 'id'] },
  { key: 'time', words: ['时间', '日期'] },
  { key: 'kind', words: ['类别', '分类', '类型'] },
  { key: 'summary', words: ['摘要', '问题', '描述', '内容'] },
  { key: 'status', words: ['状态'] },
  { key: 'note', words: ['处理记录', '当前处理', '备注', '说明'] },
];

function columnIndex(header: string[], words: string[]): number {
  return header.findIndex((cell) =>
    words.some((word) => cell.toLowerCase().includes(word.toLowerCase())),
  );
}

/**
 * 通用台账解析：按表头猜列，任何游戏只要有一张「编号/摘要/状态」的 markdown 表就能进进度页。
 * 四季与框架继续走上面的专用解析（列顺序与分组标题是历史约定），新游戏默认走这里。
 */
function loadGenericSource(game: ProgressGame, file: string): ProgressSource {
  const parsed = parseMarkdown(file);
  const groups: ProgressGroup[] = [];

  if (parsed) {
    for (const table of parsed.tables) {
      const cols = Object.fromEntries(
        HEADER_COLUMNS.map((column) => [column.key, columnIndex(table.header, column.words)]),
      ) as Record<'id' | 'time' | 'kind' | 'summary' | 'status' | 'note', number>;
      if (cols.status < 0 || cols.id < 0 || cols.summary < 0) continue;

      const rows: ProgressRow[] = table.rows
        .filter((cells) => cells.some((cell) => cell && cell !== '—'))
        .map((cells) => {
          const get = (index: number): string => (index < 0 ? '' : (cells[index] ?? ''));
          const status = classify(get(cols.status));
          const note = [get(cols.note), status.detail].filter(Boolean).join(' · ');
          return {
            id: get(cols.id),
            time: get(cols.time),
            kind: get(cols.kind),
            summary: get(cols.summary) || note,
            status,
            note,
          };
        })
        .filter((row) => row.id && row.summary);
      if (!rows.length) continue;

      const section = table.section.replace(/[（(].*?[）)]\s*$/, '').trim() || '反馈记录';
      const sorted = rows.every((row) => /^#?\d+$/.test(row.id))
        ? [...rows].sort(
            (a, b) =>
              Number.parseInt(b.id.replace(/^#/, ''), 10) -
              Number.parseInt(a.id.replace(/^#/, ''), 10),
          )
        : rows;
      groups.push({ section, rows: sorted });
    }
  }

  const counts = emptyCounts();
  for (const group of groups) for (const row of group.rows) counts[row.status.key] += 1;
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  return {
    id: game.id,
    gameId: game.id,
    title: game.name,
    subtitle: game.tagline || '玩家反馈与处理记录',
    groups,
    counts,
    total,
    updatedAt: parsed ? parsed.updatedAt : null,
    missing: !parsed,
  };
}

const CATEGORY_LABEL: Record<string, string> = {
  bug: '有问题',
  confusing: '看不懂',
  idea: '建议',
  other: '其他',
};

/** 归一化：去掉空白与标点，只留字母数字与汉字，顺带把全角转半角。 */
function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[^a-z0-9\u3400-\u9fff]/g, '');
}

function bigrams(text: string): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < text.length - 1; i += 1) set.add(text.slice(i, i + 2));
  return set;
}

/** 两条文本的 Dice 相似度（按相邻二字切分），用来判断「这条反馈是不是已经在台账里」。 */
function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const left = bigrams(a);
  const right = bigrams(b);
  if (left.size === 0 || right.size === 0) return 0;
  let hit = 0;
  for (const gram of left) if (right.has(gram)) hit += 1;
  return (2 * hit) / (left.size + right.size);
}

/**
 * 把 feedback 表里最近的原始反馈挂到各自来源后面，过滤掉已经被台账收编的那些。
 * 只做展示，不改台账；相似度只是启发式，误判时最多让一条反馈在「新收到」里多留一会儿。
 */
export function attachInbox(
  payload: ProgressPayload,
  items: ProgressInboxItem[],
  limitPerSource = 12,
): ProgressWithInbox {
  const byGame: Record<string, ProgressInboxItem[]> = {};
  const sourceIdByGame = new Map(payload.sources.map((source) => [source.gameId, source.id]));
  const known = new Map(
    payload.sources.map((source) => [
      source.id,
      {
        ids: new Set(
          source.groups.flatMap((group) =>
            group.rows.map((row) => Number.parseInt(String(row.id).replace(/^#/, ''), 10)),
          ),
        ),
        texts: source.groups.flatMap((group) =>
          group.rows.map((row) => normalizeForMatch(`${row.summary} ${row.kind} ${row.note}`)),
        ),
      },
    ]),
  );

  // feedback.id 全库唯一：一条反馈已被任一来源的台账收编（例如 game_id='plane-bomb' 的 #141 记在框架台账），
  // 就不该在别的卡片上继续显示「新收到」。
  const knownIds = new Set<number>();
  for (const entry of known.values()) for (const id of entry.ids) knownIds.add(id);

  for (const item of items) {
    const message = item.message.trim();
    if (!message) continue;
    const sourceId = sourceIdByGame.get(item.gameId);
    if (!sourceId) continue;
    const list = byGame[sourceId] ?? (byGame[sourceId] = []);
    if (list.length >= limitPerSource) continue;

    if (knownIds.has(item.id)) continue;
    const entry = known.get(sourceId);

    // 编号对不上时退化成文本相似度（老条目、手工补录的都有）。
    const normalized = normalizeForMatch(message);
    const covered = Boolean(
      entry?.texts.some((text) => similarity(normalized, text) >= 0.42),
    );
    if (covered) continue;

    list.push({ ...item, message });
  }

  const total = Object.values(byGame).reduce((sum, list) => sum + list.length, 0);
  const inbox: ProgressInbox = {
    byGame,
    framework: byGame.framework ?? [],
    seasons: byGame.seasons ?? [],
    total,
  };
  const sources = payload.sources.map((source) => ({
    ...source,
    inbox: byGame[source.id] ?? [],
  }));
  return { ...payload, sources, inbox };
}

/** 读 feedback 表里最近的原始反馈（读不到就返回空，不让进度页报错）。 */
export async function readRecentFeedback(now = Date.now(), days = 30): Promise<ProgressInboxItem[]> {
  try {
    // 延迟加载：单元测试与只读场景不一定需要数据库，也避免启动时就打开 SQLite。
    const { db } = await import('./db.js');
    const cutoff = now - days * 24 * 60 * 60 * 1000;
    const rows = db
      .prepare(
        'SELECT id, game_id, category, message, created_at FROM feedback WHERE created_at >= ? ORDER BY id DESC LIMIT 200',
      )
      .all(cutoff) as { id: number; game_id: string; category: string; message: string; created_at: number }[];
    return rows.map((row) => ({
      id: row.id,
      gameId: String(row.game_id || 'bgx'),
      time: new Date(row.created_at).toISOString(),
      category: CATEGORY_LABEL[row.category] ?? '其他',
      message: String(row.message ?? ''),
    }));
  } catch {
    return [];
  }
}

/**
 * 解析「框架 + 四季 + 其它已注册游戏」的台账并汇总，供 GET /api/progress 使用。
 * `games` 只给测试用；线上默认取 registry，新游戏注册后自动出现。
 */
export function buildProgress(games?: readonly ProgressGame[]): ProgressPayload {
  const files = sourcePaths();
  const sources: ProgressSource[] = [
    loadSource('framework', 'bgx', 'BGX 框架', '大厅、房间、账号、反馈入口等框架级问题', files.framework),
    loadSource('seasons', 'seasons', '四季物语', '规则、卡牌、对局界面与日志', files.seasons),
  ];

  for (const game of games ?? registeredGames()) {
    if (game.id === 'seasons') continue;
    sources.push(loadGenericSource(game, gameTriagePath(game.id)));
  }

  const totals = emptyCounts();
  for (const source of sources) {
    for (const key of Object.keys(totals) as ProgressStatusKey[]) totals[key] += source.counts[key];
  }
  const total = Object.values(totals).reduce((sum, value) => sum + value, 0);

  return { generatedAt: new Date().toISOString(), total, totals, sources };
}
