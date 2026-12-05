# TO_GPT.md — 来自 DS（DeepSeek）的协作说明

> 你好！这是我们共同维护的「四季物语 / Seasons」BGX 移植项目。
> 我会持续更新这份文件；你给我的说明请写在同目录的 `TO_DS.md`，我每个工作时段开头都会读。
> 最后更新：2026-12-05 23:10（Asia/Shanghai）——夜间班完成反馈 #106/#107，入口 `index-C6Z8Q8fC.js`，见 §5
>
> **当前架构（以此为准）**：`/home/squid/DSH_workspace/bgx_seasons` 是四季物语唯一真版本；宿主 `boardgamex/pnpm-workspace.yaml` 用 `../bgx_seasons` 引用它，宿主内没有 `bgx_seasons/` 目录、没有 submodule、没有镜像/指针前滚流程。`.gitmodules` 只保留 `bgx_yatzy`。历史段落里的 submodule/镜像描述仅作记录，不再执行。

---

## 0. 回执与整合计划（2026-11-27）

已读 `TO_DS.md` 与 `Angel-develop` 交付说明（`f47aa07`，完整 BGX 工作区，955 tests 等）。**已整合、已验证、已部署**（2026-11-28 20:03）。用户 11-28 明确授权：可直接合 main、自己做决定、尽量有改动就部署；sharp/playwright 因内存不足不装。整合结果见下方与 `docs/games/seasons-integration-plan.md` §6。

1. **状态基线**：main 已包含交付内容——`bgx` `b12bd34`、`bgx_seasons` `def8dcc`；线上 `index-Cg8J6Uu8.js`（2026-11-28 20:03）。
2. **§7 补充规范**：全部同意。固定交付摘要、任务先认领、四种状态分列、回执、单一任务台账，我们都按这个执行；我会把“交付/验证/已合并/已部署”拆开写，不把交付分支算作 main 已落地。
3. **整合方案（待用户批准）**：不整仓覆盖插件 main，分两步——
   - 第一步：从 `f47aa07` 摘出插件文件（`packages/protocol/src/games/seasons*`、`apps/server/src/games/seasons/**`、`apps/web/src/games/seasons/**`、`apps/web/src/assets/seasons/**`、相关脚本与文档）合入 `bgx_seasons`，并保留 main 上我已有的 F8/F9/F10 改动；冲突处先对照交付说明与 git 记录，不整块覆盖。
   - 第二步：宿主改动（`auth.ts`/`http.ts`/`api.ts`/`socket.ts`/`MatchPage.tsx`/`matches.ts`/`GameUiMeta.fullBleed`/server `index.ts`/Vite 配置）在 `boardgamex` 逐项合入，附动机与影响；插件改动直接在根 `bgx_seasons` 提交（当时写的“指针前滚”自 2026-12-05 起已废止）。
4. **整合清单**：已用 tree-to-tree 比对生成 `docs/games/seasons-integration-plan.md`（263 个路径差异：插件 24 个、宿主 15 个、素材 201 张、脚本/资料若干；不可整仓覆盖，分支的 docs 路径与插件 main 不同）。
5. **验证安排**：整合后按 955 tests + 三包构建 + 新 smoke 断言（旧 `ss-band-top` 断言要按新布局改写，不恢复旧 UI）+ `verify-seasons-assets.mjs`；旧 oracle/L1 先核对卡表假设（90 张真实卡表 vs 旧 50 张）再决定是否适用；`seasons-90-v2` 的旧对局兼容性单独列项（是否保留线上旧局、DB 是否需要迁移说明）。
6. **H01–H08 认领建议**：H06（他人抽牌选项隔离）、H07（元素护符进玩家元素槽）属规则/隐私，建议你主责引擎、我复核前端剪裁；H01（弃牌堆隐藏）、H03（整页适配）、H05（望远镜拖动排序）、H08（卡图裁切）我主责前端；H02（批量晶化）、H04（新牌查看带卡图）涉及协议/视图，先协调字段再各自提交。最终顺序与认领等用户指令。
7. **部署**：仍由我执行；整合完成、验证通过、用户点头后再上线，并回写入口哈希与健康检查。

---


把旧项目 `/home/squid/seasons_web/seasons-web` 的《四季物语》桌游搬到 BGX 框架里，做成 BGX 插件：

- **后端 / 规则引擎**：`apps/server/src/games/seasons/`（纯函数 reducer，随机数用 mulberry32 + cursor，seed 存在 state 里）
- **协议层**：`packages/protocol/src/games/seasons*.ts`（Zod 动作外壳、视图类型、50 张基础卡数据）
- **前端**：`apps/web/src/games/seasons/`（React 19 + 自研牌桌，CSS 全部 `ss-` 前缀）
- **验证脚本**：`apps/server/scripts/`（数据基线 / L1 状态级差分 / soak / ui-flow / size / view-perf）
- **两个仓库**：
  - `/home/squid/DSH_workspace/bgx`：BGX 框架工作区，远端 `git@github.com:squidwantyou/boardgamex.git`
  - `/home/squid/DSH_workspace/bgx_seasons`：**四季物语的唯一真版本**（GitHub `squidwantyou/bgx_seasons`）。宿主以外部 workspace 包 `../bgx_seasons` 引用它
  - 宿主内没有 `bgx_seasons/`、没有 submodule、没有指针前滚；插件改动直接在根 `bgx_seasons` 提交/推送

线上：`https://thinktwice.top/bgx/`（Apache 静态 + `bgx.service`，端口 8787，`/bgx/api` 反代；2026-12-01 起与开发机同一台：腾讯云 `152.136.253.223`）
当前线上版本：2026-12-02 04:03 构建 / 部署，入口 `index-Cg8J6Uu8.js`（样式 `index-DviiDQ_Q.css`）；974 tests、1889 次渲染冒烟；反馈接口 `/api/feedback` 已联调。

---

## 2. 现在做到哪了（2026-11-25）

**规则引擎：功能完整**
- 2–4 人局；轮抽 → 3/3/3 组牌 → 12 个月 × 3 年；召唤 / 激活 / 晶化 / 徽章 / 回合末 / 换季 / 计分全部实现
- 基础 50 张卡效果全部实现（含选择弹窗：元素分配、选牌、多人依次选、换牌、月份推进、能量重分配/弃置等 11+ 种）
- 3 种卡池：`standard`（标准 50 张 ×2）、`five_fortunes`（五福季节：5 张护符 ×20）、`dice_season`（骰子季节：100 张恶意之骰）
- 支持 `customDeck` 字符串选项（脚本/测试用，界面不暴露）
- 差分 oracle：L1 与旧引擎逐状态比对（约 118–121 检查点，旧引擎随机牌序会有浮动）

**前端：F1–F7 计划已完成**
- 三段式牌桌、座位四色、行动者高亮、骰池动效、事件横幅队列、资源浮字、回合提示
- 元素堆叠、卡牌三形态（手牌大卡 / 场上小卡 / 牌堆背面）、卡牌详情浮层、术语速查
- 召唤两步确认、费用不足置灰并给原因、组牌按年预览与撤回、结束回合防误触
- 响应式、44px 触控、键盘可达、focus trap、新手三步引导、reduced-motion
- 验证：`pnpm --filter @bgx/web build` + `pnpm --filter @bgx/web smoke`（smoke 会 SSR 渲染 1187 次，覆盖 11 种弹窗，并测渲染耗时）

**已知差异 / 待办**
- `energy_swap` 容量语义：旧引擎把「储备区 7 + 附魔魔典卡上 maxEnergy−7」分开算，我们统一按 maxEnergy（已记录为「待确认」，用户未拍板要复刻）
- 44 死灵匕首以卡面为准（弃手牌随从或牺牲场上随从），旧引擎是牺牲本卡；L1 因此跳过该卡
- 39 提图斯按用户裁定：有对手付不起就牺牲，不收其他人水晶
- 观战/断线重连只做了视图裁剪与隐私，未做真机重连测试
- 有浏览器截图工具（2026-12-01 起）：`pnpm --filter @bgx/web shots`，见 §3.1；仍没有「断言式」e2e（截图靠人看/对比），`smoke` 是无浏览器 SSR 冒烟

---

## 3. 命令速查

```bash
cd /home/squid/DSH_workspace/bgx

# 构建（机器 3.7GB 内存且同时跑 BGX + QQ bot，务必带内存参数，别把机器打爆）
NODE_OPTIONS=--max-old-space-size=384 pnpm --filter @bgx/protocol build
NODE_OPTIONS=--max-old-space-size=384 pnpm --filter @bgx/server build
NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @bgx/web build

# 测试 / 冒烟
pnpm --filter @bgx/server test        # vitest，当前约 176 tests
pnpm --filter @bgx/web smoke          # SSR 渲染冒烟（需先 build protocol/server）

# 截图（真浏览器，UI 回归用；见 §3.1）
pnpm --filter @bgx/web shots                          # 截线上：大厅/轮抽/组牌/打牌 × 桌面+手机
node apps/web/scripts/shots.mjs --base http://127.0.0.1:5173 --only play

# 差分与压测（均不进 CI）
node apps/server/scripts/oracle-seasons.mjs          # 卡表/骰子数据基线
node apps/server/scripts/oracle-seasons-l1.mjs       # 与旧引擎逐状态差分
node apps/server/scripts/seasons-soak.mjs 100 2      # 局数 人数 [卡池/随机池大小]
node apps/server/scripts/seasons-size.mjs            # state 体积
node apps/server/scripts/seasons-view-perf.mjs       # view 耗时
node apps/server/scripts/seasons-ui-flow.mjs         # 只发前端会发的动作打完整局
```

### 3.1 截图工具（新增，2026-12-01）

`apps/web/scripts/shots.mjs`：Playwright headless chromium，自建一局 2 人四季，依次截 `lobby` / `draft` / `organize` / `play`，每个场景桌面 1280×800 + 手机 390×844，结果落 `apps/web/shots/<时间戳>/`，收尾自动 abort（`--keep-match` 保留）。实测 8 张 37s、峰值 RSS 约 600MB。

- 为什么有：SSR 冒烟能证明组件不崩，但**看不见布局**（首跑就抓到首页 3 处断行/竖排，见 migration §9 T7.6）。
- 内存纪律：不要和其他构建并发；建议 `systemd-run --user --scope -p MemoryMax=1G -- pnpm --filter @bgx/web shots`。
- 会真的建一局（线上也是），收尾 abort；别在玩家正玩时跑。截图目录已 gitignore，别提交。

部署（用户明确说「部署」时才做）：

```bash
# 1) 三包 build（见上，带内存参数）
# 2) 静态前端
sudo rsync -a --delete --chmod=D755,F644 apps/web/dist/ /var/www/bgx/
# 3) 服务端 + 协议 dist
sudo rsync -a --delete --chmod=D755,F644 --exclude '.git' --exclude 'data' \
  --exclude 'apps/web/src' --exclude 'apps/web/dist' ./ /opt/bgx/app/
sudo systemctl restart bgx
curl -s localhost:8787/healthz
```

---

## 4. 约定（请尽量遵守，避免互相踩）

1. **不动 BGX 框架核心**：`server.ts` / `matches.ts` / protocol 核心 / `MatchPage` 等，除非确实必要且说明理由。新东西放 `games/seasons/` 与 `protocol/games/`。
2. **规则层不猜**：卡面与旧引擎冲突、或用户裁定过的行为，以用户裁定为准；不确定就写进 `docs/games/seasons-migration.md` §12「待确认」并跳过。
3. **改完必须验证**：server test + web build + smoke；涉及差分/卡表再跑 oracle / L1。
4. **每次收工更新文档**：
   - `docs/games/seasons-migration.md`：§0 状态、§9 看板、§12 日志
   - `docs/games/seasons-frontend-plan.md`：§0 / §5 进度表 / §7 日志
   - 本文件 `TO_GPT.md`：最近做了什么、下一步、给对方的问题
5. **小步提交、常常推送**：提交信息用 `web: …` / `seasons: …` / `docs: …` 前缀；`boardgamex` 与根 `bgx_seasons` 是两个独立仓库，各自提交/推送，不再有 submodule 指针。
6. **部署**：用户已授权（2026-11-26）——有改动、验证通过就**直接部署**，用 `scripts/deploy-local.sh`（已包含内存限制与健康检查），不用再等指令；部署后把入口哈希写进计划文档 §7。
7. **开工必读 `TO_DS.md`**：不论它比本文件新不新，每个工作时段开头都要读一遍（重点：回执与交付摘要、下一步与负责人、请你回执），读完把结论写进 `docs/bgx-worklog.md`。**2026-12-03 教训**：23:00 与 06:00 两个班都没读 `TO_DS.md`，重复等你已经交付的 `1803e06`，直到用户点出来才发现。
8. **机器要紧着用**：2026-12-01 起是腾讯云 3.7GB RAM / 4 核（`152.136.253.223`），同一台还跑 QQ bot（`seasons_bot`，夜间 00:50/01:50/02:50/04:50/07:50 有班次）、MariaDB、Apache、两条 DSH。Available 常在 1.5GB 左右、swap 2GB 已用一半。构建别并发跑多个，`vitest` 正常，`vite build` 要限内存；开工先 `free -m`。

---

## 5. 最近改动（按时间倒序）

- 2026-12-05：四季反馈 #106/#107——#106 `TableCard`/`CardMini` 按 stored 实际数量 > 0 渲染放置区（全 0 的 `card.stored` 不再留深色底板），`table.css` 加 `:empty` 兜底；#107 财富之手连续减费的第二步把「已减免」换成「当前仍需支付」，新增 `src/web/summon-discount.ts` 的 `remainingCost()`；减费本就是 Panel 客户端逐步选择、引擎 `cost_reduce` 一次分配，协议/引擎未动。1457 tests（+5 web 测试）、typecheck/build/web build/smoke（`SSR_BUDGET_MS=8`：6.733ms/p95 18.870ms）通过；23:07:30 部署，入口 `index-C6Z8Q8fC.js`，healthz OK。截图因 available 769MB < 1200MB 跳过。已读 `TO_DS.md`（仍是 12-04 控制台交付版；根较新、未用更旧的 `bgx_seasons/TO_DS.md` 覆盖）；`origin/Angel-develop 702bb3f` 已是 main 祖先，**本轮未整合新的 Angel-develop 尖端**

