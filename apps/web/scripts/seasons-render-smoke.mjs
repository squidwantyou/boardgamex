#!/usr/bin/env node
/**
 * 四季物语前端渲染冒烟（无需浏览器）：
 * 用 Vite 的 ssrLoadModule 加载真实的 Panel.tsx / index.tsx，把引擎跑出的每个
 * 状态用 react-dom/server 渲染成静态 HTML，覆盖轮抽/组牌/选骰/行动/各类弹窗/
 * 终局/观战视图。能抓住「JSX 里访问不存在字段」「组件崩溃」这类构建查不出的问题。
 *
 * 不进 CI（依赖 vite + 真实引擎）；用法（在 apps/web 下）：
 *   pnpm --filter @bgx/server build
 *   node scripts/seasons-render-smoke.mjs [局数]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { seasons } from '../../../../bgx_seasons/dist/server/engine.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
// 四季物语的源码在独立仓库 bgx_seasons 里，Vite 通过 /@fs 绝对路径加载。
const SEASONS_SRC = path.resolve(ROOT, '../../../bgx_seasons/src/web');
const seasonsModule = (file) => `/@fs${path.join(SEASONS_SRC, file)}`;
const GAMES = Number(process.argv[2] ?? 3);
const ELEMENTS = ['water', 'air', 'fire', 'earth'];

function makeRng(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return {
    next,
    int: (max) => Math.floor(next() * max),
    pick: (a) => a[Math.floor(next() * a.length)],
    shuffle: (a) => [...a].sort(() => next() - 0.5),
  };
}

/** 通用选择候选（与 soak 脚本同思路，只为把对局推进下去）。 */
function candidates(state) {
  const p = state.pendingChoice;
  const seat = p.choosingSeat;
  const me = state.players[seat];
  if (p.kind === 'branch') return (p.options.branches ?? []).map((branch) => ({ id: branch.id }));
  if (p.kind === 'month_advance') return [{ direction: 'forward', steps: 1 }];
  if (p.kind === 'card_pick') {
    const pool = p.options.purpose === 'discard' ? me.hand : (state.pendingCards ?? []);
    return pool.map((card) => ({ uid: card.u }));
  }
  if (p.kind === 'card_list') {
    const cards = state.pendingCards ?? [];
    const keep = typeof p.options.keep === 'number' ? p.options.keep : 1;
    return keep === 1 ? cards.map((card) => [card.u]) : [cards.slice(0, keep).map((card) => card.u)];
  }
  if (p.kind === 'multi_player_pick') return me.played.map((card) => ({ uid: card.u }));
  if (p.kind === 'element_multi') {
    return [(p.options.elements ?? []).map((item) => item.element)];
  }
  if (p.kind === 'element_pick') {
    return ELEMENTS.filter((element) => me.energies[element] > 0).map((element) => ({ element }));
  }
  if (p.kind === 'sacrifice_cards') return me.played.map((card) => card.u);
  if (p.kind === 'energy_discard') {
    const total = typeof p.options.amount === 'number' ? p.options.amount : 0;
    const available = p.options.available ?? {};
    const out = { water: 0, air: 0, fire: 0, earth: 0 };
    let left = total;
    for (const element of ELEMENTS) {
      const take = Math.min(available[element] ?? 0, left);
      out[element] = take;
      left -= take;
    }
    return [out];
  }
  if (p.kind === 'energy_swap') {
    const total = typeof p.options.total === 'number' ? p.options.total : 0;
    const current = p.options.current ?? {};
    const incoming = p.options.incoming ?? {};
    const pool = {};
    for (const element of ELEMENTS) pool[element] = (current[element] ?? 0) + (incoming[element] ?? 0);
    const out = { water: 0, air: 0, fire: 0, earth: 0 };
    let left = total;
    for (const element of ELEMENTS) {
      out[element] = Math.min(pool[element], left);
      left -= out[element];
      if (left <= 0) break;
    }
    return [out];
  }
  if (p.kind === 'element_alloc' && p.key === 'cost_reduce') {
    // 减费必须减到「剩下的费用真的付得起」，否则引擎会 cant_afford。
    const cost = p.options.cost ?? {};
    const caps = p.options.maxPerElement ?? {};
    const reserve = { water: 0, air: 0, fire: 0, earth: 0 };
    for (const element of ELEMENTS) reserve[element] = me.energies[element] ?? 0;
    for (const card of me.played) {
      for (const element of ELEMENTS) reserve[element] += card.stored?.[element] ?? 0;
    }
    const affordable = (next) =>
      ELEMENTS.every((element) => (next[element] ?? 0) <= reserve[element]) &&
      (next.crystal ?? 0) <= me.crystals;
    const options = [];
    for (const element of ELEMENTS) {
      if ((caps[element] ?? 0) <= 0) continue;
      const reduced = { ...cost, [element]: Math.max(0, (cost[element] ?? 0) - 1) };
      if (affordable(reduced)) {
        options.push({ water: 0, air: 0, fire: 0, earth: 0, [element]: 1 });
      }
    }
    return options.length ? options : [{ water: 0, air: 0, fire: 0, earth: 0 }];
  }
  const amount = typeof p.options.amount === 'number' ? p.options.amount : 1;
  const caps = p.options.maxPerElement ?? {};
  const out = { water: 0, air: 0, fire: 0, earth: 0 };
  let left = amount;
  for (const element of ELEMENTS) {
    out[element] = Math.min(left, typeof caps[element] === 'number' ? caps[element] : left);
    left -= out[element];
    if (left <= 0) break;
  }
  if (left > 0) out.water += left;
  return [out];
}

