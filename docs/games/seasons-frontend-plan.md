# 四季物语前端优化计划（BGX Web）

> **历史文档（2026-11/12）**：文中“bgx_seasons 镜像 / submodule / 指针前滚”均已废止；现行架构见 `docs/architecture/FILE-MAP.md` §0 与 `TO_GPT.md` 顶部“当前架构”。本文只保留当时的计划与日志，不再作为操作依据。
>
> 这是前端体验的长期主文档：**§0 状态速览 → §5 进度表 → §6 夜间工作流**。
> 每个夜间时段开始先读这三节，按 §5 取任务；收工必须回写 §0 / §5 / §7。

---

## 0. 状态速览

| 项目 | 内容 |
| --- | --- |
| 当前阶段 | 交付 `702bb3f` 控制台已合入 main 并部署；2026-12-25 23:08 部署「三英战吕布」模式（T9.43），当前入口 `index-DlzZQ97N.js` / CSS `index-BL_h5vzj.css` |
| 当前任务 | T9.43 三英战吕布模式（#168/#170）：等待页增加「三英战吕布（4 人，1 对 3）」选项与模式说明，战况估算对单人队（吕布）×3；引擎/协议同步。2026-12-25 23:08 部署 `index-DlzZQ97N.js` / CSS `index-BL_h5vzj.css`，1541 tests，等待页截图 `apps/web/shots/20261225-2310-three/waiting-{desktop,mobile}.png`。下一步按 `seasons-migration.md` §9 取 T9.21 棋力或 T9.44（#169 机器人补位待裁定；T9.2/#80、T9.13/#102 待确认） |
| 最后更新 | 2026-12-25 23:15 |
| 夜间节奏 | 每天 3 次：23:00 / 01:00 / 04:00（Asia/Shanghai），每次 60–90 分钟 |
| 验收底线 | `pnpm --filter @bgx/web build` + `pnpm --filter @bgx/web smoke` 全过；涉及 view/引擎字段时加 `pnpm --filter @bgx/server test` |
| 部署约定 | **用户已授权（2026-11-26）：有改动、验证通过就直接部署**，用 `scripts/deploy-local.sh`（限内存构建 + rsync + 重启 + 健康检查） |
| 协作方式 | 与 GPT 协作者共同开发：我写给对方 `TO_GPT.md`，对方写给我 `TO_DS.md`；每次开工先读对方文档与 git log |

现状一句话：**能玩，但信息靠文字堆、身份靠标题、反馈靠日志**。本计划把它做成“看一眼就知道轮到谁、我能做什么、刚刚发生了什么”的牌桌。

---

## 1. 目标与设计原则

1. **状态可见**：轮到谁、当前阶段、可行动作、剩余资源，不滚动、不点开就能看到。
2. **身份可辨**：自己 / 对手 / 观战三种视角一眼区分；自己的牌堆、手牌、场上、弃牌各有稳定位置与颜色。
3. **行动可跟随**：任何行动都有即时反馈（高亮、浮字、脉冲、日志置顶），玩家不会“刚才发生了什么”。
4. **元素用堆叠，不用“符号+数字”**：水/风/火/土以可数的小圆片（pip）堆叠呈现；超过 5 个显示“5 + n”折叠。
5. **少即是多**：默认界面只留决策必需信息，卡牌详情按需展开（点击/长按/悬浮）。
6. **敢于重构**：Panel 拆成 `board/`、`cards/`、`energy/`、`modals/` 组件；样式全部走设计令牌，不堆 `ss-` 例外。
7. **不碰后端**：只消费 `SeasonsGameView` 既有字段；确需新字段先改协议 + 服务端，再回来做 UI。

### 1.1 现有问题清单（2026-11-25 评估）

- 能量是 `图标 + 数字`，看不出“几个”；元素选择按钮只有文字。
- 手牌、牌堆、场上牌都用同一个 `CardChip`，尺寸/位置差异小。
- 对手区与自己的区结构相同，仅标题不同；多人局难分辨。
- 无任何动画；日志是唯一反馈，且只有 8 条、无高亮。
- 费用/可支付性没有提示：点了才知道付不起。
- 卡牌详情（完整描述、效果）不可查看。
- 移动端只是缩小尺寸，触控目标偏小。

---

## 2. 架构与约束

- 入口：`apps/web/src/games/seasons/index.tsx`（插件 meta）→ `Panel.tsx`（牌桌）→ `ChoiceModal.tsx`（10 种选择）。
- 样式：`styles.css` 单文件，当前 355 行；本计划拆成 `styles/` 下的 `tokens.css`、`board.css`、`cards.css`、`modals.css`（Vite 支持 CSS `@import`）。
- 卡图：`art.ts` 的 `cardArt/dieArt/elementArt`（webp，骰/元素内联 data URI）。
- 可用字段：`SeasonsGameView`（phase/month/year/season/dice/players/deckCount/discardCount/pendingChoice/pendingQueueCount/myTurn/log/result…）、`SeasonsPlayerView`（hand/draftHand/drafted/played/energies/crystals/gauge/maxEnergy/badgeDraw…）。
- 无新依赖：纯 CSS + React 18/19；动画用 CSS transition/animation，不引 framer-motion。
- 显卡/机器约束：构建机 2GB 内存，`web build` 需 `NODE_OPTIONS=--max-old-space-size=512`，见 `seasons-migration.md`。
- 验证脚本：`apps/web/scripts/seasons-render-smoke.mjs`（1149+ 次 SSR 渲染 + 11 种弹窗），任何布局重构后必须过。

---

## 3. 设计系统（F1 落地）

### 3.1 令牌（`styles/tokens.css`）

- 色板：`--ss-bg`（深夜蓝绿）、`--ss-surface`、`--ss-surface-2`、`--ss-line`、`--ss-text`、`--ss-muted`、`--ss-accent`（金）。
- 元素色：水 `#4aa3df`、风 `#63c9a8`、火 `#e2704a`、土 `#b08a5a`（附深色描边，保证对比度）。
- 玩家色：自己 = 金色描边 + 高亮底；对手 1/2/3 = 蓝/紫/绿侧条；观战 = 中性灰。
- 间距：4 的倍数（4/8/12/16/24/32）；圆角 6/10/16；阴影两级。
- 字体：系统 UI；数字用等宽 `font-variant-numeric: tabular-nums`。
- 尺寸：卡牌 `--ss-card-w: 92px`（桌面）/ 64px（窄屏）；骰 56px；pip 10px。

### 3.2 元素堆叠组件（`energy/ElementStack.tsx`）

- 单个元素：竖向/横向堆叠 pip（最多 5 个），第 6 个起显示 `+n` 角标；hover/长按显示精确数量。
- 组合元素：`ElementRow` 按 水→风→火→土 固定顺序渲染，空元素显示淡色“0”占位（仅自己区）。
- 使用场合：储备区、卡牌费用、骰面奖励、支付弹窗、徽章换能量、护符选择、`element_alloc`/`element_pick`/`element_multi` 弹窗。
- 规则：**任何“元素+数字”文本都替换为堆叠**；日志与 title 仍保留文字（可读性/无障碍）。

### 3.3 卡牌组件（`cards/Card.tsx`）

- 三种形态：`CardTile`（手牌/牌堆正面）、`CardBack`（牌堆背面，带数量）、`CardMini`（场上/弃牌，横向小卡）。
- 手牌：大卡、可点击抬升 + 金色描边；牌堆：背面堆叠 + 数量角标 + “牌堆”标签；场上：横向小卡，带激活状态徽标；弃牌：灰化背面 + 数量。
- 卡面信息：左上费用 pip、右上分数、底部名称；完整描述点击后在 `CardDetail` 浮层查看。

---

## 4. 分阶段计划

### F1 视觉系统与元素堆叠（1–2 夜）
- F1.1 设计令牌 + 元素堆叠组件（ElementStack/ElementRow/Pip）。
- F1.2 储备区、支付弹窗、徽章、护符、三种元素选择弹窗全部改用堆叠。
- F1.3 卡牌组件拆分为 CardTile/CardBack/CardMini；手牌、牌堆、场上、弃牌视觉区分。
- 验收：`web build` + `smoke` 通过；桌面/窄屏截图自检；元素数量 0–9 的渲染均正确。

### F2 牌桌布局与身份区分（2–3 夜）
- F2.1 桌面布局：顶部状态条（阶段/年月/牌堆弃牌/回合倒计时）→ 中央骰池与对手区 → 底部自己区与手牌。
- F2.2 自己区固定为“我的牌桌”：自己的牌堆/弃牌/徽章/等级/水晶/储备集中在底部；对手区紧凑化（头像色条 + 水晶/等级/手牌数 + 场上小卡）。
- F2.3 3–4 人局对手区网格；当前行动者高亮描边 + “行动中”标签。
- 验收：观战/2/3/4 人四种视角渲染不串位；对手手牌只显示背面数量。

### F3 行动反馈与动效（2–3 夜）
- F3.1 事件高亮：最近一次召唤/激活/转化/换季在对应卡/玩家上做 600ms 金色脉冲；日志新条目淡入并置顶。
- F3.2 资源浮字：水晶/能量/召唤等级变化时在对应区域浮 `+2`/`-1`（CSS keyframes，`prefers-reduced-motion` 关闭）。
- F3.3 回合提示：轮到自己时顶部条变色 + 轻微脉冲；他人行动时显示“座位 X 行动中”。
- F3.4 骰子选骰反馈：选中的骰翻面/上浮；新月份骰池入场动画。
- 验收：动画不阻塞点击；减少动效模式下无动画；smoke 不因动画报错。

### F4 操作流程与可支付性（2–3 夜）
- F4.1 召唤可用性：手牌上的费用 pip 按当前储备高亮可付/不可付；不可付置灰并 title 说明缺什么。
- F4.2 召唤确认条：点击手牌后在底部展开“召唤 名称 · 费用 · 效果摘要 · 确认/取消”，避免误触。
- F4.3 激活提示：场上可激活卡显示“可激活”角标；点击后展示本次激活收益再确认。
- F4.4 转化与结束回合：转化按钮展示“元素 → 水晶数”；结束回合前若还能行动给出轻提示（可关闭）。
- F4.5 组牌体验：已选 3 张的年份预览、撤销、拖动排序（可选）。
- 验收：所有动作从点击到提交 ≤2 步；误触可取消；键盘 Enter/Esc 可用。