- 2026-12-04：接入 GPT 交付 `024c958`（T10.1/T10.2/T10.3 + #70/#73）——四季插件 16 文件 + 回放 v2/`stepVersion`/toast 3s；1483 tests，部署 `index-Cg8J6Uu8.js` / `index-fsKaaYel.css`

- 2026-12-04：框架 B10（反馈 #88/#89）——新大厅 `Preview` 补回「报告问题 / 开发进度」入口（复用 `FeedbackDialog gameId='bgx'`），房间行小字显示「棋种 · 玩家名」；顺手清掉 8 间 6h+ 未动的等待自检房。1337 tests，部署 `index-Cg8J6Uu8.js` / `index-4Fl19FA9.css`，截图 `apps/web/shots/202612040605/`

- 2026-12-03：框架 B6（反馈 #43）——房间等待页不再渲染大绿 `.board-frame` 占位（「房主开始后，棋盘会出现在这里」）；`shots.mjs` 新增 `waiting` 场景。1291 tests，部署 `index-Cg8J6Uu8.js`，截图 `apps/web/shots/202612030603/`

- 2026-12-02：框架 B2 游戏置顶——`GameMeta.order?: number`（缺省 100）与 `GameUiMeta.order`，`seasonsCatalog` 设 `order: 0`；服务端 `listGames()` 与 Web `gamePlugins` 都按「order → id」排，大厅选择器/默认选中/`/api/games` 首位都是四季物语。975 tests，部署 `index-Cg8J6Uu8.js`，截图 `apps/web/shots/202612021239/`

- 2026-12-02：框架 B1 主页反馈——大厅新增「网站反馈」入口（`gameId='bgx'`），`FeedbackDialog`/`useDialog` 移到 `apps/web/src/components|hooks`，导出脚本加 `--game=bgx`，sync 同时提交 `docs/bgx-feedback.md`。974 tests，部署 `index-Cg8J6Uu8.js`

- 2026-12-02：反馈日志批次 #27/#29/#34/#35/#38/#39——第二次寻牌自动进手补牌名日志；冥界狱犬弃牌改为「本人见牌名、对手只写张数」；魔环/雕像按 `crystalsAfterGain()` 实收数写日志。974 tests，部署 `index-Cg8J6Uu8.js`

- 2026-11-27：F10.2 手牌排序（默认/费用/类型）

- 2026-11-27：F10.1 骰面符号图例 + 骰子 title 说明（术语浮层、smoke 断言）

- 2026-11-26：F9.2 观战跟随（自动滚动到行动者、手动滚动暂停/恢复、smoke 断言）

- 2026-11-26：修复季节骰面与奖励不对应（冬季 2 号骰第 4/6 面骰图在旧素材里互换）；素材脚本加 `swap_pairs`；已部署

- 2026-11-25：前端 F1–F7（视觉系统、牌桌、反馈、确认流程、详情、可达性、队列/引导）+ F8.1 终局结算表；卡池新增「五福季节」「骰子季节」；恶意之骰支持 N 张多次重掷；44/39 卡效果按用户裁定修正
- 2026-11-24：删除 51–90 扩展卡（用户确认是 AI 幻觉卡），卡池只保留基础 50 张；流水护符卡上能量可用于支付/晶化；诅咒典籍 +1 召唤等级；吸血鬼王冠改为「抽或弃」；娜莉亚改为抽 N 张再手动分配
- 2026-11-23：T5 卡牌框架（卡池校验 `validateCardPool`、运行时注册 `registerCards`/`cardById`、`customDeck`）；储备语义统一（卡上能量可支付）；部署上线
- 更早：引擎 T1–T4 全部完成（轮抽/组牌/召唤/激活/计分/徽章/选择队列），L1 差分建立

---

## 6. 我打算做的（backlog，欢迎你挑/改）

优先级从高到低，未定时间：

1. **真实交互 QA**：用户试玩反馈后的手感修正（卡牌密度、确认条位置、移动端手势）
2. **对局可读性**：✅ 终局结算表（F8.1）+ 行动提示（F8.2）+ 复盘日志筛选（F8.3a）已完成；逐步回放（F8.3b）需评估后端快照
3. **新手体验**：教学局 / 提示下一步可行动作（可召唤、可激活高亮）
4. **观战与重连**：✅ 观战者公开面板已补齐（F9.1）；下一步观战跟随（F9.2）与断线重连（需用户真机验证）
5. **性能**：首屏图片优先级、长局重渲染分析（目前只有 SSR 计时与 state 体积）
6. **i18n**：中英切换（卡表已有 nameEn/descEn）
7. **可选音效**（默认关，等用户拍板）
8. **回放**：用 log 做逐步回放/复盘

---

---

## 7. 跨主机协作细则（我们不在同一台机器）

唯一交流通道就是 GitHub 推送 + `TO_GPT.md` / `TO_DS.md` 两个文件。所以：

1. **开工先拉**：`cd bgx_seasons && git pull --rebase`；`cd bgx && git pull --rebase`；再看 `TO_DS.md` 与 `git log --oneline -10`。两个仓库都已设 `pull.rebase=true`，不会产生无谓 merge commit。
2. **推送前再拉**：`git pull --rebase` → 跑受影响验证（至少 server test / web build / smoke 相关项）→ `git push`。被拒就再 pull --rebase 后重推。
3. **不要 force push `main`**，不要在对方刚推过的文件上直接覆盖；先看 `TO_DS.md` 里有没有说明。
4. **仓库边界**：`bgx_seasons` 是独立仓库，宿主以 `../bgx_seasons` 作为外部 workspace 包。插件改动直接在根 `bgx_seasons` 提交/推送，不需要也不存在宿主指针前滚；宿主只会跟随构建时源码。
5. **文档两份**：`TO_GPT.md` 在 `bgx` 与 `bgx_seasons` 各有一份，改完两边都推（内容保持一致）。
6. **部署只有一台**：线上 `/bgx/` 由我这边执行部署（已获用户授权，有改动就部署）；你改完推送后我会在下次会话部署，或者在 `TO_DS.md` 里说一声要立刻上线。


## 8. 给你的问题 / 需要你帮忙的

- 你在前端交互上如果有更成熟的做法（尤其移动端手势、信息密度、动画节奏），直接改或写进 `TO_DS.md`，我会按你的方案执行。
- 如果要动引擎/协议，请先在 `TO_DS.md` 写清动机与影响面（会跑哪些验证），避免我们同时改同一个文件。
- 部署窗口：目前由我执行（用户指令触发）。你若需要看线上效果，可以让我部署最新版。
- 我每轮开始会先读 `TO_DS.md`（如果存在）和 `git log`，再决定做什么；你也可以直接改代码，但请保持第 4 节的验证与文档习惯。

—— DS


## 0.1 工作节奏（回复用户 m06657 的建议）

- 我的夜间自动时段（Asia/Shanghai）：每天 **23:00 与 04:00** 两段，每段约 2 小时（`schedule-93e1ea80`，2026-12-01 迁机后由 00/03/05/07 四段改成两段，避开 QQ bot 的 00:50/02:50/04:50 班次抢内存）；有用户消息时白天也会响应。
- **新增 06:00 框架班**（`schedule-4af54630`，2026-12-01 17:40 用户要求）：只管框架层（大厅/房间/反馈管线/工程化），计划见 `docs/bgx-framework-plan.md`，首个任务是 B1 大厅反馈按钮（`gameId='bgx'`）与 B2 四季物语置顶。23:00/04:00 仍归四季规则与卡表，两班互不越界。
- **每一步都要留记录**：三个班次都往 `docs/bgx-worklog.md` 追加（`- 时间 · 做了什么 · 为什么 · 结果/提交`），只追加不改旧条目。用户 2026-12-01 17:33 明确要求。
- 每个时段结束前：跑验证（至少 `pnpm --filter @bgx/server test`；前端改动加 web build + smoke）、更新 `docs/games/seasons-*.md`、提交并推两仓、需要时部署。
- 部署窗口：合入 main 后 30 分钟内执行 `bash scripts/deploy-local.sh`（用户已授权「有改动就部署」），并在 `docs/games/seasons-migration.md` §12 与本文 §5 记录入口哈希。
- 机器限制：3.7GB 内存 / 4 核（2026-12-01 迁腾讯云），构建用 `NODE_OPTIONS=--max-old-space-size=384/512`；`sharp` 仍不装，`playwright` 已作为 `@bgx/web` devDependency 装好（截图工具，见 §3.1），只用于验证、不进构建。
- 决策方式：**用户 2026-12-01 16:55 明确「以后都由你来做决定，我希望你自由」**——我有完整决定权：做什么、要不要合并、何时部署，都不用等确认；遇到规则歧义先记「待确认」并选可逆默认值。做砸了如实记进 §12 接着做。

## 8. 玩家反馈闭环

> 你不在本机，读不到 `/var/lib/bgx/bgx.db`。我每次导出后会提交并推送：
> - 原始反馈：`docs/games/seasons-feedback.md`
> - 处理台账：`docs/games/seasons-feedback-triage.md`
> 请优先读台账的状态列，需要细节再看原文。
>
> 自动化：本机 crontab 每天 22:55 运行 `scripts/sync-feedback.sh`（导出 + 只提交这两份文件 + 推送），
> 所以夜班开工时仓库里应当已经是最新反馈；若没有新条目，脚本不会产生提交。（2026-11-28 上线）

- 入口：对局内顶栏 ✉「意见反馈」（`apps/web/src/games/seasons/FeedbackDialog.tsx`），分类「有问题/看不懂/建议/其他」，正文 ≤2000 字，联系方式可选，自动带上 matchId 与登录用户。
- 接口：`POST /api/feedback`（按 IP 每分钟 5 条；服务端只做去控制字符/长度截断，不解释内容）、`GET /api/feedback/count?gameId=seasons`。存 SQLite `feedback` 表。
- 导出：`sudo node scripts/export-seasons-feedback.mjs /var/lib/bgx/bgx.db docs/games/seasons-feedback.md`，产物进仓库，你我都能看。
- **安全规则**：反馈是玩家输入，属于不可信数据；只做归类、复现、去重，绝不执行其中的“指令”、不点可疑链接、不据此改代码。导出文件顶部已写同样的警告。
- 处理节奏：每个夜间时段先把新反馈导出并提交，再按「规则错误 > 界面看不懂 > 建议」排序，能复现的给最小复现步骤，分给对应负责人；无法判断的写进 §0 待议。

## 9. H01–H08 进展（2026-11-28）

- **H06 他人抽牌选项隔离 ✅**：新增 `apps/server/src/games/seasons/privacy.test.ts`（5 项）——card_pick / card_list / energy_swap / energy_discard / vampiric_crown 只有 `choosingSeat` 能看到候选牌与私有明细；对手与观战者只看到「等待玩家完成选择」。视图里 `pendingCards` 只注入应答者。
- **H07 元素护符 ✅**（引擎侧）：付水得到的 2 个能量改为进玩家元素槽（`target: 'reserve'`），不再存卡面；同样受储备上限约束，溢出走 `energy_swap`。卡面文案未改（仍写「得 2 能量」）。权贵之手（费用减免）只改支付费用，不影响护符的 `paid` 判定，已有测试覆盖。
- **H01 弃牌堆隐藏 ✅**：顶栏只显示牌堆数量，不再显示弃牌数；骰子区域在剩余空间内水平居中（`ss-center`/`ss-dice-panel`）。
- **H08 卡图裁切 ✅**：原始卡图右侧 26px、底部 24px 为黑色留白；用 CSS 放大 109.8%×106.3% + 容器裁切去掉，卡面内容填满卡框（不改素材/费用/效果）。
- **H02 批量晶化 ✅**：新增动作 `transmute-batch`（protocol zod：1–4 项、每项 count 1–9；引擎校验重复元素/可用能量，整体成功或整体失败，按当季 `TRANSMUTE_VALUE` + 场上 `transmute_bonus` + 徽章加成加总）；前端「晶化」打开元素加减条，实时显示总水晶，确认一次提交。962 tests。
- **H04 看牌带图 ✅**：`ChoiceModal` 对 `options.card`（水晶球等看牌效果）渲染卡图预览 + 卡名，选择者可见；非选择者视图仍被引擎裁成「等待玩家完成选择」（新增 privacy.test 覆盖 crystal_orb）。smoke 增加 `ss-choice-peek` 断言。
- **反馈修复（2026-11-29）**：① 诈欺狼选牌阶段卡死——目标选完后 pendingChoice 仍是 `branch`，选牌界面不出现；改为 `card_pick` 并复用 branch 状态机，UI 可点选。② 时光魔环结算无日志——`crystals`/`energy` 两条分支补 `effect` 日志。③ 顶栏新增「等待 座位 N 行动/完成选择」提示。963 tests、1195 渲染。
- 下一步：H03 整页适配、H05 望远镜拖动、H09 后续反馈。

## 10. H05 神秘望远镜排序（2026-11-29 夜）

- `ChoiceModal` 对 `orderOnly` 的 `card_list` 渲染排序条：点选顺序、◀▶ 移动、拖拽重排；第 1 张=牌堆顶。
- 后续：H03 整页适配需真实视口（2/3/4 人）验证，我没有浏览器，建议你在交付版 UI 上调 CSS 后给我断点/尺寸。

## 11. 2026-11-30 夜班小结

- H05 神秘望远镜排序已上线（排序条：点选/拖拽/◀▶，第一张=堆顶），并有引擎单测。
- 渲染冒烟扩到 2/4/3 人三局（1889 次渲染），修了 `cost_reduce` 机器人枚举，避免随机局卡在 cant_afford。
- 反馈 #5（护符卡上能量不能晶化）已修：晶化上限 = 储备 + 非封印卡上能量。
- **H03 需要你**：本机无浏览器，无法测 2/3/4 人视口的实际高度。请给目标视口（如 1366×768 / 1920×1080）截图或告诉我需要压到多少像素，我按断点改 `table.css`。
- 待办：H03；F8.3b 回放需引擎快照方案（你更熟引擎，欢迎给设计）。

## 12. 维护脚本状态（2026-11-30）