const server = await createServer({
  root: ROOT,
  configFile: path.join(ROOT, 'vite.config.ts'),
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true },
});

const warnings = [];
const originalError = console.error;
console.error = (...args) => {
  warnings.push(args.map(String).join(' '));
  originalError(...args);
};

function makeView(state, seat) {
  const game = seasons.view(state, seat);
  const status = state.phase === 'ended' ? 'finished' : 'active';
  return {
    matchId: 'render-smoke',
    gameId: 'seasons',
    gameName: '四季物语',
    status,
    visibility: 'public',
    seq: 1,
    version: 1,
    players: state.players.map((player) => ({
      seat: player.seat,
      userId: `p${player.seat}`,
      name: `玩家${player.seat}`,
      isYou: player.seat === seat,
    })),
    hostId: 'p0',
    minPlayers: 2,
    maxPlayers: 4,
    options: {},
    you: { userId: seat === null ? 'p0' : `p${seat}`, seat, spectator: seat === null },
    currentSeat: seasons.turn(state),
    winner: seasons.winner(state),
    aborted: false,
    canResign: seat === null ? false : seasons.resignable(state, seat),
    createdAt: 0,
    startedAt: 0,
    endedAt: status === 'finished' ? 0 : null,
    game,
  };
}

let renders = 0;
const pendingSeen = new Set();
try {
  const panelMod = await server.ssrLoadModule(seasonsModule('Panel.tsx'));
  const pluginMod = await server.ssrLoadModule(seasonsModule('index.tsx'));
  const Panel = panelMod.SeasonsPanel;
  const plugin = pluginMod.plugin;
  if (typeof Panel !== 'function') throw new Error('Panel.tsx 未导出 SeasonsPanel');

  // B39：大厅/等待页用的轻量 seasons meta（来自 @bgx/seasons/protocol）必须与真实插件一致，
  // 否则按需加载后大厅展示会与对局内漂移；同时确认 loadGameUi 真能拿到带 Panel 的插件。
  const stable = (value) =>
    JSON.stringify(value, (_key, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
        : v,
    );
  const hostGames = await server.ssrLoadModule('/src/games/index.ts');
  if (hostGames.listGameUis()[0]?.meta.id !== 'seasons') {
    throw new Error('B39：大厅游戏列表首位不是 seasons');
  }
  const hostSeasons = hostGames.getGameUiMeta('seasons');
  if (!hostSeasons) throw new Error('B39：大厅 meta 缺少 seasons');
  if (stable(hostSeasons.meta) !== stable(plugin.meta)) {
    throw new Error('B39：大厅 seasons meta 与插件 meta 漂移，请同步 apps/web/src/games/index.ts');
  }
  const loadedSeasons = await hostGames.loadGameUi('seasons');
  if (!loadedSeasons || typeof loadedSeasons.Panel !== 'function') {
    throw new Error('B39：loadGameUi(seasons) 未返回带 Panel 的插件');
  }

  const ctx = { now: 0, rng: makeRng(7) };
  const apply = (state, seat, action) => {
    const result = seasons.reduce(state, seat, action, ctx);
    if (!result.ok) throw new Error(`${action.type} 失败：${result.code} ${result.message}`);
    return result.state;
  };

  const durs = [];
  const renderState = (state, where) => {
    if (state.pendingChoice) pendingSeen.add(state.pendingChoice.kind);
    for (const seat of [0, 1, null]) {
      const view = makeView(state, seat);
      let html = '';
      try {
        const started = performance.now();
        html = renderToStaticMarkup(
          createElement(Panel, {
            view,
            mySeat: seat,
            disabled: false,
            onAction: () => {},
          }),
        );
        durs.push(performance.now() - started);
        if (!html.includes('ss-board')) throw new Error('Panel 输出缺少 ss-board 根节点');
        if (seat === 0) {
          for (const marker of ['术语与骰面图例', 'Bug/建议', '战况', 'ss-table', 'ss-log-full']) {
            if (!html.includes(marker)) throw new Error(`Panel 输出缺少关键入口：${marker}`);
          }
        }
        if (seat === 0 && state.phase === 'play' && !html.includes('ss-die-')) {
          throw new Error('骰池缺少骰子按钮（ss-die-）');
        }
        if (seat === 0 && state.phase === 'play' && (view.players[0].hand?.length ?? 0) > 1 && !html.includes('手牌排序')) {
          throw new Error('手牌缺少排序入口');
        }
        if (state.phase === 'ended') {
          for (const marker of ['ss-result', 'ss-result-row']) {
            if (!html.includes(marker)) throw new Error(`终局结算缺少 ${marker}`);
          }
        }
        renders += 1;
      } catch (error) {
        throw new Error(`渲染失败（${where}，座位 ${seat === null ? '观战' : seat}）：${error.message}`);
      }
      // 插件文案函数也跑一遍：headline/statusLine/playerBadge/eventMessage
      const text = [
        plugin.headline(view, seat),
        plugin.statusLine(view, seat),
        ...state.players.map((player) => plugin.playerBadge?.(view, player.seat) ?? ''),
      ];
      if (text.some((entry) => typeof entry !== 'string' || entry.includes('undefined'))) {
        throw new Error(`文案异常（${where}，座位 ${seat === null ? '观战' : seat}）：${JSON.stringify(text)}`);
      }
      // 反馈 #84/#85：选骰阶段必须说清「到你选」还是「等对手选」
      if (state.phase === 'play' && state.turnOwner === null && state.currentPicker !== null) {
        const picker = state.currentPicker;
        const mine = plugin.headline(view, picker);
        if (mine !== '到你选择季节骰子') {
          throw new Error(`#84 选骰提示异常（${where}）：自己是 currentPicker 时得到「${mine}」`);
        }
        const other = (picker + 1) % state.players.length;
        const theirs = plugin.headline(view, other);
        if (theirs !== '等待对手选择季节骰子') {
          throw new Error(`#85 选骰提示异常（${where}）：对手选骰时得到「${theirs}」`);
        }
        if (seat === picker && !html.includes('到你选择季节骰子')) {
          throw new Error(`#84 牌桌顶部缺少「到你选择季节骰子」（${where}）`);
        }
        if (seat === other && !html.includes('选择季节骰子')) {
          throw new Error(`#85 牌桌顶部缺少等待提示（${where}）`);
        }
      }
      // 反馈 #93/#95：每位玩家要有座位号
      if (seat !== null && !html.includes('ss-seat-no')) {
        throw new Error(`#93/#95 玩家面板缺少座位号（${where}）`);
      }
    }
  };

  for (let game = 0; game < GAMES; game += 1) {
    const playerCount = game === 0 ? 2 : game === 1 ? 4 : 3;
    let state = seasons.setup(playerCount, {}, makeRng(50 + game));
    let guard = 0;
    renderState(state, `game=${game} 开局`);
    while (state.phase !== 'ended' && guard++ < 20000) {
      if (state.pendingChoice) {
        renderState(state, `game=${game} 待选 ${state.pendingChoice.kind}`);
        const seat = state.pendingChoice.choosingSeat;
        let next = null;
        const tried = [];
        for (const choice of candidates(state)) {
          const result = seasons.reduce(state, seat, { type: 'resolve-choice', choice }, ctx);
          if (result.ok) {
            next = result.state;
            break;
          }
          tried.push([result.code, result.message, JSON.stringify(choice)]);
        }
        if (!next) throw new Error(`resolve-choice 全部候选失败：${JSON.stringify(state.pendingChoice)} ${JSON.stringify(tried)}`);
        state = next;
        continue;
      }
      if (state.phase === 'draft') {
        const seat = state.players.findIndex((player) => player.drafted.length === state.draftRound);
        state = apply(state, seat, { type: 'draft-pick', cardUid: state.players[seat].draftHand[0].u });
      } else if (state.phase === 'organize') {
        const seat = state.players.findIndex((player) => !player.organizeDone);
        const me = state.players[seat];
        const taken = new Set(me.organizeYear1);
        const uids = me.drafted.filter((card) => !taken.has(card.u)).slice(0, 3).map((card) => card.u);
        state = apply(state, seat, { type: 'organize', cardUids: uids });
      } else if (state.turnOwner === null) {
        const seat = state.currentPicker;
        state = apply(state, seat, {
          type: 'draft-dice',
          dieIndex: state.season.dice.findIndex((die) => die.pickedBy === null),
        });
      } else {
        const seat = state.turnOwner;
        let acted = false;
        for (const card of state.players[seat].hand) {
          const result = seasons.reduce(state, seat, { type: 'summon', cardUid: card.u }, ctx);
          if (result.ok) {
            state = result.state;
            acted = true;
            break;
          }
        }
        if (!acted) state = apply(state, seat, { type: 'end-turn' });
      }
      renderState(state, `game=${game} step=${guard} phase=${state.phase}`);
    }
    if (state.phase !== 'ended') throw new Error(`game=${game} 未跑完（guard=${guard}）`);
    renderState(state, `game=${game} 终局`);
  }

  // 插件事件文案：确保每种事件都不抛错，返回 null 或 {text}。
  const eventSamples = [
    { type: 'summon', seat: 0, cardUid: 1, cardId: 18 },
    { type: 'activate', seat: 0, cardUid: 1, cardId: 34 },
    { type: 'transmute', seat: 1, element: 'water', amount: 2 },
    { type: 'end-turn', seat: 1 },
    { type: 'resign', seat: 1 },
    { type: 'choice', seat: 0, kind: 'element_alloc' },
    { type: 'score', seat: 0, points: 3 },
  ];
  for (const event of eventSamples) {
    const message = plugin.eventMessage?.(event) ?? null;
    if (message !== null && (typeof message.text !== 'string' || message.text.length === 0)) {
      throw new Error(`eventMessage 返回异常：${JSON.stringify(event)} → ${JSON.stringify(message)}`);
    }
  }

  // 合成各类 pendingChoice，直接渲染 ChoiceModal，覆盖真实对局里不一定触发的分支。
  const choiceMod = await server.ssrLoadModule(seasonsModule('ChoiceModal.tsx'));
  const ChoiceModal = choiceMod.ChoiceModal;
  const modalState = seasons.setup(2, {}, makeRng(9));
  const modalView = makeView(modalState, 0);
  const cardPool = modalState.players[0].hand.slice(0, 3);
  const synthetic = [
    { kind: 'element_alloc', key: 'test_alloc', choosingSeat: 0, options: { title: '选 2 个能量', amount: 2, label: '确定', maxPerElement: { water: 1 } } },
    { kind: 'element_pick', key: 'test_pick', choosingSeat: 0, options: { title: '选择一种能量', amount: 1, label: '确定' } },
    { kind: 'element_multi', key: 'test_multi_element', choosingSeat: 0, options: { title: '选择要转换的能量类型', label: '转换', elements: [{ element: 'water', count: 2 }, { element: 'air', count: 1 }] } },
    { kind: 'card_pick', key: 'test_card_pick', choosingSeat: 0, options: { title: '选 1 张牌', label: '选择', cards: cardPool } },
    { kind: 'card_list', key: 'test_card_list', choosingSeat: 0, options: { title: '保留 1 张', keep: 1, label: '保留', cards: cardPool } },
    { kind: 'card_list', key: 'arcane_telescope', choosingSeat: 0, options: { title: '按牌堆顺序排列', keep: 3, label: '确定', cards: cardPool, orderOnly: true } },
    { kind: 'sacrifice_cards', key: 'test_sacrifice', choosingSeat: 0, options: { title: '选择要牺牲的卡', label: '牺牲', remaining: 1, chosen: [] } },
    { kind: 'multi_player_pick', key: 'test_multi', choosingSeat: 0, options: { title: '选择每位玩家的一张牌', label: '确定', players: [1] } },
    { kind: 'branch', key: 'crystal_orb', choosingSeat: 0, options: { title: '看牌堆顶', label: '确定', card: { i: 12, u: 9001 }, branches: [{ id: 'keep', label: '放回牌堆顶', enabled: true }, { id: 'summon', label: '弃 4 能量免费召唤', enabled: true }] } },
    { kind: 'branch', key: 'test_branch', choosingSeat: 0, options: { title: '选择分支', label: '确定', branches: [{ id: 'normal', label: '正常结算', enabled: true }, { id: 'alternative', label: '重掷骰子', enabled: false }] } },
    { kind: 'month_advance', key: 'test_month', choosingSeat: 0, options: { title: '季节轮前进/后退', label: '确定' } },
    { kind: 'energy_discard', key: 'test_discard', choosingSeat: 0, options: { title: '储备上限变为 7，请弃掉 2 个能量', amount: 2, available: { water: 3, air: 1, fire: 0, earth: 0 }, label: '弃掉' } },
    { kind: 'energy_swap', key: 'test_swap', choosingSeat: 0, options: { title: '储备区将超上限', amount: 2, total: 7, pool: 9, current: { water: 3, air: 2, fire: 1, earth: 1 }, incoming: { water: 2, air: 0, fire: 0, earth: 0 } } },
  ];
  for (const pending of synthetic) {
    const game = { ...modalView.game, pendingChoice: pending, myTurn: true };
    let html;
    try {
      html = renderToStaticMarkup(createElement(ChoiceModal, { game, mySeat: 0, onSend: () => {} }));
    } catch (error) {
      throw new Error(`ChoiceModal 渲染失败（${pending.kind}）：${error.message}`);
    }
    if (!html.includes('ss-inline-choice')) throw new Error(`ChoiceModal 输出缺少 ss-inline-choice（${pending.kind}）`);
    if (pending.key === 'crystal_orb' && !html.includes('ss-choice-peek')) throw new Error('水晶球看牌缺少卡图预览');
    if (pending.kind === 'month_advance') {
      for (const label of ['后退 1 格', '后退 2 格', '后退 3 格', '前进 1 格', '前进 3 格']) {
        if (!html.includes(`aria-label="${label}"`)) throw new Error(`#86：时光之靴缺少「${label}」按钮`);
      }
    }
    renders += 1;
    pendingSeen.add(pending.kind);
  }

  // #69 回归：长颈阿姆苏格「收回」只能选魔法物品，神仆不得出现在候选里。
  {
    const { CARD_BY_ID } = await import('../../../packages/protocol/dist/games/seasons-cards-all.js');
    const magic = [...CARD_BY_ID.values()].find((card) => card.type === 'magic_item');
    const familiar = [...CARD_BY_ID.values()].find((card) => card.type === 'familiar');
    if (!magic || !familiar) throw new Error('#69：卡表缺少 magic_item/familiar');
    const game = {
      ...modalView.game,
      players: modalView.game.players.map((player) => player.seat === 0
        ? { ...player, played: [{ i: magic.id, u: 8801 }, { i: familiar.id, u: 8802 }] }
        : player),
      pendingChoice: {
        kind: 'multi_player_pick', key: 'amsug', choosingSeat: 0,
        options: { title: '收回魔法物品', label: '收回', players: [0], purpose: 'return' },
      },
      myTurn: true,
    };
    const html = renderToStaticMarkup(createElement(ChoiceModal, { game, mySeat: 0, onSend: () => {} }));
    if (!html.includes(`aria-label="${magic.nameZh}`)) throw new Error('#69：魔法物品候选缺失');
    if (html.includes(`aria-label="${familiar.nameZh}`)) throw new Error('#69：神仆不应出现在收回候选');
    renders += 1;
  }

  durs.sort((a, b) => a - b);
  // 术语浮层里的骰面图例（F10.1）：SSR 直接渲染一次，确认图例与说明都在。
  const glossaryMod = await server.ssrLoadModule(seasonsModule('Glossary.tsx'));
  const Glossary = glossaryMod.Glossary;
  const glossaryHtml = renderToStaticMarkup(createElement(Glossary, { onClose: () => {} }));
  renders += 1;
  for (const marker of ['骰面符号', '召唤等级 +1', '外圈描边', '底部小点']) {
    if (!glossaryHtml.includes(marker)) throw new Error(`术语浮层缺少 ${marker}`);
  }

  const avg = durs.reduce((sum, value) => sum + value, 0) / Math.max(1, durs.length);
  const p95 = durs[Math.floor(durs.length * 0.95)] ?? 0;
  // 历史基线约 5.8–6.0ms（12-09~12-18 实测 5.8–6.4ms）；6ms 曾贴着实测值没有余量，
  // 2026-12-18 框架班 T8.9 决定把默认预算重新标定为 8ms（留负载余量），6ms 改为软告警；
  // 临时放宽/收紧仍可用 `SSR_BUDGET_MS=N pnpm ...`，改动理由记入 docs/bgx-framework-plan.md §3。
  const budget = Number(process.env.SSR_BUDGET_MS ?? 8);
  if (avg > budget) {
    throw new Error(
      `SSR 单次渲染平均 ${avg.toFixed(2)}ms，超过 ${budget}ms 预算（2026-12 实测基线约 5.8–6.4ms）`,
    );
  }
  console.log(`SSR 渲染耗时：平均 ${avg.toFixed(3)}ms，p95 ${p95.toFixed(3)}ms，样本 ${durs.length}`);
  if (avg > 6) {
    console.warn(`注意：SSR 平均 ${avg.toFixed(3)}ms 高于历史 6ms 基线（默认预算已放宽到 8ms，见 T8.9）`);
  }
  console.log(`OK 渲染冒烟：${renders} 次渲染，覆盖弹窗 ${[...pendingSeen].sort().join('/') || '无'}`);
  if (warnings.length > 0) {
    console.error(`注意：React 输出 ${warnings.length} 条 console.error（可能是 key 警告）：`);
    for (const warning of warnings.slice(0, 5)) console.error(`  - ${warning.slice(0, 300)}`);
  }
} finally {
  console.error = originalError;
  await server.close();
}