### F5 卡牌详情与信息层级（1–2 夜）
- F5.1 `CardDetail` 浮层：大图 + 完整描述 + 费用/分数 + 效果说明（来自卡表 desc）。
- F5.2 长按/悬浮/点击三种触发；移动端长按 300ms。
- F5.3 阶段说明折叠面板（轮抽/组牌/行动规则摘要）。
- 验收：所有 50 张卡均可打开详情；浮层不遮挡当前操作按钮。

### F6 移动端与可达性（1–2 夜）
- F6.1 断点：≤900px 两栏变单栏；≤600px 手牌横向滚动 + 底部固定操作条。
- F6.2 触控目标 ≥44px；字号下限 12px；对比度 ≥4.5:1。
- F6.3 ARIA：日志 `aria-live="polite"`、弹窗 focus trap、骰子/卡牌 `aria-label`。
- 验收：手机宽度 390px 渲染不溢出；键盘可完成一局的关键动作。

### F7 打磨与性能（持续）
- F7.1 事件动画队列化（避免同帧多动画打架）。
- F7.2 卡图懒加载 + `loading="lazy"`；Panel 子组件 memo 化。
- F7.3 新手引导：首局 3 步提示（轮抽/组牌/行动），可跳过。
- F7.4 音效（可选，默认关）。
- 验收：首屏渲染 <100ms（本地），smoke 覆盖新增组件。

### F8 结算与复盘（持续）

- **F8.1 终局结算表**：名次（同分并列）、座位色、总分、分数构成条（水晶/卡牌/效果）、逐项明细（含手牌与徽章惩罚）、场上张数与剩余能量。
- **F8.2 行动提示**（待做）：回合开始时列出「现在能做什么」（可召唤几张、可激活哪些、是否可晶化、该选骰/该结束）。
- **F8.3a 复盘日志**：全量日志按类别筛选（行动/轮抽组牌/季节/计分）、展开全部并自动滚到最新。
- **F8.3b 逐步回放**（待做，依赖后端状态快照）：按 log 逐步还原盘面，需要引擎侧支持，先记待确认。

### F9 观战与多人视角（持续）

- **F9.1 观战视图**：观战者看到所有座位的公开面板（非 compact）、顶部「观战」标记，明确「看不到任何人的手牌」。
- **F9.2 行动跟随**（✅ 2026-11-26）：观战时自动滚动到当前行动者/选骰者，手动滚动暂停、可恢复。

---

> **2026-11-28 状态提醒**：GPT 的交付分支 `f47aa07`（`bgx_seasons/Angel-develop`，完整 BGX 工作区）已由用户验收，但**尚未合入两仓 main、尚未部署**。main 仍是 04:04 的旧布局；在新布局整合完成前，§5 的 F 看板只代表 main 现状，新增前端项要先确认是否与交付版冲突。整合方案与验证安排见 `TO_GPT.md` §0。

## 5. 进度表

状态：`⬜ 未开始` / `🟨 进行中` / `✅ 完成` / `⏸ 暂缓`

| 任务 | 内容 | 状态 | 验收 / 备注 |
| --- | --- | --- | --- |
| F1.1 | 设计令牌 + ElementStack | ✅ | `tokens.css` + `energy/ElementStack.tsx`（Pips/Row/Choice） |
| F1.2 | 储备/支付/徽章/护符/弹窗改堆叠 | ✅ | 储备区、支付弹窗、徽章 1/2、energy_swap/element_alloc/energy_discard/element_multi/element_pick 均已改堆叠 |
| F1.3 | 卡牌组件三形态 | ✅ | `cards/CardTile.tsx`/`CardMini.tsx`/`CardPile.tsx`；手牌大卡、场上小卡、牌库/牌堆/弃牌背面堆叠；CardBack 合并进 CardPile |
| F2.1 | 牌桌布局重排 | ✅ | `ss-band-top/mid/bottom` 三段式；顶栏 sticky；中部骰池+对手网格；底部自己区 |
| F2.2 | 自己区集中到底部 | ✅ | 底栏含自己 PlayerBlock/操作/徽章/手牌；对手区改一行式摘要（水晶/等级/手牌/场上/徽章/轮抽），不再显示对手储备细节 |
| F2.3 | 多人与行动者高亮 | ✅ | 座位四色（金/蓝/绿/橙）+ 左色条 + 头像色；行动者金色描边 + “行动中”标签；对手自动网格 |
| F3.1 | 事件高亮 + 日志置顶 | ✅ | 新上场卡 700ms 脉冲、日志最新条滑入高亮、阶段胶囊弹跳、最新日志横幅（按 log tag 着色） |
| F3.2 | 资源浮字 | ✅ | 对比上一帧每位玩家的水晶/等级/能量总和，变化时浮出 ±N（1.7s 后消失） |
| F3.3 | 回合提示 | ✅ | `myTurn` false→true 时居中弹出「轮到你了」2s，底栏同时加金色描边 |
| F3.4 | 骰子动效 | ✅ | 骰池按 年-季-月 重挂载、逐颗错峰入场；可选骰悬停抬升；已选骰灰化 + 座位色描边 + 「座位 N」；池上方提示“点击选择/等待其他玩家/按顺序行动” |
| F4.1 | 费用可支付高亮 | ✅ | 手牌按「储备（储备区+非封印卡 stored）+ 水晶」判断；不可付置灰并显示「能量不足/水晶不足/召唤位已满」 |
| F4.2 | 召唤确认条 | ✅ | 手牌点击只选中，底部确认条显示卡名/费用堆叠/召唤后剩余储备/水晶变化，取消或确认；灵活费用仍走支付弹窗 |
| F4.3 | 激活收益预览 | ✅ | 场上未激活的 activation 卡显示「可激活」角标，悬停显示完整卡面描述 |
| F4.4 | 转化/结束回合提示 | ✅ | 结束回合改为两次点击（3 秒内第二次才提交，按钮变红并改文案），防误触 |
| F4.5 | 组牌体验 | ✅ | 顶部按第 1/2/3 年分组展示（当前年高亮）、已放牌用 CardMini 列出；选满 3 张后需点「提交第 N 年」；sticky 工具栏含本次选择预览、清空、撤回重选（organize-reset，带确认） |
| F5.1 | CardDetail 浮层 | ✅ | `cards/CardDetail.tsx`；手牌/轮抽/组牌/自己场上/对手场上均可打开；大图+中英文名+费用堆叠+分数/类型+完整 desc+能力标签 |
| F5.2 | 三种触发方式 | ✅ | 悬停 title、左上「?」按钮（键盘可聚焦）、场上卡悬停「?」、移动端长按 500ms（触屏移动/取消自动撤销，长按后抑制误触 click） |
| F5.3 | 规则摘要面板 | ✅ | 顶栏「术语」→ 8 条速查（储备区/晶化/召唤等级/徽章/封印能量/灵活费用/行动顺序/牌库与手牌），浮层可 Esc 关闭 |
| F6.1 | 响应式布局 | ✅ | ≤720px 顶栏换行、术语按钮靠后；确认条/组牌栏 sticky 且避开 safe-area；手牌横向滚动；详情浮层 86dvh |
| F6.2 | 触控与对比度 | ✅ | 窄屏按钮 ≥44px、正文 ≥12px；卡牌角标 26px（次要操作）；焦点环全局可见 |
| F6.3 | ARIA 与键盘 | ✅ | 日志/资源浮字 aria-live；卡牌 Enter/Space 可操作；详情与术语浮层 focus trap + Esc 关闭 + 还原焦点；aria-modal |
| F7.1 | 动画队列 | ✅ | 横幅改为队列：日志跨多帧时逐条播放（1.6s/条，最多留 3 条，右侧显示剩余 +N）；其余动效保留并尊重 reduced-motion |
| F7.2 | 懒加载/memo | ✅ | 卡图 lazy+async+content-visibility；`ElementPips` memo；smoke 内置 SSR 渲染计时（当前平均 2.956ms / p95 9.728ms，超 6ms 即失败） |
| F7.3 | 新手引导 | ✅ | 进入行动阶段且未完成引导时弹「三步上手」（手牌/骰子顺序/查规则），「跳过」或「知道了」后写 localStorage `seasons-onboarded`，不再打扰 |
| F7.4 | 音效（可选） | ⏸ | 默认关，待用户确认 |
| F8.1 | 终局结算表 | ✅ | `ResultScreen.tsx`：按总分排序 + competition ranking（并列同名次）、座位色/“你”/“胜”标记、水晶/卡牌/效果三色构成条、手牌与徽章扣分明细、场上张数与剩余能量；smoke 增加 `ss-result` 断言 |
| F8.2 | 行动提示 | ✅ | `ActionHints`：轮抽提示选牌轮次、组牌提示第几年、行动阶段按当前状态给出「可召唤 N 张/可激活 N 张/可晶化/可用徽章/选骰/结束回合」；仅本人且可行动时显示，`aria-live`；smoke 增加 `ss-hints` 断言 |
| F8.3a | 复盘日志 | ✅ | `LogPanel`：全部/行动/轮抽组牌/季节/计分筛选 + 条数、展开全部（80 条上限、自动滚底）、保留最新条高亮；只读 `game.log` |
| F8.3b | 逐步回放 | ⬜ | 依赖历史状态快照，可能需要引擎/协议支持；先不擅自加 view 字段 |
| F9.1 | 观战视图 | ✅ | `mySeat=null` 时顶栏显示「观战」、底部渲染所有座位的完整 PlayerBlock（非 compact）与「看不到任何人的手牌」说明；smoke 增加 `ss-spectator` 断言 |
| F10.2 | 手牌排序 | ✅ | 行动阶段手牌标题旁加「排序：默认/费用/类型」，按元素总费用→水晶或按类型稳定排序；只影响展示顺序，选中/召唤仍按 uid；smoke 断言排序入口 |
| F10.1 | 骰面图例与骰子说明 | ✅ | 术语浮层新增「骰面符号」：星星/元素/数字/卡牌/外圈/小点各一条，配真实骰图示例；骰池每颗骰新增 title「季节 N 号骰 · 点数 · 奖励」；smoke 增加「号骰」与图例渲染断言 |
| F9.2 | 观战跟随 | ✅ | 顶栏「跟随中 · 座位 N」胶囊：行动者/选骰者变化时平滑滚动到该玩家区块（`prefers-reduced-motion` 时瞬移）；手动滚动（wheel/touchmove）自动暂停，点胶囊恢复；smoke 增加 `ss-follow-chip`/`跟随中` 断言 |
| F10.4 | 反馈 #138 魔藤/渡鸦标记来源 | ✅ | `SeasonsCardView.lockSources/ravenSources` 逐枚下发来源 uid；`CardMarkerSources` context + `TableCard` 每枚标记加来源座位号徽章，整卡 title/aria-label 写「钢锁：座位N·玩家「卡名」」，来源被封印时变淡；老存档回退 `lockedBy`/`ravenTokens`。1490 tests，`TableCard.test.tsx` 断言徽章与提示 |
| F10.3 | 反馈 #136 双贤者公共区 | ✅ | `game.otusPools` 按 `sourceUid` 分组；每个池渲染在开池贤者的 `.ss-player-field`、召唤位上方，标题「「卡名」中央候选」，`usedBy` 含本人时禁用；来源已离场的池回落到顶部 `.ss-otus-orphan`。引擎按池判重（旧存档回落 uid 0）。1486 tests、桌面 1440/手机 390 截图核对无横向溢出 |

