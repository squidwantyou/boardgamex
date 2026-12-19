import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Solver, Variant } from 'yatzy-solver';
import {
  YATZY_UPPER,
  YATZY_VARIANT_CATEGORIES,
  type YatzyAction,
  type YatzyCategory,
  type YatzyVariant,
} from '@bgx/protocol/games/yatzy';
import {
  scoreCategory,
  yahtzeeBonusOf,
  type YatzyPlayerState,
  type YatzyState,
} from './engine.js';

/**
 * 精确 Yatzy/Yahtzee 求解器（MIT，https://github.com/precisit/yatzy-solver）。
 *
 * 服务端为两种规则各保存一张 f32 状态价值表；运行时对每个局面查询所有
 * keep/score 动作的期望剩余分，选期望值最高的动作。它不会读取对手的
 * 骰子，也不会改变游戏随机源——只决定“保留哪些/填哪格”。
 */
const SOLVERS: Partial<Record<YatzyVariant, Solver>> = {};

const SOLVER_VARIANT: Record<YatzyVariant, string> = {
  scandinavian: 'yatzy-scandinavian',
  american: 'american',
};

const TABLE_FILE: Record<YatzyVariant, string> = {
  scandinavian: 'yatzy-scandinavian.f32.yzt.gz',
  american: 'american.f32.yzt.gz',
};

const SCANDINAVIAN_CATEGORY: Record<YatzyCategory, string> = {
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

const AMERICAN_CATEGORY: Partial<Record<YatzyCategory, string>> = {
  ones: 'ones',
  twos: 'twos',
  threes: 'threes',
  fours: 'fours',
  fives: 'fives',
  sixes: 'sixes',
  threeOfAKind: 'three_of_a_kind',
  fourOfAKind: 'four_of_a_kind',
  fullHouse: 'full_house',
  smallStraight: 'small_straight',
  largeStraight: 'large_straight',
  yatzy: 'five_of_a_kind',
  chance: 'chance',
};

const SOLVER_CATEGORY: Record<
  YatzyVariant,
  Partial<Record<YatzyCategory, string>>
> = {
  scandinavian: SCANDINAVIAN_CATEGORY,
  american: AMERICAN_CATEGORY,
};

const FROM_SOLVER: Record<YatzyVariant, Map<string, YatzyCategory>> = {
  scandinavian: new Map(
    Object.entries(SCANDINAVIAN_CATEGORY).map(([category, id]) => [id, category as YatzyCategory]),
  ),
  american: new Map(
    Object.entries(AMERICAN_CATEGORY).map(([category, id]) => [id!, category as YatzyCategory]),
  ),
};

function variantOf(state: YatzyState): YatzyVariant {
  return state.variant === 'american' ? 'american' : 'scandinavian';
}

function getSolver(variant: YatzyVariant): Solver {
  const cached = SOLVERS[variant];
  if (cached) return cached;
  // 表与源码同仓；gzip 后 4.5 MB / 1.8 MB，避免进仓库 8 MB / 4 MB 的原始 f32。
  const compressed = readFileSync(
    new URL(`../../../assets/${TABLE_FILE[variant]}`, import.meta.url),
  );
  const built = Solver.fromTable(
    new Variant(SOLVER_VARIANT[variant]),
    Uint8Array.from(gunzipSync(compressed)),
  );
  SOLVERS[variant] = built;
  return built;
}

function situationOf(
  variant: YatzyVariant,
  player: YatzyPlayerState,
): string {
  const dice = player.dice.slice().sort((a, b) => a - b);
  const mapping = SOLVER_CATEGORY[variant];
  const filled = YATZY_VARIANT_CATEGORIES[variant]
    .filter((category) => player.scores[category] !== undefined)
    .map((category) => mapping[category])
    .filter((id): id is string => Boolean(id))
    .join(',');
  const upper = YATZY_UPPER.reduce(
    (total, category) => total + (player.scores[category] ?? 0),
    0,
  );
  const fields = [
    `dice ${dice.join(' ')}`,
    `rolls ${Math.max(0, 3 - player.rollsUsed)}`,
    `upper ${upper}`,
    `filled ${filled || '-'}`,
  ];
  // 北美规则里五同格一旦填过，状态串必须带五同格的状态（0 或 50）。
  if (variant === 'american' && player.scores.yatzy !== undefined) {
    fields.push(`five_of_a_kind ${player.scores.yatzy === 50 ? 50 : 0}`);
  }
  return fields.join(' | ');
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

function bestOptionValue(variant: YatzyVariant, player: YatzyPlayerState): number | null {
  const options = getSolver(variant).optionValues(situationOf(variant, player));
  if (!options.length) return null;
  return Math.max(...options.map((option) => option.value));
}

/**
 * EX 骰置换：置换不消耗掷骰次数，所以直接对“不换”和与每颗骰子置换后的
 * 局面各求一次最优期望值；只有严格更好才置换。置换后的骰子是新的，引擎会
 * 清掉该位置的保留标记，下一次调用再按求解器的 keep 调整。
 */
function chooseSwap(
  variant: YatzyVariant,
  player: YatzyPlayerState,
): number | null {
  if (typeof player.supplyDie !== 'number' || player.supplyDie === null) return null;

  let bestValue = bestOptionValue(variant, player);
  if (bestValue === null) return null;
  let bestIndex: number | null = null;

  for (let index = 0; index < player.dice.length; index += 1) {
    if (player.dice[index] === player.supplyDie) continue;
    const dice = player.dice.slice();
    dice[index] = player.supplyDie;
    const candidate: YatzyPlayerState = { ...player, dice, supplyDie: player.dice[index] };
    const value = bestOptionValue(variant, candidate);
    if (value !== null && value > bestValue + 1e-9) {
      bestValue = value;
      bestIndex = index;
    }
  }
  return bestIndex;
}

/**
 * 返回 AI 的下一步。多步保留会逐颗返回 hold，服务器会连续推进；
 * 局面已等待/结束时返回 null。
 */
export function yatzyBotAction(state: YatzyState, seat: number): YatzyAction | null {
  const player = state.players[seat];
  if (!player || state.finished) return null;
  const variant = variantOf(state);
  const categories = YATZY_VARIANT_CATEGORIES[variant];

  const filled = categories.filter((category) => player.scores[category] !== undefined).length;
  if (filled >= categories.length || filled >= state.round) return null;

  try {
    // EX 骰：先把供应骰置换进更划算的手牌，再让求解器决定保留/填分。
    if (state.exDie) {
      const swapIndex = chooseSwap(variant, player);
      if (swapIndex !== null) return { type: 'swap', index: swapIndex };
    }

    const situation = situationOf(variant, player);
    const options = getSolver(variant).optionValues(situation);
    if (!options.length) return null;

    const best = Math.max(...options.map((option) => option.value));
    const scoreTie = options.find(
      (option) => option.action.startsWith('score ') && Math.abs(option.value - best) < 1e-9,
    );
    const chosen = scoreTie ?? options.find((option) => Math.abs(option.value - best) < 1e-9);
    if (!chosen) return null;

    if (chosen.action.startsWith('score ')) {
      const id = chosen.action.slice('score '.length);
      const category = FROM_SOLVER[variant].get(id);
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
  for (const category of categories) {
    if (player.scores[category] !== undefined) continue;
    const score =
      scoreCategory(category, player.dice, variant, player.scores) +
      yahtzeeBonusOf(player.dice, player.scores, variant);
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
    }
  }
  return bestCategory ? { type: 'score', category: bestCategory } : null;
}