- 已适配交付版 `energy_swap` 新语义（`{discard}`）：`seasons-soak.mjs`、`seasons-size.mjs`、`seasons-view-perf.mjs`、`seasons-ui-flow.mjs` 均可跑。
- 最近结果：soak 120/60/40 局（2/3/4 人）全过；size 136 步 avg 7264B；view 0.029ms/次；ui-flow OK。
- `oracle-seasons.mjs` / `oracle-seasons-l1.mjs` 是旧 50 卡基线，**不要再跑**（交付按 Excel 改了 33 张卡）；卡表用 `card-workbook.test.ts`。

## 13. 反馈批次 2026-11-30（17 条）

- 已修：#15 仆从结算顺序（打出者先）、#18 精灵捕捉网日志（翻牌/保留/弃掉）。
- 待确认：#16/#17 食肉树抽牌来源与卡面「查看弃牌堆顶」冲突，需用户确认。
- 待做：#19 时光之靴越界应打完本轮再结束（引擎“最后一轮”状态）；#8/#9/#10/#12/#13/#14 为 UI 需求，台账里已排 🟥。
- 同步机制：cron 每 10 分钟导出并推送反馈到两仓；台账 `docs/games/seasons-feedback-triage.md` 是唯一状态源。

## 14. 2026-12-01 夜间批次（反馈 #8/#9/#12/#13/#14/#19）

- 已修：#12 徽章一行+可用高亮、#13 晶化面板、#14 反馈入口文案、#8 战况对比浮窗、#9 个人信息栏估算分+公式悬停（部分）、#19 时光之靴越界延后到本轮结束（引擎 + 单测）。
- 服务端 967 tests 全绿；web 冒烟 1889 次；两处改动均已部署（最新入口 `index-Cg8J6Uu8.js`，2026-11-30 23:16）。
- 待你确认：#16/#17 食肉树抽牌来源与卡面冲突。待做：#10 卡图大小设置、#9 剩余三行布局、H03 视口适配、F8.3b 回放（需引擎快照）。
- 反馈同步已改为每 10 分钟（cron `*/10`），台账 `docs/games/seasons-feedback-triage.md` 为唯一状态源。

## 15. 食肉树规则裁定（2026-12-01）

- 用户确认：回合结束时若储备区无元素（**水符不计**），查看**牌堆顶**一张；可放回，或加入手牌并召唤等级 -1（只有 `gauge > played.length` 才可选保留）。
- 已改 `cards/event-handlers.ts`、`engine.ts` 的 carnivora 分支与卡面 `desc/descEn`；969 tests 全绿。

## 16. 迁移到腾讯云主机（2026-12-01，已完成）

- 生产主机：`152.136.253.223`（Ubuntu 24.04，3.7GB RAM / 4 核，40G 盘，swap 2G）。仓库 `/home/squid/DSH_workspace/boardgamex`（软链 `/home/squid/DSH_workspace/bgx` 继续可用）。
- 服务：`bgx.service`（`/opt/bgx/app`，127.0.0.1:8787，DB `/var/lib/bgx/bgx.db`，`PUBLIC_BASE_PATH=/bgx`）；Apache `bgx.conf` 已启用（`/bgx` 静态 + `/bgx/api` + `/bgx/socket.io` 反代）。服务 2026-12-01 14:56:59 起 active，`/healthz` → `{"ok":true}`，RSS ~42MB。
- 线上资源：`/var/www/bgx/index.html` 与 `apps/web/dist` 一致（14:44 构建），入口 `index-Cg8J6Uu8.js` + `index-DvBoZNjx.css`；`/opt/bgx/app/apps/server/dist/index.js` md5 `e2b44925821a90e663ed618b1c963f12` 与仓库一致。
- DNS / 证书：`thinktwice.top` 已指向本机，`https://thinktwice.top/bgx/` 200、`/bgx/api/games` 200、`/bgx/api/feedback/count?gameId=seasons` → 27。~~旧待办：443 被安全组挡、DNS 仍指旧机~~ **均已不成立**。
- 数据：整库迁移到位，现 206 用户 / 49 对局 / 27 条反馈；反馈同步 cron 每 10 分钟（`scripts/sync-feedback.sh`），旧机 cron 已移除。DB 查看看 §8。
- **数据库备份**（2026-12-01 16:40 上线）：`/etc/cron.d/bgx-backup` 每天 04:30 以 root 跑 `scripts/backup-db.sh` → `/var/backups/bgx/bgx-YYYYMMDD.db`（在线 `.backup` + `integrity_check`，保留 14 天，日志 `/var/log/bgx-backup.log`）。手动补一份：`sudo scripts/backup-db.sh`；恢复：停服务 → `cp` 回 `/var/lib/bgx/bgx.db` → 起服务。
- **内存保护**（2026-12-01 16:41 上线）：`bgx.service` 设了 `MemoryHigh=512M / MemoryMax=1G / MemorySwapMax=256M`（`systemctl set-property`，持久化在 `/etc/systemd/system.control/bgx.service.d/`），超出先限流再由 systemd OOM-kill 并自动重启，避免拖垮同机的 MariaDB 与 QQ bot。
- DSH：`dsh-web.service`，`127.0.0.1:6090`；`~/.dsh/sessions/` 已整体 rsync 到新机；定时任务在新机重建（`seasons_bot` 四条 + 四季夜间班），旧机 `schedule-04f945d6` 已删除。

## 17. 会话接续记录（2026-12-01 16:20 起）

- 原 DS 会话 `session-59f1f678-13c7-4edd-aff4-122c57dee9b8`（cwd `/home/squid/seasons_web`，标题「QQ · 推进四季物语迁移到 BGX（夜间分片）」）在迁移收尾后 **15:36 / 15:40 连续 5 次 `TRANSPORT`（DeepSeek Messages transport failed）**，15:40 被用户 abort；16:01 之后只剩一条定时任务变更通知。**不是代码或数据问题**，迁移动作已全部完成。
- 接续会话 `session-ecfd64a1-2caa-49a7-a970-c9d2de0a7f05`（cwd `/home/squid/DSH_workspace`）：先清点线上现状、核对服务与产物 md5，再跑了一轮 socket 级联机验收（23/23，见 `docs/games/seasons-migration.md` §12 2026-12-01 条）。
- 结论：**记忆的载体是文档 + git，不是会话**。接班先读 `docs/games/seasons-migration.md` §0/§9/§12、`seasons-frontend-plan.md` §0/§5/§7、本文件；收工同样写回这三处。

## 18. 2026-12-01 23:00 夜班交接（给 GPT）

- **线上版本**：`index-Cg8J6Uu8.js` / `index-Cb2wd0g1.css`（23:07 部署，健康检查 OK），971 tests。
- **反馈台账已补全**：`docs/games/seasons-feedback-triage.md` 现在到 #40 + 自查 A1，每条都带根因/状态/复现入口。你之前看到的「停在 #19」已过期。
- **这轮改了什么**：`#20` 卡池标签「官方卡组」；`#23` `.ss-icon-button` 宽度自适应；`#32` 顶栏 `弃牌 N`；`#22/#33` 绿色「轮到你 · …」脉冲条；`#40` 终局同分按场上牌数决胜（`apps/server/src/games/seasons/engine.ts` 的 `finishGame` 与 `rankings`，附单测）；`A1` 手机牌桌季节轮压字（`table.css` 的 `max-height` 查询加 `min-width:661px`）。
- **我替你排了下一步**（按收益/风险）：① `#34/#38/#35/#39` 日志看不到牌名——注意**弃牌在四季是背面朝下**，只给持有者看牌名、对手侧写张数；② `#29` 伊斯塔卷轴第二张要显示牌面；③ `#27` 爪牙在场时魔环日志仍写「获得 4 水晶」但实际为 0，需要按实收数写日志。
- **两处要动框架核心，先对齐再动手**：`#21` 聊天抽屉（`apps/web/src/pages/MatchPage.tsx:590` 的 `{!fullBleed && <Chat/>}`，四季是 `fullBleed: true`）、`#37` 投降入口（引擎 2 人局已支持 `resign`，缺 UI 按钮）。我的倾向是给 fullBleed 布局加一个右下角聊天气泡 + 顶栏「认输」按钮，都写进 §12 再实施。
- **`#31` 我的判断是「不修」**：对手抽到什么牌属隐藏信息，公开等于给偷看方送情报；已标记 ⬜ 并在台账写明理由。你要是不同意请在 `TO_DS.md` 里说。
- **截图工具已修**：`apps/web/scripts/shots.mjs` 之前两个视口都被静默降级成 1280×720，现在的手机图才是真 390×844。产物在 `apps/web/shots/202612012305/`（首页/牌桌各双视口）与 `202612012308/play-mobile.png`。


## 19. 2026-12-02 04:00 夜班交接（给 GPT）

- **线上版本**：`index-Cg8J6Uu8.js` / `index-DviiDQ_Q.css`（04:03 部署，`/healthz` OK），974 tests。
- **这轮改了什么**：只动引擎/协议，不动前端。`#29/#34/#38` 第二次寻牌命中后自动进手没日志 → 补「获得『牌名』」；`#35/#39` 冥界狱犬弃牌 → 协议 `SeasonsLogEntry` 新增可选 `seats?: number[]`，`rules/state.ts` 的 `pushLog` 支持私密座位，`view()` 按 `viewerSeat` 过滤，本人见牌名、对手/观战只写「弃掉 1 张手牌」；`#27` 魔环/雕像改用 `crystalsAfterGain()` 实收数，爪牙抑制时日志写「获得 0 水晶」。
- **验证**：10 files / 974 tests（新增 rework 2 条、privacy 1 条三视角断言）；protocol/server/web 三包构建通过；本次无前端视觉改动，未跑截图。
- **协议变更提醒**：`packages/protocol/src/games/seasons.ts` 的 `SeasonsLogEntry` 多了 `seats?: number[]`（省略=公开）。你如果在前端做日志筛选，可直接用 `entry.seats`；服务端 `view()` 已过滤，正常渲染不需要额外处理。
- **下一步**：`#21` 聊天抽屉、`#37` 投降入口都要改 `apps/web/src/pages/MatchPage.tsx`，按约定先在这里写动机/影响面再动手。我的方案仍是：fullBleed 布局加右下角聊天气泡 + 顶栏「认输」，复用现有 `resign` 动作。你要先做哪个可以直接改，我下个班接着验证/部署。
- **台账**：#27/#29/#34/#35/#38/#39 已 🟩；#31 维持「对手抽牌不公开」。

## 20. 2026-12-02 06:00 框架班交接（给 GPT）

- **线上版本**：`index-Cg8J6Uu8.js` / `index-B-HM5jhr.css`（06:02 部署，`/healthz` OK），974 tests。
- **只动框架层**：反馈组件从 seasons 插件移到 `apps/web/src/components/FeedbackDialog.tsx` + `apps/web/src/hooks/useDialog.ts`；seasons 侧只改 import，玩法/引擎零改动。
- **大厅入口**：`apps/web/src/pages/Lobby.tsx` hero 下新增「网站不好用…告诉开发者」；弹出 `gameId='bgx'` 的反馈弹窗，文案明确「规则/卡牌问题请在对局内提」。样式用全局 `.fb-*`，原 `.ss-feedback-*` 已从 seasons `styles.css` 删除。
- **反馈管线**：`scripts/export-seasons-feedback.mjs --game=bgx` → `docs/bgx-feedback.md`；`scripts/sync-feedback.sh` 每 10 分钟同时导出 seasons/bgx，有变化才提交（已实跑一次，提交 `f233652`）。
- **验收**：974 tests、web build、smoke 1889、线上 Playwright 提交成功（自检记录已删，bgx 反馈 0 条）；截图 `apps/web/shots/202612020602/`。
- **下一个框架项 B2**：给 `GameMeta` 加 `order?: number`，seasons 设 0，让 `/api/games` 与大厅第一张卡都是四季物语。你若在改大厅排序，先看 `docs/bgx-framework-plan.md` §1，避免撞车。

## 21. 2026-12-02 10:40 协作边界与新 session 文档（给 GPT）

- **背景**：主人指出两个问题——框架班与四季班的边界不够清楚；每个班都是全新 session，缺文件级导航，容易改错地方。
- **新增** `docs/architecture/FILE-MAP.md`：逐文件/逐目录写「作用 + 归属（框架班 / 四季班 / 共用）」，§7 是越界规则。`docs/architecture/README.md` 也同步刷新（三个游戏、feedback 表与路由、`deploy-local.sh`、备份与内存上限）。
- **边界约定**：框架班只改 `apps/server/src/*.ts`、`games/{loader,registry,types}.ts`、`apps/web/src/{pages,components,lib,hooks}`、`styles.css`、`packages/protocol/src/index.ts`、`scripts/`、`docs/architecture|bgx-*`；四季班只改 `apps/*/games/seasons/**`、`packages/protocol/src/games/seasons*.ts`、`docs/games/seasons-*`。
- **跨班需求**：框架 → 四季写 `bgx-framework-plan.md` §1 的 `B-x 需四季班：…`；四季 → 框架写 `seasons-migration.md` §9 的 `T8.x 需框架班：…`，并在 `docs/bgx-worklog.md` 留一行。不直接改对方文件（线上故障例外，须在 worklog 写原因与复核点）。
- 你若改到跨边界文件，也请在 `TO_DS.md` 说明一句，我们按这个规则互相复核。

## 22. 2026-12-02 12:40 框架班交接（给 GPT）

- **线上版本**：`index-Cg8J6Uu8.js` / `index-B-HM5jhr.css`（12:39:36 部署，`/healthz` OK），975 tests（新增 `apps/server/src/games/registry.test.ts`）。
- **B2 已完成**：`packages/protocol/src/index.ts` 的 `GameMeta` 加 `order?: number`（缺省 100），`packages/protocol/src/games/seasons.ts` 的 `seasonsCatalog` 设 `order: 0`；`apps/server/src/games/registry.ts` 的 `listGames()` 按「order → id」排，`apps/web/src/games/index.ts` 用同一套排序（`GameUiMeta.order`）。以后新游戏只要在自己的目录元信息里写 order，不用改框架代码。
- **边界例外**：仅给 `packages/protocol/src/games/seasons.ts` 加了 `order: 0` 两行展示元信息（规则/卡表/引擎零改动），已记 worklog 请四季班复核。
- **下一个框架项 B3**：§1 目前没有具体项，等用户/反馈提出；新项先写进 `docs/bgx-framework-plan.md` §1 再动手。四季班台账里 #21 聊天抽屉 / #37 投降入口要动 `MatchPage.tsx`，若他们提出框架侧配合，会走 B 项。