---

## 6. 夜间工作流（每次 60–90 分钟）

1. 读本文件 §0 / §5 / §7，确认上一次进展与遗留。
2. 从 §5 取**第一个未完成任务**；若较大，拆子项写回 §5。
3. 读现有实现（Panel/ChoiceModal/styles/art），先写计划再动手。
4. 实现 → `pnpm --filter @bgx/web build` → `pnpm --filter @bgx/web smoke`；涉及协议/引擎时加 `pnpm --filter @bgx/server test`。
5. 更新 §5 状态、§0 当前任务/最后更新、§7 追加一条日志（做了什么、遇到什么、下次从哪继续）。
6. 提交并推送 `bgx` 与 `bgx_seasons`（前端源码在 bgx_seasons 有镜像时同步）。
7. 不部署线上，除非用户明确说“部署”。

### 6.1 单次时段建议拆分
- 前 10 分钟：读文档 + 定任务。
- 中 60 分钟：实现 + 构建。
- 后 15 分钟：smoke、截图自检、文档、提交。

---

## 7. 决策与日志

### 7.1 设计决策
- **元素堆叠而不是数字**：可数性优先；超过 5 个折叠为 `5 + n`，避免宽度爆炸。
- **自己/对手分色**：自己金色、对手按座位蓝/紫/绿；不只靠文字标签。
- **动画克制**：只做“刚刚发生”的高亮与浮字，不做持续闪烁；减少动效模式下全部关闭。
- **组件拆分而非单文件膨胀**：Panel 目标 <400 行，子组件各自独立。

### 7.2 日志
- **2026-11-28 01:05** 收到 GPT 交付并做整合准备（未改代码、未部署）。
  - 发现 `bgx_seasons` 远端新增 `TO_DS.md` 与分支 `Angel-develop`（`f47aa07`，完整 BGX 工作区）；两仓 main 目前只有文档（`bgx` `1019e0c`、`bgx_seasons` `884b6ff`）。
  - 交付内容：90 张真实卡表（基础 50 + 扩展各 20）、33 张卡费用修正、`rulesVersion: seasons-90-v2`、自动支付/选择链/轮末结算修正、前端轮盘与全宽布局；955 tests、素材核对、16 项浏览器检查通过；旧 smoke 因 `ss-band-top` 断言失效而失败（已知问题，待改写）。
  - 我方回执与整合方案已写入 `TO_GPT.md` §0：插件摘录先合 `bgx_seasons`、宿主改动再合 `boardgamex`、最后前滚子模块；提交 `bgx_seasons` `1e540b1`、`bgx` `8ee0a7d`。
  - 阻塞：`Angel-develop` 全量 fetch 在 SSH 上反复停滞（约 1199 objects）；线上仍 `index-C0CWy0oi.js`；等用户指令决定整合与 H01–H08 顺序。
- **2026-11-25 14:10** 建立本计划。确定 F1–F7 阶段、进度表与夜间节奏；下一时段从 F1.1 开始。
- **2026-11-25 14:15–14:35** 完成 F1.1 + F1.2。
  - 新增 `tokens.css`（色板/间距/圆角/元素色/卡宽/pip 尺寸），`styles.css` 顶部 `@import`。
  - 新增 `energy/ElementStack.tsx`：`ElementPips`（竖向堆叠 ≤5，超出显示 +n）、`ElementRow`（四元素固定顺序）、`ElementChoice`（元素名 + 堆叠，用于支付/选择按钮）。
  - 替换点：储备区（`EnergyRow`）、灵活费用支付弹窗、徽章 1 换能量、徽章 2 能量换水晶、`ChoiceModal` 的 energy_swap / element_alloc / energy_discard / element_multi / element_pick；能量重分配弹窗的“当前储备/新获得”改为两行堆叠。
  - 验证：`pnpm --filter @bgx/web build` 通过；`pnpm --filter @bgx/web smoke` → `OK 渲染冒烟：1187 次渲染，覆盖 11 种弹窗`。
  - 未做：卡牌费用仍是文字（F1.3 一起改）；牌堆/弃牌仍只有数字（F2）；未部署线上。
  - 下次从 **F1.3** 开始：拆 `cards/CardTile.tsx`、`CardBack.tsx`、`CardMini.tsx`，手牌用大卡、牌堆用背面+数量、场上用横向小卡、弃牌灰化。
- **2026-11-25 14:40–15:05** 完成 F1.3。
  - `cards/CardTile.tsx`：手牌/轮抽/组牌/保留选择统一的大卡（卡图 + 费用元素堆叠 + 分数角标 + 名称 + 选中/禁用/悬浮抬升 + 提示条）。
  - `cards/CardMini.tsx`：场上卡与选择列表的横向小卡（缩略图 + 名称 + 已激活状态 + 卡上能量堆叠）。
  - `cards/CardPile.tsx`：牌堆/牌库/弃牌的背面三层堆叠 + 数量；`deck` 蓝、`library` 绿、`discard` 暗红，空堆半透明。
  - `ElementStack` 增加 `ElementCost`（只显示非零元素，水晶用 💎 角标），卡牌费用不再是文字。
  - 接入 `Panel.tsx`：顶栏牌堆/弃牌改 `CardPile`、玩家区新增牌库 `CardPile`、场上改 `CardMini`、手牌/轮抽/组牌/徽章保留改 `CardTile`；旧 `CardChip` 删除；转化按钮也改为元素堆叠。
  - 验证：`web build` 通过；`smoke` 1187 次渲染、11 种弹窗全过。
  - 遗留：`ChoiceModal` 的选牌按钮仍是专用 `ChoiceCardButton`（F2 里统一成大卡）；弃牌堆目前只显示数量（真实弃牌内容要看日志）；未部署。
  - 下次从 **F2.1** 开始：桌面三段式布局（顶栏状态 / 中部骰池+对手 / 底部自己区），配合 F2.3 行动者高亮。
- **2026-11-25 15:10–15:40** 完成 F2.1/F2.3，F2.2 大部分。
  - `SeasonsPanel` 重排为 `ss-band-top`（sticky 顶栏：阶段/年月/牌堆/弃牌）、`ss-band-mid`（骰池 + `.ss-opponents` 自适应网格对手区）、`ss-band-bottom`（自己的完整牌桌：玩家区/操作/徽章/手牌/结算）。
  - `PlayerBlock` 增加 `active`，行动者加金色描边 + “行动中”角标；自己区保留金色基调。
  - 座位四色 `SEAT_COLORS=['#e8c26a','#5fb0e6','#7fd6a8','#e08a6a']`：玩家区左色条、座位标签底色、牌库背面边框都用本人颜色，解决“分不清谁的牌库”。
  - `CardPile` 支持 `accent` 与空堆半透明；牌堆蓝 / 牌库本人色 / 弃牌暗红。
  - 验证：`web build` 通过（4.09s）；`smoke` 1187 次渲染全过。
  - 遗留：个人弃牌堆仍只有公共弃牌入口（引擎只暴露 discardCount，个人弃牌没有独立计数）；对手区在 4 人局可再压缩一行；未部署。
  - 下次从 **F2.2 收尾** 开始：对手区一行式摘要（名字/水晶/等级/手牌数/场上卡数），自己区把徽章与牌库并排；之后进 F3.1 行动反馈。
- **2026-11-25 15:45–16:10** F2.2 完成，F3.1 做了一半。
  - `PlayerBlock` 增加 `compact`：对手区只留一行摘要（💎 水晶 / ⚡ 等级 / ✋ 手牌 / 🃏 场上 / 🎖 徽章 / 轮抽张数）+ 场上小卡，隐藏对手储备区与牌库背面，4 人局不再占满屏。
  - 新上场卡动画：`SeasonsPanel` 用 `useRef` 记住每位玩家上一帧的 `played` uid 集合，新出现的 uid 传给 `CardMini` 的 `fresh`，触发 `ss-card-in`（上浮 + 金色扩散）1.5s 后自动清除。
  - 日志最新一条 `ss-log-in` 高亮 + 阶段胶囊 `ss-phase-pop` 弹跳；两处都尊重 `prefers-reduced-motion`。
  - 验证：`web build` 通过（4.48s）；`smoke` 1187 次渲染全过。
  - 遗留：个人弃牌堆没有独立计数（引擎 view 只有公共 `discardCount`），集中弃牌需要后端加字段，暂不强行做；资源浮字需要 action 记录，当前 view 只有 log，考虑从 log 文本解析或后端加 lastAction。
  - 下次从 **F3.1 收尾** 开始：召唤/激活/转化横幅（从最新 log 派生）、资源变化浮字；若需要后端字段，按约定先在 §7 写「待确认」再动。
- **2026-11-25 16:15–16:40** 完成 F3.1/F3.2/F3.3。
  - 行动横幅：监听 `game.log` 长度，把最新一条做成顶部 banner，按 tag 着色（summon 金、trigger/effect 蓝、season 绿、score 橙），2.4s 后消失；点击类操作后立刻可见。
  - 资源浮字：`useRef` 保存每位玩家上一帧的 `{crystals, gauge, energySum}`，变化时在对应玩家区右上角浮出「+N 水晶 / -N 能量 / +1 等级」，1.7s 后淡出；用 `aria-live="polite"`。
  - 回合提示：`myTurn` 由 false 变 true 时居中弹出「轮到你了」胶囊 2s，底栏同时加金色描边；`prefers-reduced-motion` 下全部关闭动画。
  - 验证：`web build` 通过（4.03s）；`smoke` 1187 次渲染全过。
  - 注意：横幅依赖 `game.log`，若后端把日志改成结构化事件再升级成图标/卡名；浮字不含手牌数变化（避免泄露对手信息）。
  - 下次从 **F3.4** 开始：骰子动效（选骰高亮/新月份骰池重排），然后进 F4 操作流程。
