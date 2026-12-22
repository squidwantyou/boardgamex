/* 比赛赛制：纯逻辑。这里不碰数据库，便于单测与将来扩展新赛制。 */

export type TournamentFormatId =
  | 'single_elimination'
  | 'swiss'
  | 'double_elimination'
  | 'team_arena'
  | 'free';

export interface FixturePlan {
  id: string;
  round: number;
  stage: string;
  label: string;
  homeId: string | null;
  awayId: string | null;
  homeSrc: string | null;
  awaySrc: string | null;
}

export const FORMAT_META: Record<TournamentFormatId, { label: string; requiresTeams: boolean; hasFixtures: boolean }> = {
  single_elimination: { label: '个人淘汰赛', requiresTeams: false, hasFixtures: true },
  swiss: { label: '个人瑞士轮', requiresTeams: false, hasFixtures: true },
  double_elimination: { label: '个人双败淘汰', requiresTeams: false, hasFixtures: true },
  team_arena: { label: '两团队擂台赛', requiresTeams: true, hasFixtures: true },
  free: { label: '自由模式', requiresTeams: false, hasFixtures: false },
};

function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** 给首轮分配轮空：每场最多一个轮空，尽量均匀。 */
function seededByes(entryIds: string[], rng: () => number): (string | null)[] {
  const n = entryIds.length;
  const pairCount = 1 << (Math.ceil(Math.log2(Math.max(2, n))) - 1);
  const byeCount = pairCount * 2 - n;
  const shuffled = shuffle(entryIds, rng);
  const byePairs = new Set<number>();
  for (let i = 0; i < byeCount; i++) byePairs.add(Math.floor((i * pairCount) / byeCount));
  const slots: (string | null)[] = [];
  let idx = 0;
  for (let p = 0; p < pairCount; p++) {
    if (byePairs.has(p)) {
      slots.push(shuffled[idx++] ?? null, null);
    } else {
      slots.push(shuffled[idx++] ?? null, shuffled[idx++] ?? null);
    }
  }
  return slots;
}

export function buildSingleElimination(
  entryIds: string[],
  options: { thirdPlace?: boolean } = {},
  nextId: () => string,
  rng: () => number = Math.random,
): FixturePlan[] {
  const n = entryIds.length;
  if (n < 2) return [];
  const k = Math.ceil(Math.log2(n));
  const pairCount = 1 << (k - 1);
  const slots = seededByes(entryIds, rng);
  const plans: FixturePlan[] = [];
  const rounds: string[][] = [];
  const first: string[] = [];
  for (let p = 0; p < pairCount; p++) {
    const id = nextId();
    first.push(id);
    plans.push({
      id,
      round: 1,
      stage: 'main',
      label: k === 1 ? '决赛' : `第 1 轮 · 第 ${p + 1} 场`,
      homeId: slots[2 * p] ?? null,
      awayId: slots[2 * p + 1] ?? null,
      homeSrc: null,
      awaySrc: null,
    });
  }
  rounds.push(first);
  for (let r = 2; r <= k; r++) {
    const prev = rounds[r - 2]!;
    const current: string[] = [];
    for (let i = 0; i < prev.length / 2; i++) {
      const id = nextId();
      current.push(id);
      plans.push({
        id,
        round: r,
        stage: 'main',
        label: r === k ? '决赛' : `第 ${r} 轮 · 第 ${i + 1} 场`,
        homeId: null,
        awayId: null,
        homeSrc: `W:${prev[2 * i]}`,
        awaySrc: `W:${prev[2 * i + 1]}`,
      });
    }
    rounds.push(current);
  }
  if (options.thirdPlace && k >= 2) {
    const semis = rounds[k - 2]!;
    plans.push({
      id: nextId(),
      round: k,
      stage: 'third',
      label: '季军赛',
      homeId: null,
      awayId: null,
      homeSrc: `L:${semis[0]}`,
      awaySrc: `L:${semis[1]}`,
    });
  }
  return plans;
}