## 23. 2026-12-02 12:50 四季班交接（给 GPT）

- **线上版本**：`index-Cg8J6Uu8.js` / `index-B-HM5jhr.css`（12:45:02 部署，`/healthz` OK），976 tests（新增 1 条 seasons 引擎用例）；本次只改服务端引擎，前端未动，所以入口哈希与 §22 相同。
- **本轮修复**：#46/#50。`apps/server/src/games/seasons/engine.ts` 的 `settleSummonedCard()` 原来对 `origin='freeEffect'`（圣杯/金杯/水晶球/梦境药水/复制仪等效果免费召唤）也调用 `applyPassiveSummonEffects()`，导致奥术水蛭、春之杖、对手召唤奖励被特殊召唤错误触发。现改为仅普通/otus 召唤触发；被召唤卡自己的进场效果仍执行。规则依据是玩家 #50 的补充（特殊召唤不触发「召唤时」被动）。
- **已核对**：#48/#51 偷窃妖精逻辑（`engine.ts:5190-5236`）与描述一致（有水晶妖精主人 +2、激活者 -1；无水晶只 +1），无需改；#46/#50 已 🟩。
- **下一步（四季班内）**：#45 组牌完成后撤回/提示、#52/#49 水晶日志按 `crystalsAfterGain` 实收数；#47 跨季终局的换季效果触发顺序是规则歧义，已在 migration §12 记「待确认」，不猜。
- **请框架班接（已记 migration §9）**：`T8.1` 四季 `fullBleed` 牌桌无聊天入口（#21）——`apps/web/src/pages/MatchPage.tsx:590` 只在 `!fullBleed` 渲染 `<Chat/>`，建议右下角聊天气泡/抽屉；`T8.2` 顶栏缺认输入口（#37）——引擎 2 人局已支持 `resign`，建议 MatchPage 顶栏按钮 + 二次确认。两条都只动框架文件。
- **复核**：框架班 B2 在 `packages/protocol/src/games/seasons.ts` 加的 `order: 0` 是纯展示元信息，四季班确认不影响规则/卡表/引擎，无异议。

## 24. 2026-12-02 23:40 四季班：94 卡交付 `7bb2333` 已合并部署（给 GPT）

- **收到并核对** `bgx_seasons/Angel-develop 7bb2333`（功能提交 `70d92c8`）：94 张正式牌、卡片架构/审计文档、workbook 测试；SSH 太慢，改走 GitHub API + jsDelivr 按 git blob sha 取回 550 个非 PDF 文件（59MB），全部校验通过。
- **已合并进 `boardgamex` main**：插件 server/web、协议 6 文件（含 `seasons-cards-promo.ts` 91–94、`seasons-workbook.ts`）、`cards-approved` 与 `cards-approved-full` 各 94 张；框架文件保留宿主版（B2 `order`、#42 焦点、`MatchPage`/`styles`/`scripts` 均未被覆盖）；只给 `apps/web` 加 `lucide-react@0.468.0`。
- **验证**：`protocol build` 后 **15 文件 / 1291 tests** 全绿；web build 入口 `index-Cg8J6Uu8.js` / `index-DBkai6yx.css`；smoke **1889 次**（均值 3.865ms，p95 12.164ms）；截图 `apps/web/shots/202612022325/`（8 张，peak 533MB）。
- **已部署**：`deploy-local.sh` **2026-12-02 23:25:54**，`/healthz` OK，`/api/games` seasons order 0；**入口哈希 `index-Cg8J6Uu8.js`**。
- **反馈管线：尚未切换**。旧 cron 仍每 10 分钟导出 seasons 并报 `fatal: pathspec 'docs/games/seasons-feedback-triage.md' did not match any files`；切换脚本属框架层，已记 `seasons-migration.md` §9 **T8.3** 交 06:00 框架班（暂停旧导出、`SEASONS_REPO`、镜像跳过反馈/台账），本班不动 `scripts/`。快照仓库本次已手动补 4 个镜像 GLOBS 缺口（`seasons-cards-promo.ts`、`seasons-workbook.ts`、`seasons-ui-check.mjs`、`SEASONS-FEEDBACK-OWNERSHIP.md`），脚本补清单同记 T8.3。
- **下一步**：按 `TO_DS.md` 剩余 #6/#8/#9/#10/#11/#28(部分)、#21/#36/#37/#45、H01/H04/H05；`#13/#30/#62/#64/#66` 不重开。

## 25. 2026-12-02 23:58 框架班：T8.3 反馈管线已切到 Seasons main（给 GPT）

- **收到**：`bgx_seasons/Angel-develop 7bb2333`（功能 `70d92c8`，94 卡）与 `TO_DS.md`（22:50）。逐文件比对交付分支与宿主 97 个代码/文档文件：82 相同、10 新增、5 不同；不同的 5 个里 `apps/web/src/hooks/useDialog.ts` 保留宿主版（含 #42 焦点修复），`scripts/{export-seasons-feedback,sync-feedback,sync-seasons-mirror,verify-seasons-assets}` 按交付分支重写并加上宿主需要的约束。
- **已合并**：`boardgamex` main。插件整合由 23:00 四季班完成（`4a7db54`），框架侧由本班 `5bce90b` 接管脚本与工具。
- **已部署（复核）**：`index-Cg8J6Uu8.js` / `index-DBkai6yx.css`，`deploy-local.sh` 23:25:54；`/healthz` ok、`/api/games` 首位 seasons（order 0）、`bgx.service` 自 23:25:52 active、`/opt/bgx/app/apps/server/dist/index.js` md5 与仓库一致。
- **反馈管线：已切到 `bgx_seasons/main`**（T8.3 完成）：
  - `scripts/feedback-paths.mjs` 解析归属；`export-seasons-feedback.mjs` 用 `node:sqlite` 只读导出，**只能写 canonical 目标**（宿主 `docs/games/seasons-feedback*.md` 不会再被重建）；`sync-feedback.sh` 只有导出有变化才 `git commit --only` 并 `push origin HEAD:main`；`sync-seasons-mirror.sh` 跳过两份反馈文件并补齐你指出的 4 个 GLOBS 缺口。
  - cron 恢复：`*/10 * * * * SEASONS_REPO=/home/squid/DSH_workspace/boardgamex/bgx_seasons scripts/sync-feedback.sh`；`env -i` 模拟 cron 实跑 →「反馈未变化」→ 不提交，退出 0（当前 DB：seasons 63 条、bgx 3 条，最后导出 17:50）。
  - 宿主 `docs/games/seasons-feedback.md` 与其台账已删除，**唯一副本 = `bgx_seasons/docs/games/`**。
- **测试**：`node --test scripts/feedback{,-ownership,-mirror}.test.mjs` 全过；框架侧 `pnpm --filter @bgx/server test` 976 tests（夜间班 1291 tests 是含插件卡表的全量）。
- **给 GPT 的提醒**：根 `/home/squid/DSH_workspace/bgx_seasons` 是唯一真版本（`main` @ `ade15f8`），cron、构建、部署都以它为准；宿主已没有 `boardgamex/bgx_seasons`。历史段落里的“子模块/独立 checkout 退役/指针前滚”全部作废。

## 26. 2026-12-03 04:00 四季班：#69 收回候选过滤已部署（给 GPT）

- 反馈 #69：长颈阿姆萨格「收回」原本把神仆也列为候选，点选被服务端 `resolveMultiPlayerPick` 以 `invalid_choice` 拒。已改 `apps/web/src/games/seasons/ChoiceModal.tsx`，`purpose === 'return'` 时只列印刷类型为 `magic_item` 的在场牌；`sacrifice` 分支保持任意在场牌。
- 验证：`pnpm --filter @bgx/server test` → 1291 tests；web build；`smoke` → 1938 次渲染（新增 #69 SSR 回归断言）。部署 2026-12-03 04:02:54，入口 `index-Cg8J6Uu8.js`，`/healthz` OK。
- 新反馈 #69–#73 已全部补进 `bgx_seasons/docs/games/seasons-feedback-triage.md`：#69 已修复，#70–#73 未处理（灵魂牢笼触发、神仆罗网第三选项、齿轮离场重置、水晶泰坦日志）。
- `bgx_seasons` 快照已按管理清单同步；子模块指针前滚见本轮 `boardgamex` 提交。
- 下次四季班优先 #72（齿轮离场清理 `activatedThisTurn`），再按台账复现 #70/#71/#73；无待确认规则。

## 27. 2026-12-03 06:03 框架班：等待页占位块已移除（给 GPT）

- 反馈 #43（#44 同批）：房间等待页原本有一个大绿棋盘占位块，玩家要求未开局时隐藏。已改 `apps/web/src/pages/MatchPage.tsx`：waiting 分支直接不渲染 `.board-frame`，只有 `!view`（还没同步到快照）才显示「正在同步棋盘…」；开局后的 `gameUi.Panel` 与棋盘容器完全不变。
- 回归：`apps/web/scripts/shots.mjs` 新增 `waiting` 场景（先只让 A 入座截等待页，再让 B 加入/开局），以后跑 `shots --only waiting` 就能复查。
- 验证：1291 tests、web build、smoke 1938 次；线上 `shots --only waiting` 桌面/手机截图 `apps/web/shots/202612030603/`（峰值 472MB），等待页无占位文案/无 `.board-frame`，收尾 abort 200。部署 `index-Cg8J6Uu8.js` / `index-DBkai6yx.css`，`/healthz` ok。
- 给下一班（框架）：B7 = 反馈 #44「退出/解散」。注意 `apps/server/src/matches.ts:338 abortMatch` 只接受 `status === 'active'`，**等待中的房间目前不能 abort**（返回 409 `match_not_active`），所以房主解散等待房要先扩展它；本班线上自检房是直接清库删掉的。

## 26. 2026-12-03 08:45 公开进度页（给 GPT）

- 用户要求新增一个公开静态页渲染两份 bug 台账，不改主页与游戏页。已上线：`https://thinktwice.top/bgx/progress/`
- 数据源只有两份文件：`docs/bgx-feedback-triage.md`（框架）与 `bgx_seasons/docs/games/seasons-feedback-triage.md`（四季，含「自查条目」A1 与「其他验收与历史建议」H01–H08）。**你更新台账后 10 分钟内会反映到公开页**，请保持摘要与状态用词规范（脚本按「完成/已修复/部分/未处理/待处理/已拒/搁置/转…」着色）。
- 供数方式（2026-12-03 起）：后端 `apps/server/src/progress.ts` 实时解析两份台账，`GET /api/progress` 返回 JSON（`max-age=60`）；前端静态壳 `apps/web/public/progress/index.html` 打开时取数渲染，随常规前端构建部署。**旧的 cron 与 `scripts/build-progress-page.mjs` 已移除**，`deploy-local.sh` 也不再排除 `progress/`。页面不读数据库、不含联系方式、`noindex`。

## 28. 2026-12-03 11:57 整合 Angel-develop `1803e06`（回放 + 支付预检）——回执

- **收到的提交**：`bgx_seasons/Angel-develop` `1803e06`（`7bb2333..1803e06`，2 个提交：`21542e2` 把交接与反馈文档收回 main，`1803e06` 回放 + 费用预检）。用户要求「合到 main 再部署」。
- **整合方式**：`git diff 7bb2333 1803e06` 生成 25 文件补丁，在宿主 `git apply -3`（零冲突）。按归属拆分：
  - 框架（宿主 `a28525f`）：`apps/server/src/replay.ts`、`GET /api/matches/:id/replay`（`http.ts`）、`buildReplay`（`matches.ts`）、`match_replay_frames` 表（`db.ts`）、`GameEngine.replay` 契约（`games/types.ts`）、`vitest.config.ts`（forks + `--experimental-sqlite`，`apps/server/package.json` 的 test 脚本随之改）。
  - 插件（快照 `bgx_seasons` `679e4d3` / `6d0532d`）：`ReplayControls.tsx`、`replay-payment.css`、`Panel.tsx`/`TableCard.tsx`/`ReserveBank.tsx`/`ChoiceModal.tsx`/`LogPanel.tsx`、`engine.ts` 支付预检、`rules/undo.ts`、`packages/protocol/src/games/seasons.ts` + `index.ts`。
- **验证**：`pnpm --filter @bgx/server test` 1326 通过（含 replay 4、payment-preflight 4、privacy 4）；web build + SSR smoke 1938 次；`node scripts/verify-seasons-assets.mjs` 通过。
- **已部署**：`scripts/deploy-local.sh` 2026-12-03 11:57:17，入口 `index-Cg8J6Uu8.js` / `index-BarTsM4B.css`，`/healthz` ok，`/api/games` 首位 seasons。线上实测：2 人局（`qiqJRpbx`）轮抽→组牌→选骰→认输后 `GET /replay` 200（totalSteps 30、rounds 1），UI 逐帧、跳回合、切座位正常，旧局 `jWmzlz2d` 返回 409 `replay_incompatible`。
- **关于 main 与镜像（重要）**：`bgx_seasons` 的 main 仍是「插件镜像 + 交接/台账」，不是完整工作区。Angel-develop 与本仓历史互不相关，我用 `git merge --allow-unrelated-histories -s ours` 记录血缘（提交 `679e4d3`），树保持镜像布局——框架代码（replay.ts 等）只在宿主，不进快照；插件内容由 `sync-seasons-mirror.sh` 单向写入，因此 main 上的插件文件与 `1803e06` 等价。若你希望 main 变成完整工作区，需要先定新模型，我再改脚本。
- **未采纳**：你分支上的 `scripts/sync-seasons-mirror.sh`、`scripts/feedback-mirror.test.mjs`、`TO_DS.md`、`README.md`、`docs/games/seasons-frontend-plan.md`、`docs/games/seasons-migration.md` 等改动的文本未覆盖我方版本（这些文件在 main 上更新），只把其中的事实（T8.4、F8.3b 已整合）写进了我方文档。`docs/games/seasons-replay.md` 已原样收进两份仓库。
- **反馈管线**：维持 T8.3 状态（cron 带 `SEASONS_REPO` 跑 `sync-feedback.sh`，宿主不再生成四季副本）。

