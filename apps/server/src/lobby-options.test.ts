import { describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import { createMatch, getSummary, listMatches, updateMatchOptions } from './matches.js';
import { registerGame } from './games/registry.js';
import { plugin } from '@bgx/seasons/server';

registerGame(plugin);

describe('大厅房间规则摘要（反馈 #144）', () => {
  it('默认规则不占用房间行：optionSummary 为空数组', () => {
    const host = createUser('房主');
    const id = createMatch('seasons', host, 'public', {}).id;

    expect(getSummary(id)!.optionSummary).toEqual([]);
    expect(listMatches('waiting').find((match) => match.id === id)!.optionSummary).toEqual([]);
  });

  it('只列与默认不同的选项，并去掉标签括号里的补充说明', () => {
    const host = createUser('房主');
    const id = createMatch('seasons', host, 'public', {
      pool: 'five_fortunes',
      extensions: ['base', 'ext1', 'ext2'],
    }).id;

    expect(getSummary(id)!.optionSummary).toEqual(['五福季节', '魔法王国 · 命运之路']);
  });

  it('组队、开局方式与控制台开关同样出现在摘要里', () => {
    const host = createUser('房主');
    const id = createMatch('seasons', host, 'public', {
      mode: 'team',
      opening: 'fate',
      consoleMode: ['enabled'],
    }).id;

    expect(getSummary(id)!.optionSummary).toEqual(['2v2 组队赛', '天命所归', '启用控制台']);
  });

  it('隐藏选项（customDeck）不进摘要', () => {
    const host = createUser('房主');
    const id = createMatch('seasons', host, 'public', { customDeck: '1,2,3' }).id;

    expect(getSummary(id)!.optionSummary).toEqual([]);
  });

  it('等待阶段改选项后摘要即时更新', () => {
    const host = createUser('房主');
    const id = createMatch('seasons', host, 'public', {}).id;

    expect(updateMatchOptions(id, host, { pool: 'dice_season' }).optionSummary).toEqual([
      '骰子季节',
    ]);
    expect(getSummary(id)!.optionSummary).toEqual(['骰子季节']);

    // 改回默认后房间行恢复干净。
    expect(updateMatchOptions(id, host, { pool: 'standard' }).optionSummary).toEqual([]);
  });
});