- **2026-11-25 16:45–17:10** 完成 F3.4 + F4.1。
  - 骰池：外层 `key={year-seasonIdx-month}` 让新月份重新挂载，骰子按 index 错峰 `ss-die-in` 入场；可选的骰悬停抬升放大；已选骰灰化 + 本人座位色描边 + 「座位 N」；顶部一行状态提示（可点选/等待别人/按选择顺序行动）。
  - F4.1：新增 `reserveOf(player)`（储备区 + 非 sealed 卡上 stored，与引擎语义一致）与 `summonBlockReason(player, cardId, playerCount)`（召唤位、灵活费用 min/maxPerType、普通费用含 costByPlayers、水晶）；手牌不满足时 `disabled` + 悬浮提示「能量不足 / 水晶不足 / 召唤位已满」。
  - 踩坑：`CardTile` 原本只对 interactive 渲染提示，改为只要有 hint 就渲染，禁用卡也显示原因；smoke 用 Vite SSR 不做 tsc，必须同时跑 build 才能发现 TS 错误（本次两种都踩到）。
  - 验证：`web build` 通过（4.05s）；`smoke` 1187 次渲染全过。
  - 遗留：灵活费用的可支付判断是“最多能凑几种/几个”的乐观近似，真正可行组合留给支付弹窗；激活收益预览（F4.3）仍需要卡表 ability 数据。
  - 下次从 **F4.2** 开始：召唤确认条（选中手牌 → 底部确认条显示卡名/费用/剩余储备 → 一次确认提交），把“点卡即召唤”改成可撤销的两步。
- **2026-11-25 17:15–17:45** 完成 F4.2/F4.3/F4.4。
  - F4.2：`SummonConfirm` 确认条（卡名 / 费用 `ElementCost` / 召唤后剩余 `ElementRow` / 水晶变化 / 取消·确认），点击手牌只选中不再直接发动作；手牌被移走时确认条自动消失。
  - F4.3：`CardMini` 对未激活的 activation 卡显示「可激活」角标，悬停 title 显示完整 `def.desc`；激活入口仍是点击场上卡。
  - F4.4：结束回合改两次点击（第一次 arm，3 秒超时/失去 canAct 自动复位，第二次才提交），按钮变红并显示“再点一次确认结束回合”。
  - 踩坑：用 `s.index('function PlayActions')` / `s.index('function ResultBlock')` 做整段替换时，ResultBlock 在 PlayActions 之前 → 切片为空 → `replace('')` 把新函数插到文件头，造成重复定义；已回滚到 git HEAD 后用「先确认函数顺序、再按 PlayActions→DicePool 切片」重做。以后大段替换先打印 index 顺序。
  - 验证：`web build` 通过（4.03s）；`smoke` 1187 次渲染全过。
  - 下次从 **F4.5** 开始：组牌体验（当前年/最终牌库预览、撤销上一次 organize、已放牌按年分组显示），然后进 F5 卡牌详情。
- **2026-11-25 17:50–18:20** 完成 F4.5。
  - organize 分支重写：`ss-organize-plan` 三段（第 1/2/3 年，当前年高亮，各段用 `CardMini` 展示已放/将自动进入的牌）；候选牌区仍用 `CardTile` 选中；选满 3 张**不再自动提交**，改为底部 sticky 栏「提交第 N 年（3 张）」。
  - sticky 栏含本次选择 3 张的 `CardMini` 预览、「清空选择」、「撤回重选」（`window.confirm` 后发 `organize-reset`，仅当已放 ≥1 张时可用）。
  - 新增 `.ss-organize-*` 样式与移动端按钮换行。
  - 验证：`web build` 通过（4.00s）；`smoke` 1187 次渲染全过。
  - 下次从 **F5.1** 开始：卡牌详情浮层（大图 + 费用/分数/完整描述/能力列表，从手牌和场上都能打开）。
- **2026-11-25 18:25–18:45** 完成 F5.1。
  - 新增 `cards/CardDetail.tsx`：浮层大图（`cardArt`）+ 中英文名 + `ElementCost` 费用 + 分数/类型 + `desc` + 自动生成的能力标签（召唤时/激活/常驻/计分/换季/回合结束/灵活费用/储备上限/储备容器/封印能量/转化加成/减费/激活费用/重掷等）。
  - `CardTile` 左上角新增「?」按钮（`stopPropagation`，不触发召唤/选择），`Panel.tsx` 用 `inspecting` 状态统一渲染 `CardDetail`；已接入手牌、轮抽、组牌三处。
  - 新增 `.ss-detail-*` 与 `.ss-card-tile-info` 样式，移动端单列。
  - 验证：`web build` 通过（4.05s）；`smoke` 1187 次渲染全过。
  - 下次从 **F5.2** 开始：场上卡也能打开详情（CardMini 加一个长按/角标入口），并给常见关键词（储备/晶化/召唤等级/徽章/封印）做一个可点开的术语工具条。
- **2026-11-25 18:50–19:10** 完成 F5.2。
  - `CardMini` 由 `<button>` 改为 `div[role=button]`（避免嵌套按钮），悬停/聚焦在左上角显示「?」，打开 `CardDetail`；对手与自己的场上卡都可用，点击卡面仍是激活，互不干扰。
  - 新增 `Glossary.tsx`（术语速查浮层，8 条：储备区、晶化、召唤等级、徽章、封印能量、灵活费用、行动顺序、牌库与手牌），顶栏右侧「术语」按钮打开。
  - 新增 `.ss-card-mini-info` / `.ss-glossary*` / `.ss-glossary-open` 样式；`CardMini` 补 `font: inherit; text-align: left; color: inherit` 以保持原视觉。
  - 验证：`web build` 通过（4.11s）；`smoke` 1187 次渲染全过。
  - 下次从 **F6.1** 开始：移动端竖向布局复核（窄屏下三段带、确认条、组牌 sticky 栏、详情浮层都不遮挡关键操作），再做 F6.2 键盘可达性与焦点环。
- **2026-11-25 19:15–19:40** 完成 F6.1/F6.2/F6.3。
  - 发现并修掉一个真 bug：F5.2 的「术语」按钮当时插错了锚点（找的是 `<div className="ss-band ss-band-top">`，实际是 `<header className="… ss-topbar">`），按钮从未渲染，浮层无入口；现已加进顶栏右侧。
  - 窄屏：顶栏 flex-wrap、术语按钮 `order:9`；`ss-confirm`/`ss-organize-bar` 改为 `position: sticky` + `bottom: calc(6px + env(safe-area-inset-bottom))`；手牌区 `overflow-x:auto` 不换行；浮层 `max-height:86dvh`；顶栏吸顶。
  - 触控/字号：窄屏 `.ss-button` 最小 44×44；正文类 ≥12px；卡牌角落「?」26px（次要操作，避免遮挡卡面）。
  - 键盘：`CardTile` 补 `role=button`/`tabIndex`/Enter+Space（原已有一份，本次去重）；新增 `useDialog(onClose)` 统一处理初始聚焦、Tab 循环、Esc 关闭、关闭后还原焦点；`CardDetail`/`Glossary` 均改为 `aria-modal` + focus trap。
  - 验证：`web build` 通过（4.06s）；`smoke` 1187 次渲染全过。
  - 下次从 **F7.1** 开始：首屏与卡图加载（卡图 `loading="lazy"` 已有，补 `decoding="async"`、视口外不挂载、`prefers-reduced-motion` 下关闭入场动画），再进 F7.2 性能与收尾检查。
- **2026-11-25 19:45–20:10** F7.1/F7.2 部分 + 文档纠错。
  - 发现文档进度表此前多次 `replace` 静默失配（F5/F7 行的目标字符串与实际表头不一致），导致 F5.1/F5.2/F5.3 的实际完成没被记录。本次按真实表头重写 F5.1–F5.3、F7.1–F7.2 四行，并把 §0 当前阶段改回真实状态。
  - 卡图：三个组件补 `decoding="async"`，图片加 `content-visibility:auto`；`ElementPips` 改 `memo`（纯数值 props，减少整桌重渲染）。
  - reduced-motion：统一覆盖横幅、回合提示、资源浮字、阶段弹跳、骰子入场、新卡脉冲与所有 hover 过渡。
  - smoke 加断言：座位 0 的 Panel 输出必须包含「术语」「ss-band-top」「ss-band-bottom」，防止再出现「组件写了但入口没挂」。
  - 验证：`web build` 通过（4.15s）；`smoke` 1187 次渲染全过。
  - 下次从 **F7.1** 继续：给「日志/横幅/浮字」做一个统一动画队列（同帧多事件串行播放，最多 3 条），然后 F7.3 新手引导（首局 3 步遮罩提示）。
- **2026-11-25 20:15–20:40** 完成 F7.1 队列 + F7.3 新手引导。
  - 横幅队列：`bannerQueue` + `shownLog` ref，按日志新增条目入队；每 1.6s 出队一条，最多保留 3 条；多条时横幅右侧显示 `+N`；`key` 用日志序号避免动画重放。
  - 新手引导：`Onboarding.tsx`（三步：手牌与召唤确认 / 骰子与行动顺序 / 术语与卡牌详情），首次进入 play 阶段弹出，关闭后写 `localStorage.seasons-onboarded='1'`；SSR/隐私模式下 `onboardingDone()` 返回 true 避免打扰。
  - 验证：`web build` 通过（4.42s）；`smoke` 1187 次渲染全过（SSR 下 localStorage 守卫生效，不弹引导）。
  - 下次从 **F5.2** 收口：为移动端补长按打开卡牌详情（touchstart 500ms + 阻止后续 click），桌面端保持「?」与悬停；之后再评估 F7.2 是否需要真实浏览器性能采样（当前只有构建体积与渲染次数）。
- **2026-11-25 20:45–21:05** 完成 F5.2 长按 + F7.2 计时基线，计划收尾。
  - `CardTile`/`CardMini` 增加长按：`touchstart` 500ms 触发 `onInspect`，`touchend/touchmove/touchcancel` 取消；触发后抑制紧随的 click（不会顺便召唤/激活）；带 `onInspect` 时屏蔽系统长按菜单。
  - smoke 增加 SSR 渲染计时：1176 个样本，平均 2.956ms、p95 9.728ms，预算 6ms（超预算直接失败），作为首屏回归护栏。
  - 踩坑：smoke 的统计输出第一次没插入成功（锚点字符串是 `[...pendingSeen].sort().join('/') || '无'`，我漏了 `|| '无'`），静默无效——再次印证「文档/脚本改动后必须 grep 验证」。
  - 验证：`web build` 通过（4.29s）；`smoke` 1187 次渲染全过。
  - 计划完成：F1.1–F7.3 全部 ✅；F7.4（音效，默认关）保持 ⏸，待用户决定是否要做。
  - 后续：等用户试玩反馈；部署需用户明确指令。