export function buildDoubleElimination(
  entryIds: string[],
  nextId: () => string,
  rng: () => number = Math.random,
): FixturePlan[] {
  const n = entryIds.length;
  if (n < 2) return [];
  const k = Math.ceil(Math.log2(n));
  const pairCount = 1 << (k - 1);
  const slots = seededByes(entryIds, rng);
  const plans: FixturePlan[] = [];
  const wbRounds: string[][] = [];

  // 胜者组首轮
  const wb1: string[] = [];
  for (let p = 0; p < pairCount; p++) {
    const id = nextId();
    wb1.push(id);
    plans.push({
      id,
      round: 1,
      stage: 'main',
      label: k === 1 ? '胜者组决赛' : `胜者组第 1 轮 · 第 ${p + 1} 场`,
      homeId: slots[2 * p] ?? null,
      awayId: slots[2 * p + 1] ?? null,
      homeSrc: null,
      awaySrc: null,
    });
  }
  wbRounds.push(wb1);

  // 胜者组后续轮次
  for (let r = 2; r <= k; r++) {
    const prev = wbRounds[r - 2]!;
    const current: string[] = [];
    for (let i = 0; i < prev.length / 2; i++) {
      const id = nextId();
      current.push(id);
      plans.push({
        id,
        round: r,
        stage: 'main',
        label: r === k ? '胜者组决赛' : `胜者组第 ${r} 轮 · 第 ${i + 1} 场`,
        homeId: null,
        awayId: null,
        homeSrc: `W:${prev[2 * i]}`,
        awaySrc: `W:${prev[2 * i + 1]}`,
      });
    }
    wbRounds.push(current);
  }

  let survivors: string[] = [];
  let lbRound = k + 1;
  if (k >= 2) {
    // 败者组第 1 轮：胜者组首轮的两个负者相碰
    const lb1: string[] = [];
    for (let i = 0; i < wb1.length / 2; i++) {
      const id = nextId();
      lb1.push(id);
      plans.push({
        id,
        round: lbRound,
        stage: 'lower',
        label: `败者组第 ${lbRound} 轮 · 第 ${i + 1} 场`,
        homeId: null,
        awayId: null,
        homeSrc: `L:${wb1[2 * i]}`,
        awaySrc: `L:${wb1[2 * i + 1]}`,
      });
    }
    survivors = lb1;
    lbRound++;

    const consolidate = (input: string[]): string[] => {
      const out: string[] = [];
      for (let i = 0; i < input.length / 2; i++) {
        const id = nextId();
        out.push(id);
        plans.push({
          id,
          round: lbRound,
          stage: 'lower',
          label: `败者组第 ${lbRound} 轮 · 第 ${i + 1} 场`,
          homeId: null,
          awayId: null,
          homeSrc: `W:${input[2 * i]}`,
          awaySrc: `W:${input[2 * i + 1]}`,
        });
      }
      lbRound++;
      return out;
    };

    for (let r = 2; r <= k; r++) {
      const drops = wbRounds[r - 1]!;
      // 败者组被胜者组第 r 轮负者挑战
      const mixed: string[] = [];
      for (let i = 0; i < drops.length; i++) {
        const id = nextId();
        mixed.push(id);
        plans.push({
          id,
          round: lbRound,
          stage: 'lower',
          label: `败者组第 ${lbRound} 轮 · 第 ${i + 1} 场`,
          homeId: null,
          awayId: null,
          homeSrc: `L:${drops[i]}`,
          awaySrc: `W:${survivors[survivors.length - 1 - i] ?? ''}`,
        });
      }
      survivors = mixed;
      lbRound++;
      if (r < k) {
        survivors = consolidate(survivors);
      }
    }
  }

  const wbFinal = wbRounds[k - 1]!;
  if (k >= 2) {
    plans.push({
      id: nextId(),
      round: lbRound,
      stage: 'grand_final',
      label: '总决赛',
      homeId: null,
      awayId: null,
      homeSrc: `W:${wbFinal[0]}`,
      awaySrc: `W:${survivors[0] ?? ''}`,
    });
  } else {
    plans.push({
      id: nextId(),
      round: 1,
      stage: 'grand_final',
      label: '总决赛',
      homeId: null,
      awayId: null,
      homeSrc: `W:${wbFinal[0]}`,
      awaySrc: `L:${wbFinal[0]}`,
    });
  }
  return plans;
}