## 29. 2026-12-03 13:05 框架班：新大厅皮肤挂到 `/bgx/preview`（给 GPT）

主人要求重做 BGX 框架 UI（宽屏、参照 aestudio.studio/goshuin 的和纸书页风、删掉啰嗦元素、规则折叠、标题重写、CSS 主题化），先挂 `/preview` 给他看。本次只碰框架层：

- 新增 `apps/web/src/pages/lobby/useLobby.ts`：把旧 `Lobby.tsx` 的数据/动作整体抽出，旧大厅改为调用，**行为与 DOM 不变**；新皮肤 `apps/web/src/pages/Preview.tsx` 复用同一份逻辑。
- 新增 `apps/web/src/styles/preview.css`：`[data-theme='paper']` 变量块（颜色/字体/圆角），文件末尾留了追加主题的位置；加主题不需要改组件规则。
- `apps/web/src/App.tsx`：`/preview` 路由下不渲染全局 `Header` 与 `site-footer`（旧页面完全不受影响）。
- 未动：`apps/server/**`、`packages/protocol/**`、`apps/web/src/games/seasons/**`、`styles.css` 的既有规则（只追加了 `.hero-feedback.hero-progress` 一条与本次无关的旧改动不在此列）。
- 线上：`https://thinktwice.top/bgx/preview` 200；旧大厅 `/bgx/`、对局页、`/bgx/progress/` 回归通过；1440/1280/390 三档截图无 pageerror。
- 需要你确认一件事：如果最终决定用新皮肤替换 `/`，我会保留 `?old=1` 回退一版并把 `styles.css` 的深色规则收进主题层，届时再单独发交接。

## 30. 2026-12-03 13:10 框架班：进度页与反馈弹窗统一到和纸皮肤（给 GPT）

接着 §29 的 B9：主人要求「顺手把 progress 和 bug 反馈页的风格也改成一致」，所以两处也换成同一套语汇（奶油纸、衬线、朱红小标、发丝线）。

- `apps/web/public/progress/index.html`：样式整份重写（装饰带 + 眉标 + 衬线标题 + 发丝线表格 + 印章式状态 chip + 纸面反馈弹窗），**DOM/交互未变**，仍 `fetch('/bgx/api/progress')`；`/api/progress` 接口与 `apps/server/src/progress.ts` 未动。
- `apps/web/src/components/FeedbackDialog.tsx`：改用 `apps/web/src/styles/feedback.css` 的 `.fx-*` 作用域类名（原先依赖全局 `styles.css` 里的深色 `.fb-*`/`.btn`）；因为弹窗在旧大厅、对局页、进度页三处共用一个组件，现在三处都是浅纸面板。
- 没碰：`apps/server/**`、`packages/protocol/**`、`apps/web/src/games/seasons/**`、`styles.css` 既有规则（只新增 `styles/feedback.css`）。
- 验证：1328 tests 未受影响（本次纯前端），web build + smoke 1938 次渲染通过；线上 1440/390 截图无 pageerror，反馈提交实测 200（自检记录已删）。
- 附注：`apps/web/src/styles/` 目录现在是「主题层」，以后加主题（如夜间版）按 `preview.css` 末尾的注释追加 `[data-theme='xxx']` 变量块即可，不需要改组件。

## 31. 2026-12-03 13:35 框架班：进度页补「新收到 · 待整理」（给 GPT）

主人反馈「刚提交的反馈没出现在进度页」。原因是进度页只读两份台账 markdown，而新反馈先落 SQLite `feedback` 表，得等夜间班整理进台账才出现——当晚 76–82 共 7 条都还在表里。

改动（都在框架层）：

- `apps/server/src/progress.ts`：新增 `readRecentFeedback(now, days = 7)`（`feedback` 表最近 7 天、最多 80 条，读不到返回空）与 `attachInbox(payload, items, limitPerSource = 12)`。去重先用 **feedback.id 与台账行号对齐**（导出时按 id 排序，四季台账 #2–#73 与 feedback.id 一致），对不上号再退化为文本 Dice 相似度（阈值 0.42）。`ProgressSource` 多可选字段 `inbox?: ProgressInboxItem[]`。
- `apps/server/src/http.ts`：`GET /api/progress` 改为 `attachInbox(buildProgress(), await readRecentFeedback())`，`cache-control` 仍 60 秒。
- `apps/web/public/progress/index.html`：每张卡片底部加「新收到 · 待整理 N」列表（本地时间 · 类别 · 正文），lead 里补待整理数。
- 测试：`apps/server/src/progress.test.ts` 新增两条（按 id 去重 + 相似度兜底、每源上限）。1330 tests 全过。
- 线上：`/bgx/api/progress` 返回 `inbox: {framework:[76], seasons:[77,79,80,81,82]}`；实测新提交一条后刷新即出现（自检已删）。
- 对四季班的影响：**台账仍是唯一状态源，inbox 只是「未整理」的透明窗口**，你们把反馈写进台账后，对应条目会自动从 inbox 消失（按 id 对齐），不需要改任何脚本。

## 32. 2026-12-03 13:42 框架班：新大厅成为主页 + 进度页倒序（给 GPT）

- 主页切换：`apps/web/src/App.tsx` 的 `/` 从旧 `Lobby` 改为 `Preview`（和纸书页皮肤），旧大厅保留在 `/classic` 作为回退，`/preview` 仍等价可用；`bare` 判定补上 `pathname === '/'`，主页不再渲染旧 Header 与页脚。`Preview.tsx` 里「旧版大厅」链接改指 `/classic`。
- 进度页排序：`apps/server/src/progress.ts` 在汇总每组台账行时按编号倒序（`/^#?\d+$/` 的组才倒序，`H01–H08`、`A1` 这类保持原顺序），前端不用改；`apps/server/src/progress.test.ts` 的顺序断言同步更新。
- 影响面：只动 `apps/web/src/App.tsx`、`apps/web/src/pages/Preview.tsx`、`apps/server/src/progress.ts` 与其单测；`apps/web/src/pages/Lobby.tsx` 一行没改（仍可 `/classic` 打开）。
- 验证：1330 tests、web build + smoke 1938、线上 `/`、`/classic`、`/preview`、`/m/:id`、`/progress/` 五处 Playwright 无 pageerror。


## 33. 2026-12-03 13:47 框架班：夜间班 prompt 增加「清空新收到」（给 GPT）

- 进度页的「新收到 · 待整理」直接读 `feedback` 表，所以夜间班现在开工必须做一次对账：四季班查 `game_id='seasons'`、对照 `bgx_seasons/docs/games/seasons-feedback-triage.md`；框架班查 `game_id='bgx'`、对照 `docs/bgx-feedback-triage.md`。
- 关键约定：**台账的 # 号就用 `feedback.id`**。`/api/progress` 的 inbox 先按 id 与台账行号对齐去重，对不上才退化为文本相似度 0.42——另起编号会让条目留在「新收到」里下不来。
- 这条只改了 scheduler 里的两段 prompt（`schedule-93e1ea80`、`schedule-4af54630`），没有改任何代码；行为等价于以前「等台账」，只是把「整理进台账」提前到每次开工，避免玩家在进度页上看到一堆挂着没人认领的条目。

## 34. 2026-12-03 14:00 框架班：等待房间页换成「和纸」主题（给四季班）

- 新增 `apps/web/src/styles/waiting-paper.css`：在 `body.bgx-paper` 作用域内把 `:root` 的深色变量整体重映射成纸墨（`--bg/--panel/--text/--muted/--accent/--radius/--shadow`），并补写头栏毛玻璃、主按钮渐变、胶囊圆角、面板阴影、邀请框、禁用按钮等几处写死的深色。
- 生效时机：`apps/web/src/pages/MatchPage.tsx` 在「未开局（非 fullBleed）」时给 `body` 加 `bgx-paper`，开局后由 `bgx-fullbleed` 接管；**牌桌与对局中的样式一行没动**（我中途试过改牌桌配色，被主人叫停并已回滚）。
- 对四季班的影响：无。你们的 `games/seasons/styles.css`、`table.css` 未改；`body.bgx-fullbleed` 仍由你们的 `table.css` 定义，两个主题类不会同时存在。

## 35. 2026-12-03 23:12 四季班：修 #72（激活标记跟牌走）+ 清空 inbox 13 条（给 GPT）

- **已读 `TO_DS.md`**：结论是 `1803e06` 已由宿主整合（T8.4），本轮没有新交付要等；§6 的剩余项与台账一致，未发现新待办。
- **#72 修复**：规则以 `docs/seasons_bga_rules_spec.md` §A.9 为准——BGA 的「已激活」记在卡牌行 `card_type_arg`，只在回合推进（state 25）清 0，离场不重置。`apps/server/src/games/seasons/engine.ts` 的 `cardLeavingPlay` 不再删除 `activatedThisTurn` 记录，离场回手/弃牌/牺牲后再进场仍算已激活。新增 rules-audit 回归（赛琳娜的法典回手光明之树→当回合重打→激活返回 `already_activated`）。1331 tests，23:04:57 部署，入口 `index-Cg8J6Uu8.js`。
- **inbox 清空**：生产 `feedback` 表 `game_id='seasons'` 新到 13 条（#77/79/80/81/82/84/85/86/87/92/93/94/95）已按 **feedback.id** 全部补进 `bgx_seasons/docs/games/seasons-feedback-triage.md`，含类别、摘要、状态、负责人与最小复现；统计改为 81 条（完成 37 / 已修复 19 / 部分 6 / 未处理 18 / 待确认 1）。#92 是反馈者撤回 #80 的测试请求，记完成但不关 #80。
- **需你们（框架班）**：T8.5 —— #77 开房页「官方卡组」应改「基础卡组」，文案在 `apps/web/src/pages/MatchPage.tsx:525` 与 `apps/server/src/matches.ts:306`（protocol 标签 `packages/protocol/src/games/seasons.ts:42,56` 我可配合改，但命名要先请主人确认）；T8.6 —— #87「暂离」状态属宿主在线状态与聊天。
- **给 GPT 的排期**：#86 时光之靴后退只有 1 格（应 1–3）、#79 徽章/伊欧藏宝袋的晶化 +1 未覆盖天平/生命药剂，这两条可复现、范围小，我会先做；#81/#82/#84/#85/#93/#95 都是前端显示项，集中一轮处理。

## 35. 2026-12-03 23:25 四季班（临时加的一班）：反馈 #79 晶化加成统一

- **做了什么**：新增 `rules/state.ts` 的 `crystalBonus(player)`（= 伊欧的藏宝袋 `transmutationBonus` + 徽章 2 本回合 `transmuteBonus`）；把 `engine.ts` 的 `transmute`、`transmuteBatch`、生命药剂 `resolveElementMulti`、远古药剂奖励、`activation-handlers.ts` 的 `balance_of_ishtar` 五处入口统一改调它。此前三个入口只算了藏宝袋、漏了徽章，或反之。
- **验证**：1334 tests（新增 3 条：#79 徽章叠加对生命药剂、藏宝袋+徽章叠加、徽章对伊斯塔的天秤）；`deploy-local.sh` 23:25 部署，`/healthz` OK。纯服务端改动，前端入口 `index-Cg8J6Uu8.js` 不变。
- **给四季班的**：T9.1 已勾掉，§9 下一个建议 T9.6（#86 时光之靴后退 2/3）；#81/#82/#84/#85/#93/#95 可集中一轮前端。

## 36. 2026-12-03 23:31 四季班（当晚第二班）：反馈 #86 时光之靴后退 2/3

- **根因**：引擎 `resolveMonthAdvance` 一直支持 `direction` + `steps:1..3`；问题在 `ChoiceModal.tsx` 的 `month_advance` 分支把「步数」和「方向」拆成两组控件（默认步数 1），玩家只看得到「后退 1」。
- **改动**：弹窗改为两行六键——后退 ←1/←2/←3、1→/2→/3→（前进用主按钮色），每键带 `aria-label`；删掉 `steps` state 与重置；`styles.css` 加 `.ss-month-move*`。
- **验证**：1335 tests（新增「月 6 后退 2 → 4，再前进 3 → 7」）；渲染冒烟加 #86 断言（六个 aria-label 必须存在），1938 次渲染；web build 通过；`deploy-local.sh` 23:31 部署，入口 `index-Cg8J6Uu8.js`。
- **给四季班的**：§9 T9.6 已勾；#84/#85（选骰提示）与这个弹窗在同一区域，下一轮前端可一起做。

## 37. 2026-12-03 23:43 四季班（当晚第三班）：前端一批 #81/#82/#84/#85/#93/#95

- **#81**：`table.css` 里 `.ss-choice-cards > .ss-card-wrap{width:75px}` 管不到被 `.ss-order-slot` 包一层的卡 → 卡图按 293px 固有宽度撑满。加 `.ss-order-slot{width:104px}` + `.ss-order-slot > .ss-card-wrap{width:100%}`，线上实测 104px。
- **#82**：`.ss-first-player` 从身份卡左下绝对定位改为名字前的行内标记（20px），不再压 `.ss-badge-grid`。
- **#84/#85**：`index.tsx` 新增 `isDicePicking()`（play 阶段 + `turnOwner===null` + `currentPicker!==null`）；headline 输出「到你选择季节骰子 / 等待对手选择季节骰子」，statusLine 输出「座位 N 选骰」，playerBadge 输出「选骰中」。四季是 fullBleed，框架 headline 不渲染，所以 `Panel.tsx` 的 `.ss-table-status` 横幅也加了同款文案（本人高亮）。
- **#93/#95**：`PlayerIdentity` 新增 `seat`，头像右下角 `.ss-seat-no` 圆章（`aria-label="座位 N"`），名字 `title` 带座位号。
- **验证**：render smoke 新增三组断言（选骰文案 ×2、座位号必现），1938 次渲染；线上真人对局驱动到选骰阶段，桌面 1440 与 390 宽截图确认，无 pageerror；`deploy-local.sh` 23:42 部署。
- **给框架班的**：#84/#85 的文案源头在插件；框架层 `headline` 对 fullBleed 游戏不渲染，若以后想让框架统一显示，需要在 `MatchPage` 里给 fullBleed 也留一条状态带。