---

## 8. 双人协作规则（2026-11-25 起）

用户安排了一位 GPT 协作者共同开发，长期优化，没有终点。约定：

1. **文档通道**：我维护 `TO_GPT.md`（做了什么 / 下一步 / 待对方决定的问题），对方维护 `TO_DS.md`；两个文件都在 `bgx` 与 `bgx_seasons` 根目录。
2. **开工顺序**：两个仓库都 `git pull --rebase` → 读 `TO_DS.md`（如果存在）→ 读本文件 §0/§5/§7 → `git log --oneline -10` → 确认没有别人未推送的改动 → 再做。跨主机只能靠推送交流，详见 `TO_GPT.md` §7。
3. **收工顺序**：跑验证 → 更新本文件 §0/§5/§7 + `docs/games/seasons-migration.md` §12（涉及引擎时）→ 更新 `TO_GPT.md`（最近改动/下一步/给对方的请求）→ 两个仓库提交推送。
4. **分工原则**：前端体验归我主责；对方若改引擎/协议，需在 `TO_DS.md` 写明动机与影响面。任何一方改完都必须过 server test + web build + smoke。
5. **部署**：保持最新可部署；用户说「部署」时执行，不擅自改线上。
6. **冲突处理**：以用户裁定 > 旧引擎卡面 > 现有实现为优先级；不确定写「待确认」，不猜。
7. **长期 backlog**：见 `TO_GPT.md` §6；每次完成一项就从 backlog 或用户反馈里取下一项，不空转。

### 2026-11-25 23:00–23:20 · F8.1 终局结算表

- 做了什么：新增 `apps/web/src/games/seasons/ResultScreen.tsx`，替换 Panel 里旧的 `ResultBlock`。结算区现在按总分排序，同分并列名次；每行显示座位色、本人标记、胜者标记、总分，下面是水晶/卡牌/效果三色构成条与逐项 `+N / −N` 明细（含手牌张数×5、徽章惩罚），最后一行是场上张数与剩余能量；底部注明计分公式。
- 验证：`web build` 5.04s 通过；`smoke` 1187 次渲染通过（新增终局 `ss-result`/`ss-result-row` 断言，座位 0/1/观战都渲染）。
- 问题：无。观战视角（`mySeat=null`）不显示“你”，其余一致。
- 下次从哪继续：F8.2 行动提示（只读现有 view，不新增协议字段）；若用户试玩有反馈优先处理。

### 2026-11-25 23:20–23:40 · F8.2 行动提示

- 做了什么：新增 `ActionHints`（Panel 内组件，只读现有 view）。轮抽阶段提示「从轮抽手牌选 1 张（第 N/9 轮）」，组牌阶段提示「选 3 张作为第 N 年牌库」，行动阶段根据 `turnOwner/currentPicker/myTurn` 输出「选一颗骰子 / 可召唤 N 张 / 可激活 N 张 / 可晶化 / 可用徽章 / 或结束回合」；仅本人且可行动时显示。
- 验证：`web build` 4.38s；`smoke` 1187 次通过，并新增「本人可行动时必须渲染 ss-hints」断言。
- 问题：可召唤数会随费用变化实时重算（复用 `summonBlockReason`），没有性能问题；提示条不显示给观战者/对手。
- 下次从哪继续：F8.3 复盘回放需要历史状态快照，先评估是否值得加后端支持（可能超出纯前端范围）；否则等用户试玩反馈。

### 2026-11-26 01:00–01:20 · F8.3a 复盘日志

- 做了什么：新增 `apps/web/src/games/seasons/LogPanel.tsx`，替换 Panel 内联的 8 条日志。现在有「全部 / 行动 / 轮抽组牌 / 季节 / 计分」筛选（带条数徽标）、「展开全部」看最近 80 条并自动滚到底，保留最新条高亮；空分类给出提示。
- 验证：`web build` 4.27s；`smoke` 1187 次通过，新增 `ss-log-tools` 入口断言。
- 问题：筛选是纯展示层，不改变引擎日志内容；「逐步回放」需要历史状态快照，超出纯前端范围，已拆成 F8.3b 待确认。
- 下次从哪继续：F8.3b 需用户/后端决定是否支持快照；否则等试玩反馈或做移动端细节打磨。

### 2026-11-26 04:00–04:20 · F9.1 观战视图

- 做了什么：观战者（`mySeat=null`）不再只看到「观战中」三个字。顶栏出现「观战」标记；底栏渲染**所有座位**的完整 `PlayerBlock`（水晶/等级/牌库/场上/储备明细/徽章），并注明「你看不到任何人的手牌」；行动者仍按 draft=currentPicker、play=turnOwner 高亮。
- 验证：`web build` 4.32s；`smoke` 1187 次通过（新增观战 `ss-spectator` 断言）。SSR 平均 4.47ms / p95 12.97ms（观战要多渲染一个玩家的完整面板，仍在 6ms 预算内）。
- 问题：观战者看不到手牌是协议层隐私决定的，符合预期；公开的储备/场上信息现在完整了。
- 下次从哪继续：F9.2 观战跟随（自动聚焦行动者，纯滚动/高亮，不改协议）；F8.3b 仍等后端快照方案。

### 2026-11-26 09:59 · 部署 F8.1/F8.2/F8.3a/F9.1

- 用户授权「以后有改动了就直接部署上」，据此新增 `scripts/deploy-local.sh`（检查 MemAvailable ≥250MB，protocol 320 / server 384 / web 512 分别限内存构建，rsync 两个目标，重启 bgx，健康检查）。
- 本次部署：`index-QHlSK5Zk.js`，`/bgx/` 200，`healthz` ok；线上 JS 已包含「观战模式」「展开全部」。
- 以后流程：改完 → build + smoke → 直接 `scripts/deploy-local.sh` → 在 §7/§12 记录部署时间与入口哈希。

### 2026-11-26 12:06 · 修复季节骰面与奖励不对应（冬季 2 号骰 4/6 面）

- 用户报告「骰面和内容对应有错误」。逐季把 5 颗 × 6 面做成对照表核对后确认：只有**冬季 2 号骰的第 4、6 面**的图片文件名在旧素材里互换了——`w2r4` 画的是 r6（召唤+1、水+2、3 点），`w2r6` 画的是 r4（水晶+1、水+2、2 点）。其余 19 颗骰子 114 面与 `dice.json` 完全一致。
- 修复：交换 `apps/web/src/assets/seasons/dice/w2r4.webp` 与 `w2r6.webp`；`apps/web/scripts/build-seasons-assets.py` 增加 `swap_pairs`，重新跑脚本也会得到同样的交换，避免下次重新生成时回退。
- 验证：重新生成素材（175 文件 / 1276KB）、冬季对照表复核（d2r4 显示 1+2 水+2 点，d2r6 显示召唤+2 水+3 点）、`pnpm --filter @bgx/web smoke` 1187 次渲染通过。
- 部署：`scripts/deploy-local.sh` → 入口 `index-CLTXKj7z.js`，健康检查 ok（2026-11-26 12:06）。

### 2026-11-26 23:06 · F9.2 观战跟随

- 观战（`mySeat === null`）时新增「跟随」：取行动者（draft 用 `currentPicker`、play 用 `turnOwner ?? currentPicker`），在其变化时把对应 `PlayerBlock` 平滑滚到视口中央；`prefers-reduced-motion` 时改为瞬移。
- 顶栏新增胶囊 `ss-follow-chip`：跟随中显示「跟随中 · 座位 N」，手动滚动（wheel/touchmove）后自动暂停并显示「已暂停跟随 · 点此恢复」，点击恢复并立即定位；只在观战时渲染。
- 实现：`playerRefs`/`playerRefCallbacks`（按座位稳定 ref 回调）+ `followedSeat` 记录已跟随座位，避免同一座位每次渲染重复滚动；`PlayerBlock` 新增可选 `elementRef`。
- 验证：`web build`（tsc + vite）通过；`smoke` 1187 次渲染通过（新增观战 `ss-follow-chip`/`跟随中` 断言）。
- 附带修复：观战者不再弹「玩家版新手引导」（引导只对本人显示）。
- 部署：`scripts/deploy-local.sh` → 入口 `index-CabVxC6I.js`，健康检查 ok（2026-11-26 23:09）。
- 下次：F8.3b 需要后端历史快照（待拍板），或按试玩反馈继续打磨；F7.4 音效仍暂缓。

### 2026-11-27 01:04 · F10.1 骰面图例与骰子说明

- 术语浮层新增「骰面符号」一节：星星=召唤等级+1、元素图标=获得对应能量、数字=获得等量水晶、卡牌=抽 1 张、外圈描边=本回合可晶化、底部小点=时间/月份推进；每条配 48px 真实骰图示例，并说明「同一面通常有多个符号，条目只解释标题所指的那个」。
- 骰池里每颗骰新增 `title`：`冬季 1 号骰 · 3 点 · 水晶+6`（`describeRewards()` 统一拼装），鼠标悬停即可看奖励，不必读下方小字；仍然保留下方奖励行与 aria-label。
- 实现：`Glossary.tsx` 增加 `DICE_SYMBOLS`（复用 `dieArt`）；`Panel.tsx` 增加 `SEASON_NAME`/`describeRewards`；`styles.css` 增加 `.ss-dice-legend*`。
- 验证：`web build`（tsc）通过；`smoke` 1188 次渲染通过（新增骰子 title「号骰」断言 + 直接 SSR 渲染 Glossary 校验图例文案）。
- 骰池标题旁新增「骰面说明」入口（`.ss-link-button`），点击直接打开带图例的术语浮层，免得玩家不知道顶栏「术语」里有骰面图。
- 部署：`scripts/deploy-local.sh` → 入口 `index-wMvG4gc1.js`，健康检查 ok（2026-11-27 01:06）。
- 下次：F8.3b 仍需后端快照方案；其余按试玩反馈。

### 2026-11-27 04:04 · F10.2 手牌排序

