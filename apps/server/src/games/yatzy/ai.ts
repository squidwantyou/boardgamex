import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Solver, Variant } from 'yatzy-solver';
import {
  YATZY_CATEGORIES,
  YATZY_UPPER,
  type YatzyAction,
  type YatzyCategory,
} from '@bgx/protocol/games/yatzy';
import { scoreCategory, type YatzyState } from './engine.js';

/**
 * 精确 Yatzy 求解器（MIT，https://github.com/precisit/yatzy-solver）。
 *
 * 服务端只保存一张 8 MB 的 f32 状态价值表；运行时对每个局面查询所有
 * keep/score 动作的期望剩余分，选期望值最高的动作。它不会读取对手的
 * 骰子，也不会改变游戏随机源——只决定“保留哪些/填哪格”。
 */
let solver: Solver | null = null;

const SOLVER_CATEGORY: Record<YatzyCategory, string> = {
  ones: 'ones',
  twos: 'twos',
  threes: 'threes',
  fours: 'fours',
  fives: 'fives',
  sixes: 'sixes',
  onePair: 'one_pair',
  twoPairs: 'two_pairs',
  threeOfAKind: 'three_of_a_kind',
  fourOfAKind: 'four_of_a_kind',
  smallStraight: 'small_straight',
  largeStraight: 'large_straight',
  fullHouse: 'full_house',
  chance: 'chance',
  yatzy: 'yatzy',
};

const FROM_SOLVER = new Map<string, YatzyCategory>(
  Object.entries(SOLVER_CATEGORY).map(([category, id]) => [id, category as YatzyCategory]),
);

function getSolver(): Solver {
  if (solver) return solver;
  // 表与源码同仓；gzip 后 4.5 MB，避免进仓库 8 MB 的原始 f32。
  const compressed = readFileSync(
    new URL('../../../assets/yatzy-scandinavian.f32.yzt.gz', import.meta.url),
  );
  solver = Solver.fromTable(
    new Variant('yatzy-scandinavian'),
    Uint8Array.from(gunzipSync(compressed)),
  );
  return solver;
}

function situationOf(state: YatzyState, seat: number): string | null {
  const player = state.players[seat];
  if (!player) return null;
  if (Object.keys(player.scores).length >= 15) return null;
  if (Object.keys(player.scores).length >= state.round) return null;

  const dice = player.dice.slice().sort((a, b) => a - b);
  const filled = YATZY_CATEGORIES.filter((category) => player.scores[category] !== undefined)
    .map((category) => SOLVER_CATEGORY[category])
    .join(',');
  const upper = YATZY_UPPER.reduce((total, category) => total + (player.scores[category] ?? 0), 0);
  return `dice ${dice.join(' ')} | rolls ${Math.max(0, 3 - player.rollsUsed)} | upper ${upper} | filled ${filled || '-'}`;
}

function targetHeld(dice: readonly number[], keep: readonly number[]): boolean[] {
  const held = new Array<boolean>(dice.length).fill(false);
  const used = new Array<boolean>(dice.length).fill(false);
  for (const face of keep) {
    const index = dice.findIndex((die, i) => !used[i] && die === face);
    if (index >= 0) {
      used[index] = true;
      held[index] = true;
    }
  }
  return held;
}

/**
 * 返回 AI 的下一步。多步保留会逐颗返回 hold，服务器会连续推进；
 * 局面已等待/结束时返回 null。
 */
export function yatzyBotAction(state: YatzyState, seat: number): YatzyAction | null {
  const player = state.players[seat];
  if (!player || state.finished) return null;

  const filled = Object.keys(player.scores).length;
  if (filled >= 15 || filled >= state.round) return null;

  try {
    const situation = situationOf(state, seat);
    if (!situation) return null;
    const options = getSolver().optionValues(situation);
    if (!options.length) return null;

    const best = Math.max(...options.map((option) => option.value));
    const scoreTie = options.find(
      (option) => option.action.startsWith('score ') && Math.abs(option.value - best) < 1e-9,
    );
    const chosen = scoreTie ?? options.find((option) => Math.abs(option.value - best) < 1e-9);
    if (!chosen) return null;

    if (chosen.action.startsWith('score ')) {
      const id = chosen.action.slice('score '.length);
      const category = FROM_SOLVER.get(id);
      if (!category) return null;
      return { type: 'score', category };
    }

    if (chosen.action === 'keep -') {
      // 不保留任何骰子；先放回当前保留的骰子，再掷。
      const heldIndex = player.held.findIndex(Boolean);
      if (heldIndex >= 0) return { type: 'hold', index: heldIndex, held: false };
      return player.rollsUsed < 3 ? { type: 'roll' } : null;
    }

    if (chosen.action.startsWith('keep ')) {
      const keep = chosen.action
        .slice('keep '.length)
        .split(' ')
        .filter(Boolean)
        .map(Number);
      const desired = targetHeld(player.dice, keep);
      // 逐个把保留状态调到目标；全部一致后再掷。
      for (let index = 0; index < desired.length; index += 1) {
        if (player.held[index] !== desired[index]) {
          return { type: 'hold', index, held: desired[index] };
        }
      }
      return player.rollsUsed < 3 ? { type: 'roll' } : null;
    }
  } catch (error) {
    // 表缺失/求解器异常时不要让整个房间卡死：退化成“填当前最高分”。
    console.error('yatzy ai solver failed', error);
  }

  // 保守兜底：三次掷完后选当前分数最高的未用格；还有掷骰次数时先重掷。
  if (player.rollsUsed < 3) {
    return { type: 'roll' };
  }
  let bestCategory: YatzyCategory | null = null;
  let bestScore = -1;
  for (const category of YATZY_CATEGORIES) {
    if (player.scores[category] !== undefined) continue;
    const score = scoreCategory(category, player.dice);
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
    }
  }
  return bestCategory ? { type: 'score', category: bestCategory } : null;
}