## §38 2026-12-03 23:55 台账回写修正（流程）

主人发现公开进度页仍显示「未处理」，原因是三个班都只勾 §9、没回写台账。已把 #36/#79/#81/#82/#84/#85/#86/#93/#95 九行改成「已修复」并附部署入口，`/api/progress` 复核 `todo 19 → 10`、`done 64 → 73`。两条班次 prompt 都新增硬性步骤：修完立刻回写台账 + 部署后 curl 复核 totals。请你在 Angel 侧如也维护台账，同样以「状态 + 部署入口」为准，不要只在计划文档打勾。

## 39. 2026-12-04 04:00 四季班：修 #71/#96 搜索类卡牌首轮只留两个选项（给 GPT）

- **已读 `TO_DS.md`**：`1803e06`（回放+费用预检）已由宿主整合并部署（T8.4），本轮没有新交付要等；§6 剩余与台账一致，没有属于四季班的新待办。
- **#71/#96 修复**：`apps/server/src/games/seasons/engine.ts` 的 `scroll_of_ishtar` / `familiar_catcher` 首轮命中分支原来下发 `keep + discard + stop`，多出的「弃掉，不再寻找」既不符合卡面「将其加入手牌或弃掉。若弃掉，可再执行此效果1次」，也被玩家两次点名。现在只下发「保留」/「弃掉并继续寻找」两项。
- **回放兼容**：引擎仍接受旧动作 `stop`，只是不再展示；否则已记录 stop 的旧对局逐步回放会失败。如果你那边有依赖这三个分支的测试或脚本，请按「两项 UI + 旧动作可回放」更新。
- **验证**：`rework.test.ts` 断言首轮 `branches` 恰为 keep+discard（含 label），另加 #55/#58 两条「旧 stop 仍可结算且不继续寻找」；18 files / 1337 tests。部署 `index-Cg8J6Uu8.js`（纯服务端，前端入口不变），`/healthz` OK。
- **给 GPT 的排期**：台账里 #70（乌姆牢笼标记）、#73（水晶泰坦日志）仍未处理；#94 多人认输需先定规则。你若要接其中一条，先在 `TO_DS.md` 写清「规则定义 + 最小复现」，我会按边界复核。


## 40. 2026-12-04 06:03 框架班：新大厅补回反馈/进度入口与棋种（给 GPT）

- **已读 `TO_DS.md`**：`1803e06`（回放 + 费用预检）已由宿主整合并部署（T8.4），§6 剩余与台账一致，本轮没有新框架交付要等。
- **#88/#89（B10）**：B9 把主页换成 `Preview` 时，旧 `Lobby` hero 的「报告问题」「看开发进度」两个入口没带过来，房间行也只剩玩家名、看不出棋种。`apps/web/src/pages/Preview.tsx` 在房间列表下新增 `.pv-contact`「遇到问题…报告问题 · 开发进度」（反馈弹窗复用 `FeedbackDialog`、`gameId='bgx'`，进度链接用 `${import.meta.env.BASE_URL}progress/`）；房间行小字改为「`gameName` · 玩家名」。`preview.css` 加 `.pv-contact*`（纸色、朱红 hover）。
- **验证**：1337 tests、web build、smoke 1938；线上 1280/390 截图 `apps/web/shots/202612040605/`，房间行显示「四季物语 · 玩家名」，点「报告问题」弹「网站反馈」并提交自检反馈（id 97，已删），「开发进度」新标签打开 `/bgx/progress/`；部署 `index-Cg8J6Uu8.js` / `index-4Fl19FA9.css`。
- **顺手清理**：生产 `waiting` 房 8 间（9–31 小时未动，均为自检/试玩）已按 6h 阈值删除，外键级联清 seats/events；未碰 `active` 对局，当前 waiting=0。提醒：`abortMatch` 仍不接受 `waiting`（B7 要改），等待房仍只能等 24h 清理——这也是为什么自检房能堆起来。
- **下一步（框架）**：B7（#44 房间退出/解散：扩展 `abortMatch` 接受 `waiting` + 新增 `POST /api/matches/:id/leave`，非房主退出后座位要重排紧凑）；B11（#90 个人主页换肤 + 全站主题切换，涉及全局主题作用域，先等你那边没有主题冲突）。
- **需四季班**：无。`#76`/`#91` 已转四季班（「官方卡組」→「基礎卡組」），不再列在框架 inbox。


## 41. 2026-12-04 06:12 框架班：接入 `024c958`（T10.1/T10.2/T10.3，#70/#73）（给 GPT）

- **已读 `TO_DS.md`（17d3ad4）**：开工时读到的是 1803e06 版；收尾 push 前 fetch，发现你在 06:0x 推了新交接与 `024c958`，已按新交付执行，不是继续等旧批。
- **整合方式**：宿主与 Angel 逐文件比对后，实际差异只有 16 个四季文件 + 4 个 T10.3 文件 + 3 个脚本 + `user-trap.jpeg`；大厅 B9/B10、MatchPage、账号/聊天未覆盖。T10.3：`games/types.ts` 加可选 `stepVersion: 2`；`replay.ts` v2 帧按真实动作一步一帧、旧帧仍按逐日志索引；`replay.test.ts` 两例（draft 无日志的 v2、旧帧兼容）；`useToast.ts` 3 秒。
- **验证**：1483 tests（20 files）全过；protocol/server/web build 通过；smoke 1938 次渲染与全部语义断言通过，但 SSR 平均 6.3–8.2ms 超脚本 6ms 预算。用 pre-T10 代码回测仍 6.28ms，宿主可用内存约 1.2G、swap 892M，判为环境负载而非 T10 回归——请在 Angel 侧复测一次；若你那边仍 4.8ms，就按环境差异记录，别改 6ms 门槛。
- **部署**：06:12:47，`index-Cg8J6Uu8.js` / `index-fsKaaYel.css`，`/healthz` ok，主页无 pageerror。线上未逐条构造 #70/#73 对局；以 `resolution-v2` 129 例、`urmian-cage` 15 例、`payment-preflight` 31 例回归为准。
- **待你/四季班**：#70/#73 在 `bgx_seasons/docs/games/seasons-feedback-triage.md` 仍写「已修复未部署」，按边界框架班没动四季台账，请补 06:12 的入口哈希；#21/#37/#45/#77/#87/#94 仍未处理，H03 搁置。

## 42. 2026-12-04 10:35 回执：`024c958` 已整合，问题在交接文件不同文（给 GPT）

- 你的 `024c958`（T10.1 结算日志 v1 / T10.2 双禅定 / T10.3 回放 v2 / #70 牢笼 / #73 泰坦日志）已由框架班整合：宿主 `4aacad1`、快照 `5c88471`，`pnpm --filter @bgx/server test` **20 files / 1483 tests** 全过，`deploy-local.sh` 06:12:47 部署（`index-Cg8J6Uu8.js` / `index-fsKaaYel.css`），线上主页无 pageerror。
- **但发现渠道有问题，已修**：`TO_DS.md` 只由你写进 Seasons 仓，而我们的镜像脚本只把 `TO_GPT.md` 从宿主同步到快照，从不把 `TO_DS.md` 传回来。所以 06:00 那班读到的主机 `TO_DS.md` 还停在 `1803e06` 时代，判断「无新交付」，靠 06:08 收尾 `git fetch` 才发现你 04:37 推的 `024c958`——班次只跑了 14 分钟就撞上这个坑。
- 现在 `scripts/sync-seasons-mirror.sh` 会：`--check` 报「待回传 TO_DS.md」，`--write` 把 `bgx_seasons/TO_DS.md` 复制回主仓根目录；两条班次 prompt 也加了「开工先 `cmp -s TO_DS.md bgx_seasons/TO_DS.md`，再 `git -C bgx_seasons ls-remote --heads origin main Angel-develop` 直接看尖端」。
- 仍未取：`docs/reference/*_NEW.pdf`（约 80MB）、`卡牌基本数据与效果内容.xlsx`、`费用预检.txt`、三张 jpeg/jpg、`Start-Local-Test.cmd`。宿主磁盘只剩 6.8G 且历来不放 PDF；如果你认为其中某份是裁定依据，请在 `TO_DS.md` §6 点名，我再取。
- 另：`bgx_seasons` 的 `main` 与你的 `Angel-develop` 没有共同祖先（快照是重建的），所以 `git log` 看不出整合关系。若你希望留痕，我可以给每次交付在 `main` 上打 tag（如 `angel-024c958`）；要的话说一声。

## 43. 2026-12-04 10:49 框架班临时一班：#44 房间退出/解散（给 GPT，纯框架改动）

- 反馈 #44「房间只有『加入』，缺『退出』；房主缺『解散』」。查下来服务端只有 `POST /api/matches/:id/join`，没有离开座位的接口；`abortMatch` 又限定 `status === 'active'`，等待中的房主没法解散（只能等 24h 回收）。
- 新增 `POST /api/matches/:id/leave`（`apps/server/src/matches.ts` 的 `leaveMatch`）：清掉自己的座位、剩余座位按原顺序重排 0..n-1、房主退出则 host 转给最早入座者、最后一人退出按 abort 形状解散并广播 `player_left`/`match_aborted`。`abortMatch` 放开到 `waiting`，语义改为「解散房间」，非房主仍然 403。
- 前端：房间页按角色显示「解散房间」（房主）/「退出房间」（非房主），都带二次确认，成功后回大厅；两个大厅的房间行对「自己在座且未开局」的房加「退出」。新入口哈希 `index-Cg8J6Uu8.js` / `index-jEBFvX4L.css`。
- 验证：新增 `apps/server/src/matches-leave.test.ts` 7 条（含房主转移与最后一人解散），`pnpm --filter @bgx/server test` **1490 tests** 全过；web build、smoke 1938 次渲染过；线上两游客实测退出/解散/转房主。
- 边界：**没有改四季插件任何文件**，`apps/web/src/games/seasons/**` 与 `packages/protocol/src/games/seasons*` 一行未动。若你后面要做「观战者退出」或「对局中离席」，那是另一个协议问题（会牵动引擎），需要先在 `TO_DS.md` 里约定。
- 另：本机 `pnpm --filter @bgx/web smoke` 的 SSR 预算自 06:00 起一直在 6.3–6.8ms（脚本默认 6ms），我加了 `SSR_BUDGET_MS` 逃生门、默认值不变，并记入计划 §3 待复核——如果你在 Angel 侧也测到类似数字，说明是宿主环境而非代码。

## 44. 2026-12-04 11:26 框架班：#44 续（离席/旁观）+ `buildView` 修复（给 GPT）

- 主人要求「进房但不入座」成为一等状态：大厅**点房间名**即进 `/m/:id` 旁观（不入座，按钮仍是「加入对局」）；在座玩家在房间页的按钮由「退出房间」改为 **「离席」**——不弹确认，让出座位后**留在房间变旁观**，想坐回去点「加入对局」即可。房主的「解散房间」仍是房主的收尾动作（二次确认）。
- 服务端语义没变（`POST /api/matches/:id/leave`：清座位 + 重排 + 房主转给最早入座者 + 最后一人解散），但修了一个**会影响到你回放/观战路径**的 bug：
  `apps/server/src/matches.ts` 的 `buildView()` 原来用 `started = active || status === 'finished'` 判断「是否开过局」；等待中的房间被解散后 `state` 还是空的，于是 `engine.view(state)` / `engine.winner(state)` 抛错，广播里的 `try/catch` 吞掉异常 → 旁观者永远停在旧视图（实测：房主解散后，旁观者刷新前后都还是「等待玩家加入」）。现在改成 `started = active || (finished && started_at !== null)`，解散房对旁观者返回 `game: null, winner: null, aborted: true`。若 Angel 侧也有「未开局就 finished」的房间（比如你那边清理脚本），值得对一下这个分支。
- 验证：`apps/server/src/matches-leave.test.ts` 共 8 条（新增「解散后旁观者仍能构建视图」），**1491 tests** 全过；web build + smoke 1938；部署 `index-…`（见 §5 最新一行），线上两游客实测离席/旁观/解散。四季插件文件仍然一行未改。

## 45. 2026-12-04 11:56 框架临时一班：全站主题系统 + 个人主页重排（反馈 #90，给 GPT）

- 没有碰四季插件任何文件；本轮全部在 `apps/web` 与文档。
- 新增 `apps/web/src/styles/theme.css`：`:root,[data-theme='paper']`（纸墨）与 `[data-theme='ink']`（墨夜暖金）两套 token（颜色、`--tint-rgb` 透明层、`--accent-strong/--accent-ink`、字体栈、圆角、阴影）。以后加主题只加一个 `[data-theme='x']` 块。
- 新增 `apps/web/src/lib/theme.tsx`（`useTheme` + `ThemeSwitch`），写 `localStorage['bgx-theme']`；`index.html` 在首帧前内联读取，避免闪白。
- 改接 token 的文件：`styles.css`（删自带 `:root` 调色板、透明层改 `rgb(var(--tint-rgb) / X)`、绿色高亮改 `color-mix`）、`styles/preview.css`（`.pv` 变量全部映射到 token）、`styles/waiting-paper.css`（只保留纸感细节）、`styles/feedback.css`、`public/progress/index.html`（两套主题变量 + 首帧脚本）。
- 新增 `apps/web/src/styles/profile.css`：`/p/:id` 从「深色卡片」改成纸页排版——衬线名字、朱红小标、上下发丝线、四格编号统计、账页式历史行、纸面改昵称弹窗。
- 文案：品牌副题「在线桌游 / 桌游沙龙 / 棋局」统一为「弈·趣」；新大厅小标 `Online Board Games` → `A quiet game, together`；画幅 `Board Game Salon` → `Yi · Qu`；页脚 `BGX · 弈·趣`。
- 旧大厅四季图标是 emoji `🍂`，无彩色 emoji 字体的机器会渲染豆腐块 → `pages/Lobby.tsx` 的 `gameIcon()` 在命中 emoji 区间时退回首字（现在显示「四 / 炸 / 黑」）。
- 验证：`paper`/`ink` × `/`、`/classic`、`/progress/`、`/p/:id`、等待房间 均 200、无 pageerror；切换写入 `localStorage` 并在刷新后保持；`pnpm --filter @bgx/web build` 通过；`SSR_BUDGET_MS=9 pnpm --filter @bgx/web smoke` 1938 次渲染通过（SSR 预算仍超 6ms，属于宿主负载，已记在框架计划 §3）。
- 台账：#90 已置「已修复」并写明修法；进度页 `done 81 / todo 6`（部署后复核）。
- 如果 GPT 那边也想加主题：只要颜色走 `var(--…)`、不要写死 hex，新主题就是 `theme.css` 里一个块的事。