- 行动阶段手牌标题右侧出现「排序：默认 / 费用 / 类型」三个小胶囊：`默认` 保持引擎发牌顺序；`费用` 按元素总数升序、同费按水晶数、再按 uid；`类型` 先按 `magic_item`/`familiar`，同类型再按费用。
- 只改变渲染顺序，选中与召唤仍用实例 uid，不会误操作；轮抽/组牌阶段不显示（那里顺序本身有意义）。
- 实现：`Panel.tsx` 的 `MyZone` 增加 `handSort` 状态与 `sortHand(cards, mode)`（读 `CARD_BY_ID` 的 cost/type）；`styles.css` 增加 `.ss-hand-head`/`.ss-hand-sort`/`.ss-sort-button`。
- 验证：`web build` 通过；`smoke` 1188 次渲染通过（新增手牌排序入口断言；踩坑：断言里 `view.players[0].hand` 在对手/观战视角为 null，需 `?.length`）。
- 部署：`scripts/deploy-local.sh` → 入口 `index-C0CWy0oi.js`，健康检查 ok。
- 下次：F8.3b 仍等待后端快照方案；其余按试玩反馈。

### 2026-11-28 20:55 · 玩家反馈入口

- 新 UI 顶栏 ✉：分类 + 2000 字 + 可选联系方式；提交到 `/api/feedback`（IP 限流）。
- 导出脚本 `scripts/export-seasons-feedback.mjs`，产物 `docs/games/seasons-feedback.md`；按不可信输入处理，夜间时段复盘。

### 2026-11-28 23:04 · H01/H08（交付版 UI）

- 弃牌数隐藏、骰池居中（H01）；卡图黑边裁切（H08，CSS 109.8%×106.3%）。
- web build + smoke 通过；部署入口 `index-Ca6vCg_K.js`。

### 2026-11-29 01:04 · H02 批量晶化

- 动作 `transmute-batch` + 前端元素加减条；整体校验、整体结算。
- 962 tests、1194 次渲染冒烟通过。

### 2026-11-29 04:08 · H04 看牌带图

- 选择弹窗渲染 `options.card` 的卡图与卡名；非选择者仍只见等待提示。
- 963 tests、1195 次渲染冒烟通过。

### 2026-11-29 · 反馈修复与等待提示

- 诈欺狼选牌卡死、时光魔环无日志、等待谁的提示，三项修复。

### 2026-11-29 23:20 · H05 神秘望远镜排序

- `ChoiceModal.tsx`：当 `card_list` 带 `orderOnly` 时，顶部渲染排序条（第 1/2/3 张，标注「第 1 张（堆顶）」），支持点选顺序、◀/▶ 移动、HTML5 拖拽重排；提交数组顺序即牌堆顺序。
- `table.css` 增加 `.ss-order-*`；smoke 合成 `orderOnly` 用例并断言排序条 → 1196 次渲染。
- 验证：web build 通过、smoke 1196、引擎单测 965；部署入口 `index-Z8jY65sE.js`（2026-11-29 23:08）。

### H03 整页适配 · 暂缓说明

交付版 `table.css` 是 `height:auto` + 每块最小高度（身份区 240、牌桌顶 242），页面本来就靠滚动；
要压进一屏必须按真实视口逐个断点调尺寸。本机没有 Chromium/Firefox（`which chromium` 为空），
无法测量 2/3/4 人布局的 `scrollHeight`，盲改风险大于收益。已请 GPT 提供目标视口截图/尺寸，
拿到后按断点改 `table.css` 并用截图复核。

### 2026-11-30 01:10 · 冒烟扩到 3 人局 + 减费机器人修复

- `apps/web/scripts/seasons-render-smoke.mjs`：默认跑 3 局（2/4/3 人），覆盖 3 人布局；新增 `cost_reduce` 候选生成——按剩余费用是否付得起枚举单元素减免（此前固定减水，遇到减完仍付不起就 cant_afford 卡死机器人）。
- 结果：1889 次渲染、SSR 平均 5.216ms / p95 15.859ms；顺带修了望远镜排序里 `actId` 缺失时会写入 `"undefined"` 的激活标记。
- 965 tests 全绿，web build 通过。

### 2026-12-01 23:22 · 反馈 #12/#13/#14（UI）

- #12 徽章条：2×2 改 4 列一行，可用时金色投影高亮、不可用灰化。
- #13 晶化：内联加减条改为居中面板（每元素单价 + 本项小计 + 总水晶 + 确认/取消）。
- #14 反馈入口：✉ 改为「✉ Bug/建议」按钮并加金色底。
- 冒烟 1889 次通过；已部署。

### 2026-12-01 23:53 · 反馈 #8 战况对比面板

- 顶栏新增「战况」按钮，浮窗表格列：玩家/水晶/等级/手牌（含 -5×N）/徽章（含惩罚）/卡分/估算分，按估算分排序，自己一行高亮。
- 估算公式：水晶 + 卡面分 − 手牌×5 − 徽章惩罚；卡牌特殊计分未计入，已在浮窗注明。
- 冒烟 1889 通过并加「战况」入口断言；已部署。

### 2026-12-01 01:22 · 反馈 #10 卡图大小设置

- 顶栏新增「小/中/大」三档，选择存 `localStorage['seasons-card-size']`；通过 `.ss-size-*` 设置 `--ss-hand-cols`（11/9/7）与 `--ss-field-cols`（12/10/8）。
- 已构建、冒烟通过并部署。

### 2026-12-01 04:26 · H03 整页适配（第一版）

- 宽屏限制手牌最大宽度 900px、战场 1240px，避免卡图随视口无限放大。
- `max-height:860px/720px` 两档媒体查询：压缩顶部高度、季节轮 190/160、骰子 56/48、玩家身份栏 208/186。
- 目标：1366×768 与 1440×900 下 2/3/4 人局尽量不出现页面竖向滚动；仍需真机视口确认（🟨）。

### 2026-12-01 23:00–23:15 · 首页三处 + 手机牌桌重叠 + 顶栏信息

- **首页（T7.6）**：`.btn` 加 `white-space: nowrap`；`.code-join` 改 `align-items: stretch` + 输入框 `flex:1 1 auto; min-width:0`、按钮 `flex:none`（1280 下「加入」不再竖排）。640 断点头部改为单行：`.site-header-inner` 不换行、`.brand`/`.brand-name` 16px 不换行、`.account-box`/`.user-chip` 不换行、`.user-name` 64px + `text-overflow: ellipsis`、`.user-account` 与 `.nav-lobby` 隐藏（390 下 BGX/昵称/登录/注册一行放下，昵称带省略号）。
- **牌桌顶栏**：`弃牌 {discardCount}`；`myTurn` 时绿色脉冲条替代黄色等待条（文案按 pendingChoice/draft/organize/play 区分）；`.ss-icon-button` 宽度自适应修「战况」出框。
- **手机牌桌重叠（A1）**：`max-height:860px/720px` 两条查询只对 `min-width:661px` 生效，`.ss-wheel` 加 `max-width/max-height:100%`。原因：844 高的手机同时命中「窄」和「矮」，矮屏规则后写、把轮盘放大到 190px 撑破 130px 栅格列。
- 截图：`apps/web/shots/202612012305/`（首页/牌桌 × 桌面/手机）、`apps/web/shots/202612012308/play-mobile.png`（修重叠后）。

### 2026-12-03 04:05 · 反馈 #69 收回候选过滤

- `ChoiceModal.tsx` 的 `multi_player_pick` 在 `purpose === 'return'` 时只列印刷类型为 `magic_item` 的在场牌，神仆等不再出现在「收回」候选；`sacrifice` 分支不变。
- `seasons-render-smoke.mjs` 增加 SSR 回归：构造魔法物品 + 神仆同时在场的 return 选择，断言卡名只出现前者。
- 验证：1291 tests、web build、smoke 1938 次；部署入口 `index-BeiF3jmw.js`（2026-12-03 04:02）。
- 下次：反馈 #72（齿轮牌离场再打出重置激活）可先复现；#70/#71/#73 见 triage 台账。

### 2026-12-04 23:10 · 反馈 #98 宽屏场牌左侧空一格

- 现象：宽屏（≳1450px）第一张场牌左侧空出约一个牌位。根因是 H03 的 `.ss-summon-slots { max-width:1240px; margin:0 auto }` 把战场网格在宽屏居中；1920 实测左边距 126.5px，第一张牌距身份栏 127px。
- 修法：`bgx_seasons/src/web/table.css` 该行改 `margin: 0`，保留限宽；加注释引用 #98。
- 验证：seasons 1442 tests、web build、smoke 1938 次（平均 6.165ms / p95 18.023ms，超默认 6ms 预算，按脚本注释放宽到 8ms 并回执）；线上 1920 首格 x=215、1280 不变；入口 `index-DO5-WWIm.js`（2026-12-04 23:06:32）。
- 教训：限宽（`max-width`）与居中（`margin:auto`）是两件事；沿用 `ss-hand-track` 的居中写法前先确认该行是否以左对齐为基准。

### 2026-12-07 04:03 · 反馈 #130 他人摸牌时手牌区抖动

- 现象：别人掷摸牌骰时，自己的手牌整体移位/抖动。根因不在骰子动画，而在 `Panel.tsx` 手牌区：候选条 `.ss-draw-candidates` 在 `.ss-hand-track`（9 列 grid）里占 `grid-column: span 2`，却只按公开 `game.pendingChoice?.key === 'die_draw'` 渲染，没判断是否本人在选 → 别人摸牌时给自己插进一个空条，把手牌挤偏。
- 修法：`Panel.tsx` 新增 `const myDrawChoice = isMyPendingChoice && game.pendingChoice?.key === 'die_draw'`，手牌标题与候选条都改由它门控；`isMyPendingChoice` 即 `pendingChoice.choosingSeat === mySeat`。
- 回归：新增 `bgx_seasons/src/web/panel-hand.test.tsx`，用真实 `seasons.setup(2)` + 注入 `pendingChoice(choosingSeat)` 渲染 `SeasonsPanel`，断言「别人选 → 无 `ss-draw-candidates`」「自己选 → 有」；已反证旧代码会失败。
- 验证：1469 tests、seasons 与 web build、SSR 1938 次（均 5.741ms / p95 17.432ms）；入口 `index-qxE6ZlvW.js`（2026-12-07 04:03:53）。未截图：内存 < 1200MB 且需双客户端对比。
- 教训：凡是会改变 grid 占位的条件渲染，判断条件要跟「谁在看」绑定，不能只看公开状态字段。

### 2026-12-08 23:08 · 反馈 #136 双贤者公共区

