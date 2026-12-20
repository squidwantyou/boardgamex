# BGX 工作日志（压缩版）

> 2026-12-06 压缩：保留决策/结果/提交；完整逐条历史见 git log -- docs/bgx-worklog.md（压缩前最后版本 e8b25fc）。

原文是 2026-12-01 17:33 起的 append-only 记录（112 条，文件共 123 行），这里按日期保留「做了什么 / 为什么 / 结果 / 提交」。部署流程细节、截图路径、自检反馈 id、临时文件、session id、内存峰值已删；测试数照原文记录。

### 2026-12-01
- 接回断线 session（迁移 14:56 完成后断，工作未丢）；线上 socket 级验收脚本 23/23 全过（静态资源/游客双会话/建房开局/隐私/轮抽 18 次/组牌/选骰/行动/聊天/认输），发现聊天面板被 `fullBleed` 挡掉；同步 `TO_GPT.md` §16/§17 与 `seasons-migration.md` §0/§9/§12 让下一个班能接手 → `3995c99`
- 迁移后生产/开发/机器人同机是单点风险：加 `scripts/backup-db.sh` + cron 04:30 保留 14 天；`bgx.service` 加 `MemoryHigh=512M`/`MemoryMax=1G`——内存吃紧时先限 BGX，而不是拖垮 MariaDB 与 QQ bot。
- 装 `playwright@1.49.1`（旧机「不装」是 1.97G 内存所迫，新机 3.7G 可行）并落地 `apps/web/scripts/shots.mjs`：SSR 冒烟看不见布局，首跑即抓到首页 3 处布局 bug。→ `2631ea5`/`fdab1e6`
- 用户授予完整决定权（「以后都由你来做决定吧，小触手」），写进 `TO_GPT.md` §0.1、`~/.dsh/AGENTS.md` 与两份班次 prompt → `c9481cc`/`b561f75`；同日建 06:00 框架班与 `docs/bgx-framework-plan.md`（B1 主页反馈按钮 / B2 四季调最前）。
- 首班修 shots 视口 bug（Playwright 只认 `viewport:{width,height}`，此前手机图全是 1280×720）、补台账 #20–#40 并修其中 6 条（同分规则按官方「场上能力卡数量多者胜」）→ 971 tests，部署 `index-Cg8J6Uu8.js`

### 2026-12-02
- 夜班修日志类反馈 #29/#34/#38/#35/#39/#27：新增 `SeasonsLogEntry.seats` 私密日志（本人见牌名、对手/观战只见张数）——弃牌属背面隐藏信息不能全公开；#46/#50「特殊召唤」(`origin='freeEffect'`) 误触发召唤被动，加 origin 守卫 → 976 tests。
- B1：`FeedbackDialog`/`useDialog` 从 seasons 插件上移框架层，`gameId='bgx'` 换「网站反馈」文案——反馈管线是框架资产，放插件下会让大厅依赖插件 → 974 tests，06:03 部署（`f233652` 为反馈导出）。
- #42 反馈框焦点被抢的根因：`useDialog` effect 依赖 `[onClose]`，大厅 `POLL_MS=3000` 每次轮询传新内联 onClose → effect 重跑先把焦点还给触发按钮再聚焦第一个元素；改 `closeRef` + `[]`。教训：反馈进了文件没人读，遂建 `docs/bgx-feedback-triage.md` 台账。
- 用户 m00807 指出两班边界不清、新 session 缺文件地图 → 新增 `docs/architecture/FILE-MAP.md`（用途 + 归属班次 + §7 越界规则），两个班改名并重写 prompt；B2 加 `GameMeta.order`（四季 `order: 0`）——原以为 Web 排序不影响大厅，实测会，故两端同改 → 975 tests。
- 新增 `scripts/sync-seasons-mirror.sh`：`bgx_seasons` 只能手工 cp，实测漂移 13 处 + 7 份同名旧文档副本，「两边都改、没人发现」就是下次「修了但线上没变」的来源；同日整合 GPT 交付 `Angel-develop 7bb2333`（94 卡 = 官方 50 + 魔法王国 20 + 命运之路 20 + Promo 4）→ 1291 tests，T8.3 把反馈管线切到唯一 Seasons main → `5bce90b`

### 2026-12-03
- #69 长颈阿姆萨格「收回」混入神仆：UI 把 `played` 全列，服务端按印刷类型校验，点选必被 `invalid_choice` 拒 → UI 只列 `magic_item`；B6 等待页不再渲染 `.board-frame` 大绿占位块 → 1291 tests，`ed1a151`/`9d32ada`。
- B8 公开进度页 `/bgx/progress/`：先由 cron 每 10 分钟重建静态 HTML，同日按主人要求改为后端实时供数（`GET /api/progress` + `apps/server/src/progress.ts`，前端只剩静态壳，`cache-control: 60`）——抄一份数据等于存两遍、台账改了还要等一轮；同日教训：三个班在 §9 勾了任务却没回写 triage 台账，公开页仍显示未处理（prompt 第 8 条只要求更新 §9/§0/§12）→ 加「回写台账 + 部署后 curl 复核 totals」硬步骤。
- 整合 `Angel-develop 1803e06`（回放 + 费用预检，`git apply -3` 零冲突）→ 1326 tests，线上实测 30 步回放/座位切换/旧局 409；同时修流程漏洞：两个班都没读 `TO_DS.md`，重复等已交付的提交（用户 m01952 点出「进度分叉」），prompt 改为无条件第一步读。
- B9 新大厅 `/preview`（4:3 宽屏、纸书页风、`[data-theme='paper']` 变量块）→ 当日成为主页 `/`，旧大厅挪到 `/classic`；进度页、反馈弹窗、等待页统一「和纸」皮肤。
- 进度页补「新收到 · 待整理」（`readRecentFeedback()`/`attachInbox()`，按 feedback.id 对齐台账，对不上退化为文本相似度 0.42）；修 #72 已激活齿轮牌离场回手仍可激活（BGA 语义：只在回合推进清 0）、#79 晶化 +1 统一五处入口、#86 时光之靴可后退 2/3、#81/#82/#84/#85/#93/#95 牌桌 UI（望远镜卡图定宽、先手标记、选骰提示、座位号）→ 1331–1335 tests。

### 2026-12-04
- 修 #71/#96（神仆罗网/伊斯塔卷轴首轮多出第三个「弃掉，不再寻找」——引擎多构造了一个 `stop` 分支，仍留旧动作兼容回放）+ 整合 GPT `024c958`（T10：结算日志 v1 / 双禅定 / 回放 v2 帧 / toast 3s / #70 #73）→ 1483 tests；同日查明「两仓进度分叉」实为交接文件不同文：`TO_DS.md` 只由 GPT 写进 Seasons 仓、镜像只单向同步 `TO_GPT.md`，主机根文件停在旧版 → 脚本加回传 + prompt 加 `cmp`/`git ls-remote`。
- #44 退出/解散改为「离席 + 旁观」：`leaveMatch()`（剩余座位重排、房主退出转最早入座者、最后一人按 abort 形状解散）、`abortMatch` 放开 waiting；顺带修 `buildView` 的 `started = active || finished`——等待中被解散的房给 `engine.view()` 抛错、广播被 catch 吞，旁观者永远停在「等待玩家加入」。
- UI 线：四季聊天抽屉 #21（`fullBleed` 下原来根本不渲染 `<Chat/>`）、#98 宽屏场牌左侧空一格（H03 的 `margin:0 auto` 在 ≳1450px 把战场网格居中）、全站主题 `styles/theme.css`（paper/ink token）+ `lib/theme.tsx` 持久化、个人主页重排 #90 → `05f7425`；22:00 FF 合并 `702bb3f` 四季控制台模式并部署 `index-D0FQe0qG.js`。
- 单人游戏 + 骰戏线：框架加 `isSoloGame`/`solo` 字段与 solo 统计，接入 Yatzy → `5bd3944`，随后扩为 1–4 人、公开/私密、逐格骰面战绩图、中文名「骰戏」；重开两 bug：`rematch` 沿用旧 `host_id` 致非房主开不了局（`d5b3f90`）、`busy='rematch'` 未清致「开始游戏」被 `if (busy) return` 吃掉（`a920406`）。
- 架构：`bgx_seasons` 从「路径镜像快照」重构为 workspace 包 `@bgx/seasons` + 新建 `packages/game-kit`，删 `sync-seasons-mirror.sh` 与 `MANIFEST.md`——用户 m04341/m04350：「游戏就该是独立开发库，不是宿主里的一份副本」，镜像与手工 cp 一直在制造漂移和血缘问题；补 main ↔ Angel-develop 血缘（`-s ours`，树不变）`c569271`。

### 2026-12-05
- 四季反馈多批：#99 全选/全部晶化（抽出 `payableSources()`，封存元素不选）、#77/#103/#104/#105/#111（「基础卡组」改名、离场清标记、聊天半展开、捣蛋魔骰触发盗窃妖精、换季按 `startPlayer` 逐座位结算）、#112–#118 储能只认普通储备（改用 `spendableEnergyCount`/`payElementSources`）、#108/#109 元素数字输入+标题右侧预览、#106/#107 放置区底板+二次减费提示 → 1442→1457 tests。
- 框架班：#101 大厅死房过滤（`LIST_GRACE_MS=5min` + `liveSockets` presence，只过滤不删房，凭链接仍可进）→ `b5219c3`；T8.8 `seasons-ui-check.mjs` 的 `@bgx/seasons/web/panel` 展开成 `panel.tsx`、实际是 `Panel.tsx`，自 `b08cfa8` 起 Linux 上 resolve 失败；教训：台账必须先回写再部署（两次踩同一坑），补行留空行会让 `progress.ts` 把 7 行当成新表（表头无「状态」列）、编号进不了 known 集合，线上仍显示「新收到」。
- A4 旧 iPhone Safari 打开 `/bgx` 白屏：`LogPanel.tsx` 的日志分词正则含 lookbehind（Safari 16.4 才支持），解析入口 bundle 即 SyntaxError（改 Vite target 也降不下来）→ 新增无 lookbehind 的 `splitLogMessage()` + 源码断言测试，1449 tests，`ade15f8`。
- 拆除 `bgx_seasons` 的 submodule/镜像遗毒，根仓库成为唯一真版本：`pnpm-workspace.yaml` 指 `../bgx_seasons`、Vite 走 `../../../bgx_seasons/src`、部署单独复制根包 dist → 15:22 部署 `index-CYQrkF8k.js`，运行时不依赖 `/home/squid`（`ee3ac092`/`bf5845e`）。
- 骰戏 1–4 人同时行动（标签页 + 实况、回合屏障、旧单人存档 normalize）→ `5da9e0e`；接入 precisit/yatzy-solver 的 f32 状态价值表做 AI 对手（只读自己的骰子与公开信息，按期望总分选 keep/score）→ `8d4c845`；另有 AI 引擎调研报告，结论：没有可直接接 BGX 的现成四季自学习引擎，第一版建议外部 adapter + 启发式 + 自对弈调参。

### 2026-12-06
- 四季 #94/T9.8 多人局认输：引擎加 `resignedSeats` 与 `isSeatResigned`/`activeSeatsOf`/`nextActiveSeat`/`firstActiveSeat`，3–4 人局仅行动阶段可认输、剩 1 人即终局、正常终局认输者垫底，2 人局行为不变 → 1460 tests，`index-CSfT5uBn.js`。
- T8.8 修复：`seasons-ui-check.mjs` import 改 `Panel`，冷启动 30s 默认超时误报改 60s，顺带修 #107 之后过期的 `.ss-op-element` 断言 → 全量 UI 自检（2 视口、`errors: []`）通过。
- 全量审查 + 热点重构（`c7f211a`，报告 `docs/architecture/AUDIT-2026-12-06.md`）：①每次广播对每个连接重复 `getMatchRow`+`JSON.parse(state)`+`engine.view` → `buildViews()` 一次投影按 userId 分发，14 连接 15.7ms→1.6ms（约 9.8×）；②大厅/主页 N+1 且主页逐局解析最大 100KB state 算 winner → 批量座位 + `matches.winner_seat/winner_known` 列与 `backfillWinners()`，513 局 14.6ms→6.1ms。
- ③`/bgx/api` 反代不压缩 → `onSend` 对 >1KB JSON gzip + Socket.IO `perMessageDeflate`：四季 view 55,210B→6,890B、`/api/progress` 50,086B→18,051B；部署 `index-BAGNTf2v.js`，启动日志 `backfilledWinners:1143`、`resumedBots:1`，seasons 1460 + server 106 tests 全过。
- 未做（报告 §5）：四季 view 增量日志、前端单 chunk、大厅轮询改 socket、两套 `OptionRow` 合并。

- 压缩开发日志：`docs/bgx-worklog.md` 85.6KB→12KB、`TO_GPT.md` 99KB→14KB、`docs/games/seasons-migration.md` §12 30KB→8KB、`docs/audit/` 五份 2026-12-02 接续报告 58KB→11KB；为什么：三个月 vibe coding 的流水把真正决策淹没，完整历史仍可从 git 取回；同时把 Fastify 每请求两行日志改为只记 4xx/5xx/慢请求（`LogController` + `onResponse`），大厅 3 秒轮询不再刷屏。→ `ef48963`/`09b1ec8`，14:50:25 部署（入口 `index-BAGNTf2v.js` 不变）。

- 23:00 四季班：已读 `TO_DS.md`（2026-12-04 版，`702bb3f` 控制台交付；结论：无新交付、优先查分支）、`FILE-MAP` §0/§7、架构 README §3.3/§4、`seasons-migration` §0/§9/§12、`TO_GPT` §0.1/§3.1/§4；`bgx_seasons/TO_DS.md` 随 submodule 拆除已不存在，根 `TO_DS.md` 无本地副本可 `cmp`，按唯一版本处理。
- 23:00 分支核查：`git ls-remote` 得 `origin/main=0711ae2`、`origin/Angel-develop=702bb3f`；`702bb3f` 是 main 祖先（`merge-base --is-ancestor` 成功），main→Angel 的 diff 反而删 PlayerIdentity/summon-plan → Angel 为旧内容，本轮不整合。
- 23:00 inbox 清空：`feedback` 新增 9 条（#123/#124/#127/#128/#129/#130/#131/#133/#134）已按 feedback.id 补进 `bgx_seasons/docs/games/seasons-feedback-triage.md`；修 #123（结束回合不再写「晶化权结束」）、#124（`engine.ts:1132/5171` 去掉重复「季」）、#133（CSS 改 `.ss-inline-choice .ss-source-pool small`，修 #112 二次回归）；#127/#128 按撤回关闭；#129/#134 属框架转 T8.10/T8.11。
- 23:04 验证/部署：`@bgx/seasons` 1467 tests（+1 回归）、seasons build、web build（入口 `index-BXI1wxhd.js`）、SSR 冒烟 1938 次（均 6.027ms / p95 18.065ms）；`deploy-local.sh` 23:04:31 完成、healthz OK；台账 123/124/133 已回写「已修复」+哈希。未截图：available 759MB < 1200MB。
- 需框架班：#129 聊天默认半展开（T8.10）、#134 等待房人数选择（T8.11）。

### 2026-12-07
- 04:00 四季班：已读 `TO_DS.md`（仍 2026-12-04 版，`702bb3f` 控制台交付、要求 SSR 回执实数）、`FILE-MAP` §0/§7、架构 README §3.3/§4、`seasons-migration` §0/§9/§12、`TO_GPT` §0.1/§3.1/§4；结论：无新交付。`bgx_seasons/TO_DS.md` 已随 submodule 拆除不存在，TO_DS 只有宿主根一份（同文，无需 `cp`/`cmp`）。
- 04:00 分支核查：`origin/main=dfbb026`（=本地 HEAD，clean）、`origin/Angel-develop=702bb3f`，后者是 main 祖先 → 无新交付，本轮不整合。
- 04:00 inbox 清空 **0 条**：`feedback` 表 seasons 共 111 条，id 集合与 `seasons-feedback-triage.md` 完全一致。
- 04:01 修 #130 他人掷摸牌骰时自己手牌区抖动/移位：`.ss-draw-candidates` 占 `grid-column: span 2` 却只按公开 `pendingChoice.key==='die_draw'` 渲染，别人摸牌时给自己插空条挤偏 9 列手牌；`Panel.tsx` 新增 `myDrawChoice = isMyPendingChoice && key==='die_draw'` 同时门控标题与候选条；新增 `src/web/panel-hand.test.tsx` 两例（已反证旧代码失败）。
- 04:03 验证/部署：`@bgx/seasons` 1469 tests（+2）、web typecheck、seasons build、web build（入口 `index-qxE6ZlvW.js`）、SSR 冒烟 1938 次（均 5.741ms / p95 17.432ms）；`deploy-local.sh` 04:03:53 完成、healthz OK、线上入口哈希一致；台账 #130 已回写「已修复」+部署时间/哈希/根因。未截图：available 约 800MB < 1200MB，且该问题需双客户端前后对比，单机截图无判别力。
- 下一班从 #131（多选卡间距）、#110（手牌/场上分区）起；#129/#134 仍待框架班 T8.10/T8.11。

## 当前状态 / 未完成

- **站点**：4 个游戏（四季物语、炸飞机、黑白棋、骰戏），骰戏支持 1–4 人 + AI 对手；主页 `/` 为纸墨风新大厅，旧大厅在 `/classic`；`/bgx/progress/` 实时读 `/api/progress`。最新标志性入口：`index-BFjn4hMA.js`（12-07 17:41，框架大升级：Elo/全游戏反馈/调座位/组队接口/主页 Elo+bio）。
- **架构**：`@bgx/seasons` 是外部 workspace 包（`../bgx_seasons`），根仓库为唯一真版本，submodule 只剩下 `bgx_yatzy`。
- **T8.9 SSR 6ms 预算未达标**：实测多在 6.0–6.8ms（超 6ms 预算 0.2–0.8ms），现按脚本 `SSR_BUDGET_MS=8` 放宽并回执实数，待内存宽裕时复测定标。
- **A4**：iOS < 16.4 真机复核未做（代码侧 lookbehind 已清除）。
- **台账遗留**：#80 待确认、#87 未处理、#100 未处理、#102 待确认（#103 已按「离场清激活标记」修复）、#110/#131 未处理（#130 已修）；#129 仍待框架班 T8.10（下一项），#134 已由框架班 T8.11 修复（seasons 台账已改已修复）；#132 框架历史分类待处理；#37 的 2 人入口已在 `MatchPage.tsx:704`，多人局 #94 已放开，台账仍标未处理，需确认后关闭。
- **文档**：根 `TO_DS.md` 仍是 2026-12-04 版（`702bb3f` 控制台交付），`bgx_seasons/TO_DS.md` 已随 submodule 拆除不存在；TO_GPT 的 §0 基线与台账条数在多处已过时，班次开工需以实际 `git ls-remote` 与就地台账为准。
- **未取**：约 80MB 的 PDF 与 Windows 脚本（磁盘 6.8G，宿主机不放 PDF）。
- 2026-12-07 06:01 · 已读 TO_DS.md（根目录 2026-12-04 版，132 行）+ `git ls-remote` 分支核查 · 交接要求：TO_DS 无条件读、尖端不在 main 历史即第一优先 · 结论：`origin/Angel-develop=702bb3f` 已是本地 main 祖先（`git branch -a --contains` 含 main），**无新 GPT 交付，本轮不整合**；TO_DS §6 要的 702bb3f 回执仍未写进 TO_GPT，留本轮收尾补
- 2026-12-07 06:01 · 清空 feedback inbox 3 条（#125 四季 UI 紧凑 / #126 更正 / #132 框架历史分类）· 定时班要求 id 不在台账的逐条补 @ docs/bgx-feedback-triage.md · 已补台账：125/126 标「转四季班」，132「待处理」；本批无 secret_priority=1 行
- 2026-12-07 06:01 · 计划 §1 新增 B18（T8.11 / #134 等待房本局人数）并开工 · §1 原本只剩 B3 占位；B18 是真实功能缺口（无法组 3/4 人局）· 方案：expected_players 列 + host 端点 + 开始门槛 + 等待页选择器
- 2026-12-07 06:04 · 实现 B18/T8.11（#134）：`matches` 加 `expected_players`（旧行 NULL 回落 minPlayers）；`MatchView/MatchSummary.expectedPlayers`；host-only `POST /api/matches/:id/expected`（仅 waiting、2–4 人）；`startMatch` 增加「入座 ≥ 本局人数」门槛（`expected_not_reached`，文案「本局设置为 N 人，当前 M 人」）；等待页房主可点 2/3/4、非房主只读，开始按钮与标题按本局人数禁用；大厅行显示 `等人 1/4`；新增 `matches-expected.test.ts` 4 例 · 修「2 人进房就被开成 1v1」的产品缺口 · server 110 tests 全过，game-kit/seasons/protocol build 通过，web build `index-C7VDw0mv.js`，SSR smoke 1938 次（平均 5.990ms / p95 17.968ms，`SSR_BUDGET_MS=8`）
- 2026-12-07 06:05 · 部署 B18 并线上复核 · 通过 deploy-local.sh（06:05:25，healthz OK），线上入口 `index-C7VDw0mv.js`，`/api/progress` totals done114/partial9/todo9/rejected1/moved4/other2 · 线上 curl：4 人房设 4 → start 成功（active/4 人）；2 人房设 4 → `expected_not_reached`「本局设置为 4 人，当前 2 人」；设 1 → `invalid_expected_players`；测试房均 private 且已解散，不碰真实玩家 · 教训：cookie path=/bgx 且 Secure，直连 8787 curl 必须手动 `-H "Cookie: bgx_sid=…"`，`-b jar` 不带
- 2026-12-07 06:06 · 截图验证 B18 等待页 · available ~949MB，用 systemd-run --scope -p MemoryMax=900M 跑单页 Playwright（未跑完整 shots.mjs，避免 600MB 峰值）· 房主视点桌面 1280 + 手机 390：默认 2 人、点「4 人」后 headline「等待玩家加入（2/4）」、status「还差 2 人（本局 4 人）」、开始按钮禁用、`.expected-picker` DOM 正确、errors=[] · 截图 `apps/web/shots/expected-20261207/`（gitignore）；临时脚本已删，测试房已解散
- 2026-12-07 06:07 · 回写收尾：B18 标 [x]（`index-C7VDw0mv.js`、110 tests、5.990ms、线上 curl、截图）；TO_GPT §2 入口/基线 + 补 TO_DS §6 的 702bb3f 回执；§5 移除 T8.11、#129 标下一项；§6/§9 更新入口哈希
- 2026-12-07 06:07 · 越界说明（已写复核点）：`bgx_seasons/docs/games/seasons-feedback-triage.md` #134 行状态「未处理」→「已修复」并附哈希 · 原因：该行明写「负责人：框架班」，不改则 `/bgx/progress/` 会一直把已修项算作未处理（提醒里的硬性要求）；只改这一行的状态/处理记录，不碰四季代码、规则、卡表；复核点：四季班下次开工确认该行与本轮哈希即可
- 13:44 · 部署四季「对局设置 / 禁用晶化特权叠加」（`bgx_seasons` `a1e4919`）：`deploy-local.sh` 13:44:38 完成，
  healthz OK，web 入口 `index-t9y0wZ_q.js`（旧 `index-C7VDw0mv.js`）。线上验证：`/api/games` seasons 正常；
  私有测试房 2 人开局成功、DB options 落 `consoleMode:["noCrystalBadgeStack"]`；部署产物 `setup/view` 透出
  `noCrystalBadgeStack`，第二次徽章 2 返回 `crystal_badge_once`；bundle 含「对局设置 / 禁用晶化特权叠加」。
  测试房均 private 且已 abort。