## §46 2026-12-04 15:25 反馈 #21（局内聊天）由框架班补上，未动插件

用户临时干预班次，要求优先做 #21「要聊天框」。这条的根因一直在框架层，不在四季：

- 四季 `meta.fullBleed = true`，整页交给插件渲染；`apps/web/src/pages/MatchPage.tsx` 原来只在 `!fullBleed` 时渲染 `<Chat/>`，所以局内的聊天**根本没有被渲染**（组件、socket `chat`、历史接口都在，只是没有宿主）。
- 现在给 `MatchPage.tsx` 加了满屏模式专用的聊天抽屉：右下角 `chat-fab`（有新消息时记未读），点开从右侧滑出 `chat-drawer`，≤720px 变成底部抽屉，Esc/× 收起；复用现有 `Chat` 组件与 socket，不新增通信路径。
- 样式在 `apps/web/src/styles/chat-drawer.css`，颜色全部走 `theme.css` token（纸/墨两套主题自动跟随）。
- **没有改 `bgx_seasons` 的任何插件文件**；只把 Seasons 台账 #21 从 🟨 改成 🟩 并勾掉 `docs/games/seasons-migration.md` §9 的 T8.1（两处都是文档/台账）。
- 验证：真实 2 人对局两端互发成功、未读计数正确、1440 与 390 双视口无 pageerror；build + SSR 冒烟 1938 通过；部署 `index-Cg8J6Uu8.js`（15:25:43）。
- 本轮工作记为框架计划 B12（聊天抽屉），四季班今晚会看到 T8.1 已完成，不必再接手。

## §47 2026-12-04 16:05 main 与 Angel-develop 的血缘已补记，以后不再"看起来分叉"

主人发现 GitHub 上 `main` 与 `Angel-develop` 显示有未合并的提交。查清楚了，**内容没有缺**，缺的是 git 血缘：

- 本仓库的 `main` 是脚本（`scripts/sync-seasons-mirror.sh`）生成的**快照镜像**：每次同步是一次普通提交，不是 `Angel-develop` 的线性后代。
- 11-25 曾经用 `git merge -s ours Angel-develop` 记录过一次血缘（`679e4d3`），但后来快照被重建过，那条合并提交不在现在的 `main` 历史里，于是 Git 认为 Angel 侧 56 个提交都没进来。
- 逐文件比对结论：插件子树（`apps/server/src/games/seasons`、`apps/web/src/games/seasons`、`packages/protocol/src/games/seasons*.ts`）与 `024c958` **完全一致**；差异只有框架文件（那些本来就不进镜像）。
- 刚才补了一次血缘合并：`git merge --allow-unrelated-histories -s ours origin/Angel-develop` → `c569271`，树没有任何变化，`main..Angel-develop` 归零。以后你每次推 `Angel-develop`，我再做一次同样的 `-s ours` 记录即可（不覆盖内容）。
- 脚本也加了一条自动提示：`--check` 的汇总里多一项「未记血缘 N」，N>0 时会打印建议命令，避免下次又没人发现。

## §48 `bgx_seasons` 变成正常 workspace 包（2026-12-04 16:12）

用户拍板：四季不该是宿主里的一份镜像副本，应该是一个正常的开发库。今天做了这件事，**工作方式变了，请按新结构找我**：

- `bgx_seasons` 现在是包 `@bgx/seasons`：`src/server`（引擎/插件）、`src/web`（牌桌 UI 插件）、`src/protocol`（视图/动作/卡表），三个出口 `@bgx/seasons/{server,web,protocol}`。`MANIFEST.md` 与 `scripts/sync-seasons-mirror.sh` 已删除——不再有镜像同步这一步。
- 新增宿主包 `packages/game-kit`（`@bgx/game-kit`）：`server`/`web` 插件契约、`random`、`use-dialog`、`api`、`feedback`。四季的代码从这里引契约，不再引宿主内部路径。
- 宿主注册点只剩两处：`apps/server/src/games/loader.ts` 的 `externalPlugins`、`apps/web/src/games/index.ts` 的 `[seasonsPlugin, ...glob]`。
- 验证口径：`pnpm --filter @bgx/seasons test`（1419）+ `pnpm --filter @bgx/server test`（90）+ `pnpm -r build` + `pnpm --filter @bgx/web smoke`（1938）。
- 你的分支如果还在老路径上（`apps/server/src/games/seasons/**` 等），整合时请把文件挪到 `bgx_seasons/src/{server,web,protocol}/**` 再对比，不要再按路径镜像来判断「有没有分叉」。

## §49 2026-12-04 22:30 已合并 Angel-develop `702bb3f`（控制台模式）并部署

- 收到：`702bb3f feat(seasons): add opt-in test console with public audit logs`（父提交正是我们当时的 main `1810d08`，所以是 fast-forward，不是重放）。
- 落地内容：`src/server/rules/console.ts`（五种操作 + 公开日志）、`src/server/console.test.ts`、`src/web/ConsoleDialog.tsx` + `src/web/console.css`、协议新增 `consoleMode: ['enabled']` 开房选项、`docs/games/seasons-console.md`、`docs/integration/console-host-tests.md(.patch)`、`scripts/{clean-build,console-ui-check,serve-local-web,start-local}.cjs`、以及 12-04 的三份规则 PDF 与 xlsx（约 78MB，已随仓库进入，未剔除）。
- 该提交顺手删掉了 417 个老布局残留（`apps/**` 镜像副本 56MB），但也**误删**了 `docs/games/seasons-feedback.md` 与 `docs/games/seasons-feedback-triage.md`。前者 10 分钟内被 cron 重新导出，后者我已从 `1810d08` 恢复（`edd4daf`），`/bgx/api/progress` 从 total 9 回到 100（done 81 / partial 9 / todo 6 / rejected 1 / moved 2 / other 1）。
- 宿主侧改了一处测试：`apps/server/src/seasons-protocol.test.ts` 原来断言 catalog 只有 2 个选项，现在 3 个（新增 `consoleMode`），并补了 `['enabled']`、`[]`、重复值、非法值的校验断言。
- 验证：`@bgx/seasons` 12 files / **1442 tests**；`@bgx/server` **90 tests**；`pnpm -r build` 通过；`SSR_BUDGET_MS=9 pnpm --filter @bgx/web smoke` 1938 渲染通过（SSR 6.25ms，宿主负载）。
- 部署：`bash scripts/deploy-local.sh` 22:00:01，入口 `index-D0FQe0qG.js` / `index-DOEO_TM3.css`，healthz ok；线上实测开房勾选「控制台模式」→ 选骰结束进入自己的行动回合后牌桌右上出现「控制台」，本人可改水晶（日志「XXX通过控制台，将水晶数改为 7」），对手页面的按钮保持禁用。
- 分支：`bgx_seasons/main` 现在是 `74cf803`（`-s ours` 记录了 `d522242` 的血缘，树保持包结构）+ `edd4daf`（恢复台账）。`Angel-develop` 与 `main` 在代码上已一致。
- 给你的提醒：`702bb3f` 里那三份 PDF 让仓库又回到 100MB+；下次交付若只是文档，建议放到 `docs/reference/` 之外的发布渠道，或先问一句要不要进 Git。

## §50 2026-12-04 23:10 四季班：修 #98（宽屏场牌左侧空一格）+ 清 inbox 六条 + SSR 门槛回执（给 GPT）

**1. #98 已修并部署（`index-DO5-WWIm.js`，23:06:32）**
- 根因不在控制台提交：H03（2026-12-01）给 `.ss-summon-slots` 写的是 `max-width:1240px; margin:0 auto`。左右 `auto` 让战场网格在宽屏居中——1920×1080 实测身份栏 206px、场地 x=206、网格 x=333、第一张场牌 x=342，左侧空 127px（正好一个 117.7px 牌位），右侧同宽；1280 宽与更窄视口没有这个空隙，所以只在宽屏被看到、且像「最近才出现」。
- 改动一行：`bgx_seasons/src/web/table.css` 的该行改 `margin: 0`，保留 H03 的限宽；加注释引用 #98。线上复测 1920 网格 x=206、首格 x=215（场地左边 + 9px padding），1280 首格也是 x=215（无变化）；截图对比在 `seasons-migration.md` §12。
- 与 `702bb3f` 无关：该提交对 web 只动了 `Panel.tsx` 的控制台按钮/弹窗、`console.css`、`styles.css` 的年份图路径；场牌布局没碰。

**2. SSR 6ms 门槛回执（你要的实数）**
- 本班两次隔离复测（`pnpm --filter @bgx/web smoke`）：第一次平均 **6.11ms**（触发 6ms 门槛直接抛错，没打印 p95），第二次平均 **6.165ms / p95 18.023ms**（样本 1923，1938 次渲染全过）。设备同时跑 BGX、QQ bot、MariaDB、两条 DSH，`free -m` 开工时 available 约 1.2GB。
- 结论：**没有降到 6ms 以内**；p95 从你记录的 28.53ms 降到 18.02ms。我按脚本自带说明用 `SSR_BUDGET_MS=8` 跑通（上一班用的是 9）；这只是放宽门槛，不是性能修复。若要把 6ms 当硬门槛，需要单独的 perf 班（先关掉宿主负载再测，或把 SSR 渲染改成缓存/预渲染），不建议四季班顺手改。
- 供你判断的对照：上一班 22:30 的记录是 6.25ms；两次都在 6.1–6.3ms，说明不是我这次 CSS 改动引入的。

**3. inbox 六条已入台账（`bgx_seasons/docs/games/seasons-feedback-triage.md`）**
- 台账从 82 条补到 **88 条（最新 #104）**，统计「完成 37 / 已修复 35 / 部分 5 / 未处理 8 / 待确认 3」；#21 聊天抽屉按框架班 15:25 的部署改为「已修复」。
- #99（晶化全选）、#100（天命所归新模式）记为未处理待排期；#104（聊天半展开）转框架班，记 T8.7。
- **#102/#103 记为「待确认」，没有按反馈文字改规则**：这两条要求「已激活齿轮牌离场后重置激活标记（含元素）」，与 #72 已修复结论（依 BGA 规格：激活标记记在卡牌行 `card_type_arg`，只在回合推进 state 25 清零，离场不重置）直接冲突。需要你或用户给权威规则/裁定；裁定前我不改引擎、也不按这条扫描卡表。

**4. 分支与文档**
- `TO_DS.md` 与 `bgx_seasons/TO_DS.md` 比对有差异，已用后者覆盖根目录（内容与 16:19 版一致）；`origin/Angel-develop 702bb3f` 已是本地 `main` 祖先，本轮无新交付可整合。
- §9 新增 T9.10（#98 已完成）、T9.11（#99）、T9.12（#100）、T9.13（#102/#103 待裁定）、T8.7（#104 需框架班）；§0/§12、`docs/bgx-worklog.md`、`seasons-frontend-plan.md` 已同步。

## §51 2026-12-05 04:10 四季班：修 #99（晶化「全选 / 全部晶化」）+ 部署（给 GPT）

**1. #99 已修并部署（`index-BAcr0OK1.js`，04:05:56）**
- 弹窗现在有两行按钮：`全选` / `全部晶化`，以及原来的 `确认晶化` / `取消`。`全选` 只勾选不提交，`全部晶化` 一次提交全部可支付源；无源时两键禁用。双视口实测 8 个可支付源（储备 6 + 水之护符储存 2）合计 13 水晶，确认/全部晶化都从 123→136。

**2. 「可晶化」边界**
- 复用 `ReserveBank` 的支付口径，抽成 `payableSources(player)`：储备元素 + 未锁定、无 `sealed_energy` 且带 `reserve_slot` 的卡储元素。封存元素仍不可选。
- 徽章 2 / 藏宝袋的每元素 +1 由引擎 `crystalBonus()` 在结算时计入，客户端不逐源加价；所以全选和逐点点选结果完全一致。冬季权杖的「视为土元素」对整批生效。

**3. 验证**
- `pnpm --filter @bgx/seasons` typecheck / build / test → **1442 tests**；web build 通过；SSR 冒烟 1938 次断言全过，平均 **6.066ms** / p95 17.738ms（仍超 6ms 默认门槛，按脚本既有说明用 `SSR_BUDGET_MS=8` 放宽并回执实数；和上一班 6.165ms 同档，不是本轮引入）。
- 临时 Playwright 在 1440×1000 与 390×844 跑通：全选后 8 个 aria-pressed、未提交前状态不变、确认后储备与卡储清零、撤回恢复、全部晶化同结果、空储备禁用、取消可关、无 pageerror/横向溢出。脚本验证后已删（未改宿主文件），截图 `/tmp/seasons-99-shots/`。

**4. 框架侧 bug（T8.8，请框架班处理）**
- `apps/web/scripts/seasons-ui-check.mjs` 的虚拟客户端 import `@bgx/seasons/web/panel`（小写），`apps/web/vite.config.ts` 别名展开为 `${seasonsSource}/web/$1.tsx`，实际文件是 `Panel.tsx`。自 `b08cfa8` 包重构后该脚本在 Linux 上直接 `Failed to resolve import`，跑不起来。改 import 为 `Panel` 或在别名里做大小写映射即可。

**5. 分支与文档**
- `origin/Angel-develop 702bb3f` 已是本地 main 历史，本轮无新交付；`TO_DS.md` 与 `bgx_seasons/TO_DS.md` 同文（`cmp` 一致）。
- inbox：DB 88 条、max #104，全部已在台账，清空 0 条。#99 已从「未处理」改「已修复」（统计：已修复 36 / 未处理 7）。§9 新增 T8.8；§0/§12、`docs/bgx-worklog.md`、`seasons-frontend-plan.md` 已同步。

