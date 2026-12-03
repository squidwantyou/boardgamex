// 公开开发进度：把两份 bug 台账（markdown）解析成前端可直接渲染的 JSON。
// 由 GET /api/progress 实时调用；不读数据库、不联网。
import fs from 'node:fs';
import path from 'node:path';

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
  id: 'framework' | 'seasons';
  title: string;
  subtitle: string;
  groups: ProgressGroup[];
  counts: ProgressCounts;
  total: number;
  updatedAt: string | null;
  missing: boolean;
}

export interface ProgressPayload {
  generatedAt: string;
  total: number;
  totals: ProgressCounts;
  sources: ProgressSource[];
}

// 路径在调用时解析：测试与本地调试可以用环境变量指向别的台账。
function sourcePaths(): { framework: string; seasons: string } {
  const root = process.cwd();
  return {
    framework: process.env.PROGRESS_FRAMEWORK_TRIAGE ?? path.join(root, 'docs/bgx-feedback-triage.md'),
    seasons:
      process.env.PROGRESS_SEASONS_TRIAGE ??
      path.join(root, 'bgx_seasons/docs/games/seasons-feedback-triage.md'),
  };
}

const STATUS_RULES: { key: ProgressStatusKey; words: string[] }[] = [
  { key: 'done', words: ['完成', '已修复', '已删', '已删除'] },
  { key: 'partial', words: ['部分', '修复中'] },
  { key: 'todo', words: ['未处理', '待处理'] },
  { key: 'rejected', words: ['已拒', '搁置'] },
  { key: 'moved', words: ['转四季班', '转 GPT', '转框架班'] },
];

const STATUS_LABEL: Record<ProgressStatusKey, string> = {
  done: '完成 / 已修',
  partial: '部分完成',
  todo: '未处理',
  rejected: '已拒 / 搁置',
  moved: '转交',
  other: '其他',
};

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

  const kept = groups.filter((group) => group.rows.length > 0);
  const counts = emptyCounts();
  for (const group of kept) for (const row of group.rows) counts[row.status.key] += 1;
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);

  return {
    id,
    title,
    subtitle,
    groups: kept,
    counts,
    total,
    updatedAt: parsed ? parsed.updatedAt : null,
    missing: !parsed,
  };
}

/** 解析两份台账并汇总，供 GET /api/progress 使用。 */
export function buildProgress(): ProgressPayload {
  const files = sourcePaths();
  const sources: ProgressSource[] = [
    loadSource('framework', 'BGX 框架', '大厅、房间、账号、反馈入口等框架级问题', files.framework),
    loadSource('seasons', '四季物语', '规则、卡牌、对局界面与日志', files.seasons),
  ];

  const totals = emptyCounts();
  for (const source of sources) {
    for (const key of Object.keys(totals) as ProgressStatusKey[]) totals[key] += source.counts[key];
  }
  const total = Object.values(totals).reduce((sum, value) => sum + value, 0);

  return { generatedAt: new Date().toISOString(), total, totals, sources };
}
