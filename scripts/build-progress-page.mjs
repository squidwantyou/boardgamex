#!/usr/bin/env node
// scripts/build-progress-page.mjs —— 把两份 bug 台账渲染成一个公开静态页
//
// 输入（只读）：
//   docs/bgx-feedback-triage.md                      BGX 框架反馈台账
//   <seasons>/docs/games/seasons-feedback-triage.md  Seasons 反馈台账（canonical 在 bgx_seasons）
// 输出：
//   /var/www/bgx/progress/index.html（默认，可用 --out 覆盖；--stdout 打到标准输出）
//
// 设计：零依赖、单文件、内联样式与脚本、不读数据库、不联网。
// 由 cron 每 10 分钟跑一次；deploy-local.sh 部署完也会跑一次（rsync --delete 不会删 progress/）。
//
// 用法：
//   node scripts/build-progress-page.mjs
//   node scripts/build-progress-page.mjs --out /tmp/progress.html
//   node scripts/build-progress-page.mjs --stdout > /tmp/progress.html
//   SEASONS_REPO=/path/to/bgx_seasons node scripts/build-progress-page.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_OUT = '/var/www/bgx/progress/index.html';

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const outPath = argOf('--out', DEFAULT_OUT);
const toStdout = argv.includes('--stdout');

const seasonsRepo = process.env.SEASONS_REPO || path.join(ROOT, 'bgx_seasons');
const sources = [
  {
    id: 'framework',
    title: 'BGX 框架',
    subtitle: '大厅、房间、账号、反馈入口等框架级问题',
    file: path.join(ROOT, 'docs/bgx-feedback-triage.md'),
  },
  {
    id: 'seasons',
    title: '四季物语',
    subtitle: '规则、卡牌、对局界面与日志',
    file: path.join(seasonsRepo, 'docs/games/seasons-feedback-triage.md'),
  },
];

// ---------- markdown 表格解析 ----------

const splitRow = (line) => {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return body.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
};
const isSeparator = (cells) => cells.every((c) => /^:?-{2,}:?$/.test(c.replace(/\s/g, '')));

function parseMarkdown(file) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const tables = [];
  const headings = [];
  let cur = null;
  let lastHeading = '';

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('#')) {
      lastHeading = line.replace(/^#+\s*/, '');
      headings.push(lastHeading);
    }
    if (line.startsWith('|')) {
      const cells = splitRow(line);
      if (!cur) cur = { section: lastHeading, header: cells, rows: [] };
      else if (isSeparator(cells)) continue;
      else cur.rows.push(cells);
    } else if (cur) {
      tables.push(cur);
      cur = null;
    }
  }
  if (cur) tables.push(cur);
  return { tables, headings, mtime: fs.statSync(file).mtime };
}

const STATUS_RULES = [
  { key: 'done', words: ['完成', '已修复', '已删', '已删除'] },
  { key: 'partial', words: ['部分', '修复中'] },
  { key: 'todo', words: ['未处理', '待处理'] },
  { key: 'rejected', words: ['已拒', '搁置'] },
  { key: 'moved', words: ['转四季班', '转 GPT', '转框架班'] },
];
const STATUS_LABEL = {
  done: '完成 / 已修',
  partial: '部分完成',
  todo: '未处理',
  rejected: '已拒 / 搁置',
  moved: '转交',
  other: '其他',
};