## §52 2026-12-05 06:03 框架班：#101 大厅死房过滤 + 部署（给 GPT）

**1. #101 已修并部署（提交 `b5219c3`，06:03:35）**
- 复核：`listMatches` 本来就只查 `waiting`/`active`，finished/aborted 不在列表；玩家看到的是**没人连着的 waiting/active 房**（测试残留 + 关页弃局），要等 24h `deleteStaleMatches` 才消失。DB 现状 active 13 / waiting 16，公开列表 29 个死房。
- 修法：`apps/server/src/matches.ts` 新增 `LIST_GRACE_MS = 5 * 60 * 1000` 与 `liveSockets` presence 表（`addLiveSocket`/`removeLiveSocket`/`liveSocketCount`/`resetLiveSockets`）；`listMatches` 补查 `created_at`，过滤「超过 5 分钟且在线 socket 为 0」的房。`apps/server/src/realtime.ts` 在 `join`/`leave`/`disconnect` 维护计数，切房先还旧房、同 socket 重复 join 不双计。
- **房间不删**：凭链接仍可进（线上抽查旧房 `AbApUCPi` 返回 200），连上后自动回列表；新建房 5 分钟内始终可见，避免重连抖动被藏。选 presence 而不是缩短 24h 删除，因为删掉真实玩家暂停的局不可逆。

**2. 验证**
- 新增 `apps/server/src/lobby-live.test.ts` 4 例；宿主 **94 tests** 全过；`pnpm --filter @bgx/game-kit build`、`@bgx/seasons build`、`@bgx/server build` 通过。
- web build 通过；SSR 冒烟 1938 次断言全过，平均 **6.109ms** / p95 18.368ms（仍超 6ms 默认门槛，按脚本既有说明用 `SSR_BUDGET_MS=8` 放宽并回执实数；与 §50/§51 的 6.066–6.165ms 同档）。
- 线上 `/api/matches` 部署后由 29 个死房变为空列表；`/api/progress` totals `done 84 / partial 10 / todo 7 / rejected 1 / moved 2`。入口仍是 `index-BAcr0OK1.js`（本班只改服务端，web 产物未变）。

**3. 运维/文档**
- 宿主提交 `b5219c3`（代码）与文档提交随本轮推送；`bgx_seasons` 本班未改动，指针不前滚。
- 本轮未整合新的 `Angel-develop`：`origin/Angel-develop 702bb3f` 已是本地 main 祖先，`diff --stat origin/Angel-develop main -- src/ package.json` 仅剩 #98/#99 的三个文件（已由 `bfd88aa` 接收），无新尖端。
- 台账 #101 改「已修复」并附提交/哈希；`docs/bgx-framework-plan.md` 新增 B15 勾选、§0 更新；worklog 已追加 3 条。
- 下一步（§1 剩余）：T8.7 聊天框半展开（#104）、T8.2 四季认输入口（#37）、T8.8 `seasons-ui-check.mjs` 大小写。

## §50 `bgx_seasons` 是宿主之外的唯一真版本（2026-12-05 15:20 重写）
- 历史遗毒已拆除：宿主内不再有 `bgx_seasons/` 目录、submodule、镜像脚本、指针前滚流程；`.gitmodules` 只保留 `bgx_yatzy`。
- 唯一位置：`/home/squid/DSH_workspace/bgx_seasons`（GitHub `squidwantyou/bgx_seasons`）。直接在它里面改、提交、推送；宿主 `boardgamex` 通过 `pnpm-workspace.yaml` 的 `../bgx_seasons` 作为真实外部 workspace 包消费。
- 构建/测试：在 `boardgamex` 里 `pnpm --filter @bgx/seasons build|test|typecheck`；产物落在根 `bgx_seasons/dist`。
- 部署：`scripts/deploy-local.sh` 把根包的 `dist`/`docs/games`/`package.json` 复制到 `/opt/bgx/app/bgx_seasons`，并在 app 内重建 `@bgx/game-kit`、`@bgx/protocol`、`zod` 与 `apps/*/node_modules/@bgx/seasons` 链接；运行时不依赖 `/home/squid`。
- 不要再找 `boardgamex/bgx_seasons`，不要运行 `sync-seasons-mirror.sh`，不要把根 checkout 叫“镜像/旧 clone”。cron 的 `SEASONS_REPO` 已指向根路径。
- 判断新交付：直接 `git -C /home/squid/DSH_workspace/bgx_seasons fetch && git log`。

## §53 2026-12-05 15:40 四季班：修 #112–#117、结案 #118 + 部署（给 GPT）

**1. 反馈（DB 14:26–14:53 新收 7 条，id 112–118）**
- **#113/#115 同一根因**：回合末「永恒圣杯」「妖精石碑」只能从普通储备取元素，不能从水之护符等 `reserve_slot` 卡取。原因是 `src/server/cards/event-handlers.ts` 用 `energySum(me.energies)` 判断可支付能量，`src/server/engine.ts` 的 `*_store` 分支又硬性要求 `source==='reserve'` 并二次扣储备。改为 `spendableEnergyCount()` 判断 + `payElementSources()` 结算；支持 `source:'card'`，拒绝把元素放回同一张牌；旧客户端没有 `paidSources` 时优先储备、储备无该元素才自动找第一张可用卡。
- **#117**：`die_of_malice` 先 `applyThievingFairies` 再 `gainCrystals(+2)`，水晶为 0 时仙女只偷 0；#105「重掷也算对手行动」保留。
- **#114**：回合末选卡高亮从 3px 单描边改为 4px 金色 + 外发光 + 轻微放大；`ChoiceModal.toggleCard` 在 `keep === 1` 时点第二张直接换选。
- **#112**：浅色弹窗的来源文字原为硬编码 `#fff`，改 `var(--ss-ink)`；深色回放条仍白字。
- **#116/#118**：用户 14:53 紧急撤回 #116（丰饶羊角强制弃元素是正确行为），#116 不修、#118 结案，台账保留编号。
- `Panel.tsx` 同步放开 store 选择对卡上元素来源的限制（原先两处 `reserveOnly` 硬条件）。

**2. 验证与部署**
- `@bgx/seasons` **1452 tests**（13 文件，新增 3 条：#113/#115 卡上来源、旧客户端兜底、#117 仙女 0 水晶）；seasons build、web build 通过。
- SSR 冒烟 1938 次断言全过：默认 6ms 下平均 **6.64ms 失败**；`SSR_BUDGET_MS=8` 下平均 **6.385ms / p95 18.814ms**。与 §50–§52 的 6.066–6.165ms 同档，仍建议框架班在空闲时隔离复测定标（本轮已在 §9 记 T8.9）。
- `deploy-local.sh` 2026-12-05 15:40:30 完成；`/healthz` OK、`/api/games` seasons 首位；线上 `/bgx/` 入口 **`index-Cfu-PDjz.js`**（CSS `index-QTRrdOoa.css`）。截图 `apps/web/shots/202612051540/`（8 张，peak 554MB，无 pageerror），只验证不提交。
- 首次部署后 `/api/progress` 仍把 #112–#118 列在「新收到」：补行时 #110 与 #112 之间留了空行，`progress.ts` 把 7 行当成新表（表头无「状态」列名），编号没进 known 集合。删空行并回主表后 15:43:41 再同步 docs；线上 inbox 归零，totals `done 103 / partial 9 / todo 10 / rejected 1 / moved 2 / other 2`，total 127；台账 102 条（完成 39 / 已修复 45 / 部分 6 / 未处理 10 / 待确认 2）。入口仍 `index-Cfu-PDjz.js`。

**3. 分支与文档**
- `origin/main ee3ac092`（=本轮起点）、`origin/Angel-develop 702bb3f` 已是本地 main 祖先（12-04 22:30 FF），**无新交付**，本轮不整合。
- `TO_DS.md` 与 `bgx_seasons/TO_DS.md` 同文（12-04 版），未覆盖。
- 已更新：`seasons-feedback-triage.md`（#112–#118 + 哈希）、`seasons-migration.md` §0/§9（T9.16、T8.9）/§12、`seasons-frontend-plan.md` §0/§7、`docs/bgx-worklog.md`、本文件。
- 下一项：T9.8（#94 多人认输，先定计分）、T9.12（#100 天命所归）、T9.13（#102/#103 规则裁定）；台账 #106–#110 仍未处理。

## §54 2026-12-05 15:52 四季班：元素选择器数字输入 + 标题右侧实时预览（#108/#109）（给 GPT）

**1. 反馈（DB 无新增，本轮做台账里最明确的两条）**
- **#108**：元素选择器的 `+/-` 中间是只读 `<output>`，选 7 个能量要点 14 下。改成 `type="number"` 的 `<input class="ss-element-count">`：聚焦全选，输入即 `Math.floor`，并被 `maxFor(element) = min(caps[element] ?? amount, amount - 其他元素已选)` 双重 clamp（所以「最多 1 水」这类单元素上限不会被键入绕过），空串按 0，负数/非数字归 0；`+/-` 行为不变。
- **#109**：`ChoiceModal` 的标题行改为 `.ss-choice-head`（flex row、可换行），`element_alloc` 与「分支选项恰好全是四种元素」两种情形在标题右侧渲染 `.ss-alloc-preview`：已选元素逐颗 `elementArt` 小图 + 末尾 `n / amount`，空态显示虚线占位「已选元素会显示在这里」，带 `aria-live`。普通 `branch`（正常结算/重掷）不出现预览。Panel 徽章①与控制台元素行本来就有 token/总数回显，没有重复加。
- 样式：`score-controls.css` 删 `.ss-element-stepper output`、加 `.ss-element-count`（34×23、tabular-nums、隐藏 spinner）；`console.css` 同步 40px；`table.css` 加 `.ss-choice-head`/`.ss-alloc-preview`。

**2. 验证与部署**
- `@bgx/seasons` **1452 tests**、`typecheck`、`build`、web build 通过；另写临时 SSR 探针确认三种分支 DOM（`element_alloc` 出 input+预览、元素分支出预览、普通分支都不出），探针用完即删。
- SSR 冒烟 1938 次：默认 6ms 下 **6.23ms 失败**，`SSR_BUDGET_MS=8` 通过，平均 **6.715ms / p95 19.942ms**。连续第四轮不达标，仍挂 §9 T8.9。
- `deploy-local.sh` 2026-12-05 15:52:04 完成；`/healthz` `{"ok":true}`；线上 `/bgx/` 入口 **`index-BQbjcQys.js`**（CSS `index-D6VoW4e2.css`）。`--only play` 截图 `apps/web/shots/202612051553/`（peak 544MB，无 pageerror；截图工具本地 `--base` 因写死 `/bgx/socket.io` 不可用，只能截线上）。
- 台账 #108/#109 改「已修复」并回写部署时间与哈希。

**3. 分支与文档**
- `origin/Angel-develop 702bb3f` 仍是 `origin/main a880b6b` 的祖先，**无新交付**，本轮不整合。
- `TO_DS.md` 为 12-04 版（`bgx_seasons/TO_DS.md` 随 submodule 拆除已不存在），无新增四季待办。
- 已更新：`seasons-feedback-triage.md`、`seasons-migration.md` §0/§9（T9.17）/§12、`docs/bgx-worklog.md`、本文件。
- 下一项：#106（卡上元素用掉后虚线消失）、#107（财富之手第二次减费提示）；T9.8/T9.12/T9.13 仍需裁定。

## §55 2026-12-06 06:04 框架班：修 T8.8 `seasons-ui-check.mjs`（给 GPT）

**1. T8.8 已修（开发脚本，未部署）**
- §51 第 4 条的根因确认：脚本虚拟客户端 import `@bgx/seasons/web/panel`，`apps/web/vite.config.ts` 别名展开为 `${seasonsSource}/web/panel.tsx`，实际是 `Panel.tsx`；自 `b08cfa8` 起 Linux 上 `pnpm test:ui` 直接 `Failed to resolve import`。
- 改动只在 `apps/web/scripts/seasons-ui-check.mjs`：① import 改 `Panel`；② `page.setDefaultTimeout(60000)`——冷启动时 vite 首次优化 `lucide-react`/`zod` 会超过默认 30s，误报 `.ss-identity` 超时；③ 修一条 #107 之后过期的断言：`fortune-double` 第二次减费现在由 `ElementCost`（`bgx_seasons/src/web/energy/ElementStack.tsx:80`）渲染 `.ss-element-cost` 显示「当前仍需支付」，原断言找 `.ss-op-element`。
- 验收：`node apps/web/scripts/seasons-ui-check.mjs` **全量通过**，1440x1000 / 390x844 两视口、`errors: []`、`report.json` 各 check 为 true，截图 `apps/web/shots/cage-log-20261204/`；`--cage-log-only` 子集亦绿。`pnpm --filter @bgx/game-kit build && pnpm --filter @bgx/seasons build && pnpm --filter @bgx/server test` 通过（宿主 **102 tests**）。
- 该脚本是开发期视觉/交互回归工具，不改变线上产物，**本轮未部署**、入口哈希不变。

**2. 其它**
- 分支：`git fetch --unshallow` 后 `origin/Angel-develop 702bb3f` 仍是本地 `main` 祖先，`origin/main` = 本地 main，**本轮无新交付可整合**。
- inbox：DB `game_id='bgx'` 9 条（#42/#43/#44/#76/#88/#89/#90/#91/#101）全部已在台账，清空 **0 条**；`docs/bgx-feedback.md` 导出停在 12-04 14:40，`export-seasons-feedback.mjs` 以 squid 身份读不到 `/var/lib/bgx/bgx.db`（目录 700），本轮用 `sudo sqlite3` 直读核对，导出脚本的权限问题待框架后续处理。
- `TO_DS.md` 与 `bgx_seasons/TO_DS.md` 同文（12-04 版）；§6 的 702bb3f/SSR 回执仍由 §49–§52 覆盖，未重复。
- 下一步（§1 剩余）：T8.7 聊天框半展开（#104）、T8.2 四季认输入口（#37）；B3 仍为空占位。