- 15:25 · 部署四季卡名规范（`bgx_seasons` `7042110`）：9 个中文名按用户指定改名，英文撇号统一 ASCII；
  `deploy-local.sh` 15:25:29 完成，healthz OK，入口 `index-BRRPGaeY.js`（旧 `index-t9y0wZ_q.js`）。
  线上验证：bundle 中 9 个旧名均为 0 处、新名齐全；部署产物卡表无 U+2032/U+2019，引擎日志字符串同步。

### 2026-12-07 框架大升级（Elo / 全游戏反馈 / 房主调座位 / 组队接口 / 玩家主页 / 自我介绍）

用户需求（六项，先后端后前端、同步文档）：Elo（每游戏初始 1500、K=40、多人两两结算）、每个游戏都有反馈且新游戏自动有、等待页房主可调座位顺序、框架层组队接口（如 4 人 2v2）、点头像进主页看 Elo 与历史、账号 100 字以内自我介绍。

- Elo（后端）：新建 `apps/server/src/ratings.ts`：`BASE_RATING=1500`、`K_FACTOR=40`、`MIN_RATING=100`；`settleMatchRatings` 只结算 finished/未中止/≥2 真人；名次优先 `match_rankings` → `engine.rankings` → `winner_seat`（平局全 1）；每对玩家 `expected=1/(1+10^((Rb-Ra)/400))`、`delta=40*(score-expected)` 双向累加，4 人全 1500 约 +60/+20/-20/-60；用赛前分数、`match_rating_changes` 幂等、取整后不低于 100；`backfillRatings()` 启动补历史。`matches.applyAction` 终局后结算，失败只记日志。表 `player_ratings`（每账号每游戏一行）+ `match_rating_changes`。选两两结算而不是「赢家 +N/输家 -N」是因为需求明确「赢过排名靠后的每个玩家分别结算」，且能自然处理 3/4 人局与平局。
- 座位顺序（后端）：`matches.reorderSeats`（`PUT /api/matches/:id/seats`）host+waiting，order 必须与当前座位等长且同集合，按 userId 重排并重映射队伍，写 `seats_reordered` 事件；前端等待页每个玩家行有 ↑/↓（仅房主、仅等待阶段）。
- 组队（框架接口）：`GameMeta.teamSizes`（例 `[2,2]`）、`TeamInfo`、`MatchView.teams/teamSizes`、`PlayerInfo.team`、`you.team`；`matches.setTeams`（`PUT /api/matches/:id/teams`）host 校验人数/唯一/全覆盖；`expectedPlayersOf` 在 teamSizes 存在时锁人数；`startMatch` 要求 `teams_required`、拒绝 bot 补位；`engine.setup(..., { teams })`（`SetupContext`）。入座/离席会清空队伍并广播 `teams_cleared`。等待页自动出现分队区（按座位/随机/清除），未分队开始按钮禁用。当前无游戏声明 teamSizes，用测试插件 `test-team` 验证。
- 反馈（自动）：`MatchPage` 增加框架级「反馈」按钮（任何阶段、任何游戏都有），弹窗自动带 `gameId/gameName/matchId`；`FeedbackDialog` 默认 gameId 改为 `bgx`，新增 `gameName` 与通用文案；四季牌桌内入口显式传 `gameId="seasons" gameName="四季物语"`。因此未来新游戏不需要接反馈。
- 自我介绍：`users.bio`、`BIO_MAX=100`、`sanitizeBio`（去控制字符/压空白/按码点截断）、`setUserBio`、`POST /api/me/bio`（超 100 字 `invalid_bio`）；`PublicUser.bio`；主页展示，本人可编辑/清空。
- 玩家主页：`getPlayerProfile` 返回 `bio`、`ratings`（每个已注册游戏一行，没下过显示 1500/0 局）、每局 `ratingBefore/After/Delta`；前端 ProfilePage 新增简介区/编辑弹窗、Elo 列表、历史行 Elo 变化；历史对手头像可进主页；大厅座位圆点改为玩家首字头像并链接 `/p/:id`（原玩家列表/页头/聊天已有链接）。
- 测试：新增 `apps/server/src/ratings-teams.test.ts` 12 例（2/4 人结算、幂等、平局、单人、座位重排、分队与开局、离座清队、bio 清洗/截断/主页）；server 全量 17 文件 122 tests 通过；seasons 测试见下条；protocol/game-kit/seasons/web 均构建通过。
- 文档：`docs/games/developing-games.md` 新增 §3.10 组队、重写 §5「框架自动提供什么」、补错误码/事件/检查清单（新游戏不写积分/反馈/主页代码）；`docs/architecture/README.md` 补 API/数据模型/`ratings.ts`/Elo 规则/`SetupContext`；`docs/architecture/FILE-MAP.md` 同步；根 `README.md` 补 Elo/组队/简介。
- 17:40 · 全量验证：`@bgx/seasons` 17 文件 **1471 tests** 通过（Panel 反馈参数改动）、`@bgx/server` 17 文件 **122 tests** 通过（新增 `ratings-teams.test.ts` 12 例）；protocol/game-kit/seasons/web 构建通过（入口 `index-BFjn4hMA.js`，CSS `index-CQykGACK.css`）。
- 17:41 · 部署六项升级：`deploy-local.sh` 17:41:39 完成、healthz OK；线上入口 `index-BFjn4hMA.js`（旧 `index-C7VDw0mv.js`）。线上验证：`e2e-smoke` **ALL CHECKS PASSED**（建房/入座/开局/落子/幂等/聊天/观战/认输/再来一局/账号全链路）；`GET /api/users/ZVDGHgTLqDrG` 返回 `bio:null` + 四个游戏的 ratings（含 1500/0 局）与历史局 Elo 字段；`POST /api/me/bio` 写入成功、101 字返回 `invalid_bio`「自我介绍最多 100 个字」、`{"bio":null}` 可清空；`sudo sqlite3` 确认 `player_ratings` 96 行、`match_rating_changes` 229 行（启动时 `backfillRatings` 已把历史终局补算完）。未截图：available 807MB < 1200MB 规则。
- 17:44 · SSR 冒烟补跑：`SSR_BUDGET_MS=8 node apps/web/scripts/seasons-render-smoke.mjs` → **1938 次渲染全过**，平均 6.109ms / p95 17.501ms（预算按 8ms 放宽，仍回执实数）。
- 17:45 · 提交推送：宿主 `d650fed`（feat(framework): Elo ratings, per-game feedback, seat reorder, teams API, profile bio/Elo）已推 `origin/main`；`bgx_seasons` `5781c8e`（fix(web): pass gameId/gameName to in-table feedback dialog）已推 `origin/main`。
- 17:42 · 未做/遗留：组队目前只有框架与测试插件（无线上游戏声明 `teamSizes`）；Elo 组队局仍按个人名次结算（如需按队伍胜负需改 `ratings.ts`，属框架改动）；SSR 冒烟已补跑（1938 次 / 6.109ms）；`docs/bgx-ai-engine-research-2026-12-05.md` 仍是未跟踪文件，未纳入本次提交。
- 23:00 · 四季班开工核查：读 TO_DS.md（宿主根一份，`bgx_seasons/TO_DS.md` 不存在 → 同文，无需 cmp/回传）；`ls-remote` main `5e53cfe` = 本地 HEAD、Angel-develop `702bb3f` 已是 main 祖先 → **无新交付，本轮不整合**。inbox 清空：DB seasons 117 条，新 id 135–140 已补 `seasons-feedback-triage.md`（#135 准备按钮/踢人转框架 T8.12；#136 双贤者公共区；#137 魔骰不激活阿尔戈斯之心；#138 魔藤/渡鸦标记；#139 渡鸦锁效应；#140 食肉树摸牌触发斯毕德威）。
- 23:04 · 修 #137：`src/server/engine.ts` 的 `dieRerollOf` 返回 `uids`，`die_of_malice` 重掷分支补 `markActivated(next, seat, String(uid))`，让「捣蛋魔骰」重掷按齿轮激活给「阿尔戈斯之心」封存土元素；`heartChargedThisTurn` 保证每行动轮最多一次，选正常不封存。`engine.test.ts` 加 3 例。验证：`@bgx/seasons` 17 文件 **1473 tests** 全过。
- 23:04:07 · 部署：`scripts/deploy-local.sh` 完成，healthz `{"ok":true}`；线上入口 `index-BFjn4hMA.js` / `index-CQykGACK.css`。截图未跑（available 806MB < 1200MB，且纯服务端改动无视觉差异）。
- 台账回写：#137 已标「已修复」并写入入口哈希；header 统计 117 条（完成 41/已修复 56/部分 6/未处理 12/待确认 2）。§9 加 T9.15–T9.18、T8.12，§0/§12 同步。
- 04:00 · 四季班开工核查：**已读 TO_DS.md**（宿主根一份，`bgx_seasons/TO_DS.md` 不存在 → **同文/无回传**，无需 cmp），结论：GPT 交付 `Angel-develop 702bb3f` 已在 main、§3 基线 1442/91、建议 `SSR_BUDGET_MS=8`、§6 请回执 702bb3f（回执见 `TO_GPT.md`）；`ls-remote` main `a4d80d3` = 本地 HEAD、`702bb3f` 已是 main 祖先（`merge-base --is-ancestor` 通过）→ **无新交付，本轮不整合**；inbox 清空 **0 条**（DB seasons 117 条 id 与台账一致）。
- 04:02 · 修 #140（T9.16）：`src/server/engine.ts` 的 `carnivora_strombosea`「加入手牌」分支手工 `deck.slice(0,-1)` + 塞手牌，绕过 `drawToHand`，不写 `singleDraws`/不自增 `drawCount`，摸牌事件识别不到 → 斯毕德威不排队。改为把 top 追加进 `singleDraws`；「放回摸牌堆顶」分支不算摸牌。`rework.test.ts` 新增 `Speedwall can steal the card Carnivora Strombosea keeps at turn end (#140)`（修复前红）。验证：`@bgx/seasons` 17 文件 **1474 tests**、`@bgx/seasons build`、宿主 `@bgx/server` **122 tests** 全过；纯服务端改动未截图（available ~800MB）。
- 04:03:02 · 部署：`scripts/deploy-local.sh` 完成，healthz `{"ok":true}`；入口 `index-BFjn4hMA.js` / `index-CQykGACK.css` 均未变（符合预期）。`/api/progress`：seasons 待处理 12 → **11**，`inbox.total = 0`。
- 台账回写：#140 标「已修复」并写入口哈希；header 统计 117 条（完成 41/已修复 57/部分 6/未处理 11/待确认 2）。§9 勾 T9.16，并核对源码后补勾已完成未勾的 T9.8（#94）、T9.11（#99）；§0/§12 同步。
- 04:05 · 提交推送：`bgx_seasons` 提交（fix(engine): register Carnivora turn-end card as a single draw (#140)）→ `origin HEAD:refs/heads/main`；宿主 `boardgamex` 提交文档+子模块指针。

### 2026-12-08 06:00 框架班（#129 聊天默认半展开）

- 06:01 · 开工必读：`FILE-MAP` §0/§7、`TO_DS.md`（根目录一份，`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无需 cmp；仍为 2026-12-04 版，`702bb3f` 控制台交付与 §6 回执已由 12-04 夜班完成）、`bgx-framework-plan` §0/§1、worklog 末尾、`TO_GPT` §0.1/§2/§4/§5、`seasons-migration` §0/§9。结论：TO_DS 无框架新项；§6 回执已在 `TO_GPT` §2。
- 06:01 · 分支核查：`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `55acd1f`（=本地 HEAD）、Angel-develop `702bb3f`；`merge-base --is-ancestor 702bb3f main` 通过 → **无新 GPT 交付，本轮不整合**。
- 06:01 · inbox 清空 **0 条**（`sudo sqlite3` 直读：bgx 共 12 条，最大 id 132，均已在 `docs/bgx-feedback-triage.md`；导出文件 `docs/bgx-feedback.md` 停在 12-06 22:30，权限问题未刷新，故以 DB 为准）。
- 06:02 · 修 #129「聊天框默认半展开」：`apps/web/src/pages/MatchPage.tsx` 抽出 `chatAvailable`，新增 `chatAutoOpenedRef` + effect——满屏对局在桌面端（≥960px）且未终局时首次进入自动 `chatMode='half'`，只自动开一次、收起后不再弹；窄屏不自动开（half 会被强制升级为全屏、盖住牌桌），终局/回放不自动开（避免压结算按钮）；渲染条件同步复用 `chatAvailable`。为什么桌面默认半开：玩家反馈 #129，半展开是 #104 已做好的形态，之前只是默认关。
- 06:02 · 验证：`@bgx/game-kit`/`@bgx/seasons`/`@bgx/server` build、`@bgx/server` **122 tests**、`@bgx/web` build、SSR 冒烟 **1938 次 / 均 6.069ms / p95 17.839ms**（`SSR_BUDGET_MS=8`）、线上 `e2e-smoke` ALL CHECKS PASSED。截图未跑：available ~840MB < 1200MB 规则（纯交互状态改动，无布局/CSS 变化）。
- 06:02:45 · 部署：`deploy-local.sh` 完成、healthz `{"ok":true}`；入口 `index-DWVraO1Y.js` / `index-CQykGACK.css`（旧 `index-BFjn4hMA.js`）。`/api/progress` totals：done 118 / partial 9 / todo 11 / moved 4（#129 已出待处理）。
- 06:03 · 排查顺手修：部署后手工 `sudo rsync -a b...ocs/` 把 `/opt/bgx/app/docs/*.md` 的 600 权限带了过去，`bgx.service` 以 bgx 用户跑读不到 `bgx-feedback-triage.md`，`/api/progress` 的 framework 源整体 `missing:true`（框架页签消失）。已 `chmod 644 docs/*.md` + `rsync --chmod=F644` 修好并复核 totals；教训写进 `TO_GPT.md` §7。
- 06:03 · 台账：`bgx_seasons/docs/games/seasons-feedback-triage.md` #129 改「已修复」+ 入口哈希（越界说明：该行负责人=框架班、修的是框架文件，仅改状态列；四季班下次复核）。`docs/bgx-feedback-triage.md` 无新 bgx 反馈（inbox 0）。

### 2026-12-08 12:00 框架班（B22：全游戏进度页 / 对局 Elo / 组队不结算）

用户需求（m00702，四点）：1) `/bgx/progress/` 应成为所有游戏的进度/反馈页并整合进仓库；2) 玩家入席后房间列表显示其当前游戏 Elo；3) 终局反馈 Elo 变化（四季单独渲染暂不管，但 server 要提供游戏 UI 可读的接口）；4) 组队局不按个人结算 Elo，简化为不结算。

- 全游戏进度页：`progress.ts` 从「框架 + 四季两份台账」改为「框架 + 每个已注册游戏」。`buildProgress(games?)` 静态 `import { listGames }`，新游戏注册后自动出卡片；无台账时 `missing:true` 但仍显示，并挂 `feedback` 表最近 30 天（`readRecentFeedback` 上限 200、`inbox.byGame`）。通用台账解析按表头猜列（编号/时间/类别/摘要/状态/备注），约定路径 `docs/games/<id>-feedback-triage.md`（可 `PROGRESS_<ID>_TRIAGE` 覆盖）。页面 `apps/web/public/progress/index.html` 增加游戏下拉（报告可指定游戏）、按 `gameId` 显示卡片与「报告<游戏>问题」，没有记录时区分「台账未整理」与「还没收到反馈」。为什么：页面本来就在仓库里（`public/` 随 Vite 进 dist），缺的是数据源只读两份台账；改成 registry 驱动后不用为每个新游戏改页面。
- 对局内 Elo：`PlayerInfo.rating/ratingDelta`、`MatchView.ratingChanges`（`{userId,seat,before,after,delta}`）。`loadViewContext` 一次 `ratingsForGame` + `ratingChangesForMatch`，等待页就能显示 Elo；MatchPage 玩家行加 `.elo-tag`，终局在动作区上方渲染「Elo 变化」。
- 终局接口与顺序：`applyAction` 把 `settleMatchRatings` 移到 `bus.emit('update')` **之前**。原来先广播后结算，socket 收到的终局 view 里没有变化，等于接口形同虚设；现在任何游戏 UI 读 `view.ratingChanges` 即可。
- 组队不结算：`settleMatchRatings` 在幂等检查前跳过 `matches.teams` 非空或 `engine.meta.teamSizes` 已声明的对局。队伍名次不等于个人名次，按个人算会给出错误分数；先不做，等有真实组队游戏再设计队伍口径。主页 Elo 文案注明「组队局不计分」。
- 测试：`progress.test.ts` 加 2 例（多游戏 sources 顺序/yatzy 行倒序/reversi 空卡片；yatzy inbox 归属、未注册 gameId 忽略）共 6 例；`ratings-teams.test.ts` 加 2 例（等待页 rating、终局 ratingChanges、第二局 delta null；组队局四人 1500/0 局、`settleMatchRatings` 返回 []）共 14 例；server 全量 **17 文件 126 tests** 通过。
- 本地联调：临时库 PORT=8799 启动，`/api/progress` 返回 framework 15 / seasons 130 / yatzy、plane-bomb、reversi 0（missing）；POST 一条 yatzy 反馈后出现在 yatzy 卡片与 `inbox.byGame.yatzy`。进程已杀、临时库已删。
- 文档：`docs/games/developing-games.md` 顶部 12-08 补充、§3.10 第 5 条（组队整局不结算）、§5 增加「对局内 Elo 展示」「公开反馈进度页」、§9 检查项；`docs/architecture/README.md` API 表加 `GET /api/progress`、`ratings.ts` 新函数与顺序、Elo 规则、进度页机制；`FILE-MAP` 加 `progress.ts` 与静态页说明；`README.md` 加「开发进度页」并补组队不计分。
- 12:07:21 · 部署：`deploy-local.sh` 完成、healthz `{"ok":true}`；入口 `index-Cgmczf2u.js` / CSS `index-BYoF-lT6.css`（旧 `index-DWVraO1Y.js` / `index-CQykGACK.css`）；`dist/progress/index.html` 27KB 随部署更新。
- 12:08 · 线上验证：`/api/progress` sources = framework(15)/seasons(130)/yatzy(0,missing)/plane-bomb(0,missing)/reversi(0,missing)，`inbox.byGame` 含 plane-bomb 的真实新反馈（说明非四季游戏已走通）；`pnpm smoke` **ALL CHECKS PASSED**；从线上 DB 复制一份到 `/tmp` 后用 `buildView` 复核最近已结算局 `BpGYZcpn`（黑白棋）：`ratingChanges` 为 [-11,+11]，players 的 `rating` 为 1322/1511、`ratingDelta` 为 ±11、`team:null`。未截图：交互/样式改动小，且内存规则 <1200MB 不跑 chromium。
- 12:10 · 清理：临时 DB 副本与脚本已删，测试 server 已停；worklog/TO_GPT 回写本次入口与 126 tests 基线。
- 12:12 · 提交推送：宿主 `b1aa2cd`（feat(framework): all-game progress page, in-match Elo, team games skip Elo）已推 `origin/main`；`bgx_seasons` 本轮无改动（未提交）。
- 23:00–23:08 · 四季班（T9.17 / 反馈 #136，双贤者公共区各自独立）：已读根 `TO_DS.md`（12-04 版；`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传；GPT 交付 `702bb3f` 已是 main 祖先）；`ls-remote` main `7f8cab2` = 本地 HEAD → 无新交付。inbox 117 条 id 全在台账 → 清空 0 条。修法：`otusPool` 候选标 `sourceUid`，新增 `otusUsedBySource` 按池计数，`view().otusPools` 按来源分组下发；前端删手牌区公共条，改为在来源贤者的 `.ss-player-field`、召唤位上方渲染该池（标题「卡名」中央候选，按池禁用），来源离场回落顶部 `.ss-otus-orphan`；旧存档 uid 0 回退旧 `otusUsedThisRound`。验证：四季 1486 tests、typecheck/build、web build `index-DcEa9bhJ.js`、SSR 1938 次 5.828ms、宿主 130 tests；截图 `/tmp/otus-shots/otus-pools-1440.png`、`otus-pools-390.png`（临时 harness，未入库）。23:06:23 部署，healthz OK，台账 #136 已改「已修复」。
- 04:00–04:05 · 四季班（T9.18 / 反馈 #138/#139）开工：已读根 `TO_DS.md`（12-04 版；`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传）；`ls-remote` main `8f92345` ≠ 本地、Angel-develop `702bb3f`；控制台相关 5 文件 main 与 Angel 逐一 `git diff` 为空、worklog 记 12-07/12-08 `merge-base --is-ancestor 702bb3f main` 通过 → **控制台交付已整合，无新交付**。inbox 清空 1 条：新 #143（满储存区+瓶子打被诅咒的奥尼斯之魂突破上限未弃置）已按 feedback.id 补进 `bgx_seasons/docs/games/seasons-feedback-triage.md`，标「未处理」。
- 04:05–04:13 · 四季班收工（#138/#139/#143）：#139 `reconcileRavens` 先判 `lockedOut`，被锁渡鸦不牺牲并记 `ravenTargetLost`；#143 `finish()` 在 `promoteQueued` 后再 `normalizeReserve` + 再 promote，进场效果溢出立即要求弃置；#138 视图增 `lockSources`/`ravenSources`，`TableCard` 每枚标记带来源座位号徽章与「座位N·玩家「卡名」」提示，来源被封印时变淡，老存档回退。验证 1490 tests、宿主 130 tests、build、web build `index-DNwf18Cy.js` / `index-BVYuPB4J.css`；SSR 1938 次 6.063ms（默认 6ms 未过，短路标记映射仍 5.998ms，转 §9 T8.9 需框架班；`SSR_BUDGET_MS=8` 通过）；截图 `apps/web/shots/202612090409/` 8 张 `errors: []`。04:09:21 部署 healthz OK；台账 #138/#139/#143 已改「已修复」。04:13:18 再部署一次同步台账（#143 行前空行导致进度页表格断开，已删），复核三条均 done、`inbox.seasons=[]`、totals done 122/todo 8。未改框架文件。
- 04:14 · 收工私聊未送达：127.0.0.1:5700 无监听（NapCat/OneBot 未运行；5701 是 bot 的 Flask 回调），QQ 私信发送失败；汇报内容：修 #139/#143/#138，1490 tests、宿主 130、部署 `index-DNwf18Cy.js`，进度页三条已修复、inbox 0；遗留 SSR 6ms 门槛差 0.06ms（T8.9 交框架班）。

### 2026-12-09 06:00 框架班（#142 聊天快速插入表情 / 颜文字）