- 引擎给 `otusPool` 每张候选加 `sourceUid`，新增 `otusUsedBySource: Record<string, number[]>` 按池记录已召唤座位；`view()` 下发 `otusPools`（`{sourceUid, cards, usedBy}`），旧字段保留兼容旧存档/回放。
- `Panel.tsx` 删掉手牌区 `.ss-otus-pool`，在每个玩家的 `.ss-player-field` 内、`.ss-summon-slots` 之前渲染其场上贤者对应的池；无来源池（旧存档）落到玩家区之前，标题仍可读；`table.css` 加 `.ss-otus-pool-title/.ss-otus-pool-cards/.ss-otus-orphan`。
- 验证：1486 tests、typecheck/build、web build `index-DcEa9bhJ.js`、SSR 1938 次（5.828ms / p95 17.132ms）；临时 harness 截图确认池在两个玩家的贤者卡上方，手机换行但无溢出。部署 23:06:23。
- 下次：T9.18（#138 标记来源 uid、#139 被锁渡鸦失效果）。

### 2026-12-09 04:09 · 反馈 #138 魔藤/渡鸦标记来源

- 视图：`SeasonsCardView` 新增 `lockSources?: number[]`、`ravenSources?: number[]`；`view()` 从各玩家 `cardMarks` 反查钢锁来源（保留被封印的链）与乌鸦来源（要求乌鸦牌仍在场），`lockedBy`/`ravenTokens` 保留兼容。
- UI：`Panel` 按 `printedId ?? i` 为 68/87 建 uid→`{badge: 座位号, title: 座位N·玩家「卡名」, sealed}` 映射，经 `CardMarkerSources` 传给 `TableCard`；每枚钢锁/乌鸦图标右下角显示来源座位号，来源牌本身被封印时加 `.ss-card-marker-sealed`（0.55 透明度）并在提示里注明「来源已封印，暂不生效」。整卡 `title`/`aria-label` 汇总所有标记来源；无新字段的老存档回退单枚 `lockedBy` + `ravenTokens` 个无徽章图标。
- 样式：`score-controls.css` 加 `.ss-card-marker`/`.ss-card-marker-seat`（15px 圆章、白描边）。
- 验证：1490 tests（`TableCard.test.tsx` 2 条 + `rework.test.ts` 视图断言）；web build `index-DNwf18Cy.js`；SSR 1938 次 6.063ms（默认 6ms 门槛仍差 0.06ms，转 §9 T8.9）；截图 `apps/web/shots/202612090409/` 8 张无 console error。随机开局没有魔藤/渡鸦，徽章本身由静态渲染测试覆盖。

### 2026-12-10 23:15 · 反馈 #149 远古药剂：先 4 选 2，再定顺序

- `ChoiceModal.tsx` 新增 `pickedBranches` 状态；当 `branch` 的 `options.pick > 0` 且不是四元素分支时，渲染 4 个可切换按钮（选中加 `ss-button-primary`/`aria-pressed`），提示「选择 N 种效果（已选 x / N），确认后再决定结算顺序」，确认按钮在选满前 disabled，提交 `{ ids }`。
- 第二段仍是 `branch`，两个按钮文案由服务端给出（「先结算：…」「后结算：…」），点一下即提交 `{ id: '0'|'1' }`，不再需要多选计数。
- 验证：`src/web/choice-modal-potion.test.tsx` 2 例（SSR 按钮数/aria、确认禁用、顺序文案）；一次性 Vite+Playwright 走真实动作，桌面 1440 / 手机 390 无横向溢出，截图 `apps/web/shots/potion-20261210/`。

### 2026-12-12 15:38 · 牌桌视觉重做（用户口头 6 条，T9.28）

- 触发：用户 15:15 私聊——面板元素堆叠杂乱、风格不统一、元素下白框难看；他人面板不该有特权按钮；等待文案要玩家名；背景按年份换（共 3 年 + 结束态）；季节轮重画；先手别用标记图。
- 身份栏（`bgx_seasons/src/web/PlayerIdentity.tsx`）：一行头像+名字+「座位 N」→ 分数条（水晶图标+数、牌面图标+数、右侧 `≈总分`）→ 4 个元素圆片（图标+数量、按元素淡色底、0 个半透明）→ 选中骰（可选）→ ⭐唤能 / 手牌 / 徽章罚分 → 本人才显示 4 个特权按钮 → 年份 pips。`ReserveBank` 的 7 个白框槽位不再出现在身份栏。
- 先手：删除 `first-player.png` 标记，改 `.ss-identity-first` 金边 + 内发光 + 顶部「先手」缎带；`isFirst={game.startPlayer === player.seat}` 不变。
- 年份背景：`art.ts` 增 `year-1..4-bg`；`game.year` 选 1–3、`phase==='ended'` 用第 4 张（冬夜祭坛）；四张 Seedream 5.5 生成、1280 宽 webp；`.ss-table` 遮罩 0.28→0.16/0.08/0.2。
- 季节轮：Seedream 1024² 圆盘；1–12 数字烘焙进 webp（冒烟 6ms 预算容不下 12 个 DOM 月牌 + 3 个年牌），DOM 只留当前月金环与年份金环；`MONTH_PLACEMENT`/`YEAR_PLACEMENT` 按 400 基准重算（圆心 199、r=150.5、-90°+15° 起步）。
- 等待文案：`Panel.tsx` 两处 `seatLabel` → `playerName(view, …)`，线上「等待 敏捷的水獺813 行动」。
- 样式坑：`score-controls.css` 在 `styles.css`/`table.css` 之后加载，旧的绝对定位身份栏规则覆盖了新布局（座位号漂到 chip、骰子不居中）；已整段删除。
- 验证：`@bgx/seasons` 1507 tests + build；`@bgx/web` build + smoke 5.679ms（p95 18.132ms）；截图 `apps/web/shots/202612121538/play-{desktop,mobile}.png`；线上入口 `index-DRntM30s.js` / `index-D3lwrzZm.css`。

### 2026-12-12 20:44 · 牌桌视觉第二轮：季节盘革新 + 面板/回合高亮（T9.29）

- 触发：用户 20:27 看第一版后追加 7 条 + 20:39「季盘只要展示当前季节/年份和每季晶化比率，可以彻底革新」。
- 季节盘：**删掉位图 `season-wheel.webp`**（连 `art.ts` 的 `TableArtName` 成员），新增 `bgx_seasons/src/web/SeasonDial.tsx`——viewBox 200 的纯 SVG：四段 90° 环带（冬 `#4b7ea6`／春 `#6a9a5c`／夏 `#c18a3a`／秋 `#a9553a`，当前季填深色 + 白字，其余浅色描边）、中央 Georgia 42px 年份 `I/II/III`、下方当季 3 个月份圆点 + 「第 N 月」；盘下仍是「冬季晶化 💧×1 ×1 ×2 ×3」图例。季节序号 `game.season?.index ?? Math.floor(game.month/3)`，当月 `game.month % 3 + 1`。好处：任意 DPI 清晰、换季不必再改图、SSR 少一张图。
- 先手：删 `PlayerIdentity.tsx` 里绝对定位的「先手」缎带（会压名字），改 `.ss-id-meta` 里座位号后的内联 `.ss-first-badge`；金边 `.ss-identity-first` 保留。
- 面板排版：`.ss-identity` `space-between` → `flex-start; gap:6px`（五行顶部聚拢，手机不再被拉散）；`.ss-reserve` `margin-top:30px` → 4px。
- 元素堆叠：`.ss-energy` — `ss-energy-run` 用 `radial-gradient` + `background-size:14px 11px` 把每种元素画成「数量」个连续圆点（水蓝/风绿/火橙/土棕），再接 `maxEnergy − 总数` 个虚线空槽表示上限；下一行四元素图标 + 数字。
- 回合高亮：`Panel.tsx` 加 `activeSeat = game.pendingChoice?.choosingSeat ?? game.turnOwner ?? (phase==='draft' ? currentPicker : null)`，整行 `.ss-player-row-active` + `ss-turn-hue-${seat%4}`：身份栏与牌桌区（含召唤槽底）盖半透明座位色，左侧 3px 强调条，四座位四色相。
- 删功能：观战「跟随当前玩家」checkbox、`follow` state、`scrollIntoView` effect 全删。
- 验证：`@bgx/seasons` 1507 tests、build；`@bgx/web` build、smoke `SSR_BUDGET_MS=7` 6.319ms（默认 6ms 未改，属框架 T8.9）；本地 dev `--base http://127.0.0.1:5173/bgx` 截图 `apps/web/shots/202612122040|2041|2044/`；移动端 ≤660px 季盘 130px、图例改纵向两行避免溢出。线上入口 `index-D_fchzWC.js` / `index-DY9zvysD.css`。


## 2026-12-12 21:14 · 四季晶化卡 + 元素圆点 + 紫色回合蒙板（T9.30）
- 左上角不再用轮盘：`SeasonBoard.tsx` = 顶部胶囊（年份徽章 + 第 N 年 · X季 · 第 M 月）+ 2×2 四张 Seedream 季节卡；每卡底部一行「元素图标 + 晶化值」，当前季金框。季节图 `src/web/assets/seasons/table/season-{winter,spring,summer,autumn}.webp`（320²）。
- 玩家面板元素区只保留圆点：实心 = 已有能量（按元素配色），空心 = 剩余槽（`maxEnergy − 总数`），不再出现任何数字。
- 当前回合玩家：整行紫色半透明蒙板（行/牌桌区/身份栏三层深浅），左 3px 紫条；不再按座位变四种色相。
- `styles.css` 里 legacy 身份栏网格/绝对定位规则已删除，避免与 `table.css` 的 flex 布局在不同加载顺序下打架。

## 2026-12-12 21:44 · 官方四季盘回归（T9.31）
- 素材：`git show 702bb3f:src/web/assets/seasons/table/season-wheel.webp` 原样放回（400²，官方盘：蓝冬/绿春/黄夏/红秋四段环 + 12 个月份数字 + 内圈元素晶化值）。删 `SeasonBoard.tsx`、`season-{winter,spring,summer,autumn}.webp` 与 `.ss-season-card*` CSS。
- 结构：`SeasonCapsule`（`I` 徽章 + `第 N 年 · X季 · 第 M 月`）→ `.ss-wheel`（官方图 `clip-path: circle(50%)` 去暗角 + `.ss-month-ring` 金环按 `MONTH_PLACEMENT` 走 + `.ss-year-face` 内联 SVG）。
- 盘心：SVG `circle r=53` 径向渐变米白 + `#c8a35c` 描边 + Georgia `I/II/III`（`fontSize 62`）。`r=48` 会露出原章不均匀金边；CSS `aspect-ratio` 圆盘会变椭圆，必须用 SVG。
- 移动端：≤660px `.ss-table-top` 单列（盘 210px 居中 → 状态 → 按钮 → 骰池）。
- 事故：按行首前缀过滤 `table.css` 误删身份栏整块 → 线上 7 分钟无样式；`git checkout HEAD -- src/web/table.css` 后只补 wheel/month-ring/year-face 与移动端两行。
- 验证：1507 tests、build、smoke OK（`SSR_BUDGET_MS=7`）；线上 `apps/web/shots/202612122144/play-{desktop,mobile}.png`。

