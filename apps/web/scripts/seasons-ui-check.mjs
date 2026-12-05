import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { seasons } from '../../../../bgx_seasons/dist/server/engine.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'shots', 'cage-log-20261204');
const focused = process.argv.includes('--cage-log-only');
fs.mkdirSync(out, { recursive: true });
const rng = { next: () => .5, int: (max) => Math.floor(max / 2), shuffle: (items) => [...items], pick: (items) => items[0] };
const ref = (i, u = 8000 + i) => ({ i, u });
let state;
let replayStates = [];
function fixture(name) {
  let s = seasons.setup(2, { extensions: ['base', 'ext1', 'ext2', 'promo'] }, rng);
  s = { ...s, phase: 'play', month: 0, year: 1, seasonIdx: 0, turnOwner: 0, currentPicker: 0,
    dicePicked: [0, 1], pickedThisSeason: [], pendingChoice: null, pendingCards: null, pendingQueue: [],
    season: { index: 0, dice: [
      { id: 1, letter: 'w', face: 1, pip: 1, rewards: { crystals: 3 }, pickedBy: 0 },
      { id: 2, letter: 'w', face: 2, pip: 2, rewards: {}, pickedBy: 1 },
      { id: 3, letter: 'w', face: 3, pip: 3, rewards: {}, pickedBy: null },
    ] },
    log: Array.from({ length: 110 }, (_, i) => ({ seq: i + 1, t: 'effect',
      msg: i === 109 ? '座位 1「水之护符」晶化 2水、1风'
        : `座位 ${i % 2 + 1}「时光魔环」测试记录 ${i + 1}：获得 1{{water}}，水晶 +4` })),
    players: s.players.map((player, seat) => ({ ...player, gauge: 7, crystals: seat ? 88 : 123,
      maxEnergy: 7, energies: { water: 2, air: 1, fire: 1, earth: 2 },
      hand: seat ? [ref(22, 9022)] : [ref(31), ref(91), ref(92), ref(93), ref(94), ref(1)],
      played: seat ? [ref(19, 9019), ref(22, 9122)] : [{ ...ref(4), stored: { water: 2 } }, ref(45)],
      drafted: [], draftHand: [], library2: [], library3: [], badgesUsed: seat ? 3 : 1,
      organizeDone: true, canTransmute: true, transmuteBonus: 0, activatedThisTurn: [], cardMarks: {},
    })) };
  if (name === 'allocate') s.pendingChoice = { kind: 'element_alloc', key: 'extension_energy', choosingSeat: 0,
    options: { title: '获得元素', amount: 2, target: 'reserve', maxPerElement: { water: 2, earth: 2, air: 0, fire: 0 } } };
  if (name === 'log-escape') s.log.at(-1).msg =
    '座位 1「水之护符」<img data-injection src=x onerror="window.auditInjected=true"> & <script>window.auditInjected=true</script> 获得 1{{water}}';
  if (name === 'overflow') {
    s.players[0].energies = { water: 7, air: 0, fire: 0, earth: 0 };
    s.pendingChoice = { kind: 'energy_swap', key: 'energy_swap', choosingSeat: 0,
      options: { title: '储存区溢出：弃置两个元素', discardAmount: 2, total: 7, pool: 9,
        current: { water: 7, air: 0, fire: 0, earth: 0 }, incoming: { fire: 2 } } };
  }
  if (name === 'monolith') {
    s.players[0].played.push({ ...ref(53), stored: { water: 1, fire: 2 } });
    s.pendingChoice = { kind: 'element_multi', key: 'fairy_monolith', choosingSeat: 0,
      options: { title: '妖精石碑：选择取回元素', cardUid: ref(53).u } };
  }
  if (name === 'markers') {
    s.players[0].played.push(ref(62), ref(68));
    s.players[0].cardMarks = {
      [ref(62).u]: { jewels: 3, jewelElements: ['water', 'water', 'fire'] },
      [ref(68).u]: { ravenOriginalId: 68, ravenTarget: 9019 },
    };
    s.players[1].cardMarks = { 9122: { lockSource: 8089 } };
  }
  if (name === 'cage') {
    s.players[0].played = [];
    s.players[0].hand = [ref(85), ref(29)];
    s.players[0].energies.water = 3;
  }
  if (name === 'log-elements-audit') s.log = [
    { seq: 1, t: 'choice', msg: '座位 1「水之护符」获得：水×2、火×1' },
    { seq: 2, t: 'effect', msg: '四季秘镜：水×2 → 土×2' },
    { seq: 3, t: 'effect', msg: '座位 1「篡夺者乌鸦」：支付 水、风、1 水晶' },
    { seq: 4, t: 'badge', msg: '座位 1 徽章：水+火 → 土+风' },
    { seq: 5, t: 'effect', msg: '座位 1「生命药剂」：水、火 共 2 个元素 → 水晶 +8' },
    { seq: 6, t: 'choice', msg: '座位 1 弃掉 3 个水' },
  ];
  if (name === 'draw' || name === 'draw-bonus') {
    s.pendingCards = [ref(20, 9720), ...(name === 'draw-bonus' ? [ref(22, 9722)] : [])];
    s.pendingChoice = { kind: 'card_list', key: 'die_draw', choosingSeat: 0,
      options: { keep: 1, mandatoryKeep: name === 'draw-bonus', title: '骰面抽牌' } };
  }
  if (name === 'opponent-draw') {
    s.pendingCards = [ref(20, 9720)];
    s.pendingChoice = { kind: 'card_list', key: 'die_draw', choosingSeat: 1,
      options: { keep: 1, title: '骰面抽牌' } };
  }
  if (name === 'badge-offer') {
    s.season.dice[0].rewards.card = true;
    s.pendingChoice = { kind: 'branch', key: 'die_draw_bonus', choosingSeat: 0,
      options: { dieId: 1, title: '是否使用抽牌徽章？', branches: [
        { id: 'normal', label: '不使用，正常抽牌' }, { id: 'bonus', label: '使用抽牌徽章' },
      ] } };
  }
  if (name === 'final') {
    s.phase = 'ended';
    s.result = { winner: 0, draw: false, players: [{ seat: 0, crystals: 123, cardPoints: 30, effectPoints: 18,
      handSize: 6, handPenalty: 30, badgesUsed: 1, badgePenalty: 5, cardsInPlay: 2, energyLeft: 6, score: 136 }] };
  }
  if (name === 'round-order') {
    s.players[0].played = [ref(50), ref(56), ref(56, 8156)];
    s.turnOwner = 1;
    s.pickedThisSeason = [0];
    const ended = seasons.reduce(s, 1, { type: 'end-turn' }, { now: 0, rng });
    assert.equal(ended.ok, true);
    s = ended.state;
  }
  if (name === 'libraries') {
    s.players[0].library2 = [ref(22, 7622)];
    s.players[0].library3 = [ref(1, 7601)];
  }
  if (name === 'arus' || name === 'arus-play') {
    s.players[0].hand = [ref(83), ref(22)];
    s.players[0].played = [ref(1)];
    const summoned = seasons.reduce(s, 0, { type: 'summon', cardUid: ref(83).u }, { now: 0, rng });
    assert.equal(summoned.ok, true);
    s = summoned.state;
  }
  if (name === 'crown' || name === 'crown-discard') {
    s.players[0].hand = [ref(36), ref(22)];
    s.players[0].played = [];
    s.players[0].maxEnergy = 100;
    s.deck = [ref(1, 7701)];
    const summoned = seasons.reduce(s, 0, { type: 'summon', cardUid: ref(36).u }, { now: 0, rng });
    assert.equal(summoned.ok, true);
    s = summoned.state;
  }
  if (name === 'fortune-amulet') {
    s.players[0].played = [ref(20)];
    s.players[0].hand = [ref(31)];
    s.players[0].maxEnergy = 100;
  }
  if (name === 'preflight-unfunded') {
    s.players[0].played = [ref(20)];
    s.players[0].hand = [ref(31)];
    s.players[0].energies = { water: 0, air: 0, fire: 0, earth: 0 };
    s.players[0].crystals = 0;
  }
  if (name === 'double-steadfast') {
    s.players[0].played = [ref(64), ref(64, 8164)];
    s.players[0].canTransmute = false;
    s.turnOwner = null; s.currentPicker = 0; s.dicePicked = [];
    s.season.dice.forEach((die) => { die.pickedBy = null; });
    const first = seasons.reduce(s, 0, { type: 'draft-dice', dieIndex: 0 }, { now: 0, rng });
    assert.equal(first.ok, true);
    const second = seasons.reduce(first.state, 1, { type: 'draft-dice', dieIndex: 1 }, { now: 0, rng });
    assert.equal(second.ok, true); s = second.state;
  }
  if (name === 'fortune-double') {
    s.players[0].played = [ref(20), ref(20, 8120), ref(78), { ...ref(4), stored: { air: 1 } }];
    s.players[0].hand = [ref(6)];
    s.players[0].energies = { water: 1, air: 0, fire: 1, earth: 0 };
    s.players[0].maxEnergy = 100;
  }
  if (name === 'replay-final') {
    const draft = seasons.setup(2, { extensions: ['base', 'ext1', 'ext2', 'promo'] }, rng);
    const middle = structuredClone(s);
    middle.month = 5;
    s.phase = 'ended';
    s.result = { winner: 0, draw: false, players: s.players.map((player) => ({
      seat: player.seat, crystals: player.crystals, cardPoints: 0, effectPoints: 0, handSize: player.hand.length,
      handPenalty: 0, badgesUsed: 0, badgePenalty: 0, cardsInPlay: player.played.length,
      energyLeft: 6, score: player.crystals,
    })) };
    replayStates = [draft, middle, structuredClone(s)];
  }
  if (name === 'shield-throne') {
    s.players[0].played = [ref(63)];
    s.players[0].hand = [ref(60), ref(22)];
    s.players[0].maxEnergy = 100;
    s.players[0].energies = { water: 4, air: 4, fire: 4, earth: 4 };
    s.deck = [ref(1, 7701)];
    const summoned = seasons.reduce(s, 0, { type: 'summon', cardUid: ref(60).u }, { now: 0, rng });
    assert.equal(summoned.ok, true);
    s = summoned.state;
  }
  if (name === 'horn-amulet') {
    s.players[0].played = [ref(52), { ...ref(4), stored: { water: 1 } }];
    s.players[0].energies = { water: 0, air: 0, fire: 0, earth: 0 };
    s.pendingChoice = { kind: 'element_pick', key: 'horn_of_plenty', choosingSeat: 0,
      options: { title: '丰饶羊角：弃置一个能量', amount: 1, label: '弃置', cardUid: ref(52).u } };
  }
  if (name === 'life-amulet') {
    s.players[0].played = [ref(26), { ...ref(4), stored: { water: 2 } }, ref(8)];
    s.players[0].energies = { water: 0, air: 0, fire: 2, earth: 0 };
    const activated = seasons.reduce(s, 0, { type: 'activate', cardUid: ref(26).u }, { now: 0, rng });
    assert.equal(activated.ok, true);
    s = activated.state;
  }
  if (name === 'tie') {
    s.phase = 'ended';
    const score = { crystals: 100, cardPoints: 0, effectPoints: 0, handSize: 0, handPenalty: 0,
      badgesUsed: 0, badgePenalty: 0, energyLeft: 0, score: 100 };
    s.result = { winner: 1, draw: false, players: [
      { ...score, seat: 0, cardsInPlay: 1 }, { ...score, seat: 1, cardsInPlay: 2 },
    ] };
  }
  state = s;
}
function view(value = state, seat = 0) {
  return { matchId: 'local-audit', gameId: 'seasons', gameName: '四季物语', status: value.phase === 'ended' ? 'finished' : 'active',
    seq: value.actionSeq, version: 1, players: value.players.map((p) =>
      ({ seat: p.seat, userId: `p${p.seat}`, name: p.seat ? '对手' : 'Angel', isYou: p.seat === seat })),
    hostId: 'p0', minPlayers: 2, maxPlayers: 4, options: {}, visibility: 'private',
    you: { userId: 'p0', seat, spectator: false }, currentSeat: 0, winner: null,
    canResign: true, aborted: false, createdAt: 0, startedAt: 0, endedAt: null,
    game: seasons.view(value, seat) };
}
const client = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {SeasonsPanel} from '@bgx/seasons/web/Panel';
import {useToast} from '/src/hooks/useToast.ts';
import {Toast} from '/src/components/Toast.tsx';
function App() {
  const [view,setView]=React.useState(null);
  const {toast,show}=useToast();
  window.auditReset=async(name)=>{
    const response=await fetch('/bgx/__audit/state?scenario='+name);
    setView(await response.json());
  };
  React.useEffect(()=>{window.auditReset('play')},[]);
  const action=async(action)=>{
    const response=await fetch('/bgx/__audit/action',{method:'POST',body:JSON.stringify(action)});
    const result=await response.json();
    if(result.error){window.auditError=result.error;show(result.error,'error');return}
    setView(result);
  };
  return view?React.createElement(React.Fragment,null,
    React.createElement(SeasonsPanel,{view,mySeat:0,disabled:false,onAction:action}),
    React.createElement(Toast,{toast})):null;
}
createRoot(document.getElementById('root')).render(React.createElement(App));`;
const vite = await createServer({ root, cacheDir: path.join(root, 'node_modules/.vite-ui-audit'),
  server: { port: 5190, host: '127.0.0.1', strictPort: true },
  plugins: [{ name: 'local-ui-audit',
    resolveId: (id) => id === 'virtual:seasons-audit' ? '\0seasons-audit' : undefined,
    load: (id) => id === '\0seasons-audit' ? client : undefined,
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.includes('/api/matches/local-audit/replay')) {
          const url = new URL(req.url, 'http://localhost');
          const step = Number(url.searchParams.get('step'));
          const seat = Number(url.searchParams.get('seat'));
          res.setHeader('content-type', 'application/json');
          const projected = view(replayStates[step], seat);
          projected.status = 'finished';
          projected.game.canUndo = false;
          projected.game.myTurn = false;
          res.end(JSON.stringify({ view: projected, step, totalSteps: 3, currentRound: step ? 1 : null,
            rounds: [{ round: 1, year: 1, month: 6, step: 1 }] }));
          return;
        }
        if (!req.url?.includes('__audit')) return next();
        res.setHeader('content-type', 'application/json');
        if (req.url.includes('/state')) { fixture(new URL(req.url, 'http://localhost').searchParams.get('scenario')); res.end(JSON.stringify(view())); }
        else if (req.url.includes('/action')) {
          let body = ''; for await (const chunk of req) body += chunk;
          const result = seasons.reduce(state, 0, JSON.parse(body), { now: 0, rng });
          if (result.ok) state = result.state;
          res.end(JSON.stringify(result.ok ? view() : { error: result.message }));
        } else {
          res.setHeader('content-type', 'text/html');
          res.end(await server.transformIndexHtml('/bgx/__audit', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module" src="/@id/virtual:seasons-audit"></script></body></html>'));
        }
      });
    },
  }] });
await vite.listen();
const installed = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
const executablePath = fs.existsSync(chromium.executablePath()) ? chromium.executablePath()
  : fs.readdirSync(installed).filter((name) => /^chromium-\d+$/.test(name)).sort().reverse()
    .map((name) => path.join(installed, name, 'chrome-win64/chrome.exe')).find(fs.existsSync);
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
const checks = [];
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    // 冷启动时 vite 首次优化依赖需要 30s+，默认 30s 会误报超时
    page.setDefaultTimeout(60000);
    page.on('pageerror', (error) => { errors.push(error.message); console.error('Browser error:', error.message); });
    await page.goto('http://127.0.0.1:5190/bgx/__audit');
    await page.locator('.ss-identity').first().waitFor();
    await page.waitForFunction(() => [...document.images].filter((image) => image.closest('.ss-card,.ss-identity')).every((image) => image.complete && image.naturalWidth));
    if (!focused) {
    assert.equal(await page.locator('.ss-log li').count(), 110);
    assert.equal(await page.locator('.ss-log li').first().locator('.ss-log-element').count(), 2);
    assert.match(await page.locator('.ss-log li').first().innerText(), /水之护符/);
    assert.match(await page.locator('.ss-log li').last().innerText(), /测试记录 1/);
    assert.equal(await page.locator('.ss-log-filter').count(), 0);
    assert.equal(await page.locator('.ss-identity button.ss-slot:not(:disabled)').count(), 0);
    assert.equal(await page.locator('.ss-identity-points').first().innerText(), '30');
    assert.equal(await page.locator('.ss-identity-total').first().innerText(), '（118）');
    assert.equal(await page.locator('.ss-identity-crystal').first().innerText(), '123');
    assert.equal(await page.getByRole('button', { name: '查看第 2 年手牌', exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: '查看第 3 年手牌', exact: true }).count(), 0);
    assert.equal(await page.locator('.ss-first-player').count(), 1);
    assert.equal(await page.locator('.ss-player-row-me [data-badge="4"]').isDisabled(), true);
    const scoreBoxes = await page.locator('.ss-identity').first().locator('.ss-identity-crystal,.ss-identity-points')
      .evaluateAll((els) => els.map((el) => ({ width: el.clientWidth, height: el.clientHeight })));
    assert.deepEqual(scoreBoxes[0], scoreBoxes[1]);
    assert.ok(scoreBoxes[0].width <= 32);
    await page.locator('.ss-die').first().click({ button: 'right', force: true });
    await page.getByRole('dialog', { name: '季节骰六面' }).waitFor();
    assert.equal(await page.locator('.ss-dice-reference-row').count(), 6);
    await page.screenshot({ path: path.join(out, `dice-faces-${viewport.width}.png`), fullPage: true });
    await page.getByRole('button', { name: '关闭骰面参考' }).click();
    await page.route('**/feedback/count*', (route) => route.fulfill({ json: { count: 63 } }));
    await page.getByRole('button', { name: 'Bug/建议反馈入口', exact: true }).click();
    const message = page.locator('.fx-text');
    await message.waitFor();
    await message.focus();
    await page.keyboard.type('before');
    await page.evaluate(() => window.auditReset('play'));
    await page.waitForTimeout(100);
    assert.equal(await message.evaluate((node) => document.activeElement === node), true);
    await page.keyboard.type(' after');
    assert.equal(await message.inputValue(), 'before after');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.fx-sheet').count(), 0);
    await page.evaluate(() => window.auditReset('preflight-unfunded'));
    await page.locator('.ss-hand').getByRole('button', { name: '元素护符', exact: true }).click();
    await page.getByRole('status').filter({ hasText: '召唤费用不足' }).waitFor();
    assert.equal(state.log.length, 110);
    assert.equal(state.players[0].crystals, 0);
    assert.equal(await page.locator('.ss-summon-choice').count(), 0);
    await page.waitForTimeout(3100);
    assert.equal(await page.getByRole('status').filter({ hasText: '召唤费用不足' }).count(), 0);
    await page.evaluate(() => window.auditReset('double-steadfast'));
    await page.locator('.ss-inline-choice').getByRole('button', { name: '召唤等级 +1', exact: true }).click();
    await page.locator('.ss-inline-choice').getByRole('button', { name: '获得晶化权', exact: true }).waitFor();
    await page.locator('.ss-inline-choice').getByRole('button', { name: '获得晶化权', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-inline-choice'));
    assert.equal(state.players[0].gauge, 8);
    assert.equal(state.players[0].canTransmute, true);
    assert.equal(state.players[0].crystals, 123);
    await page.screenshot({ path: path.join(out, `double-steadfast-${viewport.width}.png`), fullPage: true });
    await page.evaluate(() => window.auditReset('play'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(out, `play-${viewport.width}.png`), fullPage: true });
    await page.getByRole('button', { name: '晶化', exact: true }).click();
    await page.getByRole('dialog', { name: '晶化能量' }).getByRole('button', { name: '储备水元素 1', exact: true }).click();
    await page.getByRole('dialog', { name: '晶化能量' }).getByRole('button', { name: '水之护符上的水元素 1', exact: true }).click();
    await page.screenshot({ path: path.join(out, `crystallize-${viewport.width}.png`), fullPage: true });
    await page.getByRole('button', { name: '确认晶化', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-batch-mask'));
    assert.equal(state.players[0].energies.water, 1);
    assert.equal(state.players[0].played[0].stored.water, 1);
    const undoButton = page.getByRole('button', { name: '撤回', exact: true });
    await undoButton.click();
    await page.waitForFunction(() => document.querySelector('.ss-identity-crystal')?.textContent === '123');
    assert.equal(state.players[0].energies.water, 2);
    assert.equal(state.players[0].played[0].stored.water, 2);
    assert.equal(await page.locator('.ss-log li').count(), 110);
    assert.equal(await undoButton.isDisabled(), true);
    for (let index = 0; index < 3; index++) {
      const anchor = await page.locator('.ss-log').evaluate((node) => {
        node.scrollTop = 220;
        const top = node.getBoundingClientRect().top;
        const row = [...node.querySelectorAll('[data-log-seq]')].find((item) => item.getBoundingClientRect().bottom > top);
        node.dispatchEvent(new Event('scroll', { bubbles: true }));
        return { seq: row.dataset.logSeq, offset: row.getBoundingClientRect().top - top };
      });
      await page.getByRole('button', { name: '晶化', exact: true }).click();
      await page.locator('.ss-batch-panel').getByRole('button', { name: '储备火元素 1', exact: true }).click();
      await page.getByRole('button', { name: '确认晶化', exact: true }).click();
      await page.waitForFunction(() => document.querySelectorAll('.ss-log li').length > 110);
      assert.match(await page.locator('.ss-log li').first().innerText(), /晶化/);
      const afterOffset = await page.locator(`.ss-log [data-log-seq="${anchor.seq}"]`).evaluate((row) =>
        row.getBoundingClientRect().top - row.closest('.ss-log').getBoundingClientRect().top);
      assert.ok(Math.abs(afterOffset - anchor.offset) <= 2, `history anchor moved by ${afterOffset - anchor.offset}`);
      assert.equal(await page.locator('.ss-log li').last().getAttribute('value'), '1');
      await undoButton.click();
      await page.waitForFunction(() => document.querySelectorAll('.ss-log li').length === 110);
      assert.match(await page.locator('.ss-log li').first().innerText(), /水之护符/);
    }
    await page.locator('.ss-log').evaluate((node) => { node.scrollTop = 0; });
    await page.evaluate(() => window.auditReset('allocate'));
    await page.getByRole('button', { name: '增加水元素', exact: true }).waitFor();
    assert.equal(await page.locator('.ss-element-stepper').count(), 2);
    await page.getByRole('button', { name: '增加水元素', exact: true }).click({ clickCount: 2 });
    await page.screenshot({ path: path.join(out, `allocation-${viewport.width}.png`), fullPage: true });
    await page.evaluate(() => window.auditReset('overflow'));
    await page.locator('.ss-opbar .ss-reserve').waitFor();
    await page.locator('.ss-opbar').getByRole('button', { name: '储备火元素 1', exact: true }).click();
    await page.locator('.ss-opbar').getByRole('button', { name: '储备火元素 2', exact: true }).click();
    await page.screenshot({ path: path.join(out, `overflow-${viewport.width}.png`), fullPage: true });
    await page.getByRole('button', { name: '弃置所选', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-inline-choice'));
    assert.equal(state.players[0].energies.fire, 0);
    assert.equal(state.players[0].energies.water, 7);
    await page.evaluate(() => window.auditReset('play'));
    await page.locator('.ss-hand').getByRole('button', { name: '元素护符', exact: true }).click();
    await page.getByRole('button', { name: '声明土', exact: true }).click();
    await page.getByRole('button', { name: '确认声明', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.ss-player-row-me .ss-summon-filled').length === 3);
    assert.equal(state.players[0].crystals, 128);
    await page.evaluate(() => window.auditReset('fortune-amulet'));
    await page.locator('.ss-hand').getByRole('button', { name: '元素护符', exact: true }).click();
    await page.getByRole('button', { name: '声明土', exact: true }).click();
    await page.getByRole('button', { name: '声明风', exact: true }).click();
    await page.getByRole('button', { name: '确认声明', exact: true }).click();
    await page.getByRole('button', { name: '减免风', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-summon-choice'));
    assert.equal(await page.locator('.ss-opbar .ss-reserve').count(), 0);
    await page.screenshot({ path: path.join(out, `fortune-amulet-${viewport.width}.png`), fullPage: true });
    assert.equal(state.players[0].crystals, 128);
    assert.equal(state.players[0].gauge, 8);
    assert.equal(state.players[0].energies.earth, 1);
    assert.equal(state.players[0].energies.air, 1);
    await page.evaluate(() => window.auditReset('fortune-double'));
    await page.locator('.ss-hand .ss-card').click();
    await page.getByRole('button', { name: '减免土', exact: true }).waitFor();
    assert.equal(await page.locator('.ss-summon-reference').count(), 1);
    await page.getByRole('button', { name: '减免土', exact: true }).click();
    assert.match(await page.locator('.ss-summon-options').innerText(), /财富之手 2/);
    assert.equal(await page.locator('.ss-summon-options .ss-element-cost').count(), 1);
    await page.screenshot({ path: path.join(out, `fortune-double-${viewport.width}.png`), fullPage: true });
    await page.getByRole('button', { name: '减免土', exact: true }).click();
    await page.locator('.ss-opbar').getByRole('button', { name: '水之护符上的风元素 1', exact: true }).click();
    await page.locator('.ss-opbar').getByRole('button', { name: '确认', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-opbar .ss-reserve'));
    assert.ok(state.players[0].played.some((card) => card.i === 6));
    assert.equal(state.players[0].played.find((card) => card.i === 4).stored.air, 0);
    assert.deepEqual(seasons.view(state, 0).log, seasons.view(state, null).log);
    await page.evaluate(() => window.auditReset('shield-throne'));
    await page.locator('.ss-inline-choice').getByRole('button', { name: '泽拉神盾', exact: true }).click();
    await page.screenshot({ path: path.join(out, `shield-throne-${viewport.width}.png`), fullPage: true });
    await page.locator('.ss-inline-choice').getByRole('button', { name: '弃掉', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-inline-choice'));
    assert.equal(state.players[0].crystals, 133);
    assert.ok(state.players[0].hand.some((card) => card.i === 22));
    assert.equal(state.players[0].played.some((card) => card.i === 63), false);
    const throneLog = seasons.view(state, null).log.map((entry) => entry.msg).join('\n');
    assert.equal(throneLog.includes('艾欧里斯的符文石'), false);
    assert.equal(throneLog.includes('风之护符'), false);
    await page.evaluate(() => window.auditReset('horn-amulet'));
    await page.locator('.ss-opbar').getByRole('button', { name: '水之护符上的水元素 1', exact: true }).click();
    await page.locator('.ss-inline-choice').getByRole('button', { name: '弃置', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-inline-choice'));
    assert.equal(state.players[0].played.find((card) => card.i === 4).stored.water, 0);
    assert.equal(state.players[0].played.find((card) => card.i === 52).stored, undefined);
    await page.evaluate(() => window.auditReset('life-amulet'));
    await page.waitForFunction(() => !document.querySelector('.ss-inline-choice'));
    assert.equal(state.players[0].crystals, 133);
    assert.equal(state.players[0].played.find((card) => card.i === 4).stored.water, 2);
    await page.evaluate(() => window.auditReset('monolith'));
    await page.getByRole('button', { name: '石碑内水元素 1', exact: true }).waitFor();
    assert.equal(await page.locator('.ss-stored-picker button').count(), 3);
    assert.equal(await page.locator('.ss-opbar .ss-element-stepper').count(), 0);
    await page.getByRole('button', { name: '石碑内火元素 2', exact: true }).click();
    await page.screenshot({ path: path.join(out, `monolith-${viewport.width}.png`), fullPage: true });
    await page.getByRole('button', { name: '确认取回', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-stored-picker'));
    assert.equal(state.players[0].played.find((card) => card.i === 53).stored.fire, 1);
    await page.evaluate(() => window.auditReset('draw'));
    await page.getByRole('button', { name: '保留', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: '保留', exact: true }).isEnabled(), true);
    assert.equal(await page.getByRole('button', { name: '弃置', exact: true }).count(), 1);
    await page.getByRole('button', { name: '保留', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-keep-actions'));
    assert.ok(state.players[0].hand.some((card) => card.u === 9720));
    await page.evaluate(() => window.auditReset('draw-bonus'));
    await page.getByRole('button', { name: '保留', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: '保留', exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: '弃置', exact: true }).count(), 0);
    await page.locator('.ss-draw-candidates .ss-card').first().click();
    await page.getByRole('button', { name: '保留', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-keep-actions'));
    assert.ok(state.discard.some((card) => card.u === 9722));
    await page.evaluate(() => window.auditReset('opponent-draw'));
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.ss-keep-actions').count(), 0);
    assert.equal(await page.locator('.ss-draw-candidates .ss-card').count(), 0);
    await page.evaluate(() => window.auditReset('badge-offer'));
    await page.getByRole('button', { name: '使用抽牌徽章', exact: true }).waitFor();
    assert.equal(await page.locator('.ss-player-row-me [data-badge="4"]').isEnabled(), true);
    assert.equal(await page.locator('.ss-draw-candidates .ss-card').count(), 0);
    await page.getByRole('button', { name: '使用抽牌徽章', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.ss-draw-candidates .ss-card').length === 2);
    assert.equal(state.players[0].badgesUsed, 2);
    await page.evaluate(() => window.auditReset('markers'));
    await page.locator('.ss-card-jewels').waitFor();
    assert.equal(await page.locator('.ss-card-jewels img').count(), 3);
    assert.equal(await page.locator('.ss-card-tokens img[alt="钢锁标记"]').count(), 1);
    assert.equal(await page.locator('.ss-card-tokens img[alt="乌鸦复制标记"]').count(), 1);
    await page.waitForFunction(() => [...document.querySelectorAll('.ss-card-tokens img,.ss-first-player')]
      .every((image) => image.complete && image.naturalWidth));
    assert.ok(await page.locator('.ss-card-tokens img').evaluateAll((images) => images.every((image) =>
      getComputedStyle(image).borderRadius === '50%' && image.src.includes('user-'))));
    await page.screenshot({ path: path.join(out, `markers-${viewport.width}.png`), fullPage: true });
    }
    await page.evaluate(() => window.auditReset('cage'));
    await page.locator('.ss-hand').getByRole('button', { name: '乌姆的灵魂牢笼', exact: true }).click();
    const trap = page.locator('.ss-card-trap');
    await trap.waitFor();
    await page.waitForFunction(() => {
      const image = document.querySelector('.ss-card-trap');
      return image?.complete && image.naturalWidth > 0;
    });
    assert.equal(await trap.count(), 1);
    const trapPixels = await trap.evaluate((image) => {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let dark = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index] < 80 && pixels[index + 1] < 80 && pixels[index + 2] < 80) dark++;
      }
      return { width: image.naturalWidth, height: image.naturalHeight, dark };
    });
    assert.deepEqual([trapPixels.width, trapPixels.height], [399, 294]);
    assert.ok(trapPixels.dark > 1000);
    const trapBox = await trap.boundingBox();
    const cageBox = await trap.locator('..').boundingBox();
    assert.ok(trapBox.x >= cageBox.x && trapBox.y >= cageBox.y &&
      trapBox.x + trapBox.width <= cageBox.x + cageBox.width &&
      trapBox.y + trapBox.height <= cageBox.y + cageBox.height);
    await page.screenshot({ path: path.join(out, `cage-armed-${viewport.width}.png`), fullPage: true });
    await page.locator('.ss-hand').getByRole('button', { name: '奥拉夫的祈福雕像', exact: true }).click();
    await page.getByRole('button', { name: '弃掉刚召唤的牌，不结算效果', exact: true }).waitFor();
    assert.equal(await trap.count(), 1);
    await page.screenshot({ path: path.join(out, `cage-pending-${viewport.width}.png`), fullPage: true });
    await page.getByRole('button', { name: '弃掉刚召唤的牌，不结算效果', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-card-trap'));
    assert.equal(state.players[0].crystals, 121);
    assert.ok(state.discard.some((card) => card.i === 29));
    await page.evaluate(() => window.auditReset('log-elements-audit'));
    await page.waitForFunction(() => document.querySelectorAll('.ss-log-full li').length === 6);
    const elementAudit = await page.locator('.ss-log-full li').evaluateAll((rows) => rows.map((row) => ({
      text: row.textContent, icons: row.querySelectorAll('img.ss-log-element').length,
    })));
    assert.deepEqual(elementAudit.map((entry) => entry.icons), [1, 2, 4, 2, 2, 2]);
    await page.screenshot({ path: path.join(out, `log-elements-audit-${viewport.width}.png`), fullPage: true });
    if (focused) {
      checks.push({ viewport, cageRealEntry: true, cageTokenLifecycle: true, legacyElementLogAudit: elementAudit });
      await page.close();
      continue;
    }
    await page.evaluate(() => window.auditReset('log-escape'));
    await page.waitForFunction(() => document.querySelector('.ss-log-full li')?.textContent.includes('<img data-injection'));
    assert.equal(await page.locator('.ss-log-full [data-injection],.ss-log-full script').count(), 0);
    assert.equal(await page.evaluate(() => !!window.auditInjected), false);
    assert.equal(await page.locator('.ss-log-full li').first().locator('img.ss-log-element').count(), 1);
    assert.match(await page.locator('.ss-log-full li').first().innerText(), /水之护符/);
    await page.evaluate(() => window.auditReset('round-order'));
    await page.locator('.ss-choice-cards').waitFor();
    await page.locator('.ss-choice-cards').getByRole('button', { name: '麦瑟迪的魔灯', exact: true }).first().click();
    await page.getByRole('button', { name: '结算', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.ss-choice-cards .ss-card').length === 2);
    assert.equal(await page.getByRole('button', { name: '结算', exact: true }).isDisabled(), true);
    await page.locator('.ss-choice-cards').getByRole('button', { name: '被诅咒的奥尼斯之魂', exact: true }).click();
    await page.getByRole('button', { name: '结算', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.ss-choice-cards'));
    assert.equal(state.players[0].crystals, 126);
    await page.evaluate(() => window.auditReset('libraries'));
    await page.getByRole('button', { name: '查看第 2 年手牌', exact: true }).click();
    await page.locator('.ss-year-overlay').waitFor();
    await page.evaluate(() => window.auditReset('play'));
    await page.waitForFunction(() => !document.querySelector('.ss-year-overlay'));
    assert.equal(await page.getByRole('button', { name: '查看第 2 年手牌', exact: true }).count(), 0);
    for (const fromPlay of [false, true]) {
      await page.evaluate((name) => window.auditReset(name), fromPlay ? 'arus-play' : 'arus');
      const handGroup = page.getByRole('region', { name: '弃置手牌', exact: true });
      const playGroup = page.getByRole('region', { name: '牺牲场牌', exact: true });
      await handGroup.waitFor();
      assert.equal(await handGroup.locator('.ss-card').count(), 1);
      assert.equal(await playGroup.locator('.ss-card').count(), 1);
      const handBox = await handGroup.boundingBox();
      const playBox = await playGroup.boundingBox();
      assert.ok(handBox.x + handBox.width <= playBox.x + 1 || handBox.y + handBox.height <= playBox.y + 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: path.join(out, `arus-${viewport.width}.png`), fullPage: true });
      await (fromPlay ? playGroup : handGroup).locator('.ss-card').click();
      await page.locator('.ss-inline-choice').getByRole('button', { name: '确认', exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('.ss-choice-card-group'));
      assert.equal(state.discard.some((card) => card.i === (fromPlay ? 1 : 22)), true);
      const publicLog = seasons.view(state, 1).log.map((entry) => entry.msg).join('\n');
      assert.match(publicLog, fromPlay ? /牺牲场上牌/ : /弃置 1 张手牌/);
      if (!fromPlay) assert.equal(publicLog.includes('艾欧里斯的符文石'), false);
    }
    for (const discard of [false, true]) {
      await page.evaluate((name) => window.auditReset(name), discard ? 'crown-discard' : 'crown');
      await page.getByRole('button', { name: '摸取 1 张加入手牌', exact: true }).waitFor();
      assert.equal(await page.locator('.ss-choice-peek').count(), 0);
      await page.getByRole('button', { name: discard ? '弃置 1 张手牌' : '摸取 1 张加入手牌', exact: true }).click();
      if (discard) {
        await page.locator('.ss-inline-choice').getByRole('button', { name: '艾欧里斯的符文石', exact: true }).click();
        await page.locator('.ss-inline-choice').getByRole('button', { name: '弃置', exact: true }).click();
      }
      await page.getByRole('button', { name: '增加水元素', exact: true }).waitFor();
      const amount = state.pendingChoice.options.amount;
      for (let index = 0; index < amount; index++) {
        await page.getByRole('button', { name: '增加水元素', exact: true }).click();
      }
      await page.locator('.ss-inline-choice').getByRole('button', { name: '获得', exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('.ss-inline-choice'));
      assert.equal(state.players[0].hand.some((card) => card.u === 7701), !discard);
      assert.equal(state.deck.some((card) => card.u === 7701), discard);
      assert.deepEqual(seasons.view(state, 0).log, seasons.view(state, null).log);
      assert.ok(seasons.view(state, null).log.some((entry) =>
        entry.msg.includes(discard ? '艾欧里斯的符文石' : '风之护符')));
    }
    await page.evaluate(() => window.auditReset('final'));
    await page.getByRole('dialog', { name: '终局结算', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('.ss-identity-total')?.textContent === '（136）');
    assert.equal(await page.locator('.ss-identity-crystal').first().innerText(), '141');
    assert.equal(await page.locator('.ss-identity-points').first().innerText(), '30');
    const finalRow = page.locator('.ss-final-table tbody tr').first();
    assert.deepEqual(await finalRow.locator('td').allTextContents(), ['123', '30', '18', '-5', '-30', '0', '136']);
    const dialogBox = await page.locator('.ss-final-dialog').boundingBox();
    assert.ok(dialogBox.x >= 0 && dialogBox.y >= 0 && dialogBox.x + dialogBox.width <= viewport.width);
    await page.screenshot({ path: path.join(out, `final-${viewport.width}.png`), fullPage: true });
    await page.getByRole('button', { name: '关闭终局结算', exact: true }).click();
    await page.getByRole('button', { name: '终局结算', exact: true }).click();
    await page.getByRole('dialog', { name: '终局结算', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.ss-final-dialog').count(), 0);
    await page.getByRole('button', { name: '战况对比', exact: true }).click();
    const score = page.locator('.ss-score-me');
    assert.match(await score.innerText(), /141/);
    assert.equal(await score.locator('.ss-score-total').innerText(), '136');
    assert.match(await page.locator('.ss-score-board h3').innerText(), /已计入终局卡牌效果/);
    await page.getByRole('button', { name: '关闭', exact: true }).click();
    await page.evaluate(() => window.auditReset('tie'));
    await page.getByRole('button', { name: '终局结算', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.ss-result-first .ss-result-seat')?.textContent?.includes('对手'));
    assert.equal(await page.locator('.ss-result-row').first().locator('.ss-result-rank').innerText(), '1');
    assert.equal(await page.locator('.ss-result-row').last().locator('.ss-result-rank').innerText(), '2');
    await page.getByRole('button', { name: '关闭终局结算', exact: true }).click();
    await page.evaluate(() => window.auditReset('replay-final'));
    await page.getByRole('button', { name: '回放', exact: true }).click();
    await page.getByRole('combobox', { name: '跳转回合', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('.ss-replay-position')?.textContent === '1 / 3');
    assert.equal(await page.locator('.ss-hand .ss-card').count(), 9);
    assert.equal(await page.getByRole('button', { name: '上一步', exact: true }).isDisabled(), true);
    await page.getByRole('combobox', { name: '回放视角', exact: true }).selectOption('1');
    await page.waitForFunction(() => document.querySelector('.ss-player-row-me')?.getAttribute('data-player-seat') === '1');
    assert.equal(await page.locator('.ss-hand .ss-card').count(), 9);
    await page.getByRole('combobox', { name: '跳转回合', exact: true }).selectOption('1');
    await page.waitForFunction(() => document.querySelector('.ss-replay-position')?.textContent === '2 / 3');
    assert.equal(await page.getByRole('button', { name: '结束回合', exact: true }).isDisabled(), true);
    await page.screenshot({ path: path.join(out, `replay-${viewport.width}.png`), fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByRole('button', { name: '上一步', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.ss-replay-position')?.textContent === '1 / 3');
    await page.getByRole('button', { name: '下一步', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.ss-replay-position')?.textContent === '2 / 3');
    await page.getByRole('button', { name: '退出回放', exact: true }).click();
    await page.getByRole('button', { name: '回放', exact: true }).waitFor();
    checks.push({ viewport, history: 110, newestFirst: true, undo: true, dieDraw: true, diceReference: true,
      monolith: true, markers: true, exactSources: true, overflowDiscard: true, score: true,
      roundEndOrder: true, finalDialog: true, feedbackFocusAcrossPoll: true,
      arusSourceGroups: true, crownWorkbookBranches: true, emptyYearEntryClosed: true,
      repeatedUndoLogs: true, sequentialHandDiscounts: true, replayNavigation: true, replaySeatPrivacy: true,
      cageRealEntry: true, cageTokenLifecycle: true, legacyElementLogAudit: elementAudit,
      historyScrollAnchor: true, doubleSteadfast: true, fixedObjectAutomatic: true,
      fortuneAutomaticRemainder: true, privatePreflightThreeSeconds: true });
    await page.close();
  }
  assert.deepEqual(errors, []);
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ checks, errors }, null, 2));
  console.log(JSON.stringify({ checks, errors, screenshots: out }, null, 2));
} finally { await browser.close(); await vite.close(); }