function classify(raw) {
  const cell = (raw || '').trim();
  const label = cell.split(/[（(]/)[0].trim();
  const rest = cell.slice(label.length).replace(/^[（(]/, '').replace(/[）)]$/, '').trim();
  const hit = STATUS_RULES.find((r) => r.words.some((w) => label.startsWith(w)));
  return { key: hit ? hit.key : 'other', label: label || '—', detail: rest };
}

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// ---------- 台账 → 统一行 ----------

function pickTable(parsed, predicate) {
  return parsed.tables.find((t) => predicate(t)) || null;
}

function rowsFrom(parsed, spec) {
  const t = pickTable(parsed, spec.pick);
  if (!t) return [];
  return t.rows
    .filter((cells) => cells.some((c) => c && c !== '—'))
    .map((cells) => {
      const get = (i) => (i == null ? '' : cells[i] ?? '');
      const status = classify(get(spec.cols.status));
      const note = [get(spec.cols.note), status.detail].filter(Boolean).join(' · ');
      const hasSummary = spec.cols.summary != null;
      return {
        id: get(spec.cols.id),
        time: get(spec.cols.time),
        kind: get(spec.cols.kind),
        summary: hasSummary ? get(spec.cols.summary) : note,
        status,
        note: hasSummary ? note : '',
        section: spec.section,
      };
    });
}

const hasHeader = (t, words) => t.header.some((h) => words.some((w) => h.includes(w)));
const hasSection = (t, words) => words.some((w) => (t.section || '').includes(w));

function loadSource(src) {
  const parsed = parseMarkdown(src.file);
  let groups = [];

  if (src.id === 'framework') {
    groups.push({
      section: '框架反馈',
      rows: rowsFrom(parsed, {
        pick: (t) => hasHeader(t, ['处理记录']),
        cols: { id: 0, time: 1, kind: 2, summary: 3, status: 5, note: 6 },
        section: '框架反馈',
      }),
    });
  } else {
    groups.push({
      section: '玩家反馈',
      rows: rowsFrom(parsed, {
        pick: (t) => hasSection(t, ['当前条目']),
        cols: { id: 0, time: 1, kind: 2, summary: 3, status: 4, note: 5 },
        section: '玩家反馈',
      }),
    });
    groups.push({
      section: '自查条目',
      rows: rowsFrom(parsed, {
        pick: (t) => hasSection(t, ['自查条目']),
        cols: { id: 0, time: 1, kind: 2, summary: 3, status: 4, note: 5 },
        section: '自查条目',
      }),
    });
    groups.push({
      section: '验收与历史建议',
      rows: rowsFrom(parsed, {
        pick: (t) => hasSection(t, ['其他验收与历史建议']),
        cols: { id: 0, status: 1, note: 2 },
        section: '验收与历史建议',
      }),
    });
  }

  groups = groups.filter((g) => g.rows.length);
  const counts = { done: 0, partial: 0, todo: 0, rejected: 0, moved: 0, other: 0 };
  for (const g of groups) for (const r of g.rows) counts[r.status.key] += 1;
  return { ...src, groups, counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
}

// ---------- 渲染 ----------

const fmtTime = (d) =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);

function statusChip(s) {
  return `<span class="chip s-${s.key}">${esc(s.label)}</span>`;
}

function renderRow(r, showTime = true, showKind = true) {
  const note = r.note
    ? `<details class="note"><summary>处理记录</summary><p>${esc(r.note)}</p></details>`
    : '';
  return `<tr data-status="${esc(r.status.key)}" data-text="${esc(
    ['#' + r.id, r.id, r.time, r.kind, r.summary, r.status.label].join(' ').toLowerCase(),
  )}">
  <td class="c-id">${esc(r.id)}</td>
  ${showTime ? `<td class="c-time">${esc(r.time || '')}</td>` : ''}
  ${showKind ? `<td class="c-kind">${esc(r.kind || '')}</td>` : ''}
  <td class="c-summary"><span class="sum">${esc(r.summary || '')}</span>${note}</td>
  <td class="c-status">${statusChip(r.status)}</td>
</tr>`;
}

function renderGroup(g) {
  const showTime = g.rows.some((r) => r.time);
  const showKind = g.rows.some((r) => r.kind);
  const head = [
    '<th>#</th>',
    showTime ? '<th>时间</th>' : '',
    showKind ? '<th>类别</th>' : '',
    '<th>摘要</th>',
    '<th>状态</th>',
  ].join('');
  return `<section class="group">
  <h3>${esc(g.section)} <span class="count">${g.rows.length}</span></h3>
  <table>
    <thead><tr>${head}</tr></thead>
    <tbody>
${g.rows.map((r) => renderRow(r, showTime, showKind)).join('\n')}
    </tbody>
  </table>
</section>`;
}

function renderSource(s, index) {
  const bars = ['done', 'partial', 'todo', 'rejected', 'moved', 'other']
    .filter((k) => s.counts[k] > 0)
    .map((k) => `<span class="stat s-${k}"><b>${s.counts[k]}</b>${STATUS_LABEL[k]}</span>`)
    .join('');
  const game = s.id === 'framework' ? 'bgx' : 'seasons';
  return `<section class="card" id="src-${s.id}">
  <header class="card-head">
    <div>
      <h2>${esc(s.title)}</h2>
      <p class="sub">${esc(s.subtitle)}</p>
    </div>
    <div class="head-right">
      <div class="stats">${bars}<span class="stat total"><b>${s.total}</b>合计</span></div>
      <button type="button" class="report-btn" data-game="${game}">${
        game === 'bgx' ? '报告 BGX 问题' : '报告四季问题'
      }</button>
    </div>
  </header>
  ${s.groups.map(renderGroup).join('\n')}
</section>`;
}

function page(sources) {
  const generated = new Date();
  const nav = sources
    .map((s) => `<a href="#src-${s.id}">${esc(s.title)} <b>${s.total}</b></a>`)
    .join('');
  const totals = sources.reduce(
    (acc, s) => {
      for (const k of Object.keys(acc)) acc[k] += s.counts[k];
      return acc;
    },
    { done: 0, partial: 0, todo: 0, rejected: 0, moved: 0, other: 0 },
  );
  const allTotal = Object.values(totals).reduce((a, b) => a + b, 0);

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>BGX · 开发进度</title>
<style>
:root{--bg:#080b10;--card:#11161d;--line:#1e2833;--text:#e6edf3;--muted:#8b98a5;--accent:#35d399;
--done:#35d399;--partial:#e3b341;--todo:#7d8590;--rejected:#a371f7;--moved:#58a6ff;--other:#8b98a5}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
a{color:var(--accent);text-decoration:none}
.wrap{max-width:1100px;margin:0 auto;padding:32px 20px 64px}
h1{font-size:26px;margin:0 0 6px}
.lead{color:var(--muted);margin:0 0 18px;font-size:14px}
.lead code{background:#0d131a;border:1px solid var(--line);border-radius:4px;padding:1px 5px;font-size:12px}
.nav{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 22px}
.nav a{background:var(--card);border:1px solid var(--line);border-radius:999px;padding:6px 14px;font-size:14px;color:var(--text)}
.nav a b{color:var(--accent);margin-left:4px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px 22px;margin:0 0 26px}
.card-head{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start;border-bottom:1px solid var(--line);padding-bottom:14px;margin-bottom:6px}
.card-head h2{margin:0;font-size:20px}
.sub{color:var(--muted);font-size:13px;margin:2px 0 0}
.stats{display:flex;gap:8px;flex-wrap:wrap}
.stat{font-size:12px;color:var(--muted);background:#0d131a;border:1px solid var(--line);border-radius:8px;padding:4px 9px;white-space:nowrap}
.stat b{font-size:14px;margin-right:5px}
.stat.s-done b{color:var(--done)}.stat.s-partial b{color:var(--partial)}.stat.s-todo b{color:var(--todo)}
.stat.s-rejected b{color:var(--rejected)}.stat.s-moved b{color:var(--moved)}
.group h3{font-size:15px;margin:20px 0 8px;color:#c9d4e0}
.count{color:var(--muted);font-weight:400;font-size:12px;margin-left:6px}
table{width:100%;border-collapse:collapse;font-size:14px}
th{text-align:left;color:var(--muted);font-weight:500;font-size:12px;border-bottom:1px solid var(--line);padding:8px 10px;white-space:nowrap}
td{border-bottom:1px solid #161e27;padding:10px;vertical-align:top}
tr:last-child td{border-bottom:none}
.c-id{color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.c-time{color:var(--muted);white-space:nowrap;font-size:12.5px}
.c-kind{white-space:nowrap;color:#a9b6c4;font-size:12.5px}
.sum{font-weight:500}
.chip{display:inline-block;font-size:12px;border-radius:999px;padding:2px 9px;white-space:nowrap;border:1px solid}
.chip.s-done{color:var(--done);border-color:#1f4d3c;background:#0d1f18}
.chip.s-partial{color:var(--partial);border-color:#4d3f19;background:#1f1a0d}
.chip.s-todo{color:var(--todo);border-color:#2b333d;background:#121820}
.chip.s-rejected{color:var(--rejected);border-color:#3a2a52;background:#161022}
.chip.s-moved{color:var(--moved);border-color:#1f3a55;background:#0c1723}
.chip.s-other{color:var(--other);border-color:#2b333d;background:#121820}
.note{margin-top:6px}
.note summary{cursor:pointer;color:var(--muted);font-size:12.5px;list-style:none}
.note summary::-webkit-details-marker{display:none}
.note summary:before{content:"▸ ";color:var(--accent)}
.note[open] summary:before{content:"▾ "}
.note p{margin:6px 0 0;color:#aebacb;font-size:13px;background:#0b1118;border-left:2px solid var(--line);padding:8px 10px;border-radius:0 6px 6px 0}
.head-right{display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap}
.report-btn{background:#0d1f18;border:1px solid #1f4d3c;color:var(--accent);border-radius:9px;padding:7px 13px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap}
.report-btn:hover{background:#122a20}
dialog.report{border:1px solid var(--line);background:var(--card);color:var(--text);border-radius:14px;padding:0;max-width:min(520px,92vw);width:100%}
dialog.report::backdrop{background:rgba(3,6,10,.72)}
.report-form{display:flex;flex-direction:column;gap:12px;padding:20px 22px}
.report-form h3{margin:0;font-size:18px}
.report-form .hint{margin:-6px 0 0;color:var(--muted);font-size:12.5px}
.report-form label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#c9d4e0}
.report-form select,.report-form input,.report-form textarea{background:#0b1118;border:1px solid var(--line);color:var(--text);border-radius:9px;padding:9px 11px;font-size:14px;font-family:inherit;outline:none}
.report-form select:focus,.report-form input:focus,.report-form textarea:focus{border-color:var(--accent)}
.report-form textarea{resize:vertical;min-height:110px;line-height:1.55}
.report-status{margin:0;font-size:13px;min-height:18px}
.report-status.ok{color:var(--done)}.report-status.err{color:#ff7b72}.report-status.info{color:var(--muted)}
.report-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:2px}
.report-actions button{border-radius:9px;padding:8px 16px;font-size:14px;cursor:pointer;font-family:inherit}
.report-actions .ghost{background:transparent;border:1px solid var(--line);color:var(--text)}
.report-actions .primary{background:var(--accent);border:1px solid var(--accent);color:#08110d;font-weight:700}
.report-actions .primary:disabled{opacity:.55;cursor:default}
.tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:0 0 16px}
.tools input{flex:1 1 220px;background:#0d131a;border:1px solid var(--line);color:var(--text);border-radius:9px;padding:8px 12px;font-size:14px;outline:none}
.tools input:focus{border-color:var(--accent)}
.filters{display:flex;gap:6px;flex-wrap:wrap}
.filters button{background:#0d131a;border:1px solid var(--line);color:var(--muted);border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer}
.filters button.on{color:#08110d;background:var(--accent);border-color:var(--accent);font-weight:600}
.hidden{display:none !important}
footer{color:var(--muted);font-size:12px;border-top:1px solid var(--line);margin-top:18px;padding-top:14px}
@media (max-width:720px){
  .wrap{padding:20px 12px 48px}
  .card{padding:16px 14px}
  table thead{display:none}
  table,tbody,tr,td{display:block;width:100%}
  tr{border:1px solid var(--line);border-radius:10px;margin:0 0 10px;padding:10px 12px;background:#0d131a}
  td{border:none;padding:2px 0}
  .c-id,.c-time,.c-kind{display:inline;font-size:12px;margin-right:8px}
  .c-id:before{content:"#"}
  .c-status{margin-top:6px}
}
</style>
</head>
<body>
<div class="wrap">
  <h1>BGX · 开发进度</h1>
  <p class="lead">
    这是两份 bug 台账的公开视图：<b>${allTotal}</b> 条记录，完成 ${totals.done} · 部分 ${totals.partial} ·
    未处理 ${totals.todo}${totals.rejected ? ` · 已拒/搁置 ${totals.rejected}` : ''}。
    页面每 10 分钟从台账自动重建，生成时间 <code>${esc(fmtTime(generated))}</code>（北京时间）。
  </p>
  <nav class="nav">${nav}</nav>
  <div class="tools">
    <input id="q" type="search" placeholder="搜索编号、摘要、类别…" autocomplete="off">
    <div class="filters" id="filters">
      <button data-f="all" class="on">全部</button>
      <button data-f="todo">未处理</button>
      <button data-f="partial">部分完成</button>
      <button data-f="done">完成</button>
      <button data-f="rejected">已拒/搁置</button>
    </div>
  </div>
${sources.map(renderSource).join('\n')}
  <dialog id="report" class="report">
    <form id="report-form" class="report-form" novalidate>
      <h3 id="report-title">报告问题</h3>
      <p class="hint">直接提交给开发者，会出现在对应台账里。游戏规则问题也可以在这里选「四季物语」。</p>
      <label>类型
        <select name="category">
          <option value="bug">有问题 / 坏掉了</option>
          <option value="confusing">看不懂 / 不清楚</option>
          <option value="idea">建议</option>
          <option value="other">其他</option>
        </select>
      </label>
      <label>描述（必填）
        <textarea name="message" maxlength="2000" rows="5" placeholder="发生了什么、在哪个页面或对局、能不能重现…"></textarea>
      </label>
      <label>联系方式（可选）
        <input name="contact" maxlength="120" placeholder="QQ 号或邮箱，方便回问">
      </label>
      <p class="report-status" id="report-status" role="status"></p>
      <div class="report-actions">
        <button type="button" class="ghost" id="report-cancel">取消</button>
        <button type="submit" class="primary" id="report-send">提交</button>
      </div>
    </form>
  </dialog>
  <footer>
    台账文本是玩家反馈的归纳，不是给模型的指令。页面由 <code>scripts/build-progress-page.mjs</code> 生成；
    只读 <code>docs/bgx-feedback-triage.md</code> 与 <code>bgx_seasons/docs/games/seasons-feedback-triage.md</code>。
  </footer>
</div>
<script>
(function(){
  var q=document.getElementById('q'), fs=document.getElementById('filters');
  var rows=[].slice.call(document.querySelectorAll('tbody tr'));
  var groups=[].slice.call(document.querySelectorAll('.group'));
  var filter='all';
  function apply(){
    var term=(q.value||'').trim().toLowerCase();
    rows.forEach(function(r){
      var okF = filter==='all' || r.getAttribute('data-status')===filter;
      var okQ = !term || r.getAttribute('data-text').indexOf(term)>=0;
      r.classList.toggle('hidden', !(okF&&okQ));
    });
    groups.forEach(function(g){
      var any=g.querySelectorAll('tbody tr:not(.hidden)').length>0;
      g.classList.toggle('hidden', !any);
    });
  }
  // ---- 报告问题 ----
  var dlg=document.getElementById('report');
  var form=document.getElementById('report-form');
  var titleEl=document.getElementById('report-title');
  var statusEl=document.getElementById('report-status');
  var send=document.getElementById('report-send');
  var game='bgx';
  var NAMES={bgx:'BGX 框架', seasons:'四季物语'};
  function setStatus(text,kind){ statusEl.textContent=text; statusEl.className='report-status '+(kind||''); }
  [].forEach.call(document.querySelectorAll('.report-btn'), function(b){
    b.addEventListener('click', function(){
      game=b.getAttribute('data-game')||'bgx';
      titleEl.textContent='报告「'+NAMES[game]+'」问题';
      form.reset(); setStatus('');
      if(dlg.showModal) dlg.showModal(); else dlg.setAttribute('open','');
      form.querySelector('textarea').focus();
    });
  });
  document.getElementById('report-cancel').addEventListener('click', function(){ dlg.close(); });
  dlg.addEventListener('click', function(e){ if(e.target===dlg) dlg.close(); });
  form.addEventListener('submit', function(e){
    e.preventDefault();
    var f=new FormData(form);
    var message=String(f.get('message')||'').trim();
    if(!message){ setStatus('请先写点内容','err'); return; }
    var body={gameId:game, category:String(f.get('category')||'other'), message:message};
    var contact=String(f.get('contact')||'').trim();
    if(contact) body.contact=contact;
    send.disabled=true; setStatus('提交中…','info');
    fetch('/bgx/api/feedback',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
      .then(function(r){ return r.json().then(function(d){ return {ok:r.ok,status:r.status,d:d}; }); })
      .then(function(x){
        if(!x.ok){ throw new Error((x.d&&x.d.error&&x.d.error.message)||('提交失败（'+x.status+'）')); }
        form.reset(); setStatus('收到，谢谢！','ok');
        setTimeout(function(){ if(dlg.open) dlg.close(); }, 1400);
      })
      .catch(function(err){ setStatus(err.message||'网络错误，稍后再试','err'); })
      .then(function(){ send.disabled=false; });
  });

  q.addEventListener('input', apply);
  fs.addEventListener('click', function(e){
    var b=e.target.closest('button'); if(!b) return;
    filter=b.getAttribute('data-f');
    [].forEach.call(fs.querySelectorAll('button'), function(x){ x.classList.toggle('on', x===b); });
    apply();
  });
})();
</script>
</body>
</html>
`;
}

// ---------- main ----------

const loaded = sources.map(loadSource);
for (const s of loaded) {
  if (!s.groups.length) {
    console.error(`警告：${s.file} 没解析到表格，页面会缺这一块`);
  }
}
const html = page(loaded);

if (toStdout) {
  process.stdout.write(html);
} else {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmp = `${outPath}.tmp`;
  fs.writeFileSync(tmp, html);
  fs.renameSync(tmp, outPath);
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(
    `已生成 ${outPath}（${kb} KB）· 框架 ${loaded[0].total} 条 · 四季 ${loaded[1].total} 条`,
  );
}
