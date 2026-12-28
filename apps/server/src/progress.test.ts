import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { attachInbox, buildProgress, type ProgressInboxItem } from './progress.js';

const FRAMEWORK_MD = `# BGX 框架反馈台账

| # | 时间 | 类别 | 摘要 | 归属 | 状态 | 处理记录 |
| --- | --- | --- | --- | --- | --- | --- |
| 42 | 12-02 10:52 | 有问题 | 大厅反馈框无法保持焦点 | 框架 | 已修复 | 根因：轮询重渲染 |
| 43 | 12-02 10:54 | 有问题 | 等待页绿方块应隐藏 | 框架 | 待处理 | |
| 44 | 12-02 10:54 | 有问题 | 缺少退出/解散按钮 | 框架 | 已拒（暂不做） | |
`;

const SEASONS_MD = `# 四季物语反馈台账

## 当前条目（玩家反馈）

| # | 时间 | 类别 | 摘要 | 状态 | 处理记录 |
| --- | --- | --- | --- | --- | --- |
| 20 | 2026-12-01 11:03 | 建议 | 卡池标签写「官方卡组」 | 完成 | |
| 21 | 2026-12-01 11:07 | 建议 | 加聊天框 | 转框架班 | 见 TO_DS §6 |
| 22 | 2026-12-01 12:08 | 有问题 | 当前玩家也要提示 | 部分完成 | 桌面已改，手机未改 |

## 自查条目

| # | 时间 | 类别 | 摘要 | 状态 | 处理记录 |
| --- | --- | --- | --- | --- | --- |
| A1 | 2026-12-01 23:06 | 自查 | 手机牌桌季节轮压字 | 修复中 | |

## 其他验收与历史建议

| # | 状态 | 处理记录 |
| --- | --- | --- |
| H01 | 部分 | 混合搭配 |
| H02 | 完成 | |
`;

const YATZY_MD = `# 快艇骰子反馈台账

| # | 时间 | 分类 | 摘要 | 状态 | 当前处理 |
| --- | --- | --- | --- | --- | --- |
| 7 | 12-06 10:00 | 有问题 | 骰子点数看不清 | 完成 | 已加大字号 |
| 8 | 12-06 11:00 | 建议 | 加音效 | 待处理 | |
`;