export interface SwissFixtureData {
  homeId: string | null;
  awayId: string | null;
  winnerId: string | null;
}

export interface SwissRoundPlan {
  round: number;
  pairs: [string, string][];
  bye: string | null;
}

export function swissRoundCount(entryCount: number, configured?: number): number {
  if (configured && configured > 0) return configured;
  return Math.max(1, Math.ceil(Math.log2(Math.max(2, entryCount))));
}

/**
 * 生成瑞士轮下一轮配对：按胜场分组，组内随机，避免重复交手；
 * 人数为奇数时最低分且未轮空过的选手轮空（轮空记 1 胜）。
 */
export function swissPairings(
  entryIds: string[],
  previous: SwissFixtureData[],
  round: number,
  rng: () => number = Math.random,
): SwissRoundPlan {
  const wins = new Map<string, number>();
  const byes = new Set<string>();
  const played = new Map<string, Set<string>>();
  for (const id of entryIds) {
    wins.set(id, 0);
    played.set(id, new Set());
  }
  const pairKey = (a: string, b: string) => [a, b].sort().join('\u0000');
  const playedPairs = new Set<string>();
  for (const f of previous) {
    if (f.homeId && f.awayId) {
      playedPairs.add(pairKey(f.homeId, f.awayId));
      played.get(f.homeId)?.add(f.awayId);
      played.get(f.awayId)?.add(f.homeId);
      if (f.winnerId) wins.set(f.winnerId, (wins.get(f.winnerId) ?? 0) + 1);
    } else if (f.homeId && !f.awayId) {
      byes.add(f.homeId);
      wins.set(f.homeId, (wins.get(f.homeId) ?? 0) + 1);
    } else if (f.awayId && !f.homeId) {
      byes.add(f.awayId);
      wins.set(f.awayId, (wins.get(f.awayId) ?? 0) + 1);
    }
  }

  // 先决定轮空
  let bye: string | null = null;
  const pool = entryIds.slice();
  if (pool.length % 2 === 1) {
    const candidates = pool.filter((id) => !byes.has(id)).sort((a, b) => (wins.get(a) ?? 0) - (wins.get(b) ?? 0));
    const pick = candidates.length ? candidates[0]! : pool.slice().sort((a, b) => (wins.get(a) ?? 0) - (wins.get(b) ?? 0))[0]!;
    bye = pick;
  }

  const remaining = shuffle(
    pool.filter((id) => id !== bye),
    rng,
  ).sort((a, b) => (wins.get(b) ?? 0) - (wins.get(a) ?? 0));
  const pairs: [string, string][] = [];
  const remainingSet = new Set(remaining);
  const first = remaining[0];
  for (const a of remaining) {
    if (!remainingSet.has(a)) continue;
    const aWins = wins.get(a) ?? 0;
    // 优先同分、未交手；其次分差最近、未交手
    const candidates = remaining.filter((b) => {
      if (b === a || !remainingSet.has(b)) return false;
      return !playedPairs.has(pairKey(a, b));
    });
    if (candidates.length === 0) {
      // 实在只能重复交手
      const fallback = remaining.filter((b) => b !== a && remainingSet.has(b));
      if (fallback.length === 0) break;
      candidates.push(fallback[0]!);
    }
    candidates.sort((x, y) => {
      const sameX = (wins.get(x) ?? 0) === aWins ? 1 : 0;
      const sameY = (wins.get(y) ?? 0) === aWins ? 1 : 0;
      if (sameX !== sameY) return sameY - sameX;
      return Math.abs((wins.get(x) ?? 0) - aWins) - Math.abs((wins.get(y) ?? 0) - aWins);
    });
    const b = candidates[0]!;
    pairs.push([a, b]);
    remainingSet.delete(a);
    remainingSet.delete(b);
  }
  void first;
  return { round, pairs, bye };
}

