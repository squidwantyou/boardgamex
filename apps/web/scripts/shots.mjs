#!/usr/bin/env node
/**
 * BGX / 四季物语 截图工具（Playwright，headless chromium）
 *
 * 为什么要它：SSR 冒烟（seasons-render-smoke.mjs）能证明组件不崩，但看不见布局——
 * 按钮挤出框、文字竖排、面板高亮不够这些问题只有真浏览器能发现。
 *
 * 用法：
 *   pnpm --filter @bgx/web shots                       # 默认截线上 https://thinktwice.top/bgx
 *   node apps/web/scripts/shots.mjs --base http://127.0.0.1:5173
 *   node apps/web/scripts/shots.mjs --only lobby,draft # 只截部分场景
 *   node apps/web/scripts/shots.mjs --keep-match       # 保留对局（默认收尾 abort）
 *
 * 产出：apps/web/shots/<YYYYMMDD-HHMM>/<scene>-<viewport>.png
 * 说明：会真的建一局 2 人四季（线上照做，收尾自动 abort），所以别在玩家正玩的时候跑。
 *
 * 内存：headless 单页约 350MB、双视口峰值约 600MB。建议加 cgroup 兜底：
 *   systemd-run --user --scope -p MemoryMax=1G -- pnpm --filter @bgx/web shots
 */
import { chromium } from 'playwright';
import { io } from 'socket.io-client';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)); // apps/web/scripts

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1];
  return process.argv.includes(`--${name}`) ? true : fallback;
};

const BASE = String(arg('base', process.env.BGX_BASE || 'https://thinktwice.top/bgx')).replace(/\/$/, '');
// 注意：Playwright 的 newContext 只认 `viewport: {width,height}`；把 width/height
// 放在顶层会被静默忽略，两个视口都会退回默认 1280×720（2026-12-01 修）。
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 } },
  mobile: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  },
};
const ONLY = String(arg('only', 'lobby,draft,organize,play')).split(',').map((s) => s.trim());
const PROFILE_ID = String(arg('profile-id', ''));
const KEEP_MATCH = Boolean(arg('keep-match', false));
const WAIT_MS = Number(arg('wait', 900));
const d = new Date();
const pad = (n) => String(n).padStart(2, '0');
const STAMP = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`;
// 默认落在 apps/web/shots/<时间戳>/；不论从仓库根还是 apps/web 目录启动都一样
const OUT = path.resolve(String(arg('out', path.join(HERE, '..', 'shots', STAMP))));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

/* ---------- HTTP / socket 客户端（复用验收脚本的做法） ---------- */
class Client {
  constructor(label) {
    this.label = label;
    this.cookie = ''; // "bgx_sid=..."
    this.view = null;
    this.error = null;
  }
  async api(p, opts = {}) {
    const res = await fetch(BASE + p, {
      ...opts,
      headers: { 'content-type': 'application/json', ...(this.cookie ? { cookie: this.cookie } : {}), ...(opts.headers || {}) },
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const pair = c.split(';')[0];
      if (pair.startsWith('bgx_sid=')) this.cookie = pair;
    }
    const text = await res.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    return { status: res.status, body };
  }
  async connect(matchId) {
    this.matchId = matchId;
    this.socket = io(BASE.replace(/\/bgx$/, ''), {
      path: '/bgx/socket.io',
      transports: ['websocket', 'polling'],
      extraHeaders: { cookie: this.cookie },
      reconnection: false,
      timeout: 15000,
    });
    await new Promise((resolve, reject) => {
      this.socket.on('connect', resolve);
      this.socket.on('connect_error', (e) => reject(new Error(`${this.label} connect_error: ${e.message}`)));
      setTimeout(() => reject(new Error(`${this.label} connect timeout`)), 15000);
    });
    this.socket.on('snapshot', (m) => { this.view = m.view; });
    this.socket.on('update', (m) => { this.view = m.view; });
    this.socket.on('error', (e) => { this.error = e; });
    this.socket.emit('join', { t: 'join', matchId });
    for (let i = 0; i < 50 && !this.view; i += 1) await sleep(100);
    if (!this.view) throw new Error(`${this.label} 没有 snapshot`);
  }
  async act(action) {
    this.error = null;
    const actionId = `${this.label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    this.socket.emit('action', { t: 'action', matchId: this.matchId, actionId, action });
    let last = -1; let stable = 0; const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
      await sleep(100);
      const cur = `${A.view?.seq ?? 0}:${B.view?.seq ?? 0}`;
      if (this.error) break;
      if (cur === last) { stable += 100; if (stable >= 400) break; } else { stable = 0; last = cur; }
    }
    return { view: this.view, error: this.error };
  }
}