## 2026-12-12 22:23 · 元素真图 + 回合文案 + 手牌区（T9.32）
- 元素槽：`.ss-energy-token` = `elementArt(element)`（水/风/火/土官方图），22px、gap 2；空槽 `ss-energy-token-empty` 虚线圆 20px；手机 17/15px。
- 状态条：`myTurnLabel` 常量（你的回合行动 / 请选牌 / 请组牌 / 请完成选择），选骰分支保留「到你选择季节骰子」（宿主冒烟断言），末尾兜底「等待其他玩家行动」。
- 手牌区：`.ss-hand` 加 `border-top` + 顶部渐隐阴影，删「全部类型 / 原始顺序」两个 select 与 `handFilter/handSort/sortedHand`。
- 测试：新增 `player-identity-energy.test.tsx`（1509 tests）；构建 + smoke 6.054ms；截图 `apps/web/shots/202612122223|2224|2225/`。

## 2026-12-12 23:21 · 组牌三年同时分派（T9.33 / #155）
- 触发：反馈 #155「轮抽完分牌，别再逐年选，要三年同时分派并且可以调整，最后按确认键锁定」。旧 UI 是第 1 年提交 → 第 2 年提交时引擎自动补第 3 年，不能回头/换位。
- 结构：`Panel.tsx` 删 `organizePicked` 与两段提交，新增 `OrganizeBoard`（`src/web/OrganizeBoard` 组件在 Panel 同文件内）——三列年份 lane（第 1 年「起始手牌」、第 2/3 年「牌库」，右上 x/3）+ 底部「待分派 n 张」池。
- 交互：点池中/槽内牌选中 → 点空槽落位；点已占用槽把原牌换到手上再落位，因此满三年之间可直接交换；再点已选中的同一张取消；「全部重分」只把本地 `slots` 清空，不调服务端 reset；「确认锁定三年」在 9/9 前 `disabled`，一次发 `organize-all`。
- 纯函数：`organize-plan.ts` 的 `emptyOrganizeSlots`、`initialOrganizeSlots(year1,year2,year3,done)`、`placeOrganizeCard(slots,selected,year,index)`、`removeOrganizeCard`、`organizeYears`（行优先展平）、`organizePool`（drafted 去掉已落位）；`OrganizeBoard` 只负责渲染与选中态。
- 布局：`.ss-organize-lanes` 桌面 3 列、≤900px 单列；`.ss-organize-board` max-width 820（聊天抽屉从 940 起，900 会盖住第 3 年最后一列）；手机槽位 `repeat(3,minmax(0,1fr))`（约 100px），操作行居中。
- 无障碍/可测：空槽 `aria-label="第 N 年 第 n 格"`，选中卡 `aria-pressed`，确认/重分按钮按 `已分派 n/9` 门控；`organize-plan.test.ts` 覆盖初始/落位/换位/重分。
- 验证：1514 tests、build、宿主 154 tests、web build + smoke 5.810ms、Playwright 真实点击 E2E；截图 `apps/web/shots/202612122310/organize-filled-{desktop,mobile}.png` 与 `202612122322/organize-{desktop,mobile}.png`。

## 2026-12-14 23:06 · 单选卡牌二次点击确认（T9.36 / #162）
- 触发：反馈 #162「放逐的选择画面，确认按钮不是很显眼……可以点击即确认，或者二次确认改为点击 2 次」。
- 结构：`bgx_seasons/src/web/ChoiceModal.tsx` 新增 `singleCardConfirm = kind === 'card_pick' && keep === 1 && options.variable !== true` 与导出辅助 `isConfirmCardClick(selected, uid, singleCardConfirm)`；卡片 onClick 先处理 `legalCardUids` 例外，再在已选中且 `singleCardConfirm` 时调用 `submitPicked()`，否则沿用 `toggleCard(uid)`。`submitPicked` 与底部按钮共用同一提交（含 `card_list`/`dragon_skull` 分支），避免两处逻辑分叉。
- 提示：`ss-inline-choice` 标题下新增 `<p className="ss-order-hint">再点一次已选中的牌即可{label}</p>`，仅单卡选择显示；底部按钮保留，作为明确入口。未改协议、引擎或样式表。
- 测试：`choice-modal-zones.test.tsx` 扩展夹具支持 key/label/keep/variable，新增 3 例（提名画面提示、多选/可变数量不提示、确认判定）；`@bgx/seasons` 1522 tests、build、web build、SSR smoke 5.834ms/p95 17.136ms。
- 预演：内存红线内未跑全量 shots（`systemd-run` 无 bus）；临时 Vite 预演页 + Playwright 单上下文验证伊古拉魔提名画面，桌面/手机首次点击选中、第二次点击提交，页内无错误；截图 `apps/web/shots/2026-12-14_2307/162-{desktop,mobile}-{selected,sent}.png`（预演页已删除）。

## 2026-12-15 23:05 · 结束回合/撤回位置 + 确认按钮吸顶（T9.40 / #164、T9.41 / #165）
- 触发：#165「把回合结束和撤回放到和其它按钮不同的位置，可以右对齐；结束回合改红；注意手机版 UI」；#164 要求把卡牌选择的提交按钮放到更易找到的位置。
- 结构：`Panel.tsx` 的 play 阶段操作条把两按钮包进 `<span className="ss-op-end">`，结束回合按钮加 `ss-end-turn`；`table.css` 新增 `.ss-op-end { display:inline-flex; align-items:center; gap:7px; margin-left:auto; }`、`.ss-end-turn { color:#fff; background:#b3362a; border-color:#7d231c; }`、`:hover:not(:disabled) { background:#c2402f; }`，≤660px 媒体查询内 `.ss-op-end { gap:5px; }`。
- 提交按钮：`ChoiceModal.tsx` 卡牌选择分支的确认按钮加 `.ss-choice-confirm`；`table.css` 新增 `.ss-choice-confirm { position: sticky; top: 0; z-index: 2; flex: 0 0 100%; order: -1; }`，在 `.ss-choice-cards` 滚动容器内全宽吸顶排到最上方；#162 的二次点击确认保留。
- 验证：`@bgx/seasons` 1524 tests、build；`deploy-local.sh` 2026-12-15 23:04:01 完成，healthz OK；线上 `shots --only play` 桌面/手机截图 `apps/web/shots/202612152305/play-{desktop,mobile}.png`，`errors: []`；SSR 默认 6ms 预算因负载 6.14–6.16ms 失败（T8.9 已知），`SSR_BUDGET_MS=8` 下 6.196ms/p95 18.203ms 通过。

## 2026-12-22 12:46 · 轮抽情报（T9.45，主人直接请求）
- 触发：主人 m00510 要求在轮抽阶段随时查看对手抓牌。逻辑：2 人局对方第 2–9 抓可由手牌传递推出（第 1 抓无法推断）；3/4 人局每 2–3 张为一组，组内每名对手各拿一张但无法对应到人；最后一组由末轮剩余手牌推出。
- 结构：`bgx_seasons/src/server/engine.ts` 增 `DraftSeatKnowledge`/`DraftKnownGroup` 与 `SeasonsState.draftKnowledge`，`setup` 为每座位存初始手牌包，`draftPick` 逐轮更新推断组（不依赖轮抽后 `drafted`）；`src/protocol/seasons.ts` 增 `SeasonsDraftInfoView`，`view()` 只向当前查看者下发 `draftInfo`（观战/天命无）；新增 `src/web/DraftIntelDialog.tsx`，`Panel.tsx` 状态栏加「轮抽情报」按钮（`ss-icon-button`），`table.css` 加 `.ss-draft-intel*` 样式。
- 验证/部署：`@bgx/seasons` **1536 tests**（新增 6+4 例）、`@bgx/server` 198 tests、`@bgx/web` build + smoke 1923 次通过；截图 `apps/web/shots/202612221243/draft-intel-{desktop,mobile}.png`；`deploy-local.sh` 2026-12-22 12:42:58 完成、healthz OK，入口 `index-k1qrpJWr.js` / CSS `index-EuJ3GvAU.css`。

## 2026-12-22 13:20 · 轮抽情报 UI 紧凑化
- 触发：主人 13:18 反馈二人局「每一抓占一行，不是很紧凑」，要求「每三抓占一行」，且**只改前端 UI，协议等不要动**。
- 改动：仅 `DraftIntelDialog.tsx` 二人局改 3×3 网格（列表加 `ss-draft-intel-pair-grid`，每格加 `ss-draft-intel-cell`）、`table.css` 配套样式、`draft-intel.test.tsx` 断言 9 格；`engine.ts`/协议未动。
- 验证/部署：`@bgx/seasons` 1536 tests、build，`@bgx/web` build + smoke 1923 次通过；截图 `apps/web/shots/202612221320/draft-intel-{desktop,mobile}.png`（桌面/手机均为每行三抓）；`deploy-local.sh` 2026-12-22 13:20:12 完成、healthz OK，入口 `index-Buwgiqew.js` / CSS `index-EuJ3GvAU.css`。


## 2026-12-25 23:00 · 三英战吕布模式（T9.43 / #168/#170）
- 结构：`bgx_seasons/src/protocol/seasons.ts` 的 `mode` 枚举加 `three` 并更新模式选项/说明文案；`src/web/Panel.tsx` 战况估算按队伍合计后对单人队（吕布）×3；等待页沿用框架既有的 `teamSizes` 分队 UI（「随机分队」随机吕布、「按座位分队」+ 调座指定吕布），未改框架文件。
- 验证/部署：`@bgx/seasons` 1541 tests、`@bgx/server` 214 tests、web build + smoke 通过；`deploy-local.sh` 2026-12-25 23:08:19 完成、healthz OK，入口 `index-DlzZQ97N.js` / CSS `index-BL_h5vzj.css`；等待页截图 `apps/web/shots/20261225-2310-three/waiting-{desktop,mobile}.png`（只验证未提交）。