/** 瑞士轮最终排名：胜场 → Buchholz → 直胜 → 原始顺序。 */
export function swissRankings(entryIds: string[], fixtures: SwissFixtureData[]): string[] {
  const wins = new Map<string, number>();
  const opponents = new Map<string, string[]>();
  const direct = new Map<string, Map<string, number>>();
  for (const id of entryIds) {
    wins.set(id, 0);
    opponents.set(id, []);
    direct.set(id, new Map());
  }
  for (const f of fixtures) {
    if (f.homeId && f.awayId) {
      opponents.get(f.homeId)?.push(f.awayId);
      opponents.get(f.awayId)?.push(f.homeId);
      if (f.winnerId) {
        wins.set(f.winnerId, (wins.get(f.winnerId) ?? 0) + 1);
        const loser = f.winnerId === f.homeId ? f.awayId : f.homeId;
        direct.get(f.winnerId)?.set(loser, (direct.get(f.winnerId)?.get(loser) ?? 0) + 1);
      }
    } else if (f.homeId && !f.awayId) {
      wins.set(f.homeId, (wins.get(f.homeId) ?? 0) + 1);
    } else if (f.awayId && !f.homeId) {
      wins.set(f.awayId, (wins.get(f.awayId) ?? 0) + 1);
    }
  }
  const buchholz = (id: string) =>
    (opponents.get(id) ?? []).reduce((sum, opp) => sum + (wins.get(opp) ?? 0), 0);
  return entryIds.slice().sort((a, b) => {
    const wa = wins.get(a) ?? 0;
    const wb = wins.get(b) ?? 0;
    if (wa !== wb) return wb - wa;
    const ba = buchholz(a);
    const bb = buchholz(b);
    if (ba !== bb) return bb - ba;
    const da = direct.get(a)?.get(b) ?? 0;
    const db = direct.get(b)?.get(a) ?? 0;
    if (da !== db) return db - da;
    return entryIds.indexOf(a) - entryIds.indexOf(b);
  });
}

/** 淘汰赛/双败的最终名次：按淘汰轮次从后往前排。 */
export function bracketRankings(
  entryIds: string[],
  fixtures: Array<SwissFixtureData & { round: number; stage: string }>,
  format: 'single_elimination' | 'double_elimination',
): string[] {
  const lossRound = new Map<string, number>();
  const participants = new Set(entryIds);
  for (const f of fixtures) {
    if (!f.homeId || !f.awayId || !f.winnerId) continue;
    const loser = f.winnerId === f.homeId ? f.awayId : f.homeId;
    const prev = lossRound.get(loser) ?? 0;
    lossRound.set(loser, Math.max(prev, f.round));
  }
  if (format === 'double_elimination') {
    // 双败：最后一次负于谁更晚淘汰；简单按「在败者组/总决赛最后一次出场并输掉」的轮次排。
    return entryIds.slice().sort((a, b) => {
      const ra = lossRound.get(a) ?? 0;
      const rb = lossRound.get(b) ?? 0;
      if (ra !== rb) return rb - ra;
      return entryIds.indexOf(a) - entryIds.indexOf(b);
    });
  }
  return entryIds.slice().sort((a, b) => {
    const ra = lossRound.get(a) ?? 0;
    const rb = lossRound.get(b) ?? 0;
    if (ra !== rb) return rb - ra;
    return entryIds.indexOf(a) - entryIds.indexOf(b);
  }).filter((id) => participants.has(id));
}
