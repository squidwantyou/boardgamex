import { describe, expect, it } from 'vitest';
import { createRng } from '../../random.js';
import { totalOf, yatzy } from './engine.js';
import { yatzyBotAction } from './ai.js';
import type { YatzyAction } from '@bgx/protocol/games/yatzy';

function ctx(rng = createRng('ai-test')) {
  return { now: 0, rng };
}

describe('yatzy AI', () => {
  it('loads the exact table and keeps dice before rolling', () => {
    const state = yatzy.setup(1, { opponents: '0' }, createRng('ai-open'));
    state.players[0].dice = [1, 3, 3, 5, 6];
    state.players[0].held = [false, false, false, false, false];
    state.players[0].rollsUsed = 1;

    const first = yatzyBotAction(state, 0);
    expect(first).not.toBeNull();
    expect(first?.type).not.toBe('score');
    if (first?.type === 'hold') {
      expect([1, 3, 5, 6]).toContain(state.players[0].dice[first.index]);
    }
  });

  it('plays a complete game without stalling', () => {
    const rng = createRng('ai-full');
    let state = yatzy.setup(1, { opponents: '0' }, rng);
    let actions = 0;
    while (!state.finished && actions < 500) {
      const action = yatzyBotAction(state, 0) as YatzyAction | null;
      expect(action).not.toBeNull();
      const result = yatzy.reduce(state, 0, action!, ctx(rng));
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.message);
      state = result.state;
      actions += 1;
    }
    expect(state.finished).toBe(true);
    expect(state.players[0].scores.chance).toBeGreaterThanOrEqual(0);
    expect(Object.keys(state.players[0].scores)).toHaveLength(15);
    expect(actions).toBeLessThan(500);
    const total = totalOf(state.players[0].scores);
    expect(total).toBeGreaterThan(200);
  });
});

describe('yatzy AI: 北美规则与 EX 骰', () => {
  it('北美的 AI 用 13 格打完整局', () => {
    const rng = createRng('ai-american');
    let state = yatzy.setup(1, { opponents: '0', variant: 'american', exDie: '0' }, rng);
    let actions = 0;
    while (!state.finished && actions < 500) {
      const action = yatzyBotAction(state, 0) as YatzyAction | null;
      expect(action).not.toBeNull();
      const result = yatzy.reduce(state, 0, action!, ctx(rng));
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.message);
      state = result.state;
      actions += 1;
    }
    expect(state.finished).toBe(true);
    expect(Object.keys(state.players[0].scores)).toHaveLength(13);
    expect(totalOf(state.players[0].scores, 'american', state.players[0].yahtzeeBonus ?? 0)).toBeGreaterThan(180);
    expect(actions).toBeLessThan(500);
  });

  it('EX 骰开启时 AI 完成整局，供应骰始终有效', () => {
    const rng = createRng('ai-ex');
    let state = yatzy.setup(1, { opponents: '0', variant: 'scandinavian', exDie: '1' }, rng);
    let actions = 0;
    while (!state.finished && actions < 600) {
      const supply = state.players[0].supplyDie;
      expect(supply === null || (supply! >= 1 && supply! <= 6)).toBe(true);
      const action = yatzyBotAction(state, 0) as YatzyAction | null;
      expect(action).not.toBeNull();
      const result = yatzy.reduce(state, 0, action!, ctx(rng));
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.message);
      state = result.state;
      actions += 1;
    }
    expect(state.finished).toBe(true);
    expect(actions).toBeLessThan(600);
  });

  it('EX 骰能看出置换更优时会先置换', () => {
    const state = yatzy.setup(1, { opponents: '0', variant: 'scandinavian', exDie: '1' }, createRng('probe'));
    state.players[0].dice = [1, 2, 3, 4, 6];
    state.players[0].held = [false, false, false, false, false];
    state.players[0].rollsUsed = 3;
    state.players[0].supplyDie = 5;
    const action = yatzyBotAction(state, 0);
    expect(action).toEqual({ type: 'swap', index: 0 });
  });
});


describe('yatzy AI: 四季骰', () => {
  it('季节 AI 用 13 格完成整局，并保持固定季节', () => {
    const rng = createRng('ai-seasons');
    let state = yatzy.setup(1, { opponents: '0', variant: 'seasons' }, rng);
    const season = state.season;
    let actions = 0;
    while (!state.finished && actions < 800) {
      expect(state.season).toBe(season);
      const action = yatzyBotAction(state, 0) as YatzyAction | null;
      expect(action).not.toBeNull();
      const result = yatzy.reduce(state, 0, action!, ctx(rng));
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.message);
      state = result.state;
      actions += 1;
    }
    expect(state.finished).toBe(true);
    expect(Object.keys(state.players[0].scores)).toHaveLength(13);
    expect(totalOf(state.players[0].scores, 'seasons', 0, state.season)).toBeGreaterThan(100);
    expect(actions).toBeLessThan(800);
  });
});