describe('buildProgress', () => {
  let dir: string;
  let oldFramework: string | undefined;
  let oldSeasons: string | undefined;
  let oldYatzy: string | undefined;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'bgx-progress-'));
    writeFileSync(path.join(dir, 'framework.md'), FRAMEWORK_MD);
    writeFileSync(path.join(dir, 'seasons.md'), SEASONS_MD);
    writeFileSync(path.join(dir, 'yatzy.md'), YATZY_MD);
    oldFramework = process.env.PROGRESS_FRAMEWORK_TRIAGE;
    oldSeasons = process.env.PROGRESS_SEASONS_TRIAGE;
    oldYatzy = process.env.PROGRESS_YATZY_TRIAGE;
    process.env.PROGRESS_YATZY_TRIAGE = path.join(dir, 'yatzy.md');
    process.env.PROGRESS_FRAMEWORK_TRIAGE = path.join(dir, 'framework.md');
    process.env.PROGRESS_SEASONS_TRIAGE = path.join(dir, 'seasons.md');
  });

  afterEach(() => {
    if (oldFramework === undefined) delete process.env.PROGRESS_FRAMEWORK_TRIAGE;
    else process.env.PROGRESS_FRAMEWORK_TRIAGE = oldFramework;
    if (oldSeasons === undefined) delete process.env.PROGRESS_SEASONS_TRIAGE;
    else process.env.PROGRESS_SEASONS_TRIAGE = oldSeasons;
    if (oldYatzy === undefined) delete process.env.PROGRESS_YATZY_TRIAGE;
    else process.env.PROGRESS_YATZY_TRIAGE = oldYatzy;
    rmSync(dir, { recursive: true, force: true });
  });

  it('parses both ledgers, folds the Chinese status text into stable keys', () => {
    const data = buildProgress();
    expect(data.total).toBe(9);
    expect(data.totals).toMatchObject({ done: 3, partial: 3, todo: 1, rejected: 1, moved: 1 });

    const framework = data.sources[0]!;
    expect(framework.id).toBe('framework');
    expect(framework.missing).toBe(false);
    const frameworkRows = framework.groups[0]!.rows;
    // 展示顺序是「最新在上」：台账正序存，页面倒序给。
    expect(frameworkRows.map((row) => row.id)).toEqual(['44', '43', '42']);
    expect(frameworkRows[2]!.status.key).toBe('done');
    expect(frameworkRows[1]!.status.key).toBe('todo');
    expect(frameworkRows[0]!.status.key).toBe('rejected');
    expect(frameworkRows[2]!.note).toContain('轮询重渲染');
    expect(data.sources[1]!.groups[0]!.rows.map((row) => row.id)).toEqual(['22', '21', '20']);

    const seasons = data.sources[1]!;
    expect(seasons.missing).toBe(false);
    expect(seasons.groups.map((group) => group.section)).toEqual(['玩家反馈', '自查条目', '验收与历史建议']);
    expect(seasons.groups[2]!.rows.map((row) => row.id)).toEqual(['H01', 'H02']);
    expect(seasons.groups[1]!.rows[0]!.status.key).toBe('partial');
  });

  it('marks a source as missing instead of throwing when the file is gone', () => {
    process.env.PROGRESS_FRAMEWORK_TRIAGE = path.join(dir, 'nope.md');
    const data = buildProgress();
    expect(data.sources[0]!.missing).toBe(true);
    expect(data.sources[0]!.total).toBe(0);
    expect(data.sources[1]!.missing).toBe(false);
    expect(data.total).toBe(6);
  });

  it('attaches recent feedback that is not yet in the ledger', () => {
    process.env.PROGRESS_INBOX = 'off';
    const data = buildProgress();
    const items: ProgressInboxItem[] = [
      { id: 90, gameId: 'seasons', time: '2026-12-03T05:20:00.000Z', category: '有问题', message: '掷骰阶段看不到六面' },
      { id: 91, gameId: 'bgx', time: '2026-12-03T05:21:00.000Z', category: '建议', message: '大厅想要夜间模式' },
      { id: 92, gameId: 'bgx', time: '2026-12-03T05:22:00.000Z', category: '有问题', message: '等待页绿方块应隐藏' },
    ];
    const withInbox = attachInbox(data, items, 12);
    expect(withInbox.inbox.total).toBe(2);
    expect(withInbox.inbox.seasons.map((item) => item.id)).toEqual([90]);
    expect(withInbox.inbox.framework.map((item) => item.id)).toEqual([91]);
    expect(withInbox.sources[1]!.inbox!.map((item) => item.message)).toEqual(['掷骰阶段看不到六面']);
    expect(withInbox.total).toBe(data.total);

    // 编号相同即视为已整理，哪怕文字被改写。
    const byId = attachInbox(data, [
      { id: 43, gameId: 'bgx', time: '2026-12-03T05:30:00.000Z', category: '有问题', message: '换了个说法的同一条' },
    ]);
    expect(byId.inbox.framework).toHaveLength(0);
  });

  it('caps the inbox per source', () => {
    process.env.PROGRESS_INBOX = 'off';
    const data = buildProgress();
    const items: ProgressInboxItem[] = Array.from({ length: 5 }, (_, index) => ({
      id: 100 + index,
      gameId: 'seasons' as const,
      time: '2026-12-03T05:00:00.000Z',
      category: '其他',
      message: '完全不同的一条反馈 ' + index,
    }));
    expect(attachInbox(data, items, 2).inbox.seasons).toHaveLength(2);
  });

  it('每个已注册游戏都有卡片：有台账的解析，没有台账的也能显示 0 条', () => {
    const data = buildProgress([
      { id: 'seasons', name: '四季物语', tagline: '四季' },
      { id: 'yatzy', name: '快艇骰子', tagline: '骰子' },
      { id: 'reversi', name: '黑白棋', tagline: '翻转' },
    ]);
    const ids = data.sources.map((source) => source.id);
    expect(ids).toEqual(['framework', 'seasons', 'yatzy', 'reversi']);

    const yatzy = data.sources.find((source) => source.id === 'yatzy')!;
    expect(yatzy.gameId).toBe('yatzy');
    expect(yatzy.missing).toBe(false);
    expect(yatzy.groups[0]!.rows.map((row) => row.id)).toEqual(['8', '7']);
    expect(yatzy.groups[0]!.rows[1]!.status.key).toBe('done');

    const reversi = data.sources.find((source) => source.id === 'reversi')!;
    expect(reversi.missing).toBe(true);
    expect(reversi.total).toBe(0);
    expect(reversi.counts.todo).toBe(0);
  });

  it('新收到的反馈按游戏挂到对应卡片上（不只框架和四季）', () => {
    const data = buildProgress([{ id: 'yatzy', name: '快艇骰子', tagline: '骰子' }]);
    const withInbox = attachInbox(data, [
      { id: 201, gameId: 'yatzy', time: '2026-12-08T02:00:00.000Z', category: '建议', message: '想要一键重掷' },
      { id: 202, gameId: 'reversi', time: '2026-12-08T02:01:00.000Z', category: '有问题', message: '未注册的游戏也不该报错' },
    ]);
    expect(withInbox.inbox.total).toBe(1);
    expect(withInbox.inbox.byGame.yatzy!.map((item) => item.id)).toEqual([201]);
    const yatzy = withInbox.sources.find((source) => source.id === 'yatzy')!;
    expect(yatzy.inbox!.map((item) => item.message)).toEqual(['想要一键重掷']);
    expect(withInbox.inbox.byGame.reversi).toBeUndefined();
  });

  it('编号已收编进别的来源台账时不再算该游戏的新收到', () => {
    const data = buildProgress([{ id: 'yatzy', name: '快艇骰子', tagline: '骰子' }]);
    // 42 在框架台账里（见 FRAMEWORK_MD），yatzy 台账里没有，但 feedback.id 全库唯一。
    const withInbox = attachInbox(data, [
      { id: 42, gameId: 'yatzy', time: '2026-12-08T02:00:00.000Z', category: '建议', message: '一条已经记在框架台账的反馈' },
    ]);
    expect(withInbox.inbox.total).toBe(0);
    const yatzy = withInbox.sources.find((source) => source.id === 'yatzy')!;
    expect(yatzy.inbox).toEqual([]);
  });
});