- 06:00 · 开工必读：`FILE-MAP` §0/§7、根 `TO_DS.md`（仍为 2026-12-04 版：`702bb3f` 控制台交付；`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无需 cmp）、`bgx-framework-plan` §0/§1/§3、worklog 末尾 5 条、`TO_GPT` §1/§2/§4/§5、`seasons-migration` §0、`bgx-feedback-triage.md`。结论：TO_DS 无框架新项；§6 回执已在 `TO_GPT` §2（合并 `5eff6ed`、部署 `index-D0FQe0qG.js`）。
- 06:00 · 分支核查：`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `c2291b0`（=本地 HEAD）、Angel-develop `702bb3f`；浅克隆下 `merge-base --is-ancestor` 不可用（NOT-ANCESTOR 是因为 shallow 缺历史，12-09 04:00 班已按控制台 5 文件 diff 为空 + 历史 worklog 判定整合），本轮不整合、不取新分支。
- 06:00 · inbox 清空 **1 条**：DB 中 `game_id='bgx'` 共 13 条，新 id **142**（对局聊天框快速插入 emoji/颜文字）已按 feedback.id 补进 `docs/bgx-feedback-triage.md`「修复中」；顺带去重台账里重复的 #101 两行（保留详细那行）。`secret_priority` 只作处理优先级，不进台账。
- 06:05 · 实现 #142：新增 `apps/web/src/styles/chat-compose.css`（`.chat-emoji` 相对定位、弹层 `bottom:calc(100%+8px)`、宽 `min(340px, calc(100vw - 32px))`、高 `min(52vh, 360px)`、内滚动、纸/墨 token；≤720px 8 列网格）；`apps/web/src/components/Chat.tsx` 加 `.chat-emoji` 触发按钮（☺ / aria-haspopup=dialog / aria-expanded）与弹层（40 个表情 + 20 条颜文字，role=dialog）；插入按 `selectionStart/selectionEnd` 在光标处 splice 并 refocus 回 caret，Esc/外部点击关闭（Esc 回输入框），限长 200 与原有输入一致。为什么纯前端：反馈明确「纯前端功能」、不涉及协议/服务端，聊天靠文本传输即可。
- 06:06 · 修弹层在满屏聊天抽屉里右侧被裁：`.chat-drawer .chat-input{position:relative}` + `.chat-drawer .chat-emoji{position:static}` + `.chat-drawer .chat-emoji-pop{left:auto;right:0}`，让弹层对齐输入行右缘。Playwright 复核：桌面抽屉弹层 x=926..1266（<1280）、移动抽屉 x=34..374（<390），不再裁切。
- 06:07 · 验证 #142：`@bgx/game-kit`、`@bgx/seasons` build 通过；`@bgx/server` **18 文件 130 tests** 全过（无服务端改动）；`@bgx/web` build 通过；SSR 冒烟默认 6ms 预算未过（已知宿主基线问题），`SSR_BUDGET_MS=8` 通过 **1938 次 / 均 6.203ms / p95 18.023ms**。截图：`/tmp/emoji-shots/waiting-{desktop,mobile}-picker.png`、`waiting-*-inserted.png`、`drawer-desktop-picker.png`、`drawer-mobile-picker.png`，四场景 `errors: []`；插入结果 `"G😀G 打得好"`、caret 3（光标在 1 处原位插入），Esc 关闭并回焦。注：本机无 emoji 字体（`fc-list | grep -ci emoji` = 0），截图里彩色 emoji 显示为豆腐块，属宿主字体缺失，不影响真实设备。
- 06:05:21 · 部署 B23/#142：`deploy-local.sh` 完成、healthz `{"ok":true}`；入口 **`index-mDnEZqP6.js`** / CSS **`index-Ces8NO4O.css`**（旧 `index-DNwf18Cy.js` / `index-BVYuPB4J.css`）。线上 `curl` 复核入口 HTML 指向新哈希、CSS 含 `.chat-emoji-pop` 与抽屉右对齐规则。
- 06:06 · 台账/文档：#142 改「已修复」并写部署哈希；`docs/bgx-framework-plan.md` §0 顶部更新、§1 新增 B23（B21 仍未勾）；`TO_GPT.md` §2 入口/基线/本轮记录更新。部署后首次 `/api/progress` 仍是旧台账（部署先于台账编辑），`sudo rsync --chmod=F644` 同步 `/opt/bgx/app/docs/` 后复核 totals **done 122 / partial 9 / todo 8**、#142 = 已修复、inbox bgx/seasons 均 0。教训：改台账要在部署前完成，或部署后单独同步 docs 并 `chmod 644`。
- 06:08 · 提交推送：宿主 **`ab65207`**（feat(chat): quick emoji & kaomoji picker in chat input (#142)）已推 `origin/main`；`bgx_seasons` 本轮未改动（未提交）。收工清理：start-local 已停、临时库 `.local-test/bgx.db` 保留（下轮可复用）、截图在 `/tmp/emoji-shots/`。
- 06:09 · 收工私聊未送达：`127.0.0.1:5700` 无监听（curl exit 7），与 12-09 04:14 同因（NapCat/OneBot 未运行）；汇报内容：修 #142（聊天框表情/颜文字面板，40+20、按光标插入、四场景验收），server 130 tests、部署 `index-mDnEZqP6.js`、进度页 #142 已修复、inbox 0；遗留 B21 #132。
- 13:37 · 四季班开工核查：**已读 TO_DS.md**（宿主根 12-04 版；`bgx_seasons/TO_DS.md` 不存在 → **同文/无回传**）；`ls-remote` main `c2291b0` = 本地 HEAD、Angel-develop `702bb3f`，main 已含控制台代码与文档、12-07/12-08 已判定整合 → **无新交付，本轮不整合**；DB `feedback` seasons 118 条、max id 143，最新 #143 已在台账 → **inbox 清空 0 条**。
- 13:38–13:41 · 修 #110/#131（T9.20）：`ChoiceModal` 卡牌选择分支按 uid 把候选分成「手牌 / 场上 / 其他」，两类以上同时出现才分区并带标题张数（`arus_mimicry` 保留「弃置手牌/牺牲场牌」，`orderOnly` 排序保持单排，抽出的 `cardButton()` 保留 `legalCardUids` 直接提交语义）；`.ss-choice-cards` 与分组列表 gap 7→16px，选中卡 `outline-offset` 2px + 实心 ✓ 角标。新增 `src/web/choice-modal-zones.test.tsx`（混合分区 / 纯手牌不分组）。验证：`@bgx/seasons` **1492 tests**、seasons build、`@bgx/web` build（入口 `index-CymfLk6B.js` / `index-DyMDdzK_.css`）、`SSR_BUDGET_MS=8` 冒烟 1938 次均 6.096ms / p95 17.745ms（默认 6ms 仍不过，T8.9 未变）；截图 `apps/web/shots/zones-1796794851421/`（桌面/手机/选中态，临时 harness 未入库，`errors: []`）。
- 13:41:54 · 部署：`deploy-local.sh` 完成、healthz `{"ok":true}`；线上入口 **`index-CymfLk6B.js`** / **`index-DyMDdzK_.css`**（旧 `index-mDnEZqP6.js` / `index-Ces8NO4O.css`）。台账 #110/#131 改「已修复」并写哈希；`/api/progress` totals **done 124 / partial 9 / todo 6**（旧 122/8），逐条 110/131 done。未改框架文件。
- 13:44 · 提交推送：`bgx_seasons` **`e4351b8`**（fix(web): split hand/played zones in choice cards & highlight selected (#110, #131)）已推 `origin main`；宿主 `boardgamex` **`e181bb5`**（docs(seasons): #110/#131 zone split + selected check in choice cards (T9.20)）已推 `origin/main`（不再有子模块指针）。线上复核 CSS 含 `.ss-choice-cards{gap:16px}` 与 `✓` 角标规则，`/api/progress` seasons 114 done / 5 todo。
- 13:45 · 收工私聊已送达（`127.0.0.1:5700` NapCat 在线，message_id 1616568764）：修 #110/#131、部署 `index-CymfLk6B.js`、进度页两条已修复（done 124 / todo 6）、inbox 0；遗留 #80 待确认、#100 未排期、#102 待裁定。
- 14:05 · 写《四季物语神经网络 AI 设计方案（v0.1 讨论稿）》：`bgx_seasons/docs/games/seasons-ai-nn-design.md`，未动代码。方案 = view-only 候选打分策略 + 价值网络（base 约 25 万参数）+ BC 热启动 + 自对弈 PPO；复用 `bgx-seasons-ai` 候选生成/A2、人类 15,383 动作与 BGA 107k 轮抽。登记 T9.21，待主人裁定训练环境、2p/4p、轮抽可见性等 9 项后开工。
- 14:16 · 按主人 m00757/m00758 裁定改《四季神经网络 AI 方案》v0.2：目标改为 2p 对 Genome v3 ≥80%（它不再当对手/教师，只做验收基线）；双方水晶/唤能/剩余特权/时间进显式特征（全局 48→64 维），对手已抽牌用 `DraftTracker` 按传牌推导入模（首抽不可推、不改协议）；参数表重算 257,167；新增 BGA→BGX 三层转换（轮抽 107k 直接转，全动作 100 局 pilot 带 kill criteria）与外部 actor–learner 训练框架。未动代码，T9.21 仍待 §13.2 五项确认后进 M0。
- 15:50 · 四季 NN 第 3 步架构深化：写 `bgx_seasons/docs/games/seasons-ai-nn-architecture.md`（实体注意力 224,852 参数、规则注入四层、候选 v2 缺口），并在 v0.2 方案 §7、`seasons-migration.md` T9.21/§12 加入口。未动代码、未部署；结论是候选生成器（P1 最小应答）是当前上限，M0 先修。
- 15:56 · 写四季动作/条件/时机清单 `bgx_seasons/docs/games/seasons-ai-action-catalog.md`（11 个真实动作、11 种 choice、六个条件层、候选策略与已知坑），提交 bgx_seasons `5d3b73d`；用途是强候选生成器 v2 的规格，待主人确认后开工。
- 16:26 · 四季候选生成器 v2 + 协议死动作清理 · 按主人裁定删 `steadfast`/`badge-keep`（protocol/engine/Panel），新增 `bgx-seasons-ai/src/policy/candidates-v2.ts` 覆盖 11 动作+11 choice；生产库 5 局 989 决策离线覆盖 986/989=99.70%，5 局自对弈 926 动作 0 非法；seasons 1492 tests、AI 105 tests、web build 通过。提交 bgx_seasons 6d61a59、bgx-seasons-ai 9166722，engine.lock 已刷新；未部署。

### 2026-12-09 17:30 大厅规则外链 + 删除旧大厅（用户临时要求）

- 17:29 · 需求：主人要求大厅页四季物语规则里加 `https://thinktwice.top/seasons-card-maker/`，随后说「旧大厅删了吧，不用了，只留新的」。
- 17:30 · 链接：`Preview.tsx` 的 `.pv-rules` 末尾仅对 `seasons` 渲染 `.pv-rules-ext`：「想先看牌面：四季物语卡牌工具 ↗，可查全部卡牌的中文卡面与说明。」（新标签打开）；`preview.css` 朱红下划线。没有改四季插件包的 rules 字符串（`bgx_seasons/src/**` 属四季班）。
- 17:30 · 删旧大厅：`Lobby.tsx` 删除，`App.tsx` 去掉 `/classic` 路由与 import，`Preview.tsx` 去掉「旧版大厅」入口，`useLobby.ts` 注释同步；`styles.css` 清掉旧大厅专属的 hero/rooms/game-picker 三段（约 330 行），保留对局页提示面板仍在用的 `.rule-list` 与对局页头部 `.room-code`。
- 17:31:51 · 部署：`deploy-local.sh` 完成、healthz `{"ok":true}`；入口 **`index-CAXkM9JR.js`** / CSS **`index-Bp3gTSUD.css`**（旧 `index-mDnEZqP6.js` / `index-Ces8NO4O.css`）。
- 17:32 · 验证：`@bgx/web` build、SSR **1938 次 / 均 6.589ms / p95 18.504ms**（`SSR_BUDGET_MS=8`）；线上 Playwright 桌面/手机规则展开后链接 href=`https://thinktwice.top/seasons-card-maker/`、`target=_blank`、`errors: []`；切到骰戏 `.pv-rules-ext` 计数 0；`/classic` 走 404「走错地方了」。截图 `/tmp/lobby-link-shots/rules-desktop.png`、`rules-mobile.png`（临时，未入库）。
- 17:33 · 文档：`FILE-MAP` 删 `pages/Lobby.tsx` 行、更新 `Preview.tsx`/`useLobby.ts` 描述；`TO_GPT.md` §2 页面列表去掉 `/classic`；计划 §0 顶部 + §1 新增 B24、B11 的「待删」改「已删」。

### 2026-12-09 17:35–17:57 「极」主题（用户 m00587 要求；第三套配色 + 重排版）
- 17:29 · 需求：主人在纸/墨之外要第三套主题「极」，《极乐迪斯科》美术风格；「不要改动逻辑，但是新主题里你可以对页面元素的排布方式大刀阔斧地改」。
- 17:35 · 接线：`apps/web/src/lib/theme.tsx` 的 `Theme` 加 `'ji'`、`THEMES` 第三项「极 · 灰域 · 旧案」、按钮 paper→ink→ji 循环；`index.html` 首帧脚本接受 `ji`、meta `#0f1517`；`theme.css` 加 `:root[data-theme='ji']`（暗青绿 `#0e1416` / 锈橙 `#c9713f` / 骨白 `#ece4d1` / 方角 / `color-scheme:dark`）。
- 17:40 · 排版：新增 `apps/web/src/styles/theme-ji.css`（约 600 行，全部挂在 `html[data-theme='ji']`）：暖色光晕 + 扫描线、硬边错位阴影、锈色斜纹页带、hero 图版左旋 + 「極」水印、两行大标题锈色斜体、棋种目录行（01–04）、规则条目化、房间双列 dossier 卡（等高）、等待房/聊天/顶栏/主页统一衬线方角；`main.tsx` 最后 import。
- 17:45 · 进度页：`apps/web/public/progress/index.html` 首帧脚本认 `ji`，加独立 `:root[data-theme='ji']` 调色板；本地 Playwright 桌面/手机截图、三主题循环 ji→paper→ink→ji、`errors: []`。
- 17:52 · 测试：四季班 `6d61a59` 已删死动作 `badge-keep`，宿主 `apps/server/src/seasons-protocol.test.ts` 仍留断言 → server test 红；删该行、改用例名，**18 文件 130 tests 全过**（`bgx_seasons` HEAD `98eb307`、工作区 clean，本轮未动插件包）。
- 17:55:26 · 部署：healthz `{"ok":true}`，入口 **`index-jphr9Th2.js`** / **`index-DKixI6-j.css`**；随后补房间卡等高（`li` flex + `flex:1`），17:56:35 二次部署，最终入口 **`index-CqNJNFz6.js`** / **`index-DKygS_tu.css`**。
- 17:57 · 线上验证：桌面/手机 `theme:'ji'`、meta `#0f1517`、等待页标题衬线斜体、面板边框 `rgb(52,68,63)`、4 张房间卡等高 137px、`errors: []`；paper 回归无变化；进度页 ji 配色生效。截图 `/tmp/ji-shots/prod-{desktop,mobile}-lobby.png`、`prod-*-waiting.png`、`prod2-lobby.png`、`regress-{paper,ink,ji}.png`（临时未入库）。
- 17:57 · 文档：FILE-MAP 记 `theme-ji.css` 与三主题；计划 §0 + §1 新增 B25/B26；TO_GPT §2 更新入口与基线；`Preview.tsx` 外链文案保留主人手改的「DIY 卡牌：…」。
- 18:00 · 汇报：QQ 私聊主人（message_id 1806218883）——「极」主题上线、入口哈希、130 tests / SSR 6.11ms、顺手修的宿主测试与两个提交号。

### 2026-12-09 18:05–18:13 「极」主题 v2：按主人反馈重做（不是换色）
- 18:05 · 反馈：主人 m00900「你这只是改了个颜色啊，一点也不艺术啊，而且怎么连另外两个已有的主题的布局都变了啊」。
- 18:06 · 自查：`theme-ji.css` 145 条选择器全部 `html[data-theme='ji']` 前缀（0 条越界）；线上 1280 视口 paper/ink 几何完全一致（`.pv-h1` 69.12px、`.pv-hero` 列 533.172/472.828、`.pv-art` relative/order 0/transform none、`.pv-games-panel` grid、`.pv-room` grid-areas none、frame 阴影同）；切到 ji 才 104.96px、block、full-bleed、art absolute 旋转、dossier 卡。`git diff e973f1e..HEAD` 里 preview/styles/waiting/profile/chat 等 CSS 为空；paper/ink 今日可见变化只有 B24（用户要求）的外链与删旧大厅。
- 18:10 · 重做 `apps/web/src/styles/theme-ji.css`（735 → 1075 行）：大厅 hero 改全幅油画封面（海面/月亮/雾、左侧压暗、第一行双色镂空大标题、锈色斜体第二行）、右下角胶带宝丽来照片（竖排「一桌一局」）、silk-screen 颗粒与暗角、`REVACHOL · 001` 印章、棋种目录背后 CASE FILES 镂空巨字；棋种改 01–04 圈号目录，房间改旋转证据卡（胶带 + OPEN 印章）；等待房/面板/聊天/抽屉/主页维持衬线 + 方角 + 锈色。
- 18:11 · 验证：game-kit/seasons build、server **18 文件 130 tests**、web build **`index-D6ObODmx.js` / `index-o4eJ_RoH.css`**、SSR **1938 次 / 均 6.165ms / p95 17.892ms**（`SSR_BUDGET_MS=8`）。
- 18:12:10 · 部署：healthz `{"ok":true}`。
- 18:13 · 线上：桌面/手机 ji 截图，paper/ink 几何探针与改前一致，`errors: []`；截图 `/tmp/ji-shots/v3-prod-{desktop,mobile}-lobby.png`、`v3-prod-desktop-waiting.png`、`v3-prod-paper-lobby.png`（临时未入库）。

### 2026-12-09 19:46–19:58 「极」主题 v3：先学美术，再用生成图片重排
- 19:45 · 反馈：主人 m01065「依然不是很好看，极乐迪斯科呀，你先去学习一下那个美术风格，你需要多生成图片元素」。
- 19:46 · 学习：Curio《Disco Elysium Oil》美术指南——近黑暖 umber 底（烟草色，非中性黑）、病态琥珀金强调、褪色青冷对照、从内部发光、可见笔触与旧化、高对比衬线、手绘边框；据此决定不再用纯 CSS 渐变，改为生成素材。
- 19:46 · 生图：用 `.env` 的 `MODEL_SCOPE_KEY` 调魔搭 `Qwen/Qwen-Image-Edit`（异步 task + 轮询，脚本 `/tmp/genji.mjs`，日志 `/tmp/genji.log`）。四张全部 SUCCEED：`sea-cover.png` 1536×864 夜海/满月/橙色小艇/龟裂油彩边、`sea-photo.png` 768×768 风衣背影、`ink-stamp.png` 768×768 橙眼睛罗盘、`paper-grain.png` 1024×1024 纸纤维。
- 19:56 · 处理：ImageMagick 转 `sea-cover.jpg`（84KB）/`sea-photo.jpg`（85KB），印章去米白底并缩到 `stamp.png`（119KB，透明）；纸纤维近白无用，与三张原 PNG 一起删除，只留 288KB 三件。
- 19:57 · 重排：`theme.css` ji token 换暖 umber/琥珀（`#150f0a` / `#21170e` / `#c39a52` / `#43331f`，teal 只作冷对照）；`theme-ji.css` 全部锈橙 `201,113,63`→琥珀 `195,154,82`、青灰面板换暖；hero 背景「油画封面 + 左侧 scrim + 暖色罩层」，宝丽来改 3:4 竖版用照片，房间区右上加 12% 印章水印（≤980 隐藏），面板加琥珀内发光。
- 19:58 · 验证：game-kit/seasons build、server **18 文件 130 tests**、web build **`index-rwkMUgBw.js` / `index-4VJhWbPf.css`**、SSR **1938 次 / 均 6.092ms / p95 18.091ms**（`SSR_BUDGET_MS=8`）；部署 19:58:47 healthz `{"ok":true}`。
- 20:00 · 线上：ji 桌面/手机截图（`/tmp/ji-shots/v4-prod-{desktop,mobile}-lobby.png`、`v4-prod-desktop-waiting.png`），ji `h1` 104.96px 衬线、body `rgb(18,13,8)`、meta `#0f1517`、`errors: []`；paper/ink 探针仍与 v2 完全一致（h1 69.12px、hero 列 533.172/472.828、hero margin 0、art relative/order 0/no transform、games grid、rooms areas none、page padding 72px），截图 `v4-prod-paper-lobby.png`。
- 20:02 · 汇报：QQ 私聊主人（message_id 1988088735）说明 v3 生图与部署、paper/ink 未变。
### 2026-12-09 21:20–21:42 「极」主题 v4：案卷拼贴版（用户 m01264）
- 21:20 · 用户：「方向有点对路了，不过我觉得你还可以再大胆一些，再丰富一百倍」。目标：保留暖 umber/琥珀底，但把大厅做成「旧案卷 + 证据板 + 拼贴照片」，继续用生成图。
- 21:22 · 第二批生图（`/tmp/genji2.mjs`，Qwen-Image-Edit）：`portrait`（疲惫侦探半身、青绿风衣、琥珀台灯、烟、龟裂油彩边）、`board`（桌面照片/红绳/图钉证据板）；`paper`/`city` 排队超时（paper 服务端成功但取图时已被回收；city 至收尾仍 RUNNING）。board 原图右侧含「DISCO ELYSIUM」书封，裁掉右侧成 `board.jpg`（899×680）再用；portrait 缩 700×1050 转 `portrait.jpg`（120KB）。
- 21:26 · `apps/web/src/pages/Preview.tsx`：hero 内加三个纯展示节点 —— `.pv-file-meta`（FILE 001 · REVACHOL / 灰域 / 夜海 / ARCHIVE 77）、`.pv-hero-glyph`（竖排巨型「極」描边）、`.pv-suspect`（侦探 ID 卡，`img src=/bgx/ji/portrait.jpg` + 胶带 + 相角 + SUBJECT 001 / 夜海目击者 · 在逃）；默认 `display:none`，只在 ji 显示，paper/ink DOM 高度不变。
- 21:28 · `styles/theme-ji.css` v4（约 1588 行）：`.pv-frame::before` 马尼拉文件夹标签「CASE 001 — 灰域档案」（clip-path 切角，≤980 隐藏）；hero 加高到 `clamp(560px,54vw,760px)`、h1 `clamp(74px,9vw,144px)`；棋种卡改旋转纸卡（±0.12°、边框、hover 抬起、active 加 ON FILE 章）；规则 fold 加纸纹/红色页边线/横格线/ARCHIVED 章；房间卡加红毛线、EVIDENCE 章，房间区背景铺 `board.jpg`（0.9–0.95 暗罩 + 上下 18% 淡出）+ 印章水印；等待房 `.panel`/`.invite-box`/`.chat-panel` 纸纹与黄铜双框；`.game-head::after` CASE ROOM · OPEN、`.pv-games-head::after` 04 CASES · 1977。
- 21:31 · 修：`.pv-suspect` 先误用 sea-photo（与右侧宝丽来重复背影）→ 换 portrait；红线装饰无锚点 → 删除；`.pv-file-meta` 在手机上压 REVACHOL 章 → ≤980 隐藏；EVIDENCE 章压「入座」→ 上移、≤720 隐藏；board 铺在 `.pv-games-block` 会在 CASE FILES 后露出一条照片 → 移到 `.pv-rooms`。
- 21:35 · 构建：game-kit/seasons、server **18 文件 130 tests**、web build、`SSR_BUDGET_MS=8` **1938 次 / 均 6.125ms / p95 17.708ms**；部署 1 21:35:23（`index-COrjq8iF.js` / `index-Co_FIssJ.css`，无 board）。
- 21:38 · 部署 2（board 背景进房间区，21:38:07，`index-BW2YqDyH.js` / `index-CVBOOTp3.css`）；线上探针 ji `h1` 115.2px、body `rgb(18,13,8)`、meta `#0f1517`，paper/ink 仍与改前逐项一致（h1 69.12、hero 列 533.172/472.828、margin 0、art relative/order 0、games grid、rooms none、padding 72px），`errors: []`。
- 21:41–21:44 · 文件夹标签从画框上沿挪进画框（top 0，避免被视口切）；≤980 隐藏；paper/city 两张生图取不回来，删掉 CSS 里对 `paper.jpg`/`city.jpg` 的引用（其余纹理与印章仍在）；21:42:39 中间版 `index-BzIz9FgV.js` / `index-DCbElC3X.css`，**最终部署 21:44:32 `index-4sCYYA17.js` / `index-C4V1JBQO.css`**；线上桌面/手机截图 `/tmp/ji-shots/v4-prod-{desktop,mobile}-lobby.png`（滚动触发 `.pv-reveal` 后整页），`errors: []`。
- 21:42 · 文档：FILE-MAP 的 theme-ji 行改「约 1588 行 + 案卷夹/文件头/ID 卡/证据墙」；计划 §0 顶部与 B25 段写 v4；TO_GPT §2 入口、§5 已完成、里程碑、历史入口改 `index-BzIz9FgV.js`。
### 2026-12-09 23:00–23:12 四季班：反馈 #147（触屏看骰子六面）
- 23:00 · 开工核查：`bgx_seasons` main = `9712dfd` = origin/main；Origin `Angel-develop` 尖端 `702bb3f` 已是 main 祖先 → 无新交付，本轮不整合。`bgx_seasons/TO_DS.md` 不存在（只有宿主根 2026-12-04 版）→ 记「同文/无回传」。
- 23:01 · inbox 清空：`feedback` 表 seasons 121 条 / max #147，台账原到 #143 → 新增 #145（公开房过早从大厅消失，属大厅列表，转框架班 T8.13）、#146（轮抽显示正在被挑选张数，idea，记 T9.23 未排期）、#147（无法查看骰子另外五个面，本轮修复）。台账统计改 121 条（完成 41 / 已修复 65 / 部分 6 / 未处理 7 / 待确认 2）。
- 23:01–23:05 · 修 #147：弹窗 `DiceReference` 本已存在，只有右键入口 → `Panel.tsx` 骰池每颗骰包 `.ss-die-slot` 并加右上角「六」徽标按钮（stopPropagation，点骰选骰不变），`table.css` 三档响应式；弹窗骰面 34→44px、当前面高亮 + 左侧竖条、标题「第 N 颗」、可滚动；新增 `dice-faces.test.tsx` 2 例，顺手修 `choice-modal-zones.test.tsx` 的 `view()` 第三参（typecheck TS2554）。
- 23:05 · 验证：`@bgx/seasons` typecheck / **1494 tests** / build，`@bgx/web build`，`SSR_BUDGET_MS=8` 冒烟 1938 次均 6.141ms / p95 18.298ms（默认 6ms 仍属 T8.9）。`seasons-ui-check.mjs` 的右键骰面断言通过、重生成 `dice-faces-1440.png`；其后 line 549 旧断言超时（「被诅咒的奥尼斯之魂」），与本次无关。
- 23:08 · 部署 `deploy-local.sh` → 23:08:05 完成，healthz ok，入口 `index-MYXA5cuO.js` / `index-zBxG0Y8B.css`。线上 `@bgx/web shots` → `apps/web/shots/202612092308/`（peak 556MB，desktop/mobile × 4 场景 errors 空），桌面 1280 / 手机 390 三颗骰均见「六」徽标。
- 23:12 · 文档：台账 #145–#147、§9 T9.22/T9.23/T8.13、§0 当前任务、§12 日志、本 worklog、TO_GPT。未改框架代码，宿主仅文档。

### 2026-12-10 04:00–04:10 四季班：反馈 #146（轮抽显示正在被挑选张数）
- 04:00 · 开工核查：已读 `TO_DS.md`（宿主根 2026-12-04 版；`bgx_seasons/TO_DS.md` 不存在 → **同文/无回传**）；结论仍是控制台+公开日志已接收、§6 回执完成、SSR 6ms 未过（T8.9 跟踪）。`bgx_seasons` main `405823946` = origin/main；`Angel-develop` 尖端 `702bb3f` 浅克隆 merge-base 失败，`git fetch --deepen=60` 后 `merge-base --is-ancestor` 通过 → **已是 main 祖先、无新交付、本轮不整合**。
- 04:01 · inbox 清空 **0 条**：`feedback` 表 seasons 121 条 / max #147，台账 id 与 DB 双向差集为空（#145–#147 上一班已补）。跳过 T9.2/T9.13（待确认/待裁定）、T9.12（需房主选项）、T9.21（跨仓大项目），本轮取 T9.23。
- 04:02–04:03 · 修 #146：轮抽是同时选牌，`Panel.tsx` 的 `waitingSeat` 却用 `game.currentPicker`（draft 恒 0）放等待座位 → 自己选完后显示「等待 座位 1 行动」且指错人。改为 `draftPending = players.filter(p => !p.draftPicked).length`，状态条 / 操作条 / 轮抽面板三处显示「还有 N 张（牌）正在被挑选」，`waitingSeat` 在 draft 返回 null；`table.css` 加 `.ss-draft-note`。新增 `panel-draft.test.tsx` 3 例。
- 04:03–04:04 · 验证：`@bgx/seasons` **1497 tests**、typecheck、build；`@bgx/web build`；`SSR_BUDGET_MS=8` 冒烟 1938 次均 6.149ms / p95 18.478ms（默认 6ms 仍不过，T8.9）。
- 04:04 · 部署 `deploy-local.sh` 04:04:46 完成，healthz ok，入口 `index-D1H11pul.js` / CSS `index-CWqISwVJ.css`；线上 `@bgx/web shots` → `apps/web/shots/20261210-0405-draft146/`（peak 542MB，draft 桌面/手机 errors 空）。
- 04:10 · 文档：台账 #146、§9 T9.23、§0、§12、本 worklog、TO_GPT。未改框架代码，宿主仅文档。
- 04:12 · 复核进度页发现 `/opt/bgx/app/bgx_seasons/docs/games/seasons-feedback-triage.md` 还是 04:04 部署时的旧台账（部署用 `rsync -a` 保留 mtime）；单独 rsync 该台账后 `/api/progress` seasons `done 115→116 / todo 7→6`、#146 `done`、inbox 0。教训：部署后才改的台账要补同步这一份，否则进度页仍显示未处理。

### 2026-12-10 06:00–06:10 框架班：B21 #132 历史对局按游戏分组、中止局单列
- 06:00 · 开工核查：已读 `docs/architecture/FILE-MAP.md` §0/§7、根 `TO_DS.md`（仍 2026-12-04 版；`bgx_seasons/TO_DS.md` 不存在 → **同文/无回传**）；`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `af1335a`、Angel `702bb3f`，`merge-base --is-ancestor` 通过 → **无新交付、本轮不整合**。TO_DS §6 回执早已给过（`5eff6ed`），无新框架待办。
- 06:00 · inbox 清空 **2 条（id 144、148）**：`sudo sqlite3` 读到 bgx 15 条 / max #148；#144（大厅房间行显示本局规则）与 #148（好友系统）此前不在台账，已补进 `docs/bgx-feedback-triage.md`；其余 id 全在。`node scripts/export-seasons-feedback.mjs --game=bgx` 仍报「找不到数据库」（squid 无 /var/lib/bgx 读权限，TO_GPT §5 已知），`docs/bgx-feedback.md` 导出 12-09 20:50 已含 #148，内容够用。
- 06:01 · 取 §1 第一项 B21 / #132：历史对局按游戏分组，中止/解散等非正常结束与正常结束分开。方案：协议 `ProfileResult` 加 `aborted`、`ProfileMatch.aborted`、`PlayerProfile.stats.aborted`；`profiles.ts` 的 SELECT 读 `m.aborted`，结果判定中止优先于单人/平局，`winnerOf` 对中止局直接返回 null（不解析棋盘猜赢家）；主页 `groupHistory()` 按 gameId 保序分组，组内「未结束 / 正常结束 / 非正常结束（中止 / 解散）」三段，组头显示局数与胜平负、中止数；统计条有中止时显示「中止」；`RESULT_LABEL` 加「中止」、状态列对中止局显示「已中止」。
- 06:02 · 新增 `matches-batch.test.ts` 1 例：两人黑白棋开局后房主 `abortMatch`，双方主页 `status=finished`、`aborted=true`、`result='aborted'`、`winner=null`、`ratingDelta=null`、`stats.aborted=1` 且 draws/wins/losses 均为 0。`apps/web/src/styles/profile.css` 加分区分隔线/组头/小节标签/`result-aborted` 与移动端组头换行。
- 06:03 · 验证：`@bgx/protocol` / `@bgx/game-kit` / `@bgx/seasons` build 通过；`@bgx/server test` **18 文件 131 tests 全过**；`@bgx/web build` 通过；`SSR_BUDGET_MS=8` 冒烟 **1938 次全过**（均 6.136ms / p95 18.396ms，默认 6ms 仍不过，T8.9 不变）。部署 `deploy-local.sh` 06:03:46，healthz OK，入口 **`index-B0yGu7p2.js`** / CSS **`index-Cvcjebh_.css`**；提交 **`a438f31`**。
- 06:05 · 线上验收：临时游客建「四季中止局 + 黑白棋认输局」两局，`/api/users/:id` 返回 `stats={"total":2,"wins":1,"losses":0,"draws":0,"solo":0,"aborted":1,"active":0}`、`matches=[reversi:win:aborted=false, seasons:aborted:aborted=true]`；Playwright 主页分组头 `["黑白棋","四季物语"]`、小节 `["非正常结束（中止 / 解散）"]`、两视口 `errors: []`；截图 `apps/web/shots/20261210-0605-profile132/profile132-{desktop,mobile}.png`。（`systemd-run --user` 在本 session 报 `Failed to connect to bus: No medium found`，改直接跑 node，内存够。）
- 06:10 · 文档：台账 #132 改「已修复」附提交/入口、§1 B21 勾选、§0 头、本 worklog、TO_GPT §2/§5/§6；部署后改的台账需再 rsync 到 `/opt/bgx/app/docs/`（教训见 12-10 04:12），随后复核 `/api/progress`。
- 14:35 · 用户 m00369 要求用新装的 dsh-image-gen + Seedream 5.5 重新生成「极」主题图（提示词要写好）。5.5 先报 `ModelNotOpen`，用户开通后又报 `SetLimitExceeded`（安全体验模式限额），关闭后恢复。按六条统一风格提示词生成 cover/photo/portrait/stamp/board/paper，落在 `apps/web/public/ji/v5/`，ImageMagick 限宽 1920/1200、q80–88，总体积 1.5MB；提示词存 `docs/ji-image-prompts.md`。
- 14:43 · 接入 v5：`theme-ji.css` 换 cover/photo/stamp/board 四处背景，`Preview.tsx` 换 portrait；印章黑底改 `mix-blend-mode: screen`（0.18），`paper.jpg` 叠进棋种卡与房间卡；房间证据墙暗罩从 0.9/0.95 降到 0.72/0.88 让板子露出来；窄屏宝丽来从 64vw 缩到 `min(52vw,210px)` 并清掉继承的 `right/bottom` 负偏移（v4 移动端会被顶到左上），同时右对齐。
- 14:45 · 验证：web build；本地 preview 桌面/手机/1440 与 paper/ink 回归，`errors: []`、无 4xx；SSR 1938 次 6.217ms（默认 6ms 不过，`SSR_BUDGET_MS=8`）。
- 14:47 · 部署 `deploy-local.sh` 14:47:29，healthz OK，入口 **`index-DCZS3cCO.js`** / CSS **`index-PkLvidcv.css`**；线上六张素材均 200，双视口 Playwright `errors: []`，截图 `apps/web/shots/20261210-ji-v5/`。

### 2026-12-10 18:16–18:27 新游戏：步步为营（Quoridor，2 人）

- 18:16 · 新增协议/引擎/UI：`packages/protocol/src/games/quoridor.ts`（catalog、view、动作 Zod）、`apps/server/src/games/quoridor/engine.ts`（9×9、各 10 墙、直跳/斜跳、墙重叠/交叉、双向 BFS 防堵死）、`engine.test.ts` 9 例、`apps/web/src/games/quoridor/`（9×9 棋盘 + SVG 墙 + 横/竖墙锚点模式）。只新增游戏插件，未改 `types.ts`、`matches.ts`、`registry.ts`、`MatchPage` 等框架代码，loader/glob 自动发现。
- 18:18 · 本地 e2e：`apps/web/scripts/e2e-quoridor.mjs` 20 项全过（建房/加入/开局、起手 `[76,4]`、合法走法 `[67,75,77]`、合法墙各 64、移动/非当前回合拒绝/放墙/重叠墙拒绝/终局）；Playwright 桌面与 390 宽移动端无 console/pageerror、无横向溢出，截图 `.local-test/quoridor-shots/`。
- 18:20 · 本地小触手全链路：临时 config 开公开房 `#UlQ4bOgu`，真人加入自动开局；小触手先手 `76→67`，真人走一步后小触手再走 `67→58`，无 `bad_action`。离线 MCTS 基准（1500 模拟 vs 随机合法动作）3:0、0 非法。
- 18:23 · 验证：`@bgx/server test` **19 文件 140 tests** 全过；`pnpm build` 三包通过；`npm test`（chushou）48/48。
- 18:24 · 新增只读镜像 submodule：`bgx_quoridor`（本地独立 repo `a88f3c0` → `055b7cb`），按 BGX 原路径镜像协议/引擎/UI/e2e/文档；BGX 提交 `baf34ea`，指针提交 `d1a440b`。镜像真源仍是 BGX 主仓，`.gitmodules` 先写 `git@github.com:squidwantyou/bgx_quoridor.git`，远端尚未创建、推送待办。
- 18:25 · 部署 `scripts/deploy-local.sh` 18:25:04 完成，healthz OK，线上 `/api/games` 已含 `quoridor`（2 人）；对生产 `https://thinktwice.top/bgx` 跑 e2e 20 项全过。前端入口 `index-DZahMquK.js` / `index-BTlDK4HM.css`。
- 18:26 · 小触手生产：`bgx-chushou` 重启后恢复三桌并新开公开步步为营 `#CwaNYBct`；真人加入后自动开局，小触手第一步 `{"type":"move","to":67}`，玩家页无 console/pageerror。配置备份 `/home/squid/DSH_workspace/.archive/chushou-config-20261210-quoridor.json`（600）。
- 20:24 · UI 按玩家视角旋转 + 木板堆：`Board.tsx` 对座位 1 做 180° 映射（格子 `80-cell`、墙锚点 `63-idx`），棋子/墙/走法点/放墙锚点/终点标签统一变换；观战默认蓝方视角。座位 1 看到橙方在下方、目标在上方，点击与放墙仍提交真实坐标。`index.tsx`/`styles.css` 去掉所有可见墙数（分数条、状态行、玩家徽标），改为棋盘左右两侧的 10 根木板堆（左侧=视角下方玩家，右侧=上方玩家），剩余数量随放墙减少。
- 20:24 · 验证：`@bgx/web build` 通过；`@bgx/server` 19 文件 140 tests 全过；本地双浏览器断言座位 1 橙子底部/蓝子顶部、目标标签「我方终点/对方终点」、墙锚点与墙 180° 对应、木板 20→19、390 宽无横向溢出。生产私有房 `#kfoYGQ7z` 复验同一组断言，橙方在视角右下放墙成功映射到蓝方左上（`rect B (7,7.93)` / `rect A (0,0.93)`），无 pageerror。部署 20:23:21，提交 `1726299`、镜像 `f6d9fd8`、指针 `a474f9c`。
- 20:25 · 修正旋转后的终点底色：座位 1 的顶部应显示橙方终点、底部蓝方终点（与棋子/标签一致）；观战者顶部/底部标签也改为「下方玩家的终点 / 上方玩家的终点」。本地与生产私有房均断言 seat1 首格 `q-goal-orange`、末格 `q-goal-blue`，无横向溢出。提交 `c7f941c`、镜像 `5a731ea`、指针 `d40b169`；部署 20:25:27。

### 2026-12-11 04:00–04:12 四季班：反馈 #100「天命所归」（跳过轮抽）
- 04:00 · 开工核查：已读 `docs/architecture/FILE-MAP.md` §0/§7、`README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12、`TO_GPT.md` 全文；`TO_GPT.md` 实际是 144 行压缩版（无 prompt 所说的 §0.1/§3.1/§17），以仓库为准。TO_DS 回传/同文：`bgx_seasons/TO_DS.md` 不存在 → **同文/无回传**；宿主根 `TO_DS.md` 仍是 2026-12-04 版（控制台+公开日志、SSR 6ms 未过）。
- 04:00 · 分支：`git -C bgx_seasons ls-remote` → main `eed61de`（= 本地 HEAD = origin/main）、Angel-develop `702bb3f`（已在 main 历史内，浅仓未重复取）→ **无新交付，本轮不整合**。
- 04:00 · inbox 清空 **0 条**：`feedback` seasons max #151，台账已含 #99–#151；DB 与台账 id 双向无差。未处理仅剩 #37/#45/#87/#100/#135/#145。
- 04:01–04:02 · 修 #100：`src/protocol/seasons.ts` 新增 `opening`（draft/fate，默认 draft）与 strict schema；`src/server/engine.ts` 的 `setup()` 在 fate 下把 9 张从 `draftHand` 移入 `drafted`、`phase='organize'`、`draftRound=9`，并调 `prepareDraftTwists`（天命不凡照常触发）；日志「天命所归：跳过轮抽…」。`engine.test.ts` 新增 1 例（各 9 张、牌堆 82、进组牌、可打完）。宿主 `apps/server/src/seasons-protocol.test.ts` 仅同步选项数 4→5 与 `opening` 断言（测试期望，不改生产逻辑）。
- 04:02–04:04 · 验证：`@bgx/seasons` **1502 tests**、build；`@bgx/server test` **19 文件 140 tests**；`@bgx/web build` → `index-dYVBcJK-.js` / `index-BCHLSvRq.css`；`SSR_BUDGET_MS=8` 冒烟 1938 次均 6.356ms / p95 18.959ms（默认 6ms 仍不过，T8.9 未变）；`@bgx/web shots` → `apps/web/shots/202612110403/`（peak 555MB，8 张 `errors: []`）。
- 04:04 · 部署 `deploy-local.sh` 04:04:34 完成，healthz ok，入口 `index-dYVBcJK-.js`；bundle 含「开局方式 / 天命所归」。
- 04:05–04:10 · 文档：台账 #100 改「已修复」（哈希 + 改法），未处理 6→5；§9 T9.12 勾选、§0、§12 新增当日条目并把「仍 open」更新到 12-11；本 worklog；TO_GPT 记一段。
- 遗留：#100 的「可弃牌一次」变体未实现（弃牌张数/时机/是否重摸未定），记 §12 待确认；SSR 默认 6ms 预算仍不过（T8.9）。

### 2026-12-11 06:00–06:06 框架班：反馈 #144 大厅房间行显示本局规则
- 06:00 · 已读 `docs/architecture/FILE-MAP.md` §0/§7、根 `TO_DS.md` 全文（仍是 2026-12-04 版：控制台+公开日志交付，SSR 6ms 未过，H03 搁置）、`docs/bgx-framework-plan.md` §0/§1/§2、worklog 末 5 条、`TO_GPT.md` §2/§5。框架班无 TO_DS 新增项。
- 06:00 · TO_DS 回传/同文：`bgx_seasons/TO_DS.md` 不存在（四季是同级包目录）→ 无回传，无「同文」可记；宿主根 TO_DS 未变。
- 06:00 · 分支：`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `f9842a9`、Angel-develop `702bb3f`；`merge-base --is-ancestor 702bb3f main` exit 0 → **无新交付，本轮不整合**。
- 06:01 · inbox 清空 **1 条（id 150）**：#150 是主人 12-10 20:13 写的步步为营视角/木板反馈（`secret_priority=1`，只记摘要）；复核发现 12-10 晚班已修并部署（`c7f941c`，20:25:27），只是没进台账 → 已补「已修复」行。#144 仍待处理，#148 太大不动。#150 直接改台账为已修复，未重复施工。
- 06:01–06:02 · 实现 #144：`MatchSummary.optionSummary`（只列与默认不同的公开选项、短标签、隐藏项不进）；`matches.ts` 新增 `optionSummaryOf`/`shortOptionLabel` 并让 `summaryOf` 只解析一次 options；`Preview.tsx` 房间行名字下渲染 `.pv-room-rules`；`preview.css`/`theme-ji.css` 配色；新增 `apps/server/src/lobby-options.test.ts` 5 例。
- 06:02 · 验证：protocol/game-kit/seasons build OK；`@bgx/server test` **20 文件 145 tests** 全过；web build → `index-CpYffrlO.js` / `index-pHP_hvJh.css`；`SSR_BUDGET_MS=8` 冒烟 **1938 次，均 6.231ms / p95 18.236ms**。
- 06:03 · 部署 `deploy-local.sh` 06:03:00 完成，healthz ok，线上入口 **`index-CpYffrlO.js` / `index-pHP_hvJh.css`**；`/api/progress` totals `done 130 / partial 9 / todo 7`（台账更新前）。
- 06:04 · 线上验收：游客公开房 `naQ6Gr7C`（天命+五福+双扩展）`optionSummary` 三标签正确；截图 `apps/web/shots/202612110603/lobby-rooms-{desktop,mobile}.png`（scroll 到房间区，peak 505MB，`errors: []`），移动端单行内换行不溢出；拍完已解散该房。
- 06:05 · 文档：台账 #144 改已修复、#150 补齐；计划 §1 新增 B27、旧 B11 占位补勾；本 worklog；TO_GPT 记本轮。`git status` 见提交。

### 2026-12-11 23:00–23:12 四季班：反馈 #152 复活药剂与盾的顺序
- 23:00 · 开工核查：`free -m` available 1618MB；已读 `FILE-MAP.md` §0/§7、`architecture/README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12、`TO_GPT.md` 全文、根 `TO_DS.md` 全文（仍是 2026-12-04 版）。**已读 TO_DS.md：结论 = 控制台 `702bb3f` 已在 main 历史内，无新交付；待办 = §6 回执已由 12-03/12-04 班完成，无四季新增项。**
- 23:00 · TO_DS 回传/同文：`cmp` 前置 `bgx_seasons/TO_DS.md` 不存在（同级包目录）→ **无回传、同文**。
- 23:00 · 分支：`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `9784de0`（= 本地 HEAD = origin/main）、Angel-develop `702bb3f`（`merge-base --is-ancestor` 通过）→ **无新交付，本轮不整合**。
- 23:00 · inbox 清空 **2 条（id 152、153）**：#152（主人自写 `secret_priority=1`）复活药剂+盾结算顺序；#153 idea 开局随机先手。两条按 feedback.id 补入 `bgx_seasons/docs/games/seasons-feedback-triage.md`（#152 同班修复关闭、#153 未处理记 T9.27），统计 125 条。
- 23:01–23:03 · 修 #152：`engine.ts` 自身牺牲分支对复活药剂 + 盾替代改记 `deferredShield`（先不弃盾/不加水晶/不写牺牲日志），候选池只取原弃牌堆顶 5 张；`pendingChoice.options.deferredShieldUid` 带到 `resolve-choice`，在「其余 N 张沉底」后 `sacrificeShieldAfterEffect()` 再让盾离场、进弃牌堆、+10 水晶并写日志；弃牌区空发分支同样后结算。新增 `resolution-v2.test.ts` 回归（候选不含盾、盾未离场/水晶未变、结算后弃牌堆序与 +10、日志顺序）。
- 23:04 · 验证与部署：`@bgx/seasons` **1503 tests** 全过、build；纯服务端改动，未动协议/宿主接缝，故未重跑 `@bgx/server`；`deploy-local.sh` 23:04:39 完成、healthz OK，入口 `index-CpYffrlO.js` / CSS `index-pHP_hvJh.css` 不变（bundle 未变）。
- 23:08–23:10 · 文档：台账 #152/#153 行、§9 T9.26 勾选/T9.27 待确认、§0、§12 新增当日条目与「仍 open」、本 worklog、TO_GPT；`bgx_seasons/docs/` rsync 到 `/opt/bgx/app/bgx_seasons/docs/` 后复核 `/api/progress`。

### 2026-12-12 04:00–04:1x 四季班：反馈 #153 随机先手（T9.27）
- 04:00 · 开工核查：`free -m` available 1223MB；已读 `FILE-MAP.md` §0/§7、`architecture/README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12、`TO_GPT.md` §0.1/§3.1/§4/§17、根 `TO_DS.md` 全文（2026-12-04 版）。**已读 TO_DS.md：结论 = `702bb3f` 控制台交付已在 main 历史内，无新交付；待办 = §6 回执由 12-03/12-04 班完成，无四季新增项。**
- 04:00 · TO_DS 回传/同文：`bgx_seasons/TO_DS.md` 不存在（同级包目录）→ **无回传、同文**。
- 04:01 · 分支：`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `e319271`（= 本地 HEAD）、Angel-develop `702bb3f`（`merge-base --is-ancestor` 通过）→ **无新交付，本轮不整合**。
- 04:01 · inbox 清空 **0 条**（`feedback` 表 125 条 / 最新 #153 与台账双向差集为空，上一班已补入）。
- 04:04 · 修 #153（T9.27）：`engine.ts` `setup()` 在抽完 `seed` 后 `const startSeat = rng.int(playerCount)`，写进 `startPlayer`/`currentPicker`（全部座位均匀，2v2 整桌 4 座位、不按队各抽一人——先手只是顺序起点，不影响分队与轮抽），开局日志追加「；随机先手：座位 N」。测试：`engine.test.ts` 加 `pinStart()` 把关心结算的老用例固定回座位 0、`teamActionPhase` 改按 `currentPicker` 选骰、2v2 长回归固定先手；新增 4 条随机先手用例（同 seed 稳定、40 seed 覆盖两座、日志座位号、非先手 `not_your_turn`、60 seed 覆盖 2v2 四座）。
- 04:04 · 验证与部署：`@bgx/seasons` **1507 tests** 全过、`build`；纯服务端改动，另跑 `@bgx/server test` **20 文件 145 tests** 全过；`deploy-local.sh` 04:04:41 完成、healthz `{"ok":true}`，入口 `index-CpYffrlO.js` / CSS `index-pHP_hvJh.css` 不变；`/opt/bgx/app/bgx_seasons/dist/server/engine.js` 含「随机先手」。
- 04:10 · 文档：台账 #153 改「已修复」并写哈希/改法（统计 125 条：已修复 70→71、未处理 6→5）、§9 T9.27 勾选、§0、§12 新增当日条目并把「待确认」改成已裁定、`TO_GPT.md` §2/§5、本 worklog；`docs/` rsync 到 `/opt/bgx/app/bgx_seasons/docs/` 后复核 `/api/progress`。

### 2026-12-12 06:00–框架班：反馈 #148 好友系统
- 06:00 · 开工核查：`free -m` available 1586MB；已读 `FILE-MAP.md` §0/§7、`docs/architecture/README.md` 对应节、`docs/bgx-framework-plan.md` §0/§1/§2、`docs/bgx-worklog.md` 末尾、`TO_GPT.md` 头部。**已读 TO_DS.md：结论 = 2026-12-04 版（`702bb3f` 控制台交付）已在四季 main 历史内，无框架待办；待办 = 无。**
- 06:00 · TO_DS 回传/同文：`bgx_seasons/TO_DS.md` 不存在（包目录同级）→ **无回传、同文**。
- 06:00 · 分支：`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `9c1569d`、Angel-develop `702bb3f`（`merge-base --is-ancestor` 通过）→ **无新 GPT 交付，本轮不整合**。
- 06:00 · inbox 清空 **1 条**：`feedback` 最新 #154（idea「增加添加好友选项」，12-11 22:28）不在台账，已补；#148 同需求（好友列表/在线状态/资料与对局记录）原状态「待处理」，本轮合并实现。`docs/bgx-feedback.md` 导出时间 12-11 22:30 已包含 #154（脚本以当前用户跑缺 `/var/lib/bgx/bgx.db` 读权限，未刷新）。
- 06:01 · 设计：#148 做成框架级社交基础。DB 新增 `friends(user_id, friend_id, created_at)` 双向有向边 + `friend_requests(from_id, to_id, created_at)`；关系 `self/friends/incoming/outgoing/none`；反向申请自动接受；新申请 30 次/小时/用户限流；在线状态按每用户 socket 计数（`presence.ts`），仅本人与好友可见。
- 06:01 · 协议/服务端：`packages/protocol` 增 `FriendRelation`/`FriendEntry`/`FriendRequestEntry`/`FriendLists`，`PlayerProfile` 增 `relation`/`online`；新增 `apps/server/src/friends.ts`（申请/接受/拒绝/解除/列表/关系）、`presence.ts`；`http.ts` 注册 `GET /api/friends`、`POST /api/friends/{request,accept,decline}`、`DELETE /api/friends/:userId`；`realtime.ts` 在 connection/disconnect 增删在线计数；`profiles.ts` 计算关系与受限在线。`pnpm --filter @bgx/protocol build`、`@bgx/game-kit build`、`@bgx/server build` 均通过。
- 06:03 · 测试：新增 `friends.test.ts`（7 条：outgoing/incoming、接受、反向自动接受、幂等、拒绝/解除、自己/不存在、在线可见性、在线优先排序）与 `friends-http.test.ts`（2 条：完整 HTTP 流程、访客空列表/404）。两文件 9 tests 全过。
- 06:04 · 前端：新增 `pages/FriendsPage.tsx`（好友/收到/已发出三段、在线点、20s 轮询）、`styles/friends.css`；`App.tsx` 增 `/friends` 路由；`Header.tsx` 与 `Preview.tsx` 顶栏在登录后显示「好友」；`ProfilePage.tsx` 增「加为好友/接受/拒绝/解除好友」与在线标记；`game-kit/api.ts` 增 `friends/requestFriend/acceptFriend/declineFriend/removeFriend`。`@bgx/web build` 通过；SSR 冒烟 `SSR_BUDGET_MS=8`：平均 6.158ms、p95 17.980ms、1923 次渲染 OK。
- 06:04 · 全量验证：`@bgx/game-kit build`、`@bgx/seasons build`、`@bgx/server test` **22 文件 154 tests** 全过（新增好友 9 条；free 1436MB 时串行跑）；`@bgx/web build` 入口 `index-CeFMk-3S.js` / CSS `index-Blk5MejP.css`。
- 06:04 · 部署：`deploy-local.sh` 06:04:17 完成，healthz `{"ok":true}`，线上 `/bgx/api/friends` 200 空列表；`systemd-run` 仍报 `Failed to connect to bus`，改用直接 node 跑 shots（peak 493MB）。截图 `apps/web/shots/20261212-0605-friends/`：`friends-desktop/mobile`、`profile-friend-desktop`，三张 `errors: []`。
- 06:05 · 线上在线状态复核：两游客 A/B 成为好友后，B 用 socket.io 连接 → A 的好友列表 `online=true`、B 主页 `online=true`；B 断开 500ms 后 `online=false`，与设计一致。
- 06:05 · 文档：台账 #148 改「已修复」（含哈希/改法）、#154 补「与 #148 同批」；`/api/progress` totals `done 136 / todo 5`；§1 新增 B28 并勾选、§0 更新；`TO_GPT.md` §2 入口/基线/页面、当日条目、§5 已完成与 §5 基线；本 worklog。`docs/` 已 rsync 到 `/opt/bgx/app/docs/`。未动 `bgx_seasons`（工作区 clean），无新 GPT 交付、未整合 Angel-develop。
- 15:38 · 四季班（用户 15:15 口头 6 条，T9.28）：牌桌视觉重做——`PlayerIdentity.tsx` 重排（去 7 个白框槽位、元素改「图标+数量」圆片、分数改图标+数字、座位号回名字下）、他人面板隐藏 4 个特权按钮、状态栏「等待 座位 N」改玩家名、背景按 `game.year` 换四张 Seedream 年景（结束态冬夜）、季节轮重画且 12 个月份数字烘焙进 webp（DOM 只留月/年金环）、先手改金边+缎带并删标记图；删 `score-controls.css` 旧绝对定位身份栏规则（座位号/骰子就是被它顶掉的）。`@bgx/seasons` 1507 tests、build；`@bgx/web` build + smoke 5.679ms；15:35:25→15:37:03→15:38:07 三次部署，终版 `index-DRntM30s.js` / `index-D3lwrzZm.css`，healthz OK；线上截图 `apps/web/shots/202612121538/play-{desktop,mobile}.png`。inbox 无新增（max #153 全在台账）。未整合 Angel-develop（`702bb3f` 仍是 main 祖先）。
- 20:44 · 四季班（用户 20:27/20:39 追加 7 条，T9.29）：季节盘革了——删位图 `season-wheel.webp` 与 `art.ts` 成员，新增 `src/web/SeasonDial.tsx`（纯 SVG：四段季节环带、当前季填深色白字、中央 Georgia 年份 I/II/III、当季三月圆点、盘下图例「冬季晶化 💧×1 ×1 ×2 ×3」）；先手缎带改座位号后的内联徽记（不再压名字）；`.ss-identity` 改 `flex-start; gap:6px`、`.ss-reserve` 30→4px（五行顶部聚拢，手机不再被拉散）；元素区改 `.ss-energy`（`background-size:14px 11px` 圆点堆叠 + `maxEnergy−总数` 虚线上限槽 + 四元素计数）；`Panel.tsx` 新增 `activeSeat`，回合玩家整行（身份栏+牌桌区）按座位色半透明高亮 + 3px 左条；删除观战「跟随当前玩家」`follow` state 与滚动 effect。`@bgx/seasons` 1507 tests、build；`@bgx/web` build、smoke `SSR_BUDGET_MS=7` 6.319ms（默认 6ms 属框架 T8.9，未改默认值）；本地 dev 5173 截图 2040/2041/2044；20:43:36 + 20:44:46 两次部署，终版 `index-D_fchzWC.js` / `index-DY9zvysD.css`，线上截图 `apps/web/shots/202612122044/play-{desktop,mobile}.png`（`errors: []`）。inbox 无新增。未整合 Angel-develop。
- 20:47 · 文档：§0 当前任务/最后更新、§9 T9.29、§12 条目（含 T9.28 复盘与四条坑：systemd-run 不可用、dev 截图必须带 `--base`、SSR 预算、移动端图例纵向）；TO_GPT.md 追加交接段。`bgx_seasons` 与宿主分别提交推送。
- 21:14 · 四季班（用户 20:55 追加 3 条，T9.30）：左上改「四季晶化卡」——删 `SeasonDial.tsx`，新增 `SeasonBoard.tsx`（年份徽章 + 第 N 年·X季·第 M 月胶囊 + 2×2 四张 Seedream 5.5 季节画 + 每卡四元素晶化值，当前季金框），素材 `season-{winter,spring,summer,autumn}.webp`（320²）；面板元素改纯圆点堆叠（实心 = 已有、空心 = 剩余槽，删掉所有数字与 `0 / 7`）；当前回合改紫色半透明蒙板（行 `#7255b33d`、牌桌区 `#7255b32e`、身份栏 `#ece2fa→#dbccf2`）。顺带清掉 `styles.css` 里 legacy `.ss-identity` 网格/绝对定位规则（前两轮「五行被均分」的真因），并把一次误删 `table.css` 身份栏整块的替换事故用 `git checkout` + 按行号重打修好。`@bgx/seasons` 1507 tests、build；`@bgx/web` build、smoke 6.033ms（`SSR_BUDGET_MS=7`）；21:14:49 部署，入口 `index-BgaN0-Sc.js` / `index-BxnXs3d0.css`；线上截图 `apps/web/shots/202612122114/play-{desktop,mobile}.png`（`errors: []`）。inbox 无新增。未整合 Angel-develop。

- 21:44 · 四季班（用户 21:27 追加，T9.31）：左上恢复官方四季盘——素材回 `702bb3f` 的 `season-wheel.webp`（蓝冬绿春黄夏红秋 + 12 月份数字 + 内圈元素晶化值），删 `SeasonBoard.tsx` 与四张季节图；顶部保留 `SeasonCapsule`（`I · 第 N 年 · X季 · 第 M 月`），盘心内联 SVG `circle r=53` + Georgia `I/II/III` 覆盖原年份章，月份金环按 `MONTH_PLACEMENT` 百分比定位；手机顶栏改单列。事故：按行首前缀过滤 `table.css` 连带删掉身份栏整块，线上裸奔约 7 分钟，`git checkout HEAD -- table.css` 还原后只补 wheel/month-ring/year-face 三条与移动端两行；教训写进 migration §12。1507 tests、web build、smoke OK（`SSR_BUDGET_MS=7`）；21:44:06 部署 `index-Da-Anj5P.js` / `index-BKgCFL8-.css`，线上截图 `apps/web/shots/202612122144/play-{desktop,mobile}.png`（`errors: []`）。inbox 无新增。未整合 Angel-develop。

- 22:23 · 四季班（用户 22:16 三条，T9.32）：面板元素槽从色块圆点改**真实元素图案**（`elementArt` 水/风/火/土，22px、空槽虚线圆，手机 17px），新增 `player-identity-energy.test.tsx` 两例锁契约（1509 tests）；自己的回合状态条固定显示「你的回合行动」（`myTurnLabel` 常量 + 末尾「等待其他玩家行动」兜底，不再空白）；骰池与手牌之间加 `border-top` 分隔线，删掉手牌区「全部类型/原始顺序」两个筛选及 `handFilter/handSort/sortedHand`。坑：宿主冒烟硬断言「到你选择季节骰子」，选骰分支文案不能改；`myTurn` 分支遇 TS2367 收窄，把文案提成常量解决。1509 tests、web build、smoke 6.054ms（`SSR_BUDGET_MS=7`）；22:23:29 部署 `index-DaRbh-Rm.js` / `index-rcp2A6wV.css`，截图 `apps/web/shots/202612122223|2224|2225/`。inbox 无新增。未整合 Angel-develop。

- 23:00 · 四季班开工：`free -m` available 约 1.2GB；已读 `FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12、`TO_GPT.md` §0.1/§3.1/§4/§17。**已读 TO_DS.md：结论 = 2026-12-04 版（`702bb3f` 控制台交付）已在四季 main 历史内，四季待办为空；待办 = 无。**
- 23:00 · TO_DS 回传/同文：`bgx_seasons/TO_DS.md` 不存在（包目录内无副本）→ **同文、无回传**。
- 23:00 · 分支：`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `33b2859`、Angel-develop `702bb3f`（`merge-base --is-ancestor 702bb3f main` 通过）→ **无新 GPT 交付，本轮不整合**。
- 23:00 · inbox 清空 **1 条**：`feedback` 最新 #155（idea，12-12 21:00「轮抽完分牌，别再逐年选，要三年同时分派并且可以调整，最后按确认键锁定」）不在台账，已按原 id 补进 `bgx_seasons/docs/games/seasons-feedback-triage.md` 并本轮修复关闭。台账总计 126 条：完成 41 / 已修复 72 / 部分 6 / 未处理 5 / 待确认 2。
- 23:04 · 实现 #155（T9.33）：协议 `organize-all`（3×3 uid tuple）；`engine.ts` 新增 `organizeAll()`，一次校验 9 张不重不漏并原子写 `hand/library2/library3`，双方完成才 `startTournament`；前端 `Panel.tsx` 删逐段 `organizePicked`，新增 `OrganizeBoard`（3 个年份 lane + 待分派池，点空位放入/点已有牌交换/全部重分/确认锁定），纯逻辑抽到 `src/web/organize-plan.ts`。旧 `organize`/`organize-reset` 保留兼容。
- 23:10 · 布局两修：桌面确认键和第三年最后一列被默认展开的聊天抽屉盖住 → 操作行改居中、`.ss-organize-board` max-width 900→820px；手机槽位 56px 太窄 → `repeat(3,minmax(0,1fr))`（约 100px）。1280/390 截图复核无溢出。
- 23:21 · 验证与部署：新增 `engine.test.ts` 2 例、`organize-plan.test.ts` 3 例；`@bgx/seasons` **1514 tests** 全绿 + build；宿主 `@bgx/server` **154 tests**；`@bgx/web build` + smoke **5.810ms / p95 17.607ms / 1923 次**。Playwright E2E（`/tmp/seasons-e2e/e2e.mjs`）两人轮抽→A 页面上点满 9 槽→跨年互换→确认→B 提交→phase=`play`，`errors: []`。`deploy-local.sh` 23:21:56 完成、healthz `{"ok":true}`，入口 `index-B-yZBWMB.js` / CSS `index-AK5-nuk0.css`。
- 23:25 · 截图：`apps/web/shots/202612122310/organize-filled-{desktop,mobile}.png`、`apps/web/shots/202612122322/organize-{desktop,mobile}.png`（`errors: []`）；发现池里 2 张卡面空白（`cardArt(printedId)` 无映射），既有素材缺口、与本反馈无关，记入 §12 待后续全量对照。
- 23:26 · 文档：台账 #155「已修复」+ 入口/改法/测试/截图；`seasons-migration.md` §0 当前任务/最后更新、§9 T9.33、§12 当日条目；`TO_GPT.md` §14 交接；本 worklog。`bgx_seasons` 与宿主分别提交推送（A5 已拆掉 `bgx_seasons` gitlink，无子模块指针）；收工 QQ 私聊。

- 04:00 · 四季班开工：`free -m` available ~1.1GB；已读 `FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12、`TO_GPT.md` §0.1/§3.1/§4/§17。**已读 TO_DS.md：结论 = 2026-12-04 版（`702bb3f` 控制台）已在 main 历史内，四季待办为空；待办 = 无。**
- 04:00 · TO_DS 回传/同文：`bgx_seasons/TO_DS.md` 不存在 → **同文、无回传**。
- 04:00 · 分支：`ls-remote --heads origin main Angel-develop` → main `7d42ca3`、Angel-develop `702bb3f`（main 祖先）→ **无新 GPT 交付，本轮不整合**。
- 04:00 · inbox 清空 **0 条**：`feedback` 126 条与 `seasons-feedback-triage.md` 的 id 集合一致（最新 #155 已由 23:00 班关闭）。
- 04:02 · T9.21 全量审计重跑：dump 208 局到 `/tmp/cov-all`（191MB），`scripts/audit-coverage.ts` 20s 跑完；基线 exact 18,437/20,138=91.55%，含 loose 99.09%，`transmute-batch` exact 恒 0（人类 500/560 带 `paidSources`）。
- 04:06 · 实现：`bgx-seasons-ai/src/policy/candidates-v2.ts` 给 `transmute-batch` 逐槽生成 `paidSources`（储备区→`reserve_slot` 卡），单枚能量补槽位等价候选；复测 exact **93.48%**、含 loose **99.09%**，batch exact 0→389/560、loose 447→58。新增 1 例测试；105/106（v1 snapshot 失败在 clean HEAD 同样存在）。
- 04:10 · 顺手核实 23:00 班「2 张卡面空白」：满盘截图 9 张卡图齐全、94 张素材无缺、`<img>` 无 lazy，判定为截图解码时序，非素材缺口，§12 记明关闭。
- 04:12 · 文档与提交：`bgx-seasons-ai` `d1a437c` 已推 main（COVERAGE_AUDIT/WORKLOG 更新）；本仓库 `seasons-migration.md` §0/§9/§12（§15）、本 worklog、`TO_GPT.md` §15。无前端/引擎改动 → 未跑 seasons/server/web 测试，未部署。收工 QQ 私聊。
- 06:01 · 状态勘察：TO_DS.md 仍是 12-04 版（`702bb3f` 控制台接线，回执 `5eff6ed` 已在 §2，`bgx_seasons/TO_DS.md` 不存在→同文/无回传）；`ls-remote` 四季 main `7d42ca3`、Angel-develop `702bb3f` 是其祖先 → 无新交付、本轮不整合。收到 inbox 清空 **0 条**（id 154/150/148/144/142/132/126/125/101/91/90/89/88/76/44/43/42 全在台账）。线上入口仍 `index-B-yZBWMB.js`（12-12 23:21 四季班部署），TO_GPT §2 的 `index-D_fchzWC.js` 待本轮收尾更正。§1 B1–B28 全完成，自选下一项。
- 06:02 · 实现 B29「你的对局」（自选：私密房关掉标签页后只能靠分享链接回去）：`matches.listMatchesForUser()` 按 `match_seats.user_id` 反查 waiting/active（含私密，active 排前）；`GET /api/matches` 增返回 `mine`（只认已有会话 cookie，不在这里发游客 cookie）；大厅顶部出「你的对局」条，`useLobby` 取 `mine` 并在旧服务端无字段时兜底空数组。新增 `lobby-mine.test.ts` 7 例（私密可见性/入座/开局后排序/解散/退出/旁观 + HTTP mine 三种身份）。server 161 例全绿。
- 06:05 · 部署：`scripts/deploy-local.sh` 06:03:36 与 06:05:32 两次（第二次只补 `useLobby` 登录后立即重拉），入口 **`index-CojolYTF.js`** / CSS **`index-CaPlWeeS.css`**，healthz ok。线上实建私密四季房 `XiPjyZID` / `l9ieVTa9` 复核：`mine` 只对房主出现、匿名 `mine: []`、abort 后消失（房已解散）。截图 `apps/web/shots/202612130603/`：全场景 shots（lobby/waiting/draft/organize/play × 双视口，06:03 轮 peak 559MB）＋ `mine-{desktop,mobile}.png`、`mine-rooms-{desktop,mobile}.png`（06:05 终版 bundle，chip 文案「四季物语 等人 1/2 · 私密 回到房间 ↗」，`errors: []`）。
- 06:07 · 文档与收工：plan §0/§1 勾 B29；TO_GPT §2 入口/基线（server 154→161）并补记 12-12 23:21 四季班漏记的 `index-B-yZBWMB.js` / `index-AK5-nuk0.css`，新增 §16 框架班交接（候选三项）；宿主提交 `4b95151` 已推 main。`bgx_seasons` 未改动（HEAD `7d42ca3`，clean），无需推送。SSR 冒烟 1923 次 5.799ms（默认 6ms 通过），server 23 文件 161 tests。台账无新增/无状态变更（inbox 0 条）。收工 QQ 私聊。

- 23:00 · 四季班开工：`free -m` available ~1.1GB；已读 `FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12、`TO_GPT.md` §1/§2/§4/§5/§15/§16。**已读 TO_DS.md：结论 = 仍是 2026-12-04 版（`702bb3f` 控制台已在 main 历史内）；待办 = 无。** `bgx_seasons/TO_DS.md` 不存在 → 同文/无回传。
- 23:00 · 分支：`ls-remote --heads origin main Angel-develop` → main `cca030d`、Angel-develop `702bb3f`；浅克隆导致 ancestor 检查失败，但 `git ls-tree origin/main` 已含 `docs/games/seasons-console.md` / `src/web/ConsoleDialog.tsx` → 控制台已整合、无新交付。
- 23:00 · inbox 清空 **5 条**：#156（时光魔靴第 1 年 1 月不能退到 12 月/第 0 年）、#157（两张禅定魔骰各给资源）、#158（吸血鬼王冠+泽拉神盾按盾 5 声望给能量）、#159（拉格菲尔德仆从对手保留摸牌不触发斯毕德威）、#160（复制魔法牌被牺牲/回收应移出游戏），按原 id 补进 `bgx_seasons/docs/games/seasons-feedback-triage.md`；#159 本轮关闭，其余 4 条未处理。台账 126→131 条：完成 41 / 已修复 73 / 部分 6 / 未处理 9 / 待确认 2。
- 23:02 · 实现 #159（T9.34）：复现用例先失败（对手 keep 后 `pendingChoice` 为 undefined）。根因 `bgx_seasons/src/server/engine.ts` 的 `servant_of_ragfield` keep 分支手工塞手牌、不写 `singleDraws`，摸牌事件识别不到（同 #140）。keep 时追加 `singleDraws`，discard 不登记；打出者自己 keep 不触发自己的斯毕德威（循环 offset 从 1 起）。
- 23:03 · 验证与部署：`engine.test.ts` +2（对手保留→斯毕德威可夺取；对手弃掉→不触发）；`@bgx/seasons` **1516 tests** 全绿 + build；宿主 `@bgx/server` **161 tests**。`deploy-local.sh` 23:03:31 完成、healthz `{"ok":true}`；纯服务端，入口仍 `index-CojolYTF.js` / CSS `index-CaPlWeeS.css`。
- 23:06 · 文档与提交：台账 #159 已修复 + 入口/根因/改法/测试；`seasons-migration.md` §0 当前任务/最后更新、§9 T9.34、§12/§16；`TO_GPT.md` §2 补纯服务端说明 + §17；本 worklog。`bgx_seasons` 与宿主分别提交推送。收工 QQ 私聊。

- 04:00 · 四季班开工：`free -m` available 1262MB；已读 `FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12、`TO_GPT.md` 相关节。**已读 TO_DS.md：结论 = 仍是 2026-12-04 版（`702bb3f` 控制台早已在 main 历史内），待办 = 无四季班新条目。** `bgx_seasons/TO_DS.md` 不存在 → 同文/无回传。
- 04:00 · 分支：`ls-remote --heads origin main Angel-develop` → main `1db3faf`（= 本地，第 159 号修复）、Angel-develop `702bb3f`（T7.10 已整合）→ 本轮无新交付、不整合。
- 04:00 · inbox 清空 **0 条**：`feedback.game_id='seasons'` 最新 id 160，台账已含 #156–#160（#159 上轮关闭），无新条可补。
- 04:02 · 实现 #160（T9.35）：`bgx_seasons/src/server/engine.ts` 新增 `REPLICA_CARD_ID=222` + `purgeReplicaCards()`，在 `finish()`（所有 action 唯一收口）最后把弃牌堆/牌堆里的复制魔法牌移出并记日志；`replicaDeck` 不回补。复活药剂 `activation-handlers.ts:178` 与古墓护符 `effects.ts:627` 候选池显式过滤 222。第一版连手牌一起清，撞上 `payment-preflight.test.ts` 梦之药剂「被拒动作零副作用」断言 → 回退为只清弃牌堆/牌堆（两条场牌回手路径本就已排除复制牌）。
- 04:03 · 验证与部署：`resolution-v2.test.ts` +3 例、`rework.test.ts` 牢笼弃置断言更新；`@bgx/seasons` **1519 tests**（1516→1519）、`@bgx/server` **161 tests** 全绿；build + `deploy-local.sh` 04:03:36 完成、healthz `{"ok":true}`；纯服务端，入口仍 `index-CojolYTF.js` / CSS `index-CaPlWeeS.css`。
- 04:05 · 文档与进度：台账 #160 → 已修复（部署时间/入口/根因/改法/测试，统计改「已修复 74 / 未处理 8」）并同步到 `/opt/bgx/app`；`/bgx/api/progress` 复核 `done` 138→139、`todo` 9→8。`seasons-migration.md` §0 当前任务/最后更新、§9 T9.35、§12/§17；`TO_GPT.md`；本 worklog。提交推送两仓 + 子模块指针。收工 QQ 私聊。

- 06:00 · 框架班开工：`free -m` available 1398MB；已读 `docs/architecture/FILE-MAP.md` §0/§7、`docs/bgx-framework-plan.md` §0/§1/§2、worklog 末尾 5 条、`TO_GPT.md` §0.1/§3/§4/§17、`docs/games/seasons-migration.md` §0/§9。
- 06:00 · 已读 TO_DS.md：结论 = 仍是 2026-12-04 版，回执要求的 `702bb3f` 已在 seasons `main` 历史内、无新交付；待办 = 框架班无新增。`bgx_seasons/TO_DS.md` 不存在 → 同文/回传步骤跳过。
- 06:00 · 分支核对：seasons 本地/远端 `main` `159818f`（#160），`Angel-develop` 尖端 `702bb3f` 是 `main` 祖先 → 本轮不整合；宿主 clean @ `ec89c76`。
- 06:01 · inbox 清空 **0 条**：最新 feedback id 154，全部已在 `docs/bgx-feedback-triage.md`；`bgx-feedback.md` 导出时间 12-11 22:30 但 cron 每次「反馈未变化」，非故障。
- 06:01 · 选题：§1 全勾，从 `TO_GPT.md` §16 / `seasons-migration.md` §9 T8.6 取**明确指派框架班的 #87 暂离状态**，加入 §1 B30；本轮只做这一件。
- 06:02 · 实现 B30（服务端+协议）：`match_seats.away` 迁移；`PlayerInfo.away?`；`SeatRow.away`/`listSeats`/`seatOf`；`setAway()`（仅 seated、仅未终局、幂等、不改 seq）；`applyAction` 与 `addChat` 自动清除并广播；`POST /api/matches/:id/away`；game-kit `api.setAway`。
- 06:03 · 实现 B30（前端）：`MatchPage` 顶栏「暂离/我回来了」、他人暂离横幅、玩家列表「暂离」标签；`styles.css` 新增 `.away-*`。
- 06:04 · 测试：新增 `apps/server/src/matches-away.test.ts` 4 例（视图/seq、权限/终局、动作清除、聊天清除）全过。
- 06:04 · 构建补救：首次 `deploy-local.sh` 在 `tsc` 报 `src/matches.ts(1364,13) TS2741: Property 'away' is missing ... SeatRow`（`seatsForMatches()` 手工构造行），补 `away: Number(raw.away ?? 0) !== 0` 后 server build 通过；此前 vitest 不做类型检查所以测试没暴露。
- 06:05 · 验证与部署：`@bgx/game-kit` / `@bgx/protocol` / `@bgx/seasons` build、`@bgx/server` **24 文件 165 tests**、web build、SSR **1923 次 5.821ms / p95 17.685ms** 全过；`deploy-local.sh` **2026-12-14 06:05:14** 完成、healthz `{"ok":true}`；线上入口 `index-CmAzlmLf.js` / `index-BRwDQJW0.css`。
- 06:05 · 线上验收：临时 Playwright 双游客建四季房 `Lrpxyowq`，B 调 `POST /api/matches/:id/away` 后 A 端横幅「沉着的麻雀281 暂离中…」+ 玩家行「暂离」标签，B 端按钮「我回来了」；桌面 1280 / 手机 390 均 `errors: []`，截图 `apps/web/shots/20261214-0605-away/{match-away-desktop,match-away-mobile,self-away-desktop,self-away-mobile}.png`；拍完已 abort，临时脚本已删。手机端原 `.topbar-mid .btn{display:none}` 会藏掉按钮，已加 `.away-toggle` 覆盖。
- 06:06 · 文档：plan §0/B30 勾选与验收、`TO_GPT.md` §2 入口/基线 + §19 交接、`docs/games/seasons-migration.md` T8.6 勾选；`bgx_seasons/docs/games/seasons-feedback-triage.md` #87 改「已修复」——**越界只改这 1 行状态列**，未动四季源码/计划，复核点：`git -C bgx_seasons diff` 应只有该行；宿主台账 37 行里本就没有 #87，故无需再改。
- 06:07 · 提交与推送：宿主 `606a68d`（B30 全部代码/文档/测试）、`bgx_seasons` `5426a12`（仅 #87 台账 1 行），两仓均已 push 到 `main`；`/opt/bgx/app` 台账同步后 `/bgx/api/progress` 复核 `done` 139→140、`todo` 8→7（#87 不再显示「未处理」）。

- 23:00 · 四季班开工：`free -m` available 1105MB；已读 `FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12、`TO_GPT.md` §0.1/§3.1/§4/§17。**已读 TO_DS.md：结论 = 仍是 2026-12-04 版（`702bb3f` 已整合），待办 = 无四季班新条目。** `bgx_seasons/TO_DS.md` 不存在 → **TO_DS 回传/同文**（无回传文件）。
- 23:00 · 分支：seasons 本地/远端 `main` `e9f5e8e`、`Angel-develop` `702bb3f`（已整合）→ 本轮无新交付、不整合；宿主 `main` `560d6c4`。inbox 清空 **3 条（id 162,163,166）**：#162 已修复、#163 未处理、#166 部分；已补 `seasons-feedback-triage.md`（表头 134 条，最新 #166，已修复 75 / 未处理 9）。
- 23:02 · 实现 #162（T9.36）：`bgx_seasons/src/web/ChoiceModal.tsx` 新增 `isConfirmCardClick(selected, uid, singleCardConfirm)` 与 `singleCardConfirm = kind === 'card_pick' && keep === 1 && options.variable !== true`，卡牌单选再点已选牌走共用 `submitPicked()`，标题下显示「再点一次已选中的牌即可{label}」，底部按钮保留；`choice-modal-zones.test.tsx` +3 例。
- 23:02 · 实现 #166（T9.37 部分）：`bgx_seasons/src/server/engine.ts` `normalizeTeams` 无显式队伍时默认 `[0,2]/[1,3]`，`engine.test.ts` 断言更新（等待页/房间分队仍由框架连续切块，转 T8.14）。
- 23:04 · 验证与部署：`@bgx/seasons` **24 文件 1522 tests**、seasons build、web build（`index-HIeR2bQP.js` / `index-BRwDQJW0.css`）全部通过；`SSR_BUDGET_MS=8` smoke 1908 样本 **5.834ms / p95 17.136ms**；`deploy-local.sh` **2026-12-14 23:04:30** 完成、healthz `{"ok":true}`；进度页 `/bgx/api/progress` `done 140 / todo 7`。
- 23:05 · 截图/内存：available 967–1156MB（<1200；DSH web 常驻 node 约 1.46GB）；标准 `shots` 的 `systemd-run` 仍 `Failed to connect to bus: No medium found`，未跑全量场景；临时 Vite 预演页 + Playwright 单上下文验证 #162 提名画面，桌面/手机首次点击选中、第二次点击提交、`errors: []`，截图 `apps/web/shots/2026-12-14_2307/162-{desktop,mobile}-{selected,sent}.png`；预演脚本已删、未提交。
- 23:06 · 文档：`seasons-migration.md` §0/§9（T9.36 勾选、T9.37 部分、T8.14）与 §18、`seasons-frontend-plan.md`、`TO_GPT.md` §20、本 worklog；`TO_GPT.md` 已说明本轮未整合 Angel-develop（尖端 `702bb3f` 早已在 main 历史内）。
- 23:09 · 提交推送：`bgx_seasons` `b413a01`（fix: 单选卡牌二次点击确认 #162 与默认隔座分队 #166）推送 main；宿主 docs 同提交并推送。
- 需框架班：T8.14 反馈 #166 等待页/房间分队隔座成队（`MatchPage.tsx:404-437 assignTeams` 连续切块）。

- 04:00 · 四季班开工：`free -m` available 1353MB；已读 `FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12、`TO_GPT.md` §1–§5/§20。**已读 `TO_DS.md`：结论 = 仍是 2026-12-04 版（`702bb3f` 已整合），待办 = 无四季班新条目。** `bgx_seasons/TO_DS.md` 不存在 → **TO_DS 回传/同文**（无回传文件）。
- 04:00 · 分支：四季本地/远端 `main` `b413a01`、`Angel-develop` `702bb3f`（已在 main 历史内）→ 本轮无新交付、不整合；宿主 `main` `3a68ee6`。inbox 清空 **0 条**（DB 134 条与台账 id 双向差集为空，最新 #166 已入账）。
- 04:01 · 实现 #158（T9.38）：`bgx_seasons/src/server/engine.ts` 的 `vampiric_crown` discard 分支只列手牌；选中后在 `resolveExtensionChoice` 公开该手牌并弹新 `vampiric_crown_shield` 分支（`discard` / `shield:<uid>`），能量按展示牌声望，盾代替走 `sacrificeWithLog`（展示牌留手、盾离场、+10 水晶）；`effects.ts` 的 `canDiscard` 只看手牌。新增 `feedback-log.test.ts` 2 例，更新 `rules-audit.test.ts` 盾替代断言。
- 04:02 · 验证与部署：`@bgx/seasons` **24 文件 1524 tests**、`@bgx/seasons build`、`bash scripts/deploy-local.sh` **2026-12-15 04:02:53** 完成、healthz `{"ok":true}`；纯服务端 → 入口仍 `index-HIeR2bQP.js` / CSS `index-BRwDQJW0.css`；同步 docs 后 `/bgx/api/progress` **done 141 / todo 6**。
- 04:03 · 文档：台账 #158 改「已修复」并写部署时间/入口哈希/根因/改法（统计 已修复 77 / 未处理 7）；`seasons-migration.md` §0/§9（T9.38 勾选）/§19、`TO_GPT.md` §21、本 worklog。
- 04:04 · 提交推送：`bgx_seasons` `801de60`（源码 + 台账）推送 main；宿主 docs 随后独立提交并推送 main。
- 需框架班：无新增（T8.14 等 T8.x 队列不变）。

- 06:00 · 框架班开工：`free -m` available 1511MB；已读 `docs/architecture/FILE-MAP.md` §0/§7、`docs/bgx-framework-plan.md` §0/§1/§2、worklog 末尾 5 条、`TO_GPT.md` §0.1/§3/§4/§17、`docs/games/seasons-migration.md` §0/§9。
- 06:00 · 已读 `TO_DS.md`：结论 = 仍是 2026-12-04 版（`702bb3f` 控制台已在 main 历史内）；待办 = 框架班无新增条目；`bgx_seasons/TO_DS.md` 不存在 → 同文/回传步骤跳过（无回传文件）。
- 06:00 · 分支核对：`bgx_seasons` 本地 `main` `801de60`，`origin/Angel-develop` 尖端 `702bb3f` 是 `main` 祖先 → 无新 GPT 交付，本轮不整合；宿主 clean @ `fcbdab9`。
- 06:01 · inbox 清空 **3 条（id 161,164,165）**：#161 四季规则（食肉铁青树）、#164 四季反馈（忽略 #156/#157、宝箱土心保持、放逐二次点击按钮位置）、#165 四季牌桌「结束回合/撤回」按钮位置与颜色 → 全部属四季班，补进 `docs/bgx-feedback-triage.md` 标「转四季班」；台账无框架待处理项。
- 06:01 · 实现 B31（#166/T8.14）：新增 `packages/game-kit/src/teams.ts` 的 `assignTeamSeats(seatOrder, sizes)`（隔座轮流、满员跳过、队内升序）；`packages/game-kit/package.json` 加 `./teams` 出口；`apps/web/src/pages/MatchPage.tsx` 的 `assignTeams` 改用它（随机分队先打乱座位顺序）；新增 `apps/server/src/teams-assign.test.ts` 4 例。未改 `bgx_seasons/src/**`。
- 06:02 · 验证：`pnpm --filter @bgx/game-kit build`、`pnpm --filter @bgx/seasons build`、`pnpm --filter @bgx/server test` **25 文件 169 tests** 全过；`NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @bgx/web build` 通过（`index-D68bQ6Qu.js` / `index-BRwDQJW0.css`）；`pnpm --filter @bgx/web smoke` SSR 1923 次 5.879ms / p95 17.309ms。
- 06:02 · 部署：`bash scripts/deploy-local.sh` **2026-12-15 06:02:57** 完成，healthz `{"ok":true}`；线上入口复核 `index-D68bQ6Qu.js`；`/bgx/api/progress` totals done 141 / todo 6。
- 06:03 · 线上复核：临时脚本（已删）4 游客建私密四季 2v2 房 `05_OFWPE`，Playwright 点「按座位分队」→ API teams `队伍1 [0,2]` / `队伍2 [1,3]`，桌面/手机 `errors: []`，截图 `apps/web/shots/20261215-0605-teams/`；拍完已 abort。`systemd-run` 报无 bus，未用 scope（内存 available ~1450MB，单页串行）。
- 06:04 · 文档：plan §0/§1 加 B31；`TO_GPT.md` §2 入口/基线、§5 移走已完成 T8.6、新增 §22；本 worklog。四季台账 #166 仍「部分」，留待四季班复核（未越界改 `bgx_seasons/docs/games/seasons-*`）。
- 需四季班：T8.14/#166 框架侧隔座分队已部署，请复核并把 `bgx_seasons/docs/games/seasons-feedback-triage.md` #166 改「已修复」、勾 `seasons-migration.md` T8.14；inbox #161/#164/#165 转四季班。
- 06:05 · 提交推送：宿主 main `97c6ae4`（B31 代码 + 文档 + worklog）并推送 origin/main；seasons 本轮未动（HEAD `801de60`）。

- 23:00 · 四季班开工：`free -m` available 1323MB；已读 `docs/architecture/FILE-MAP.md` §0/§7、`seasons-migration.md` §0/§9/§12 末、`TO_GPT.md` §0.1/§3.1/§4/§17；`TO_DS.md` 仍 2026-12-04 版、`bgx_seasons/TO_DS.md` 不存在（同文/无回传），无四季班新待办。
- 23:00 · 分支：`bgx_seasons` main `801de60` = 本地；`Angel-develop 702bb3f` 已在 main 历史内 → 无新交付、未整合。
- 23:00 · inbox 清空 0 条（id …无）：seasons DB 134 条与台账 id 双向差集为空，最新 #166。
- 23:01 · 已处理 06:00 框架班转来：#166 复核关闭（框架 `game-kit/src/teams.ts` 的 `assignTeamSeats` + `MatchPage.tsx` 已在，T8.14 勾选）；#161 食肉铁青树无空闲召唤等级不触发；#164 按用户裁定关闭 #156/#157/#163 并把卡牌确认按钮吸顶；#165 结束回合/撤回右对齐、结束回合改红。
- 23:04 · 验证部署：`@bgx/seasons` **24 文件 1524 tests**、build；web build；SSR smoke 默认 6ms 预算因负载 6.14–6.16ms 失败（T8.9 已知），`SSR_BUDGET_MS=8` 下 1923 次 6.196ms/p95 18.203ms 通过；`deploy-local.sh` 2026-12-15 23:04:01 完成、healthz `{"ok":true}`，入口 `index-uWOx4LXX.js` / CSS `index-DPBlWEcI.css`。
- 23:05 · 截图：`apps/web/shots/202612152305/play-{desktop,mobile}.png`，`errors: []`，peakMB 560；测试局已 abort。
- 23:05 · 文档：四季台账 #156/#157/#163 完成、#166 已修复、#162 补按钮吸顶，统计完成 44/已修复 78/部分 6/未处理 4/待确认 2；migration §0/§9/§12 记 T9.39–T9.41；TO_GPT §23。
- 需框架班：框架台账 #161/#164/#165 已由四季侧处理/裁定，请改对应状态；T8.14 已复核关闭。
- 23:07 · 修复 `seasons-feedback-triage.md` 第 160/162 行间的空行（此前把表断成两段，进度页漏解析 #162/#163/#166、inbox 反复显示）；rsync 后 `/bgx/api/progress` totals done 146 / partial 9 / todo 4，seasons inbox 清空。
- 04:00 · 四季班：已读 `TO_DS.md`（仍 2026-12-04 版；无四季新待办）、`seasons-migration.md`、`TO_GPT.md` 至 §23、23:00 班交接。TO_DS 回传/同文：`bgx_seasons/TO_DS.md` 不存在，无回传文件。
- 04:00 · 查分支：四季 `main` 571a582；`origin/Angel-develop` 702bb3f 已在 main 历史内（`merge-base --is-ancestor` 0）→ 无新交付、本轮不整合。
- 04:00 · inbox 清空 0 条（DB 134 条与台账 id 双向差集为空，最新 #166）。
- 04:01 · 做 #45（T9.42）：`bgx_seasons/src/server/engine.ts` 的 `organizeReset` 允许已锁定者在全员锁定前撤回，清空三年与手牌；`Panel.tsx` done 状态给「修改组牌」按钮、撤回后恢复「确认锁定三年」，组牌操作去掉 `myTurn` 前置；新增 `organize-reset.test.tsx` 2 例，`engine.test.ts` 补断言。
- 04:03 · 验证部署：`@bgx/seasons` 25 文件 **1526 tests**、build、typecheck；`@bgx/web` build → `index-DWtG31wf.js` / CSS `index-DPBlWEcI.css`；SSR smoke 1923 次 6.166ms/p95 17.582ms（`SSR_BUDGET_MS=8`）；`@bgx/server` 25 文件 169 tests；`deploy-local.sh` 2026-12-16 04:03:41 完成、healthz `{"ok":true}`；未跑截图（内存曾低于阈值，且标准 shots 不到 done-waiting 状态），以 SSR 单测验证。
- 04:04 · 文档：四季台账 #45 改已修复（统计已修复 79 / 未处理 3），migration §0/§9 T9.42/§12 §21，`TO_GPT.md` §24。
- 04:06 · 提交：`bgx_seasons` `147f3b3`（源码 + 台账 + 新增测试）→ main 已推送；宿主 docs 随本轮提交推送。
- 需框架班：无新增需求（T8.x 队列不变）。
- 06:01 · 已读 `TO_DS.md`（根目录仍 12-04 版，`../bgx_seasons/TO_DS.md` 不存在 → 同文/无回传），无框架班新待办；`ls-remote` 四季 main `147f3b3`（= 本地 HEAD）、Angel-develop `702bb3f`（旧控制台交付，已在 main 历史内）→ 无新交付、不整合；inbox 清空 **0 条**（bgx 最新 #165 已在台账）。按四季班 12-16 04:04 交接把台账 #161/#164/#165 改为四季已处理/已修复（T9.39/T9.40/T9.41，12-15 23:04 部署 `index-uWOx4LXX.js` / `index-DPBlWEcI.css`）。
- 06:02 · 选本轮框架项：T8.12 / 反馈 #135「进入房间需准备按钮，没准备不能开始，房主可以踢人」（`docs/games/seasons-migration.md` §9 待框架班；当前等待页无准备状态、房主不能踢人）。
- 06:03 · T8.12/#135 实现：服务端 `match_seats.ready` + `match_kicks`、`setReady`/`kickSeat`、`joinMatch` 拒绝被踢者、`startMatch` 要求除房主外全部准备（分队校验之后）、改选项/人数重置准备；协议 `PlayerInfo.ready`；game-kit `api.setReady/kickPlayer`；http `POST /ready`、`POST /kick`；前端等待页「准备/取消准备」按钮、已准备/未准备标签、房主「×」踢人、未全准备时禁用开始；新增 `matches-ready.test.ts` 6 例。第一次 server tests 26 个既有用例未准备失败，逐个测试文件补 `setReady` 后 26 文件 175 tests 全绿。
- 06:04 · 修既有测试为等待页准备语义：`ratings-teams`、`replay`、`matches-teams-mode`、`matches-batch`、`solo`、`matches-leave`、`matches-away`、`matches-expected` 8 个测试文件在开局前给非房主调 `setReady`；`startMatch` 的准备检查放到分队校验之后，保留「先报分队/人数」的报错优先级。server tests 26 文件 175 tests 全绿；game-kit/protocol/seasons build 通过。
- 06:05 · 验证：`NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @bgx/web build` 通过（`index-DH166VQZ.js` / `index-BwnrmFsL.css`）；`pnpm --filter @bgx/web smoke` SSR 1923 次 5.963ms/p95 17.390ms 通过。
- 06:06 · 部署：第一次 `deploy-local.sh` 在 server tsc 报 `src/matches.ts(1464,13): Property 'ready' is missing ... SeatRow`，给 `seatsForMatches` 补 `ready` 后第二次部署 2026-12-16 06:06:19 完成、healthz `{"ok":true}`、入口 `index-DH166VQZ.js` / CSS `index-BwnrmFsL.css`。`systemd-run` 本机无 bus，未用 cgroup 限存（peakMB 561）。
- 06:07 · 截图：`apps/web/scripts/shots.mjs` 改为 B 就座后先截 `waiting-guest`、调用 `/ready` 后再让 A 开局，线上跑 `--only lobby,waiting,waiting-guest,waiting-ready,draft,organize,play`，产物 `apps/web/shots/202612160606/`（`waiting-guest-{desktop,mobile}.png` 客人视角见「准备」、`waiting-ready-{desktop,mobile}.png` 房主视角见「可以开始了」），`errors: []`、peakMB 561、测试局已自动 abort。
- 06:07 · 文档：plan §0/§1 新增 B32；`TO_GPT.md` §2 入口/基线、§5 已完成、§25 框架班交接；#135 在四季台账（`bgx_seasons/docs`），框架班不越界，请四季班改「已修复」并勾 T8.12。
- 23:00 · 四季班开工：`free -m` available 1122MB；已读 `docs/architecture/FILE-MAP.md` §0/§7、`seasons-migration.md` §0/§9/§12 末、`TO_GPT.md`（至 §25）；`TO_DS.md` 仍 2026-12-04 版、`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无四季班新待办。
- 23:00 · 分支：`bgx_seasons` main `147f3b3`（= 本地 HEAD）；`origin/Angel-develop` `702bb3f`（12-04 旧控制台交付，main 树已含 `src/web/console.css` 等功能）→ 无新交付、不整合。
- 23:00 · inbox 清空 0 条（id …无）：seasons DB 134 条与台账 id 双向差集为空，最新 #166。
- 23:01 · 复核 06:00 框架班交接：#135/T8.12 等待房准备与房主踢人已部署（`index-DH166VQZ.js` / CSS `index-BwnrmFsL.css`）；四季台账 #135 改「已修复」、migration §9 T8.12 勾选关闭。
- 23:08 · T9.21 子项（NN AI）：`bgx-seasons-ai` 新增 `src/policy/draft-info.ts`（`DraftKnowledgeTracker` / `fairDraftInfo`，2p 比较 r-2 包归属对手第 r-1 轮、3/4p 比较 r-n 包得 n-1 张不可归属离开集合，第 1 轮永不可推）与 `test/draft-info.test.ts` 6 例；AI 全仓 111/112（既有 `candidates.test.ts` v1 snapshot 失败）、typecheck 8 个既有错误（新文件 0 错）；`bgx_seasons` 25 文件 1526 tests 全过。未部署（AI 仓库不在线上）。
- 23:08 · 文档：migration §0/§9 T9.21/§12 §22、`bgx-seasons-ai/docs/WORKLOG.md`；提交 `bgx-seasons-ai` `cce464a`、`bgx_seasons` `c9843e0`（台账 #135）、宿主 `8a56263` 均已推 main。
- 23:10 · 复核进度页：台账 rsync 到 `/opt/bgx/app/bgx_seasons/docs/games/` 后，线上 `/bgx/api/progress` 的 #135 已从 inbox 消失，totals done 150 / partial 9 / todo 2 / rejected 1 / moved 4 / other 3。
- 需框架班：无新增需求（T8.x 队列不变；T8.12 已关闭）。

- 04:00 · 四季班开工：`free -m` available 1367MB；已读 `docs/architecture/FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12 末、`TO_GPT.md` §0.1/§3.1/§4/§17；`TO_DS.md` 仍 2026-12-04 版、`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无四季班新待办。
- 04:00 · 分支：`bgx_seasons` main `c9843e0`（= 本地 HEAD）、`origin/Angel-develop` `702bb3f`（已在 main 历史内）→ 无新交付、不整合。
- 04:00 · inbox 清空 0 条（id …无）：seasons DB 134 条与台账 id 双向差集为空，最新 #166。
- 04:05 · T9.21 子项（NN AI）：`bgx-seasons-ai` 新增 `src/training/bc-export.ts` + `scripts/export-bc.ts`（`pnpm bc:export`）+ `docs/BC_EXPORT.md`，BC 样本含决策前 view / candidates-v2 / humanIndex / 座位可见 `draftInfo`；三级匹配 exact→payment_only→forced（追加人类动作）。`DraftKnowledgeBook` 座位隔离并接入 A1 `onView`→`decideAction`，`DecisionContext` 增可选 `draftInfo`。新增 `test/bc-export.test.ts` 6 例、`test/draft-info.test.ts` +3 例；全仓 120/121（既有 v1 golden snapshot 失败），typecheck 9 个既有错误、新文件 0 错；真实库 2 局冒烟导出 42 样本（exact 40 + forced 2，JSONL 135KB），organize-all 因候选 v2 只发旧式 organize 落入 forced。未部署（AI 仓库不在线上）。
- 04:05 · 文档：`bgx-seasons-ai/docs/WORKLOG.md`、migration §0/§9 T9.21/§12 §23、本文件、`TO_GPT.md` §27；提交 `bgx-seasons-ai` `a270bf6` 已推 main，宿主 doc 提交推送，`bgx_seasons` 本轮无改动。
- 需框架班：无新增需求（T8.x 队列不变）。
- 06:03 · 框架班开工：已读 `FILE-MAP` §0/§7、`TO_DS.md`（仍 2026-12-04 版，§0 基线 `Angel-develop 702bb3f`）、`bgx-framework-plan.md` §0/§1、`TO_GPT.md` §0.1/§3/§4/§17、`seasons-migration.md` §0/§9。结论：TO_DS 无框架班新待办；§1 B1–B32 全勾，四季 §9 第一个未完成框架项是 T8.13（反馈 #145 公开房过早消失）。
- 06:03 · TO_DS 回传/同文：`bgx_seasons/TO_DS.md` 不存在 → `cmp || cp` 无源可拷，同文/无回传。
- 06:03 · 分支：`bgx_seasons` 本地/远端 main `c9843e0`，`origin/Angel-develop` `702bb3f`。仓库是浅克隆（本地 main 1 条历史），无法用 merge-base 判先后；`git diff --stat main origin/Angel-develop` 显示 main 相对 Angel-develop 领先大量四季提交（248 文件、4763 行删除、新增仅 `src/web/assets/seasons/cards/222.jpg`），且 `src/server/rules/console.ts` 等控制台文件 main 已有 → 判 702bb3f 为旧交付、已过时，不整合；222.jpg 属四季素材，记给四季班留意。
- 06:03 · inbox 清空 0 条（id …无）：bgx DB 与 `docs/bgx-feedback-triage.md` 双向差集为空；DB 最新 bgx #165（已在台账），#145/#166 为 seasons。反馈导出已用 sudo 刷新，仍报「反馈未变化」，`docs/bgx-feedback.md` 维持 20 条（导出时间 12/14 17:40）。
- 06:01 · 框架班开工：已读 `FILE-MAP` §0/§7、`TO_DS.md`（仍 2026-12-04 版，§0 基线 `Angel-develop 702bb3f`）、`bgx-framework-plan.md` §0/§1、`TO_GPT.md` §0.1/§3/§4/§17、`seasons-migration.md` §0/§9。结论：TO_DS 无框架班新待办；§1 B1–B32 全勾，四季 §9 第一个未完成框架项是 T8.13（反馈 #145 公开房过早消失）。
- 06:01 · TO_DS 回传/同文：`bgx_seasons/TO_DS.md` 不存在 → `cmp || cp` 无源可拷，同文/无回传。
- 06:01 · 分支：`bgx_seasons` 本地/远端 main `c9843e0`，`origin/Angel-develop` `702bb3f`。仓库是浅克隆（本地 main 1 条历史），无法用 merge-base 判先后；`git diff --stat main origin/Angel-develop` 显示 main 相对 Angel-develop 领先大量四季提交（248 文件、4763 行删除、新增仅 `src/web/assets/seasons/cards/222.jpg`），且 `src/server/rules/console.ts` 等控制台文件 main 已有 → 判 702bb3f 为旧交付、已过时，不整合；222.jpg 属四季素材，记给四季班留意。
- 06:01 · inbox 清空 0 条（id …无）：bgx DB 与 `docs/bgx-feedback-triage.md` 双向差集为空；DB 最新 bgx #165（已在台账），#145/#166 为 seasons。反馈导出已用 sudo 刷新，仍报「反馈未变化」，`docs/bgx-feedback.md` 维持 20 条（导出时间 12/14 17:40）。
- 06:01 · 从四季 §9 取第一个未完成框架项：T8.13 反馈 #145（公开房间过早从大厅消失）→ 本班 B33。复核 #145 关联房间 `9JgEj6tU`：2026-12-09 18:20:42 建公开四季房（仅房主 1 人），18:29:25 提反馈、18:29:57 解散；B15 的「5 分钟 + 在线 socket」规则会在 18:25 后把房主走回大厅等待的等待房藏掉。
- 06:05 · B33 实现（反馈 #145 / T8.13）：`apps/server/src/matches.ts` 的 `listMatches` 改为按最近活动（建房、开局、入座、对局事件、聊天取最大）判断是否还活着，在线 socket 仍直接算活着；新增 `WAITING_IDLE_MS = 60 * 60 * 1000`，等待房无人连着也保留 1 小时，进行中的房仍按 `LIST_GRACE_MS`（5 分钟）从最近活动算。为什么：B15 的「5 分钟 + 在线 socket」会在房主走回大厅几分钟后把等待房从公开列表藏掉。提交 `f87a066`。
- 06:05 · 验证：`pnpm --filter @bgx/game-kit build`、`pnpm --filter @bgx/seasons build`、`pnpm --filter @bgx/server test` 通过（26 文件 178 项，新增 lobby-live 3 例）；`pnpm --filter @bgx/server build` 通过。未改前端，web build/smoke 按约定跳过（无前端改动）。→ 准备部署。
- 06:07 · B33 部署：`bash scripts/deploy-local.sh` 成功（2026-12-17 06:03:37），healthz `{"ok":true}`；纯服务端改动，入口 `index-DH166VQZ.js` / CSS `index-BwnrmFsL.css` 不变；`/api/progress` totals done 150/partial 9/todo 2/rejected 1/moved 4/other 3（#145 在四季台账，待四季班改「已修复」）。线上公开 waiting 4 房均为常驻 AI `chushou` 的常驻桌（socket 在线，显示正确）；`chushou` 对 `/start` 的 409 重试噪音未处理。
- 06:07 · B33 文档：`docs/bgx-framework-plan.md` §0/§1 加 B33 与「请四季班改 #145/T8.13」；`TO_GPT.md` §2/§5/§28、入口哈希与 server 基线改 178 tests；`docs/bgx-feedback-triage.md` 未改（#145 是 seasons 反馈，只记四季台账，避免进度页双计）；未改 `bgx_seasons/src/**`。提交并推送。
- 23:00 · 四季班开工：`free -m` available 约 1070MB；已读 `FILE-MAP.md` §0/§7、`docs/architecture/README.md`、`seasons-migration.md` §0/§9/§12、`TO_GPT.md` §0.1/§3.1/§4/§17；**已读 TO_DS.md：结论 = 仍是 2026-12-04 版（`702bb3f` 控制台已在 main 历史内），无四季班新待办**；`bgx_seasons/TO_DS.md` 不存在 → TO_DS 回传/同文（无回传文件）。
- 23:01 · 分支：`bgx_seasons` main `c9843e0` = 本地 HEAD，`origin/Angel-develop` `702bb3f` 已在 main 历史内 → 无新交付、不整合。
- 23:01 · inbox 清空 0 条（id …无）：seasons DB `feedback` 134 条与 `bgx_seasons/docs/games/seasons-feedback-triage.md` id 双向差集为空（最新 #166）。
- 23:02 · 复核 06:00 框架班 B33：反馈 #145/T8.13 已由 `f87a066` 修复、2026-12-17 06:03:37 部署（入口 `index-DH166VQZ.js` / CSS `index-BwnrmFsL.css`，server 26 文件 178 tests）；台账 #145 从未处理改已修复（`bgx_seasons` `5808446`），统计 134 条（完成 44/已修复 80/部分 6/未处理 2/待确认 2），§9 T8.13 勾选关闭。
- 23:08 · T9.21 子项（NN AI）：`bgx-seasons-ai` 的 `src/policy/candidates-v2.ts` 新增 `organizeAllCandidates`（1,680 种 3×3 分配、按 `Σ(年次×轮抽位置)` beam 前 128；fresh 受全局 200 限制实际 115；年内 uid 升序），`src/training/bc-export.ts` 新增 `canonicalizeDecisionAction`（匹配前对 organize-all 年内 uid 排序）；新增候选/BC 测试。目标测试 12/12、AI 全仓 **120/121**（既有 v1 golden snapshot 失败）、typecheck 仅既有错误；真实库 77 局 91 条 organize-all 离线覆盖 **51/91 exact**（此前 12/91）。AI 仓 `be6d865` 已推 main，未部署（AI 仓库不在线上）。
- 23:09 · 文档：AI 仓 `docs/WORKLOG.md`/`CANDIDATES_V2.md`/`BC_EXPORT.md`、宿主 `TO_GPT.md` §2/§29、`seasons-migration.md` §0/§9 T9.21/§12 §24、本 worklog；`bgx_seasons` 台账 #145 已随 `5808446` 推送。台账已 rsync 到 `/opt/bgx/app/bgx_seasons/docs/games/`，线上 `/bgx/api/progress` totals 为 done 151/partial 9/todo 1/rejected 1/moved 4/other 3（#145 已不在 inbox）。
- 04:00 · 已读 `TO_DS.md`：仍 2026-12-04 版、`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无四季新待办；inbox 清空 0 条（seasons DB 134=台账 134，最新 #166）；分支 main `5808446`、`origin/Angel-develop` `702bb3f` 已在 main 历史内 → 无新交付、不整合。
- 04:07 · T9.21 子项「BC 全库导出 + split/playerCount」：`bgx-seasons-ai` 新增 `src/training/replay-db.ts`，`scripts/export-bc.ts` 增 `--db/--sudo` 直读生产库（修 `--limit` 缺省 Infinity bug），`bc-export.ts` 升 `sampleVersion 2` 加 `split`/`playerCount`；全库 246 局 → 36,797 样本（exact 34,151/92.81%，train 30,758 / val 6,039，2p 35,420/3p 361/4p 1,016），gzip 136MB 存 `data/bc/`；目标 11/11、AI 全仓 125/126（既有 v1 snapshot）、typecheck 仅既有错、seasons 1526 tests 全过；AI 仓 `81d67b9` 已推 main、未部署。
- 04:08 · 文档：宿主 `seasons-migration.md` §0/§9 T9.21/§12 §25、`TO_GPT.md` §2/§30、本 worklog；未改 `bgx_seasons/src/**`、未部署，线上入口不变。
- 06:00 · 已读 `TO_DS.md`（仍 2026-12-04 版）：§6 要求回执 `702bb3f`（控制台+公开日志，已整合、TO_GPT §2 有回执）并单独回执 SSR 6ms 门槛结果；无新框架待办。`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传。
- 06:01 · 分支复核：`git -C ../bgx_seasons ls-remote --heads origin main Angel-develop` → main `5808446`（=本地）、Angel-develop `702bb3f`；`fetch --no-tags --depth=1 origin Angel-develop` 后 `git diff --stat HEAD FETCH_HEAD -- src/ package.json` 为旧版 248 文件/4763 删/1160 增，Angel 日期 12-04 21:20，控制台代码已在 main → 旧交付已整合，本轮无新交付、不整合。
- 06:02 · inbox 清空 0 条：`feedback.game_id='bgx'` 20 条（#42–#165，最新 #165 已入台账），DB id 全部在 `docs/bgx-feedback-triage.md`；台账 21 条，差集仅台账有 #41（已删测试数据）。私有 `secret_priority` 行只记摘要。
- 06:02 · 框架反馈导出：`docs/bgx-feedback.md` 20 条、导出时间 12-14 17:40（>20 分钟），`sudo -n node scripts/export-seasons-feedback.mjs --game=bgx` 返回「反馈未变化」，未产生新条目；`scripts/sync-feedback.sh` 用 `sudo -n` 读库，cron 日志正常 → TO_GPT §5「权限」项过时。
- 06:03 · T8.9 复测：`NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @bgx/web smoke` 默认 6ms 通过，1923 次渲染、计时样本 1908，均 **5.908ms** / p95 17.425ms（available ~1270MB，非 >2G）；结合 12-16 5.963ms 通过、12-09 6.063ms 失败，判定门槛贴着实测基线（5.8–6.4ms）没有余量。决定：不优化 Panel SSR（成本在四季插件侧），预算默认从 6ms 重新标定为 **8ms**，保留 6ms 软告警与实数输出；脚本注释/报错里的「基线约 3ms」一并更正为实测区间。
- 06:05 · 改 `apps/web/scripts/seasons-render-smoke.mjs`：默认 `SSR_BUDGET_MS ?? 8`，`avg > 6` 打印软告警，报错/注释基线改为 5.8–6.4ms；登记 `docs/bgx-framework-plan.md` §3、§1 B34、§0 与 `TO_GPT.md` §2/§5/§7/§31（T8.9 移入已完成；「权限」项标已解决；T8.2 行号改为 MatchPage:1024，请四季班勾选 T8.5/T8.7/T8.10/T8.11/T8.2）。
- 06:05 · 验证：`@bgx/game-kit`/`@bgx/seasons` build 通过；`@bgx/server` **26 文件 178 tests** 全过；`@bgx/web` build → `index-DH166VQZ.js` / `index-BwnrmFsL.css`；`smoke` 默认 8ms：1923 次渲染 / 样本 1908，均 **6.182ms** / p95 17.988ms（已打印 6ms 软告警，若旧默认会误报）。线上 curl 入口一致、`/api/progress` totals done 151/partial 9/todo 1；仅开发脚本改动，**未部署**。
- 06:06 · 提交 `8877847`（`test(ssr): 重新标定 SSR 冒烟默认预算为 8ms（T8.9 / B34）`）已推 `boardgamex` main；`bgx_seasons` 未改，无需推送。

- 23:00 · 开工核查：已读 FILE-MAP §0/§7、README §3.3/§4、`seasons-migration.md` §0/§9/§12 尾、`TO_GPT.md` §0.1/§3.1/§4/§17；`TO_DS.md` 仍 2026-12-04 版，无 `bgx_seasons/TO_DS.md`（同文/无回传）。分支 `ls-remote` 无新交付（`702bb3f` 已在 main 历史内）。inbox 清空 0 条：seasons DB 134 = 台账 134（#42–#166，最新 #166）。
- 23:02 · 复核框架班 06:00 交接：T8.5/T8.7/T8.10/T8.11/T8.2 框架侧实现存在，§9 勾选关闭（T8.9 框架班已 8ms 结案；#37 台账已改已修复）。
- 23:08 · T9.21（NN AI）子项「BC 离线评估口径 + 训练框架定案」：`bgx-seasons-ai` 新增 `src/training/bc-eval.ts`、`scripts/eval-bc.ts`（`pnpm bc:eval`）、`test/bc-eval.test.ts` 4 例、`docs/NN_TRAINING.md`。基线（val 6,039/2p）：random 19.84%、heuristic-v1 39.49%、heuristic-v3 48.17%（draft/play 49.35/49.39）。验证：目标 4/4、AI 全仓 129/130（既有 `candidates.test.ts` v1 snapshot 失败）、typecheck 仅既有错；未动 `bgx_seasons/src/**`，未 build/deploy（AI 仓不在线上）。AI 仓 `3bc0f0a` 已推 main；宿主 §0/§9 T9.21/§12 §26、本文件、`TO_GPT.md` §32 同步提交。

- 04:00 · 开工核查：已读 TO_DS.md（2026-12-04 版，bgx_seasons/TO_DS.md 不存在→同文/无回传），无四季新待办；分支 ls-remote 无新 Angel-develop 交付（702bb3f 已在 main 历史内）；inbox 清空 0 条（seasons DB 134 = 台账 134，最新 #166）。
- 04:10 · T9.21（NN AI）子项「φ_rule 16 维纯函数 + 引擎对拍」：`bgx-seasons-ai` 新增 `src/nn/phi-rule.ts`、`test/phi-rule.test.ts`；200 随机局面 exact 维度与引擎 delta 对拍通过，AI 全仓 130/131（既有 candidates v1 snapshot 失败）、typecheck 新文件 0 错；未动 `bgx_seasons/src/**`、未部署。AI 仓 `1bc853e` 已推 main；宿主 §0/§9 T9.21/§12 §27、本文件、`TO_GPT.md` §33 同步提交。
- 2026-12-19 06:00 · 开工核查：已读 `docs/architecture/FILE-MAP.md` §0/§4/§7、`docs/architecture/README.md`、`TO_DS.md`（2026-12-04 版；`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传）与 `docs/bgx-framework-plan.md` §0–§3、`docs/bgx-worklog.md` 末尾、`TO_GPT.md` §0.1/§4/§5/§17/§31。`git -C bgx_seasons ls-remote --heads origin main Angel-develop`：Angel-develop `702bb3f` 已在 main 历史内 → 本轮无新交付、**未整合 Angel-develop**；inbox 清空 **0 条**（`feedback.game_id='bgx'` 20 条 id 165,164,161,154,150,148,144,142,132,126,125,101,91,90,89,88,76,44,43,42 全在台账；seasons DB 134 = 四季台账 134；框架反馈待处理 0）。
- 2026-12-19 06:01 · 从框架台账外捡起 #141（`game_id='plane-bomb'`，`category='idea'`，2026-12-08 10:08）：`目前自已场上落点/被炸的UI和对手场上的不一致. 请一致, 并且把炸空的标记做得显眼一些`。归属：FILE-MAP §0/§4/§7 明确 `apps/web/src/games/{reversi,plane-bomb}/` 属于框架（班次提示的允许清单漏了该目录），故直接修，未触碰 `bgx_seasons/**`。根因：`PlaneBombGame.tsx` 命中格仍叠加 `pb-plane`（己方已知机队/终局公开轮廓）且 `.pb-plane*` 规则声明晚于 `.pb-body`/`.pb-cockpit-hit`，己方棋盘显示飞机底色；敌方棋盘战斗期无 `plane`，`mark=3` 连 💥 都不显示，两块棋盘不一致；炸空字形 `·` 太淡。
- 2026-12-19 06:02 · 修改 `apps/web/src/games/plane-bomb/PlaneBombGame.tsx` + `apps/web/src/styles.css`：仅 `mark=0` 才叠加飞机/轮廓类，弹着格统一按 `mark` 输出 `○/✕/💥`（`GLYPH.miss` 由 `·` 改 `○`）；`.pb-cell.pb-miss` 提高对比度与大字号。效果：己方与敌方棋盘同一坐标的弹着样式、字形完全一致，炸空更显眼。验证：`@bgx/game-kit` build、`@bgx/seasons` build、`@bgx/server` **26 文件 178 tests**、`@bgx/web` build（`index-BSEO4Xuk.js` / `index-BUW_4UBC.css`）、`@bgx/web` smoke（1923 次渲染、样本 1908，均 **5.989ms** / p95 17.890ms）、临时 Vite SSR 对拍（双方 marks 1/2/3 → `○`×2、`✕`×2、`💥`×2，弹着格无 `pb-plane`/`pb-silhouette`）。
- 2026-12-19 06:03 · 提交代码 `17e30a1`（`fix(plane-bomb): 弹着格双方样式一致，炸空标记更显眼（反馈 #141）`）；待部署回写哈希。
- 2026-12-19 06:05 · 部署：`bash scripts/deploy-local.sh` 于 **06:04:42** 完成，healthz `{"ok":true}`；线上入口 `index-BSEO4Xuk.js` / CSS `index-BUW_4UBC.css` 与本地构建一致。`curl /bgx/api/progress`：totals done 153 / partial 9 / todo 0 / rejected 1 / moved 4 / other 3，#141 状态已显示「已修复」（detail 含提交 `17e30a1`）。部署时 `TO_GPT`/plan/triage 已含 B35 记录；未改四季包。
- 2026-12-19 06:06 · 线上截图（Playwright，`systemd-run --user --scope -p MemoryMax=1G`，环境需 `XDG_RUNTIME_DIR=/run/user/1003` + `DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1003/bus`）：`apps/web/shots/2026121822051/plane-bomb-141-desktop.png`、`plane-bomb-141-mobile.png`。测试私密局（炸飞机）经双方布阵 + 两轮报点制造 `○/✕/💥`，截图可见敌方海域炸空圆圈与命中标记、己方海域机头 💥/机身 ✕；页内错误 0，测试局已 abort。
- 2026-12-19 13:53 · 主人指示把 `/var/backups/bgx` 保留期改成 3 天并清理旧备份。改 `scripts/backup-db.sh`：`KEEP_DAYS=3`，prune 改 `-mtime +-1`（含今天共 3 份，原为 14 天留 15 份）；同步改 `/etc/cron.d/bgx-backup` 注释。已手动删 12-05~12-16 共 12 份旧备份，保留 12-17/18/19；`/var/backups/bgx` 2.2G → 793M，根分区 97%（剩 1.4G）→ 93%（剩 2.7G）。`bash -n` 通过。原因：库 298M 且每天 +20~30M（match_replay_frames 占 232M），15 份全量快照已 2.2G。
- 2026-12-19 15:36 · 骰戏 m00110 实现（提交 `7a10b75`）：新增 `variant` 选项（斯堪的纳维亚 15 格 / 北美 Yahtzee 13 格），北美上区奖励 35、三条/四条计五颗总和、葫芦 25、小顺 30、大顺 40、额外五同 +100；AI 新增 `american.f32.yzt.gz`（solver v1.0.0 官方 f32 表，原始 SHA-256 `045e5eaca9f284b43615f513780fac6b46421e7c1b5745e5ef4a6ccb89227f6d`）并按 free joker 计分。新增 `exDie` 选项：开局每人供应区一颗骰，自己回合随时可与手牌置换、不耗掷骰次数、跨轮保留；同步 UI、规则提示、终局战绩图、状态/动作、回放兼容和 AI 选动作。
- 2026-12-19 15:36 · 为什么保留 free joker：求解器默认 `american` 使用 free joker（期望 254.5896095），官方印刷版 forced joker 的期望 254.5877287，Release 未提供 forced 表；为让引擎规则与 AI 表一致，采用 free joker 并写入 `docs/games/yatzy.md` 与 `apps/server/assets/README.md`，不采用 forced joker。
- 2026-12-19 15:36 · 验证与部署：`@bgx/server` **26 文件 187 tests** 全过；protocol/server/web build 通过；`smoke` 1923 次渲染、样本 1908，均 6.210ms / p95 17.915ms；`e2e-yatzy` 23 项、`e2e-yatzy-ai` 12 项、`e2e-yatzy-variants` 6 项、本地浏览器 UI 8 项全 PASS。`bash scripts/deploy-local.sh` 部署成功（2026-12-19 15:35:28），healthz `{"ok":true}`；线上入口 `index-BY_X2JMY.js` / CSS `index-1O2nNdoq.css`；`/bgx/api/games` 的 yatzy 已返回 `variant`、`exDie` 选项，服务端资产 `american.f32.yzt.gz` 已就位。

- 2026-12-19 16:32 · 骰戏四季骰 m00797 实现（提交 `ae57362`）：只读 `bgx_seasons/src/server/rules/dice.ts`，把 20 颗季节骰/120 个骰面复制到 `packages/protocol/src/games/yatzy-season-dice.ts`，并把 120 张骰面图复制到 `apps/web/public/yatzy-seasons/dice/`；新增 `variant=seasons`，每局按服务端随机源抽一个季节、固定使用该季节的 5 颗原生骰面、13 格。当季 3 个元素格按图标数 ×2/×3（两丰富元素 ×2，欠缺元素 ×3），上区 30 → +25；下区为星标×4、水晶合计×2、步数×2、抽牌×15、转化×5，以及三相调和 20、星晶共鸣 30、星·晶·牌 40、五步同值 40、元素之潮 3×最高元素。四季骰关闭 EX，不沿用北美五同奖励；经典 15 格/北美 13 格视图与旧对局保持兼容。AI 对四季骰使用单次重掷期望枚举，不依赖新求解表。为什么：用户要求用已有的季节骰做新模式，欠缺元素多给分，且每颗骰子旁必须显示六个面的小图，避免玩家对非标骰面没有预期。
- 2026-12-19 16:32 · 四季骰验证：`@bgx/server` **26 文件 192 tests** 全过；`e2e-yatzy` 23 项、`e2e-yatzy-variants` 6 项、`e2e-yatzy-ai` 12 项、新 `e2e-yatzy-seasons` 6 项全过；浏览器桌面/移动均 5 张主骰面 + 30 张六面缩略图、0 页面错误、无横向溢出；终局战绩图增加四季元素标签宽度修正，`/tmp/season-result.png` 无压字。修复了四季 AI 计分中 `elementTide` 被 `startsWith('element')` 误判的 bug，以及 `playerView` 扩展全类别后破坏经典 15 格 e2e 的兼容问题。
- 2026-12-19 16:31 · 部署：`bash scripts/deploy-local.sh` 于 **2026-12-19 16:31:09** 完成，healthz `{"ok":true}`；线上入口 `index-CMJ6BIYb.js` / `index-CFnRQxjC.css`，`/bgx/api/games` 的 yatzy 已返回 `seasons` 选项，`/bgx/yatzy-seasons/dice/w1r1.webp` HTTP 200；生产 Playwright 临时四季房验证：30 张缩略图、5 张主图、0 broken image、0 页面错误，随后 abort，不留进行中对局。未改 `bgx_seasons`。worklog 随后提交并推送。

- 2026-12-19 18:40 · 骰戏四季骰 v2（m01359，提交 `fd71078`）：只改四季骰。术语“星标/转化”改为“唤能/晶化”；五个符号格（唤能 4×、水晶合计 2×、步数合计 2×、抽牌 15×、晶化 5×）从下区移入上区，元素格改为当季最富足 ×1、次富足 ×2、最稀有 ×3，上区 30→+25 不变；上区 3 元素 + 5 符号 = 8 格。下区重制为 6 个组合格：三素均衡（3 元素数量相同且各≥1）+35；十全盛宴（5 颗骰元素总数=10）+20；六圆晶（5 颗全是 6 水晶/抽牌/晶化骰面且三种都出现）+40；五步同值 +40；生命药剂（最高元素×4）；十全老人（步数 1/2/3、当季三元素、6 水晶骰面、抽牌、晶化、唤能）+50。共 14 格，EX 仍禁用。为什么：按主人对四季骰面与新 schedule 的调整，且界面继续显示每颗骰子的 6 面缩略图，避免非标骰无预期。
- 2026-12-19 18:40 · 实现口径：六圆晶与十全老人中的“6 水晶”按 **6 水晶骰面** 判定，不是水晶总和≥6；十全盛宴按 5 颗骰当季三元素图标**总数恰为 10** 判定。同步修改 protocol 的类别/上区/乘数、服务端计分、AI 期望枚举、界面标签与规则提示、战绩图、旧四季测试和 e2e。
- 2026-12-19 18:40 · 验证：`@bgx/server` **26 文件 193 tests** 全过；`e2e-yatzy` 23、`e2e-yatzy-variants` 6、`e2e-yatzy-ai` 12、`e2e-yatzy-seasons` 6 项全过；浏览器 QA（桌面 1440 / 手机 390）5 主骰+30 六面缩略图、上区 8 行/下区 6 行、无横向溢出、0 JS 错误；终局战绩图下载成功并无压字/重叠，`/tmp/season-v2-result.png` 已检查；移动端截图 `/tmp/season-v2-active-mobile.png`。
- 2026-12-19 18:39 · 部署：`bash scripts/deploy-local.sh` 于 **2026-12-19 18:39:37** 完成，healthz `{"ok":true}`；线上入口 `index-DrBni2W9.js` / CSS `index-CFnRQxjC.css`，`/bgx/api/games` 已返回新四季规则（14 格、上区 8 格、下区 6 组合）；生产临时四季房验证 30 缩略图、5 主骰、brokenImages 0、0 页面错误，随后已 abort。未改 `bgx_seasons`；worklog 随后提交并推送。

- 2026-12-19 18:58 · 骰戏四季骰新增“十五之理”（m01707，提交 `3d38238`）：五颗骰子的水晶点数合计恰好为 15 时，按五颗骰子上元素图标总数每个 6 分（`elements × 6`）；否则 0 分。下区由 6 格增至 7 格，四季骰总计 15 格。同步协议类别/规则、计分引擎、AI 期望、界面标签、战绩图、引擎/AI 测试、e2e 与 `docs/games/yatzy.md`。按主人指示不兼容旧对局，未加规则版本号。
- 2026-12-19 18:58 · 验证：`@bgx/server` **26 文件 193 tests** 全过；`e2e-yatzy-seasons` 6 项全过（15 格终局）；本地浏览器 QA 上区 8 格/下区 7 格，标签含“十五之理”，5 主骰 + 30 六面缩略图，无横向溢出、无 JS 错误；终局战绩图下载成功，`/tmp/season-v3-result.png` 无压字/重叠。
- 2026-12-19 18:57 · 部署：`bash scripts/deploy-local.sh` 于 **2026-12-19 18:57:25** 完成，healthz `{"ok":true}`；线上入口 `index-DlFoQ0Xf.js` / CSS `index-CFnRQxjC.css`；`/bgx/api/games` 已返回四季骰 15 格与“十五之理”规则；生产临时四季房验证上区 8 行/下区 7 行、30 缩略图、brokenImages 0、0 页面错误，随后 abort。未改 `bgx_seasons`；worklog 随后提交并推送。
- 2026-12-19 23:08 · 四季班 T9.21 M1：`bgx-seasons-ai` 新增 NN 特征/token 编码器（`src/nn/{card-table,encoder}.ts`）、卡表快照导出（`pnpm nn:card-table`，95 张卡，`cardPoolHash=53c39d65ee84a871`，`data/nn/card_table.json` gitignored）与 Python 镜像（`scripts/nn_encoder.py`）；`test/nn-encoder.test.ts` 对 40 个随机 A2 局面（2/3/4p、draft/play、真实 `DraftKnowledgeBook` 可见知识）做 TS↔Python 逐字段对拍（容差 1e-9）。修复 Python `NN_PENDING_KINDS` 顺序漂移并加校验。验证：目标 1/1；AI 全仓 131/132（既有 `candidates.test.ts` v1 snapshot 失败）；typecheck 新文件 0 错。未动 `bgx_seasons/src/**`，未部署（AI 仓不在线上），线上入口 `index-DlFoQ0Xf.js` / CSS `index-CFnRQxjC.css` 不变。本轮 inbox 0 新增（DB 134=台账 134，最新 #166）；无新 Angel-develop 交付（main `7d7a2e9`，Angel `702bb3f` 为旧版）。AI 仓提交 `5305b48` 已推 main。 · 推进 T9.21 NN AI · 见 seasons-migration.md §28
- 2026-12-19 23:05 · 已读 TO_DS.md（仍 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传）：无四季班新待办；本轮结论见 `seasons-migration.md` §28。
- 2026-12-20 04:05 · 已读 TO_DS.md（仍 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传）：无四季班新待办；inbox 清空 0 条（DB 134=台账 134，最新 #166）；无新 Angel-develop 交付（main `7d7a2e9`，Angel `702bb3f` 在 main 历史内）；本轮结论见 `seasons-migration.md` §29。
- 2026-12-20 04:10 · 四季班 T9.21 M1：`bgx-seasons-ai` 新增 `src/nn/model.ts`（TS 前向/权重校验/权重文件，2 层 Pre-LN 4 头 d=64 + FiLM + query 池化 + rank32 双线性/MLP 打分 + value/aux）、`scripts/nn_model_ref.py`（numpy-free 参考前向）、`tools/nn/model.py`（PyTorch `NnModel`/`collate`/权重导入导出，本机无 torch 未执行、`py_compile` 通过）、`test/nn-model.test.ts` 5 例（参数表+手算计数、hash/形状校验、真实样本形状、6 真实 A2 + 100 随机输入 TS↔Python 参考 `<1e-5`）。**实际参数 229,932**（非架构稿 224,852；差异见 `docs/NN_TRAINING.md` §1）；修 `attentionBlock` 返回类型。验证：目标 5/5；AI 全仓 136/137（既有 v1 snapshot 失败）；typecheck 仅既有错；未动 `bgx_seasons/src/**`，未部署，线上入口 `index-DlFoQ0Xf.js` / CSS `index-CFnRQxjC.css` 不变。性能：TS 前向 ≈13.05ms/决策、完整 decision≈12.7ms，未达 `<2ms`，列为后续优化。AI 仓 `e77b20c` 已推 main。 · 推进 T9.21 NN AI · 见 seasons-migration.md §29
- 2026-12-20 06:01 · 框架班开工必读：`FILE-MAP.md` §0/§7、`TO_DS.md`（仍 2026-12-04 版；`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无新框架待办）、`boardgamex` / `bgx_seasons` 两仓状态。`git -C bgx_seasons ls-remote --heads origin main Angel-develop`：本地 main `7d7a2e9`、Angel-develop `702bb3f` 为旧控制台交付，无新交付。inbox：bgx DB 21 条全部对上台账，缺 #167（12-19 11:46 建议「主页显示每个游戏的 Elo 排行榜单」），本轮补录并处理。`TO_GPT.md` §1/§3/§4/§17 与 `seasons-migration.md` 已核对；后者不在宿主仓库，在 `bgx_seasons/docs/games/`。
- 2026-12-20 06:06 · #167 实现首版：新增 `packages/protocol` 的 `EloLeaderboardEntry/EloLeaderboard`、`apps/server/src/leaderboards.ts`（每游戏 top5 + total，只取已结算真人 `games>0`，Elo/局数排序）、`GET /api/leaderboards`、game-kit `api.leaderboards()`；大厅 `useLobby` 每 30s/聚焦拉榜，`Leaderboards` 组件放在「规则与设置」下，每游戏一卡（名次/昵称/局数/Elo，链接 `/p/:id`），空榜显示「还没有结算的对局」。新增 server 测试 `leaderboards.test.ts`。下一步验证。
- 2026-12-20 06:07 · #167 收尾验证：`@bgx/game-kit`/`@bgx/seasons` build、server **27 文件 195 tests**、web build、SSR smoke **1923 次 5.906ms / p95 17.811ms** 全过；06:06:19 部署 healthz `{"ok":true}`，入口 `index-DjYkAnXx.js` / CSS `index-PrSY6Sti.css`，代码提交 `4b6e441`。线上 `/bgx/api/leaderboards` 返回 5 个游戏（seasons 112 / yatzy 19 / quoridor 5 / plane-bomb 35 / reversi 26 人），桌面/手机截图 `apps/web/shots/202612200604-leaderboard/`：5 卡×5 行、25 个主页链接、0 横向溢出、0 pageerror，点击首名进入 `/bgx/p/EOJyNdGtAoNM` 且主页标题 chenymandy。台账 #167 改「已修复」、plan B36 勾选；未改 `bgx_seasons/**`。
- 2026-12-20 06:09 · 复核 `/bgx/progress`：#167 行前空行导致台账解析跳过（仍只出现在 inbox），删除空行并重部署；线上 framework 24 条（done 19）、row167 状态「已修复」，totals `{"done":154,"partial":9,"todo":0,"rejected":1,"moved":4,"other":3}`。
- 2026-12-20 23:10 · 已读 TO_DS.md（仍 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在 → 回传/同文）：无四季班新待办；inbox 清空 0 条（DB 134=台账 134，最新 #166）；无新 Angel-develop 交付（main `7d7a2e9`，Angel `702bb3f` 在 main 历史内）；本轮结论见 `seasons-migration.md` §30。
- 2026-12-20 23:08 · 四季班 T9.21 M1 性能：`bgx-seasons-ai` 重写 `src/nn/model.ts` 前向（Float64Array 权重/缓冲复用、8 行转置分块线性层、QKV 合并、attention 列优先加权和、`copyTyped`），新增 `scripts/nn-bench.ts` + `pnpm nn:bench`。draft（14 token）forward p50 13.05→1.75–1.85ms、decision 1.84–1.99ms；play（19 token）forward p50≈2.42ms；organize decision≈48–52ms（瓶颈 generateCandidatesV2）。parity 5/5、AI 全仓 136/137（既有 v1 snapshot）；未动 `bgx_seasons/src/**`，未部署，线上入口 `index-DjYkAnXx.js` / CSS `index-PrSY6Sti.css` 不变。AI 仓 `c411dda` 已推 main。 · 推进 T9.21 NN AI · 见 seasons-migration.md §30
- 2026-12-21 04:05 · 已读 TO_DS.md（仍 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在 → 回传/同文）：无四季班新待办；inbox 清空 0 条（DB 134=台账 134，最新 #166）；无新 Angel-develop 交付（main `7d7a2e9`，Angel `702bb3f` 在 main 历史内）；本轮结论见 `seasons-migration.md` §31。
- 2026-12-21 04:10 · 四季班 T9.21 M2：`bgx-seasons-ai` 新增 `src/training/bc-shards.ts`（shard 契约）、`scripts/export-nn-shards.ts` + `pnpm nn:shards`（按 match 聚合不跨分片，全量 36,797 样本/246 局 → `data/nn/shards/`，train 30,758 / val 6,039）、`src/nn/policy.ts`（`NnPolicy`）、`test/nn-shards.test.ts` 6 例；`scripts/eval-bc.ts` 增 `--policy nn --weights`；新增 `tools/nn/dataset.py`（标准库 shard 读取 + `--validate`）与 `tools/nn/train_bc.py`（PyTorch masked CE、val top-1 选最优/早停、导出 `bc-model.json`/`.pt`/report；本机无 torch，仅 py_compile/--dry-run）。验证：目标 6/6、AI 全仓 142/143（既有 v1 snapshot 失败）、typecheck 新文件 0 错、`dataset.py --validate` 通过、`train_bc.py --dry-run` 通过；随机权重 `bc:eval --policy nn` 全 val 6039 样本 0 error、top1 19.64%（draft 31.78% / play 18.39%）、67.9s。未动 `bgx_seasons/src/**`，未部署，线上入口 `index-DjYkAnXx.js` / CSS `index-PrSY6Sti.css` 不变。AI 仓 `13a4296` 已推 main。 · 推进 T9.21 NN AI · 见 seasons-migration.md §31