const A = new Client('A');
const B = new Client('B');
const gv = (c) => c.view?.game;
const me = (c) => {
  const s = c.view?.you?.seat;
  return s === null || s === undefined ? null : gv(c)?.players?.[s];
};

/* ---------- 浏览器 ---------- */
const peakMB = () => {
  try {
    const kb = Number(execSync("ps -eo rss,args | grep -i chrom | grep -v grep | awk '{s+=$1} END {print s+0}'").toString().trim()) || 0;
    return Math.round(kb / 1024);
  } catch { return 0; }
};

const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
let peak = 0;
const sampler = setInterval(() => { peak = Math.max(peak, peakMB()); }, 300);
const written = [];

async function shot(scene, url, cookie, viewportName) {
  if (!ONLY.includes(scene)) return;
  const vp = VIEWPORTS[viewportName];
  const ctx = await browser.newContext(vp);
  if (cookie) {
    const [name, value] = [cookie.split('=')[0], cookie.slice(cookie.indexOf('=') + 1)];
    await ctx.addCookies([{ name, value, url: BASE + '/' }]);
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
  await sleep(WAIT_MS);
  const file = path.join(OUT, `${scene}-${viewportName}.png`);
  await page.screenshot({ path: file });
  const title = await page.title();
  await ctx.close();
  written.push({ scene, viewport: viewportName, file, title, errors });
  console.log(`📷 ${scene}/${viewportName} → ${file}${errors.length ? ` (页内错误 ${errors.length})` : ''}`);
}

const report = { base: BASE, out: OUT, matchId: null, scenes: [], peakMB: 0, ms: 0 };
const t0 = Date.now();

try {
  for (const c of [A, B]) {
    const r = await c.api('/api/me');
    if (r.status !== 200) throw new Error(`${c.label} 会话失败 ${r.status}`);
    c.userId = r.body.user.id;
  }

  // 好友页：A 申请 B、B 接受，再以 A 的视角截图（会留下一对测试游客好友，无对局副作用）
  if (ONLY.includes('friends') || ONLY.includes('profile-friend')) {
    await A.api('/api/friends/request', {
      method: 'POST',
      body: JSON.stringify({ userId: B.userId }),
    });
    await B.api('/api/friends/accept', {
      method: 'POST',
      body: JSON.stringify({ userId: A.userId }),
    });
    await shot('friends', BASE + '/friends', A.cookie, 'desktop');
    await shot('friends', BASE + '/friends', A.cookie, 'mobile');
    await shot('profile-friend', BASE + '/p/' + B.userId, A.cookie, 'desktop');
  }

  // 指定玩家的公开主页（B49 Elo 走势用；用 --profile-id 传入真实玩家 id）
  if (ONLY.includes('profile-elo')) {
    if (!PROFILE_ID) throw new Error('profile-elo 需要 --profile-id <userId>');
    await shot('profile-elo', BASE + '/p/' + encodeURIComponent(PROFILE_ID), '', 'desktop');
    await shot('profile-elo', BASE + '/p/' + encodeURIComponent(PROFILE_ID), '', 'mobile');
  }

  // 大厅（未登录态）
  await shot('lobby', BASE + '/', '', 'desktop');
  await shot('lobby', BASE + '/', '', 'mobile');

  // 建房 → 两人加入 → 开局（只截 lobby 时跳过，不建垃圾房）
  const needsMatch = ['waiting', 'waiting-guest', 'waiting-ready', 'draft', 'organize', 'play'].some((sc) => ONLY.includes(sc));
  if (!needsMatch) {
    report.scenes = written;
    report.peakMB = peak;
    report.ms = Date.now() - t0;
    throw { skip: true };
  }
  let r = await A.api('/api/matches', { method: 'POST', body: JSON.stringify({ gameId: 'seasons', visibility: 'public' }) });
  if (r.status !== 200) throw new Error(`建房失败 ${r.status} ${JSON.stringify(r.body)}`);
  report.matchId = r.body.match.id;
  const matchUrl = `${BASE}/m/${report.matchId}`;
  // 只坐进 A，先截等待页（#43：等待期不该出现大绿棋盘占位）
  await A.api(`/api/matches/${report.matchId}/join`, { method: 'POST', body: '{}' });
  await shot('waiting', matchUrl, A.cookie, 'desktop');
  await shot('waiting', matchUrl, A.cookie, 'mobile');
  await B.api(`/api/matches/${report.matchId}/join`, { method: 'POST', body: '{}' });
  // 反馈 #135：非房主必须先点「准备」房主才能开局，否则会 409 卡在等待页。
  await shot('waiting-guest', matchUrl, B.cookie, 'desktop');
  await shot('waiting-guest', matchUrl, B.cookie, 'mobile');
  await B.api(`/api/matches/${report.matchId}/ready`, { method: 'POST', body: JSON.stringify({ ready: true }) });
  await shot('waiting-ready', matchUrl, A.cookie, 'desktop');
  await shot('waiting-ready', matchUrl, A.cookie, 'mobile');
  await A.api(`/api/matches/${report.matchId}/start`, { method: 'POST', body: '{}' });
  await A.connect(report.matchId);
  await B.connect(report.matchId);

  // 轮抽阶段
  await shot('draft', matchUrl, A.cookie, 'desktop');
  await shot('draft', matchUrl, A.cookie, 'mobile');

  // 9 轮轮抽 → 组牌阶段
  for (let round = 0; round < 9; round += 1) {
    for (const c of [A, B]) {
      const hand = me(c)?.draftHand;
      if (!hand?.length) throw new Error(`轮抽第 ${round} 轮 ${c.label} 手牌为空`);
      const res = await c.act({ type: 'draft-pick', cardUid: hand[0].u });
      if (res.error) throw new Error(`轮抽被拒 ${c.label}: ${JSON.stringify(res.error)}`);
    }
  }
  await shot('organize', matchUrl, A.cookie, 'desktop');
  await shot('organize', matchUrl, A.cookie, 'mobile');

  // 双方组牌 → 选骰 → play
  for (const c of [A, B]) {
    for (let step = 0; step < 2; step += 1) {
      const m = me(c);
      if (!m || m.organizeDone) break;
      const uids = (m.organizeRemaining || []).slice(0, 3).map((x) => x.u);
      if (uids.length < 3) throw new Error(`${c.label} 组牌待选不足`);
      const res = await c.act({ type: 'organize', cardUids: uids });
      if (res.error) throw new Error(`组牌被拒 ${c.label}: ${JSON.stringify(res.error)}`);
    }
  }
  for (let guard = 0; guard < 10; guard += 1) {
    const v = gv(A);
    if (!v || v.phase !== 'play' || v.turnOwner !== null) break;
    const seat = v.currentPicker;
    if (seat === null || seat === undefined) break;
    const c = seat === A.view.you.seat ? A : B;
    const idx = gv(c).dice.findIndex((d) => !d.picked);
    if (idx < 0) break;
    const res = await c.act({ type: 'draft-dice', dieIndex: idx });
    if (res.error) throw new Error(`选骰被拒: ${JSON.stringify(res.error)}`);
  }
  await sleep(600);
  await shot('play', matchUrl, A.cookie, 'desktop');
  await shot('play', matchUrl, A.cookie, 'mobile');
  report.scenes = written;
  report.peakMB = peak;
  report.ms = Date.now() - t0;
} catch (err) {
  if (!err?.skip) {
    report.error = err?.message || String(err);
    console.error(`❌ ${report.error}`);
  }
} finally {
  clearInterval(sampler);
  await browser.close();
  if (report.matchId && !KEEP_MATCH) {
    try {
      const st = await A.api(`/api/matches/${report.matchId}`);
      if (['active', 'waiting'].includes(st.body?.match?.status)) {
        const ab = await A.api(`/api/matches/${report.matchId}/abort`, { method: 'POST', body: '{}' });
        console.log(`ℹ️  收尾 abort：${ab.status}`);
      }
    } catch { /* ignore */ }
  }
  A.socket?.close(); B.socket?.close();
  report.peakMB = Math.max(report.peakMB, peak);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.error ? 1 : 0);
}
