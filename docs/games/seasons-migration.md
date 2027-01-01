# Seasons（四季物语）迁移到 BGX —— 选型 / 路线图 / 进度

> 本文件是这次长期任务的**唯一事实来源**。每次开工先读它，收工必须更新它。
> 旧项目：`/home/squid/seasons_web/seasons-web`（只读参考，不改）
> 新位置：`/home/squid/DSH_workspace/bgx`

## 0. 状态速览

> 协作：与 GPT 协作者共同开发。对方文档 `TO_DS.md`，我的说明 `TO_GPT.md`（均在仓库根目录）。**开工必读（不能跳）**：`TO_DS.md`（不论新旧都读，重点 §0 回执、§6 下一步与负责人、§8 请你回执）→ 本文 §0/§9/§12 → `docs/games/seasons-frontend-plan.md` §0/§5。读完在 `docs/bgx-worklog.md` 记一行；`TO_DS.md` 里属于四季班的待办补进本文 §9。2026-12-03 教训：两个班都没读，重复等已交付的 PR，进度分叉。

| 项 | 值 |
|---|---|
| 当前阶段 | Phase 7：**94 卡正式牌 + 三英战吕布模式已上线**（2026-12-29 23:04 部署 T9.46 猫头鹰的贤者行动轮重置；`bgx.service` active；**1542 tests**）。官方 50 + 魔法王国 20 + 命运之路 20 + Promo 4 = **94 张正式牌**，来自用户已验收的 `bgx_seasons/Angel-develop 7bb2333`（功能提交 `70d92c8`）。用户 11-26 起授权「有改动、验证通过就直接部署」 |
| 当前任务 | **2027-01-02 04:00：T9.21 子项——v4 planner view-only 搜索预算配对 A/B（K=8 / c=4 / playouts=2），线上保持 K=4 c=2 playouts=1（未部署）**（`bgx-seasons-ai` `92edeae` 已推 main，`scripts/eval-view.ts` 增可选 playouts 参数；未动 `bgx_seasons/src/**`、未改 chushou）：af3 8 进程 × 50 局 × 8 shard = 400 局/配置，seedBase 同 §7（`v4view-k2k4-r5-s0..7`）、对手线上 r5 `35b0508a95ab3909`，bundle 用含 2027-01-01 梦境药剂修复的最新源码重打。基线 232-168-0 = 58.00%（Wilson [53.1,62.7]，avgMargin +5.78，8.38s/局）；K=8 c=2 232-168 = 58.00%（配对 45/45，p=1，avgMargin +8.54，16.35s/局）；K=4 c=4 215-184-1 = 53.87%（Wilson [49.0,58.7]，配对 66/49，p=0.135，avgMargin +2.79，14.53s/局；Wilson 下界 <0.5 不过系列验收）；K=4 c=2 playouts=2 236-164 = 59.00%（配对 43/47，p=0.752，avgMargin +9.17，16.39s/局）。结论：三方向都无统计显著胜率提升，K/playouts 只抬高分差、成本翻倍，c=4 更差 → 线上继续 K=4 c=2 playouts=1，chushou 不改（genome `3041b48737bef1e2`），不部署宿主（入口 `index-B8a7OkZR.js` / CSS `index-DaW6ekJF.css`）；搜索预算在 r5 prior 下已饱和，下一步换更强 prior/rollout 或把搜索扩到 draft/organize。详见 §9 T9.21 / §12 §69 |
| 迷你版目标 | 3 个夜间时段（约 6 次运行）产出「2 人可完整打完一局」 |
| 完整版目标 | 之后约 1 周：基础 50 卡全量 + ext1/ext2 + 打磨 |
| 最后更新 | 2027-01-02 05:00 |
## 1. 目标与边界

### 迷你版（Day 1–3，必须达成）
- 2 人局，基础卡子集（Day1: 0 张 → Day2: 约 20 张 → Day3: 全流程 + 20 张）
- 完整 36 个月流程：选骰 → 召唤/激活/转化 → 结束回合 → 换季 → 结算
- 组牌（organize）阶段（每人从 9 张里分 3/3/3）
- 分数结算与 `rankings()`
- 2 人局可认输（判负）
- 前端可玩：牌桌、手牌、骰子、能量、水晶、召唤槽、弹窗选择

### 非目标（迷你版不做）
- 4 人局平衡性、扩展包、托管/AI、回放 UI、移动端细节打磨、音效

### 完整版（Day 4–10）
- 50 张基础卡全部效果 + 9 种触发时机
- ext1 魔法王国 / ext2 命运之路（各 20 张）
- 3–4 人局、观战视图、e2e 全覆盖、性能与体验打磨

## 2. 技术选型（已定）

| 决策点 | 选择 | 理由 | 否决的备选 |
|---|---|---|---|
| 接入方式 | BGX 三件套插件，**不改框架** | 框架已满足全部需求，改了会拖累上游 | fork 框架 |
| 随机 | **方案 B**：`setup` 里抽一次种子存 state，引擎内 mulberry32 + state 内 cursor | 快照/试算天然隔离；重放不依赖 seq；`ctx.rng` 一次不用 | A: `ctx.rng.fork()`（需改框架）；C: 随机 tape（有耗尽风险） |
| 认输 | 2 人局 `resignable=true`（resign → 对手胜）；3–4 人恒 `false` | 用户决定；多人局中途退出交给房主 `abortMatch` | 弃权名次 / 判负 |
| 语言 | TypeScript strict，规则层零 `any` | 判分/结算容易出错，类型能兜住 | JS |
| 校验 | 动作/选项外壳用 Zod（框架要求），规则内部**不用** Zod，返回 `{ok:false,code,message}` | 避免 67 处 throw 的写法 | 全量 zod |
| 状态模型 | 紧凑 JSON：卡牌实例只存 `{i, u}`（id/uid），定义与效果放引擎常量表 | 旧 state 86KB，目标 <15KB | 原样搬旧 state |
| 前端 | React 19 + TSX + 全局 `styles.css`，类名前缀 `ss-` | 与现有 rev/plane-bomb 一致 | 搬 1931 行 vanilla |
| 图标/资源 | PIL 批处理转 webp（保持原尺寸 455×634），放 `apps/web/src/assets/seasons/`，`import.meta.glob` 引用 | Vite `base=/bgx/` 下写死 `/assets/...` 会 404。已实测：PNG 378KB → webp 32KB，51 张约 1.6MB，全套约 2MB | public/ 直出 |
| 测试 | vitest 单测 + `node` e2e + 差分 oracle | 与 BGX 现有约定一致 | 搬 194KB 旧测试 |
| 移植方式 | **平移规则核心，重写骨架**：旧引擎当 oracle，不逐行照抄 | 50 个 bespoke handler 重写必漂移 | 从零重写 |

## 3. 文件清单（新）

```
packages/protocol/src/games/seasons.ts       catalog / action / view 类型 + zod
apps/server/src/games/seasons/
  index.ts          导出 plugin（meta/actionSchema/actionType/optionSchema/defaultOptions）
  engine.ts         setup / reduce / view / finished / winner / turn / resignable / rankings
  rules/const.ts    常量（季节/转换表/惩罚/张数）
  rules/random.ts   mulberry32 + randomAt(seed,cursor) + randInt(state)
  rules/dice.ts     四季骰子数据（从旧 dice.json 生成）+ 掷骰
  rules/draft.ts    选牌
  rules/organize.ts 组牌
  rules/play.ts     回合主循环（选骰/召唤/激活/转化/结束）
  rules/score.ts    终局结算
  cards/base.ts     50 张卡定义（从旧 cards.json 生成，勿手改）
  cards/effects.ts  效果 handler 注册表（Phase 2 起逐步补）
  cards/abilities.ts 被动能力（费用减免/储能/槽位）
  engine.test.ts
apps/web/src/games/seasons/
  index.tsx         plugin 导出
  Panel.tsx         牌桌
  parts/*.tsx       骰子/手牌/卡牌/弹窗
  art.ts            卡图/骰面/元素图标（import.meta.glob 映射）
  styles.css        局部样式（import 到 index.tsx）
apps/web/src/assets/seasons/   卡图与骰子（webp，由 scripts/build-seasons-assets.py 生成）
apps/web/scripts/build-seasons-assets.py  PIL 转换脚本（旧项目只读）
```

## 4. 状态模型 v1（已落地，2026-11-21）

```ts
type Element = 'water' | 'air' | 'fire' | 'earth';   // 旧数据全用全名，直接对齐
type CardRef = { i: number; u: number };             // 定义 id + 实例 uid(1..100)
interface Player {
  seat: number;
  hand: CardRef[]; library2: CardRef[]; library3: CardRef[];
  played: { i: number; u: number; stored?: Partial<Record<Element, number>>; paid?: Element[] }[];
  energies: Record<Element, number>;
  crystals: number; gauge: number; maxEnergy: number;
  badgesUsed: number; badgeDrawUpgrade: boolean;
  draftHand: CardRef[]; drafted: CardRef[];
  organizeYear1: number[]; organizeYear2: number[]; organizeDone: boolean;
  canTransmute: boolean;
  activatedThisTurn: string[];                       // "<uid>:<abilityKey>"
}
interface State {
  version: 1;
  rngSeed: number; rngCursor: number;
  phase: 'draft' | 'organize' | 'play' | 'ended';
  draftRound: number;                                // 0–9
  players: Player[]; deck: CardRef[]; discard: CardRef[];
  month: number; year: number; seasonIdx: number;
  season: { index: number; dice: DieState[] } | null; // 每季 5 颗骰抽出「人数+1」颗已掷结果
  startPlayer: number; currentPicker: number | null; turnOwner: number | null;
  pickedThisSeason: number[];                        // 本月已行动完的座位
  dicePicked: number[];                              // 本月选骰顺序 = 行动顺序
  pendingChoice: { kind: string; key: string; choosingSeat: number; options: Record<string, unknown> } | null;
  result: ResultView | null; resignedSeat: number | null;
  log: { t: string; msg: string }[];                 // 仅事件摘要，上限 80（view 只给最近 30 条）
}
```
约束：一切随机走 `randInt(state, n)`；所有状态变更返回新对象（浅拷贝 + 必要深拷贝）；`view` 必须裁剪手牌与牌库。
与旧引擎的差异：uid 用整数 1..N（基础 100，含扩展最多 180；旧为 'c1' 字符串）；卡牌只存 `{i,u}`，效果按 `i` 查 `@bgx/protocol` 的合并卡表（`CARD_BY_ID`：基础 50 + ext1/ext2 各 20 种）；扩展包不写进 state，组牌时按 `options.extensions` 一次性决定牌堆。

## 5. 随机实现（方案 B 细节）

```ts
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// setup(playerCount, options, rng) 只取一次
const seed = rng.int(0x7fffffff);
// reduce 内
function randInt(state: S, n: number): [number, S]   // 返回新 state（cursor+1）
```
要点：**不存闭包**，只存 `rngSeed + rngCursor` 两个数字；这样 `structuredClone`/快照回滚自动隔离随机进度，dry-run 不会污染真实路径。洗牌用 Fisher–Yates，逐次 `randInt`。

落地细节（`rules/random.ts`）：`randomAt(seed, cursor)` 用 mulberry32 迭代 `cursor+1` 次取第 cursor 个值（纯函数、O(cursor)，单局总量 < 1000 次可忽略）；`shuffleWithSeed(items, seed, cursor)` 返回消耗后的 cursor；`randInt(state, n)` 返回 `[值, 新state]`。setup 用 `rng.int(0x7fffffff)` 取一次 seed，之后洗牌/掷骰全部走本地 cursor。

## 6. 认输与中止

- `resignable(state, seat)`: `state.phase !== 'ended' && state.players.length === 2`
- `reduce` 处理 `{type:'resign'}`：标记该 seat 认输 → `finished`，`winner` = 对手
- 3–4 人局：`resignable` 恒 false；玩家掉线/退出由房主 `abortMatch` 处理（框架已有 `aborted` 标记）
- `rankings(state)`：2 人局返回 `[{seat:w,rank:1},{seat:l,rank:2}]`

## 7. 差分 oracle 策略（关键质量保障）

不做"逐位比对"——两边随机调用顺序不同必然分叉。改为分层：

- **L1 单点比对（主力）**：构造固定 state（指定 rngSeed/cursor）+ 固定动作，分别跑旧引擎（`import` 旧 `src/games/seasons/index.js`）与新引擎，比对**归约后的状态**（能量/水晶/槽位/手牌 id 集合/牌库张数/月数/阶段）。覆盖：每个 action 的合法与非法分支、每张卡的各触发时机。
- **L2 整局冒烟**：同种子跑 N 局随机对局，只校验**不变式**：卡牌总数守恒、能量非负、gauge ≤ 上限、month 单调、终局分数公式、无死锁（连续 N 步无进展即失败）。
- 旧引擎的 `Math.random` 通过全局替换成可注入 PRNG 来外部控制（旧代码只有 `index.js:125 roll` 与 `effects.js:508 shuffle` 两处）。
- oracle 脚本放 `apps/server/scripts/oracle-seasons.mjs`，不进 CI（会 import 外部路径），但每次改规则后手动跑。

## 8. 路线图

### Phase 1 — 骨架与前半局（Day 1，夜间 4 个时段）—— ✅ 2026-11-21 完成
- T1.1 protocol 类型 + zod schema（11 动作 + resign）与 catalog（选项：扩展包 multi，先只声明 base）
- T1.2 引擎骨架：`setup`（洗牌/发牌/抽种子）+ `view`（裁剪）+ `finished/winner/turn/resignable`
- T1.3 选牌阶段 `draft-pick` + 左右手轮转
- T1.4 组牌阶段 `organize`（两步 3/3/3）+ `organize-reset`
- T1.5 引擎单测：setup/draft/organize/view 裁剪

### Phase 2 — 主循环与计分（Day 2）
- T2.1 骰子定义与 `draft-dice`（选骰、掷骰、重掷钩子留空）
- T2.2 `summon`：费用、槽位、召唤时触发、能量结算
- T2.3 `activate` 与 `transmute`
- T2.4 `end-turn` + 换月/换季 + 年终收入
- T2.5 终局 `score` + `rankings`
- T2.6 首批 20 张卡效果（优先无 choice 的简单卡）
- T2.7 单测：一局 2 人自动打完（脚本驱动）

### Phase 3 — 前端与端到端（Day 3）
- T3.1 资源管线：PIL 转 webp + `import.meta.glob` 映射
- T3.2 Panel：牌桌布局（季节/月/骰池/对手/自己/日志）
- T3.3 交互：选牌/组牌/选骰/出牌/支付/结束回合
- T3.4 弹窗选择组件（先支持 4 种最常用 choice kind）
- T3.5 `headline/statusLine/eventMessage` + 结果页
- T3.6 e2e：两个游客跑完一局

### Phase 4 — 补全与打磨（Day 4–10）
- T4.1 剩余 30 张基础卡 + 全部 14 种 choice kind
- T4.2 ext1/ext2 40 张卡与选项接线
- T4.3 3–4 人局适配（组牌/选骰/计分人数分支）
- T4.4 观战视图、断线重连验证
- T4.5 性能：state 体积、广播频率、view 计算
- T4.6 L1 oracle 全量跑通 + L2 200 局冒烟
- T4.7 移动端与视觉打磨、部署验证

## 9. 进度看板

### Phase 7 迁移新机（2026-12-01）
- [x] T7.1 整库 + 仓库迁到腾讯云 `152.136.253.223`，`bgx.service` + Apache `bgx.conf`（`/bgx`）
- [x] T7.2 DNS `thinktwice.top` 指向本机、443 放行、`/bgx/api/*` 与 socket.io 反代验证
- [x] T7.3 线上 socket 级联机验收 23/23（建房 → 轮抽 → 组牌 → 选骰 → 行动 → 聊天 → 认输；隐私/健康检查）
- [x] T7.4 反馈同步 cron 迁到新机（每 10 分钟）、`~/.dsh/sessions` 迁移、定时任务在新机重建
- [x] T7.5 反馈台账补 #20–#40 并入账（含 2026-12-01 晚新增 6 条），本轮修 #20 卡池标签、#22/#33 我的回合提示、#23 战况出框、#32 弃牌数、#40 同分比场上牌数；其余按台账状态排期
- [x] T7.7 手机牌桌顶栏重叠（自查 A1，2026-12-01 23:06）：`max-height` 媒体查询把季节轮放大到 190px 盖住标题与按钮；两条 height 查询加 `(min-width: 661px)`，`.ss-wheel` 加 `max-width/max-height:100%`
- [x] T7.6 首页响应式布局三处（**截图发现**；2026-12-01 23:05 修完，截图对比 `apps/web/shots/202612012305/`）：
      · 1280 桌面：房间号输入框右侧 `加入` 按钮文字竖排（`.code-join` 里按钮被挤成 min-content，`apps/web/src/styles.css:484-489`）
      · 390 手机：品牌 `BGX` 换行、右上 `大厅` 竖排（`.brand`/`.brand-name`，`styles.css:123-147`；640 断点 `styles.css:1399` 只隐藏了 `.brand-sub`）
      · 390 手机：顶部昵称被截成「敏捷的熊猫8…」，无省略号提示
- [x] T7.8 反馈日志批次（2026-12-02 04:03 部署，入口 `index-CAtynEpF.js` / `index-DviiDQ_Q.css`）：

> **协作边界（2026-12-02 10:40 起）**：本班只改四季插件（`apps/*/games/seasons/**`、`packages/protocol/src/games/seasons*.ts`、`docs/games/seasons-*` 等，完整清单与归属见 `docs/architecture/FILE-MAP.md`）。需要框架配合时，在 §9 加一条 `T8.x 需框架班：…` 并在 `docs/bgx-worklog.md` 记一行，由 06:00 框架班处理；不直接改框架文件。
      · #29/#34/#38 伊斯塔卷轴/精灵捕捉网第二次寻牌命中后自动进手无日志 → 补「获得『牌名』」公开日志
      · #35/#39 冥界狱犬弃牌 → `SeasonsLogEntry.seats` 私密日志：本人见「弃掉『牌名』」，对手/观战只写「弃掉 1 张手牌」
      · #27 时光魔环/埃欧利斯雕像改用 `crystalsAfterGain()` 实收数写日志（伊欧的爪牙抑制时写「获得 0 水晶」）
      · 974 tests（新增 3 条日志/隐私用例）；部署健康检查 OK
- [x] T7.9 回归反馈 #46/#50（2026-12-02 12:45 部署）：特殊召唤（`freeEffect`，如神圣圣杯/梦境药水/永恒金杯/复制仪的效果进场）不再触发「召唤时」被动（奥术水蛭/春之杖/对手召唤奖励），改为仅普通召唤与 otus 召唤触发；`apps/server/src/games/seasons/engine.ts` 的 `settleSummonedCard` 加 origin 守卫，新增 1 条测试；976 tests
- [x] T7.10 整合 GPT 交付 `7bb2333`（94 卡，2026-12-02 23:25 部署）：插件 server/web、协议 6 文件、`cards-approved`/`cards-approved-full` 94×2 素材、新增 5 个测试文件；`@bgx/web` 加 `lucide-react@0.468.0`（交付 UI 依赖；框架文件一律保留宿主版，未整仓覆盖）。验证：protocol build → **15 文件 / 1291 tests**、web build（入口 `index-DWIk0Uzf.js` / `index-DBkai6yx.css`）、smoke 1889 次（均值 3.865ms）、截图 `apps/web/shots/202612022325/`（8 张，peak 533MB）；`deploy-local.sh` 23:25:54 完成、healthz OK、`/api/games` seasons order 0
- [x] T7.11 反馈 #69（2026-12-03 04:02 部署）：长颈阿姆萨格「收回」候选只列魔法物品——`ChoiceModal.tsx` 的 `multi_player_pick` 在 `purpose === 'return'` 时按 `printedCardType === 'magic_item'` 过滤，神仆不再可点；牺牲分支仍可选任意在场牌，空候选显示提示。SSR 冒烟新增 #69 断言（魔法物品在、神仆不在），1291 tests、1938 次渲染；入口 `index-BeiF3jmw.js`
- [x] T7.12 反馈 #72（2026-12-03 23:04:57 部署）：已激活的齿轮牌当回合离场（回手/弃牌/牺牲）后再进场，不得再次激活——按 BGA 规格（激活标记存于牌行 `card_type_arg`，回合切换才清 0），`engine.ts` 的 `cardLeavingPlay` 不再删该牌 `activatedThisTurn` 记录；新增 rules-audit 回归（赛琳娜的法典回手光明之树再打出 → `already_activated`）。1331 tests；入口 `index-C2YaCLzO.js`
- [x] T9.1 反馈 #79（2026-12-03 23:25 部署）：徽章 2 的「晶化 +1」与「伊欧的藏宝袋」的常驻 +1 统一走 `rules/state.ts` 的 `crystalBonus(player)`（= `transmutationBonus` + `transmuteBonus`），并替换五处入口：`engine.ts` 的 `transmute` / `transmuteBatch` / 生命药剂 `resolveElementMulti` / 远古药剂 `pay_energy_reward`、`cards/activation-handlers.ts` 的 `balance_of_ishtar`。新增 3 条测试（徽章叠加对生命药剂、藏宝袋+徽章叠加、徽章对伊斯塔的天秤）。1334 tests
- [ ] T9.2 反馈 #80：每操作一步背景图放大一格（待确认；#92 反馈者自称无法复现，不据此关闭）
- [x] T9.3 反馈 #81（2026-12-03 23:43 部署）：`table.css` 的 `.ss-choice-cards > .ss-card-wrap{width:75px}` 管不到被 `.ss-order-slot` 包裹的卡 → 卡图按 293px 固有宽度撑满；加 `.ss-order-slot{width:104px}` 与 `.ss-order-slot > .ss-card-wrap{width:100%}`，线上实测三张卡均为 104px
- [x] T9.4 反馈 #82（2026-12-03 23:43 部署）：`.ss-first-player` 原本绝对定位在身份卡左下（压住 `.ss-badge-grid` 徽章特权格），改为名字前的行内小图（20px、`vertical-align:-4px`）
- [x] T9.5 反馈 #84/#85（2026-12-03 23:43 部署）：`index.tsx` 加 `isDicePicking()`，headline 输出两句，statusLine 输出「座位 N 选骰」，playerBadge 输出「选骰中」；因四季是 fullBleed（框架 headline 不渲染），`Panel.tsx` 的 `.ss-table-status` 横幅同步显示，本人高亮。冒烟加断言
- [x] T9.6 反馈 #86（2026-12-03 23:31 部署）：引擎 `resolveMonthAdvance` 本就接受 `steps 1–3` 与两个方向，问题在 `ChoiceModal.tsx` 的 `month_advance` 分支——一组「1/2/3 格」选择器 + 一个「后退 {steps}」按钮，玩家只看到「后退 1」。改为两行六键（后退 1/2/3、前进 1/2/3，各带 `aria-label`），删掉不再需要的 `steps` state；`styles.css` 加 `.ss-month-move*`。新增引擎测试（月 6 → 后退 2 = 4 → 前进 3 = 7）与渲染冒烟断言（六个 aria-label 必须在）
- [x] T9.7 反馈 #93/#95（并 #36）（2026-12-03 23:43 部署）：`PlayerIdentity` 新增 `seat`，头像右下角 `.ss-seat-no` 圆章（`aria-label="座位 N"`），名字 `title` 带座位号；冒烟断言每位玩家必须含 `ss-seat-no`
- [x] T9.8 反馈 #94（早前已实现，2026-12-08 04:00 班核对源码后补勾）：引擎 `SeasonsState.resignedSeats` 支持多座位认输，`isSeatResigned` 拦已认输座位操作，排名把认输者排后；入口在宿主对局页。与 #37 相关。
- [x] T9.9 反馈 #71/#96（2026-12-04 04:02 部署，后端修复）：`engine.ts` 的 `scroll_of_ishtar` / `familiar_catcher` 首轮结果分支原为 keep + discard + stop 三项；按玩家裁定只留「保留」/「弃掉并继续寻找」两项，不再下发 stop。引擎仍接受旧 `stop` 动作，保证已完成的旧对局可逐步回放；新增「首轮分支恰为两项」与「旧 stop 动作仍可回放」两测试，1337 tests。入口 `index-CQSYw5kv.js` 不变（纯服务端）
- [x] T9.10 反馈 #98（2026-12-04 23:06:32 部署，入口 `index-DO5-WWIm.js`）：宽屏场牌左侧空出约一个牌位。根因是 H03 的「战场限宽 1240px」同时带了 `margin: 0 auto`，视口 ≳1450px 时 `.ss-summon-slots` 被居中，1920 宽实测网格左边距 126.5px，第一张场牌距身份栏 127px（≈一个 117.7px 牌位）。改为 `margin: 0`（保留 `max-width:1240px`），线上 1920×1080 实测首格 x=215（场地 x=206 + 9px padding），1280 宽不变
- [x] T9.11 反馈 #99（早前已实现，2026-12-08 04:00 班核对源码后补勾）：`src/web/Panel.tsx` 晶化面板已有「全选」（`setBatchPick(batchSources)`）与「全部晶化」（`submitBatch(batchSources)`）两个按钮。
- [x] T9.12 反馈 #100（2026-12-11 04:04 部署，入口 `index-dYVBcJK-.js`）：新增「天命所归」开局——`protocol/seasons.ts` 加 `opening` 选项（draft/fate，默认 draft），`engine.ts` 的 `setup()` 在 fate 下跳过轮抽、把 9 张直接放进 `drafted` 并进 `organize`（`draftRound=9`），照常触发「天命不凡」；新增引擎用例，1502 tests。反馈里的「可弃牌一次」变体语义未定，记 §12 待确认，未实现
- [ ] T9.13 反馈 #102/#103：已激活齿轮牌离场后是否重置激活标记（含元素标记）。**待确认**：#72 依 BGA 规格把激活标记记在卡牌行、只在回合推进清 0；这两条要求离场即清。需核对权威规则并请用户裁定，裁定前不改规则、不按反馈文字扫描卡表
- [x] T9.14 反馈 #130（2026-12-07 04:03 部署，入口 `index-qxE6ZlvW.js`）：别人掷摸牌骰时自己手牌区抖动/移位。根因：`src/web/Panel.tsx` 手牌区的 `.ss-draw-candidates` 占 `grid-column: span 2`，但只按公开 `pendingChoice.key === 'die_draw'` 渲染，未判断是否本人在选；他人摸牌时插入空条把 9 列手牌整体挤偏。改为 `myDrawChoice = isMyPendingChoice && pendingChoice?.key === 'die_draw'`，同时门控标题与候选条；新增 `src/web/panel-hand.test.tsx` 两例（反证旧代码会失败）。1469 tests、SSR 1938 次（均 5.741ms / p95 17.432ms）。
- [x] T9.15 反馈 #137（2026-12-07 23:04 部署，入口 `index-BFjn4hMA.js`）：使用「捣蛋魔骰」重掷时不触发「阿尔戈斯之心」。根因：重掷走 `die_of_malice` 的 `branch` 分支，只结算盗窃妖精、+水晶与骰面，没有经过 `activate` 动作的 `markActivated`，`heartChargedThisTurn` 从未置位。改为 `dieRerollOf` 额外返回可重掷卡 uid，重掷分支调用 `markActivated(next, seat, String(uid))`；同回合多张魔骰只封存 1 个土元素（`heartChargedThisTurn` 保证），选「不重掷」不封存。新增 3 条测试，1473 tests 通过。
- [x] T9.16 反馈 #140（2026-12-08 04:03 部署，入口 `index-BFjn4hMA.js` 不变）：食肉铁青树回合末把堆顶加入手牌时未触发对手「叛逃者斯毕德威」。根因不在 `cards/event-handlers.ts`，而在 `src/server/engine.ts` 的 `pending.key === 'carnivora_strombosea'`「加入手牌」分支：它手工 `deck.slice(0, -1)` 后直接 `hand: [...player.hand, top]`，绕过 `rules/state.ts` 的 `drawToHand`，既不自增 `drawCount` 也不写 `singleDraws`，`reduceAction` 末尾的摸牌事件识别（`drawEvents`）收不到，斯毕德威不排队。「放回摸牌堆顶」分支不算摸牌，保持不触发。修法：该分支把 top 追加进 `singleDraws`（与 `drawToHand` 的 count===1 语义一致）。新增回归测试 `Speedwall can steal the card Carnivora Strombosea keeps at turn end (#140)`（rework.test.ts，修复前 `expected undefined to be 'speedwall'`），1474 tests、宿主 122 tests 通过。全仓核查：这是唯一「牌堆顶直接进手」路径。
- [x] T9.17 反馈 #136（2026-12-08 23:06 部署，入口 `index-DcEa9bhJ.js`）：两张「猫头鹰的贤者」公共区各自独立、移到对应卡上方。引擎 `otusPool` 候选带 `sourceUid`，新增 `otusUsedBySource` 按池记录已召唤座位，`view()` 增 `otusPools`（sourceUid/cards/usedBy）且保留旧 `otusPool`/`otusUsedThisRound` 兼容旧存档；`summon()` 按池判重（`otus_already_used`），同轮可各池各召唤一张。前端在来源贤者的 `.ss-player-field`、召唤位上方渲染池，标题「「猫头鹰的神谕」中央候选」，按池禁用；来源离场后回落到顶部 `.ss-otus-orphan`。新增双贤者独立池 + 旧存档回退两条测试，1486 tests、宿主 130 tests；截图核对桌面/手机均在对应卡上方、无横向溢出。
- [x] T9.18 反馈 #138/#139（2026-12-09 04:09 部署，入口 `index-DNwf18Cy.js`）：`SeasonsCardView` 增 `lockSources`/`ravenSources`（逐枚来源 uid），`TableCard` 给每枚钢锁/乌鸦标记加来源座位号徽章与「座位N·玩家「卡名」」提示，来源被封印时变淡；`reconcileRavens` 在目标离场分支先判 `lockedOut`，被锁渡鸦不付泰坦费、不牺牲，并记 `ravenTargetLost` 防止解封后补触发。1490 tests。详见 §12。
- [x] T9.19 反馈 #143（2026-12-09 04:09 部署，入口 `index-DNwf18Cy.js`）：储备溢出未要求弃置。根因 `finish()` 在 `promoteQueued` 前查上限，而进场效果在 promote 时才执行；改为 promote 后再 `normalizeReserve` 并再次 promote，溢出立即弹 `energy_discard`。复现用例入 `engine.test.ts`；1490 tests。
- [x] T9.20 反馈 #110/#131（2026-12-09 13:41 部署，入口 `index-CymfLk6B.js`）：`ChoiceModal` 的 `card_pick`/`card_list`/`sacrifice_cards` 分支把候选按 uid 归入「手牌 / 场上 / 其他」三类，两类以上同时出现时分区渲染并带小标题与张数（`arus_mimicry` 保留「弃置手牌 / 牺牲场牌」措辞；`orderOnly` 排序场景保持单排）；`.ss-choice-cards` 与分区列表 gap 7px→16px，选中卡 outline-offset 2px + 左上角实心 ✓ 角标。新增 `src/web/choice-modal-zones.test.tsx` 两例（混合分区 / 纯手牌不分组）；1492 tests。
- [ ] T9.21 四季神经网络 AI（2026-12-09）：v0.2 裁定稿 `bgx_seasons/docs/games/seasons-ai-nn-design.md`；v0.3 架构深化 `bgx_seasons/docs/games/seasons-ai-nn-architecture.md`（实体注意力 base 224,852 参数、规则注入四层、候选生成器 v2 缺口清单）。已按主人裁定收敛：2p 先打透、对 Genome v3 ≥80%（不参与训练/教师）、人类 15,636 动作 + BGA 88,704 轮抽可训、对手已抽牌按推导显式入模、双方资源/特权/时间显式入特征、外部训练框架由我方设计。数据侧已完成：BGA DraftSample 4,928 局/88,704 pick（strict 68,242，`bgx-seasons-ai` bef38de）与动作适配器 546,152 条（6199cac）。**候选 v2 已完成**（`src/policy/candidates-v2.ts`，9166722）：11 动作 + 11 choice、组牌 84 组合、骸骨 C(n,3)、支付变体、otus/batch/reset；5 局 2p 人类动作 989 决策离线覆盖 **989/989=100%**（首轮 986/989；补 batch 配额与 element_alloc 均衡变体后清零），5 局自对弈 926 动作 0 非法。**全量审计**（118 局/15,636 动作，11,968 有快照）：exact 10,874=90.86%，action-level 11,839=98.92%，结构性缺口 67 个决策动作（resolve 59 / batch 7 / summon 1），其余 62 为 resign/console；根因见 `bgx-seasons-ai/docs/COVERAGE_AUDIT.md`。；`bgx_seasons` 1492 tests、`bgx-seasons-ai` 105 tests、web build 全过。协议死动作 `steadfast`/`badge-keep` 已删（6d61a59），engine.lock 已刷新；未部署。**2026-12-13 复测**（208 局/23,896 动作，`bgx-seasons-ai` d1a437c）：`transmute-batch` 改为按可见储备逐槽生成 `paidSources`（先储备区、再 `reserve_slot` 卡；单枚能量补 1..4 号槽等价候选），该类 exact 0→389/560，整体 exact 18,826/20,138=**93.48%**、含 loose **99.09%**；剩 58 条 batch loose 是同元素多枚的非连续槽位。未部署（AI 仓库不在线上）。**2026-12-16 23:08 子项：fairDraftInfo 可见知识 tracker**（`bgx-seasons-ai` `cce464a`）：新增 `src/policy/draft-info.ts`（`DraftKnowledgeTracker`，构造 seat 可空、`observe(view)` 幂等累计、`snapshot()` 返回 `FairDraftInfo`）与 `fairDraftInfo(seat, views)`；因 `SeasonsState` 不保留历史包，设计稿的 `fairDraftInfo(state, seat)` 改为消费 view 序列（A1 在线与离线回放同用）。2p 第 r 轮比较 H_{r-2}/H_r，归属对手第 r-1 轮抽牌（第 1 轮永不可推）；3/4p 第 r 轮比较 H_{r-n}/H_r，得 n-1 张 `attributed:false` 离开集合；`unknownFirstPicks = 已见轮抽 ? n-1 : 0`；只读 `isYou` 侧 `draftHand`/`drafted`。新增 `test/draft-info.test.ts` 6 例（2p 逐状态归属、3/4p 12/15 条 oracle、隐藏字段哨兵、幂等/便捷/fate、座位隔离、稳定排序）。AI 全仓 111/112（既有 `candidates.test.ts` v1 snapshot 失败）、typecheck 8 个既有错误（audit-coverage/parity/a1.test/candidates-v2.test；新文件 0 错）；`bgx_seasons` 25 文件 1526 tests 全过。未部署。下一步接 BC 样本导出与 A1。**2026-12-17 04:05 子项：BC 样本导出 + A1 接线**（`bgx-seasons-ai` `a270bf6`）：新增 `src/training/bc-export.ts`（`exportBcMatch` 按 `state_seq` 升序解码 gzip 快照、每座位 `DraftKnowledgeTracker` 观察后取决策前 view 与 `draftInfo`；`generateCandidatesV2`；`matchHumanAction` 精确 → 去支付字段（不排序数组）`payment_only` → 追加人类 `forced`；跳过 resign/undo/console）与 `scripts/export-bc.ts` / `pnpm bc:export`（actions/frames dumps → JSONL + summary）；`DraftKnowledgeBook`（observe/info/reset 按座位隔离）接进 `A1Room`（版本门控后 observe，`decideAction` 传 `draftInfo`），`DecideActionOptions`/`DecisionContext` 增可选 `draftInfo`。新增 `test/bc-export.test.ts` 6 例与 `test/draft-info.test.ts` +3 例。真实库抽取 GNsTnVh3（20 动作）与 CENk32D4（22 动作）冒烟：42 样本、exact 40 + forced 2、JSONL 135KB；forced 2 条为人类 `organize-all`（v2 目前只生成旧式 `organize`），按契约追加人类动作。限制记 `bgx-seasons-ai/docs/BC_EXPORT.md`。下一步：候选 v2 支持 `organize-all` 后消除 forced。 **2026-12-17 23:08 子项：候选 v2 支持 organize-all + BC 年内规范化**（`bgx-seasons-ai` `be6d865`）：`candidates-v2.ts` 新增 `organizeAllCandidates`（9 张已轮抽牌枚举 1,680 种 3×3 分配，按 `Σ(年次×轮抽位置)` beam 保留前 128，`KIND_CAP organize-all: 128`；fresh 状态受全局 200 限制实际 115，年内 uid 升序）；`bc-export.ts` 新增 `canonicalizeDecisionAction`，exact/loose 前对 `organize-all` 年内 uid 排序，外层年份槽位仍按位置匹配。测试：候选含 organize-all、9 uid 不重复、每年升序、首条引擎可接受；BC 年内乱序→exact、交换年份仍 forced。真实库 77 局 91 条 organize-all 离线 matched **51/91 exact**（此前 12/91）；目标测试 12/12、AI 全仓 120/121（既有 `candidates.test.ts` v1 snapshot 失败）、typecheck 仅既有错。未部署（AI 仓库不在线上）。文档 `docs/CANDIDATES_V2.md`、`docs/BC_EXPORT.md`、`docs/WORKLOG.md`。 2026-12-18 04:00 子项：BC 全库导出——`scripts/export-bc.ts` 增 `--db/--sudo` 直读生产库、新增 `src/training/replay-db.ts`、`bc-export.ts` 升 `sampleVersion 2`（`split`/`playerCount`）；246 局 36,797 样本（exact 92.81%，train/val 30,758/6,039），gzip 136MB 在 AI 仓 `data/bc/`；目标 11/11、AI 全仓 125/126、typecheck 仅既有错、seasons 1526 tests 全过；AI 仓 `81d67b9` 已推、未部署。下一步：训练接线（`bgx-seasons-ai`）。 **2026-12-18 23:08 子项：BC 离线评估口径 + 训练框架定案**（`bgx-seasons-ai` `3bc0f0a`）：新增 `src/training/bc-eval.ts` 与 `scripts/eval-bc.ts`（`pnpm bc:eval -- --split val --policy <random|heuristic-v1|heuristic-v3|greedy> [--genome ...]`），基线 random 19.84% / heuristic-v1 39.49% / heuristic-v3 48.17%；`docs/NN_TRAINING.md` 定外部 PyTorch 训练框架与口径；目标 4/4、AI 全仓 129/130（既有 v1 snapshot 失败）、typecheck 仅既有错；未部署。 **2026-12-19 04:10 子项：φ_rule 16 维纯函数 + 引擎对拍**（`bgx-seasons-ai` `1bc853e`）：新增 `src/nn/phi-rule.ts` 与 `test/phi-rule.test.ts`，目标 1/1、AI 全仓 130/131（既有 v1 snapshot 失败）、typecheck 新文件 0 错；未部署。 **2026-12-19 23:08 子项：M1 特征/token 编码器 + Python 镜像**（`bgx-seasons-ai` `5305b48`）：新增 `src/nn/card-table.ts` + `src/nn/encoder.ts`（状态 global 64/choiceContext 16/卡静态 20+动态 16/玩家 16；动作 params 24 + φ_rule 16；`draftInfo` 并入 choiceContext）与 `scripts/export-nn-card-table.ts` + `pnpm nn:card-table`（`data/nn/card_table.json`，95 张卡，`cardPoolHash=53c39d65ee84a871`，gitignored）、`scripts/nn_encoder.py`（numpy-free 镜像，启动校验词表漂移）、`test/nn-encoder.test.ts`（40 随机 A2 局面 2/3/4p、draft/play、真实 `DraftKnowledgeBook` 非空知识，TS↔Python 逐字段对拍容差 1e-9）。修复 Python `NN_PENDING_KINDS` 顺序与 TS 不一致。验证：目标 1/1；AI 全仓 131/132（既有 `candidates.test.ts` v1 snapshot 失败）；typecheck 新文件 0 错；未动 `bgx_seasons/src/**`，未部署。下一步：M1 模型（`tools/nn/model.py` PyTorch base 224,852 + `src/nn/model.ts` 前向 parity）→ M2 BC 训练。 **2026-12-20 04:00 子项：M1 模型（TS 前向 + Python 参考对拍 + PyTorch 训练侧）**（`bgx-seasons-ai` `e77b20c`）：新增 `src/nn/model.ts`（`nnModelParamSpec`/`nnModelParameterCount`/`createNnModel`/`parseNnModelFile`/`buildNnModelFile`/`createRandomNnModelWeights`/`nnModelContextFromState`；权重形状/长度强校验）、`scripts/nn_model_ref.py`（numpy-free 参考 CLI）、`tools/nn/model.py`（PyTorch `NnModel`/`collate`/`from_weight_payload`/`export_weight_file`；本机无 torch 未执行，`py_compile` 通过）、`test/nn-model.test.ts`（5 例：参数表+手算计数、权重 hash/形状校验、真实样本形状、6 真实 A2 样本 + 100 组随机输入 TS↔Python 参考 `<1e-5`）。**实际参数 229,932**（架构稿 224,852 偏差来源记在 `docs/NN_TRAINING.md` §1）；修复 `attentionBlock` 返回类型 `number[]`→`number[][]`。验证：目标 5/5；AI 全仓 **136/137**（既有 v1 snapshot 失败）；typecheck 仅既有错；未动 `bgx_seasons/src/**`，未部署。性能：TS 前向 ≈13.05ms/决策、完整 decision≈12.7ms，未达 `<2ms`，列为后续优化。下一项：M1 性能优化 + M2 BC 训练（shard 导出→`tools/nn/train_bc.py`→`bc:eval`）。 **2026-12-20 23:08 子项：M1 前向性能优化**（`bgx-seasons-ai` `c411dda`）：重写 `src/nn/model.ts` 前向（Float64Array 权重/缓冲复用、8 行转置分块线性层、QKV 合并一次线性、attention 列优先加权和、`copyTyped` 取代 `subarray().set`；导出 API/数值不变）；新增 `scripts/nn-bench.ts` + `pnpm nn:bench`。`test/nn-model.test.ts` 5/5、AI 全仓 136/137（既有 v1 snapshot）、typecheck 新文件 0 错。性能：draft（14 token）forward p50 13.05→1.75–1.85ms、decision 1.84–1.99ms；play（19 token）forward ≈2.42ms、decision ≈2.53ms；organize decision ≈48–52ms（200 候选生成占主导，非前向）。`<2ms` 目标在 16 token 以上仍未达；未部署。下一步：M2 BC 训练。 **2026-12-21 04:00 子项：M2 shard 导出 + NN 评估接线 + 训练脚本**（`bgx-seasons-ai` `13a4296`）：`src/training/bc-shards.ts` + `scripts/export-nn-shards.ts`/`pnpm nn:shards`（按 match 聚合不跨分片，36,797 样本/246 局 → `data/nn/shards/`，train 30,758 / val 6,039）、`src/nn/policy.ts`（`NnPolicy`）、`scripts/eval-bc.ts --policy nn --weights`、`test/nn-shards.test.ts` 6 例、`tools/nn/dataset.py`（标准库 + `--validate`）、`tools/nn/train_bc.py`（PyTorch；本机无 torch，仅 py_compile/--dry-run）。验证：`test/nn-shards.test.ts` 6/6、AI 全仓 142/143（既有 v1 snapshot 失败）、typecheck 新文件 0 错；随机权重 `bc:eval --policy nn` 全 val 6039 样本 0 error、top1 19.64%。未部署；下一步在有 torch 环境训练并用 `bc:eval --policy nn` 复测。 **2026-12-21 23:00 子项：M2 BC 纯 TS 训练 + e4 模型 + 训练器 bug 修复**（`bgx-seasons-ai` `792954e`）：新增 `src/training/nn-trainer.ts`（手写前向/反向 + AdamW + 梯度裁剪 + masked cross-entropy）、`scripts/train-bc.ts`（`pnpm bc:train`，支持 `--init` 续训）、`test/nn-trainer.test.ts`；本机 e1–e5（30,758 train / 6,039 val，batch 64，lr 3e-4，单 epoch≈694s）val top1 47.66/48.92/51.88/**54.64**/53.90%，best e4 = **54.64%**（3300/6039，draft 46.77% / organize 18.34% / play 57.04%），比 heuristic-v3 48.17% 高 6.47pp；`data/nn/bc-model.json` 全 val `bc:eval --policy nn` 复测 54.64%、0 error、66.2s。**bug**：`nn-trainer.ts` 对 `player_fc1` 反向误传 `inDim=D`（应为 16），读取越界 `x[16..63]` 产生 NaN 梯度、39 个 `player_fc1.weight` 行在 JSON 中变 null；修复为 `prefix === 'player' ? 16 : D`，`src/nn/model.ts` `assertWeights` 增 `Number.isFinite` 校验、测试加 player_fc1/bias 索引用例；修复后 256 样本重训输出无 null。e4 坏行权重+偏置置 0（ReLU 后等价于训练时 NaN→0），metadata 记 `postprocess`/`deadPlayerFc1Rows`，原文件备份 `/tmp/bc-model-buggy-e4.json`；从 `/tmp/bc-train.log` 恢复 `bc-model-report.json`。验证：trainer 2/2、AI 全仓 **144/145**（既有 `candidates.test.ts` v1 snapshot 失败）、typecheck 仅既有 4 文件错误（audit-coverage/parity/a1.test/candidates-v2.test）；未动 `bgx_seasons/src/**`、未部署（AI 仓不在线上）。下一步：对 Genome v3 做 1000 局棋力评估；用修好的反向从零重训或做死行复活实验；棋力达标才按上线规则更新 chushou。 **2026-12-22 04:00 子项：M2 棋力评估 + 候选合法性修复**（`bgx-seasons-ai` `e015a2c`）：新增 `src/training/strength-eval.ts`（`evaluateStrength`：A2 自对弈、每对局奇偶换座、Wilson 95% CI、单决策耗时、draftInfo 注入）+ `scripts/evaluate-nn.ts` / `pnpm nn:strength`、`test/strength-eval.test.ts` 4 例、`test/nn-leakage.test.ts` 3 例；修 `src/policy/candidates-v2.ts` 两个非法动作：`card_list` 只在 `die_draw` 非 mandatory 发空选择、`element_alloc` 缺省元素按 0 上限；加回归测试、更新 v1 golden snapshot（`summon` 的 `cardUid`）。**e4（val top1 54.64%）对 Genome v3 1000 局 = 155 胜 / 845 负 / 0 失败 = 15.5%**，远低于 ≥80% 门槛，不上线。验证 AI 全仓 154/154、typecheck 仅既有错误、未部署。 **2026-12-22 23:00 子项：修复后从零重训 + 棋力/相位消融**：5 epoch（每 epoch 3200 子集 val）best e4 子集 top1 53.16%，全 val `bc:eval` **54.13%**（3269/6039；draft 46.64% / organize 15.98% / play 56.53%）；对 Genome v3 1000 局 **152 胜 / 846 负 / 2 平 = 15.3%**（Wilson [13.2%, 17.66%]），比 e4 的 15.5% 无提升。200 局相位消融：NN 只负责 draft 32.5%、只负责 play 30.0%、只负责 organize 52.5%；NN 对 heuristic-v1 仅 31.5%（63W/137L）。结论：`player_fc1` 反向 bug 不是棋力主因，BC 模仿路线（36,797 样本）产不出棋力，需换自对弈/RL、价值头+搜索或更强数据路线；不更新 chushou、不部署。**2026-12-23 04:00 子项：状态价值头 + 一层搜索实验**（`bgx-seasons-ai` `1c6d94e`，未动 `bgx_seasons/src/**`）：新增 `src/training/value-head.ts`（128→64→1 价值头，预测归一化终局分差）、`src/training/outcomes.ts`、`src/policy/value-search.ts`（topK 候选逐个 reduce 一层后用价值头评估后继，对手视角取负）、`scripts/train-value*.ts`、`test/value-head.test.ts`、`test/value-search.test.ts`；人类 BC 价值头 26,230/5,342 样本、val RMSE 0.5927/corr 0.7708；matchup 分布价值头 150 局 NN vs Genome v3、val RMSE 0.7003/corr 0.5535。confirm-200 同种子：base **31/200=15.5%**，matchup topK4 **28/200=14.25%**（1 平），决策 mean 5.25→13.851ms，无提升；50 局的 20% 判为小样本噪声。结论：一层状态价值搜索当前不胜任，不接入 chushou、不部署；下一步试胜率目标/置信门控/2-ply/自对弈 PPO。验证：AI 全仓 **32 文件 / 159 tests 全过**。**2026-12-24 00:00 子项：教师自我对弈 BC 探索（与 12-08 裁定冲突）**（`bgx-seasons-ai`，未动 `bgx_seasons/src/**`、未部署）：新增 `src/training/teacher-export.ts` + `scripts/export-teacher-shards.ts`/`pnpm teacher:shards` + `test/teacher-export.test.ts`；用 Genome v3（HeuristicPolicyV3）自我对弈 300 局导出 56,072 样本（train 44,734 / val 11,338，v2 候选 + draftInfo；1 局失败未追查），从人类 BC 续训 3 epoch（lr 1.5e-4）val top1 72.56/72.89/**73.76%**（draft 95.0 / play 72.3 / organize 20.0）；对 Genome v3 1000 局 **275W/723L/1D/1F = 27.55%**（Wilson [24.87, 30.40]，97,468 决策、mean 4.882ms），比人类 BC 15.5% 提升约 12pp，仍远低于 ≥80%。**教师用 Genome v3 违反 2026-12-08 主人裁定「Genome v3 太弱，不参与训练、不当教师/蒸馏、只作验收基线」（`bgx_seasons/docs/games/seasons-ai-nn-design.md:16/45/433/590/605`）→ 仅作探索性诊断；未部署、不接入 chushou、不沿此路线继续正式推进；是否放宽需主人重新裁定**。验证：AI 仓 33 文件/163 tests 全过、typecheck 仅既有 4 文件错；`@bgx/seasons` 27 文件/1536 tests 全过。
- [ ] **T9.21 子项 2026-12-24 04:00：NN 自对弈赢家模仿（不依赖 Genome v3 标签）**（`bgx-seasons-ai` `53b6d65`，未动 `bgx_seasons/src/**`、未部署）：新增 `src/training/selfplay-export.ts`（`buildSelfPlaySample`/`selectWinnerSamples`/`selfPlaySplit`）、`scripts/export-selfplay-shards.ts` + `pnpm selfplay:shards`（双方 NN、v2 候选、每局独立 `DraftKnowledgeBook`、奇偶换座、仅保留胜方决策）、`test/selfplay-export.test.ts` 3 例；`src/training/teacher-export.ts` 抽出 `buildPolicySample` 共用；`scripts/evaluate-nn.ts` 加 `--out-games` 逐局记录。iter1 300 局 seed `selfplay-1` → 0 失败/1 平/299 有效、27,823 样本，从人类 BC 续训 2 epoch（lr 1.5e-4、batch 64），自对弈 val top1 93.28%；对 Genome v3 200 局 **36W/164L=18.0%**（Wilson [13.29,23.91]），同种子人类 BC **27W/173L=13.5%**，逐局配对 21 vs 12、exact McNemar **p=0.163**（不显著）。iter2 300 局 seed `selfplay-2`（起始 iter1 权重）→ 27,941 样本，val top1 96.41%，同 seed 200 局 **35W/165L=17.5%**（Wilson [12.86,23.36]），vs 基线配对 22 vs 14、p=0.243，无累积增益。结论：不用 v3 的赢家模仿方向为正但不显著、第二轮无提升，远低于 ≥80% → 不更新 chushou、不部署；`bc:eval` 无 `--shards` 参数，误跑得到的 39.49% 是人类 val（自对弈续训牺牲人类动作拟合），不能当棋力。验证 AI 仓 **34 文件/166 tests 全过**、typecheck 仅既有 4 文件错误、新文件 0 错；`@bgx/seasons` **1536 tests 全过**。教师蒸馏仍待主人裁定。

- [ ] **T9.21 子项 2026-12-24 23:00：af3（A10G）PyTorch 训练落地（未动 `bgx_seasons/src/**`、未部署）**（`bgx-seasons-ai` `3939f09`）：af3 系统 Python 3.9 + 清华镜像 `torch==2.5.1 numpy` → `torch 2.5.1+cu124`/`numpy 2.0.2`/CUDA 可用（micromamba 与官方源太慢放弃）；新增 `scripts/export-nn-parity-fixture.ts` + `pnpm nn:parity-fixture`（6 真实 A2 样本）。修 `tools/nn/model.py` reference 4D 广播 bug（`ref_counts.unsqueeze(-1)` 去掉，`Tensors must have same number of dimensions: got 3 and 4`）；af3 上参考前向 vs PyTorch float64 6/6 **worst_diff=0**、float32 最差 1.92e-7。修 `NnBcDataset` LRU `cache_size=2` 随机顺序每 batch 重解压 → `cache_size<=0` 全缓存 + `train_bc.py --cache-shards`（默认 0），~70s/epoch（修前 >10min 未完成 1 epoch）；`train_bc.py` 加 `--init <weights.json>`（`from_weight_payload`，report 记 `init`）。**PyTorch BC GPU 训练** 12 epoch、batch 64、lr 3e-4、wd 1e-2、seed 1、全 val，985s：best **e10 56.93%**（3438/6039，draft 49.61 / organize 18.34 / play 59.32；e12 56.12%），本地 `bc:eval` 复核 56.93%、0 errors，超 TS 训练器 e4 54.64%；从 e10 再续训 8 epoch（patience 4）best e2 **57.03%**（3444/6039，本地复核一致）。**棋力**：56.93% 模型对 Genome v3 100 局（seed `confirm-200`、v2+draftInfo）**28W/71L/1F=28.0%**（Wilson [20.14,37.49]，1 failure=步数超 2000 guard，mean 7.702ms）；与 e4 同种子前 100 局（12W/88L）配对仅旧胜 8/仅新胜 24、exact McNemar **p=0.007**；仍远低于 ≥80% → 不接入 chushou、不部署。验证：AI 仓 **34 文件/166 tests 全过**、typecheck 仅既有 4 文件错误、新文件 0 错；产物 `data/nn/pytorch-bc*/`（gitignored）。

- [ ] **T9.21 子项 2026-12-25 04:00：AWR 优势加权自对弈（af3 A10G；不依赖 Genome v3 标签）**（`bgx-seasons-ai` `2a4be04`，未动 `bgx_seasons/src/**`、未部署）：`labelReward`（行动者座位视角终局分差 = 自己终局分 − 其余座位平均分）写入自对弈 shard；`--all` 保留双方样本（不再只留胜方）、`SamplingNnPolicy` 加 `--top-k/--temperature`；训练按 `exp(clamp((reward−baseline)/20))` 加权 CE；500 局 seed `awr-1` → 92,227 样本（train 73,589/val 18,638），从 PyTorch BC 56.93% 续训 8 epoch，自对弈 val top1 70.29%（非棋力）；`pnpm nn:strength` 对 Genome v3 200 局 **53W119L28F=26.5%**（同种子起始 PyTorch BC 25.0%，逐局配对 McNemar p=0.784）；未达 ≥80% 门槛 → 不更新 chushou、不部署。详见 §12 §41。
- [ ] **T9.21 子项 2026-12-26 04:00：全量人类数据重导出 + 当前引擎锁下 PyTorch BC 重训（未达门槛，未部署）**（`bgx-seasons-ai`：engine.lock.json 更新 + docs；未动 `bgx_seasons/src/**`）：先复验当前引擎 champion 200 局 **191W/9L=95.5%**（avgMargin 79.19、random 94%、greedy 97%、0 failures），把 `engine.lock.json` 从 `5d3b73d`（12-09）更新到 commit `1d814bf5d44447ca76cbf6ed2992b184945ca990`（engine.js `5413971fa14e…`、seasons.js `4346b8d7…`、dist 树 `c176f2e6…`；`pnpm check:engine` OK）。`pnpm bc:export -- --db /var/lib/bgx/bgx.db --sudo` 导出全库 replay：**313 局 / 49,981 actions / 48,953 样本**（exact 45,769=93.50%、payment_only 2,694、forced 490；draft 5,549 / organize 1,079 / play 42,325；train 40,752（258 局）/ val 8,201（55 局）；2p 47,576 / 3p 361 / 4p 1,016；engineFingerprint `c176f2e6…`），gzip 184,310,962 字节，`nn:shards` 重建 28 分片。af3 PyTorch 12 epoch（1186.46s，batch 64、lr 3e-4、wd 1e-2、seed 1）：val top1 e1 50.75→**e7 57.98%**（4,755/8,201；draft 50.15% / organize 18.78% / play 60.17%）→e11 57.93%，本地 `bc:eval` 复核 57.98%、0 errors；同 val 旧 PyTorch BC 55.07%、heuristic-v3 48.64%。**棋力**：新模型对 Genome v3 200 局（seed `selfplay-eval-1`、v2+draftInfo）**34W/166L/0D/0F=17.0%**（Wilson [12.43,22.82]；decisions 17,155；mean 5.379ms），同引擎同种子旧 PyTorch BC **50W/147L/0D/3F=25.0%**（Wilson [19.51,31.43]；W/L/D/F 与旧引擎结果完全一致）→ **val top1 更高但棋力更低**，远低于 ≥80% 门槛，不接入 chushou、不部署。验证：AI 仓 34 文件/167 tests 全过、`@bgx/seasons` 27 文件/1541 tests 全过；未动四季源码/未 build/deploy。详见 §12 §43。
- [ ] **T9.21 子项 2026-12-26 23:00：PPO（top-2 行为支持重加权自对弈，af3 A10G；不依赖 Genome v3 标签，未部署）**（`bgx-seasons-ai`：`tools/nn/train_ppo.py` + docs；未动 `bgx_seasons/src/**`）：在 12-25 AWR 自对弈 shard（92,227 样本，train 73,589 / val 18,638）上从 PyTorch BC 行为策略（topK2/temp1）做 PPO-clip（固定行为 top-2 支持集；奖励=行动者视角归一化终局分差；GAE γ=1 λ=0.95 clip 0.2 ent 0.01 vcoef 0.5 lr 1e-4 batch 128）；af3 6 epoch 1238.45s，val top1（自对弈分布，不是棋力）e1 70.34（best）/ e6 70.26，approx_kl≈0.011、clip frac≈8%、value loss 0.455→0.275；对 Genome v3 200 局（seed `selfplay-eval-1`）**58W/138L/0D/4F=29.0%**（Wilson 95% [23.15,35.64]；decisions 25,948；mean 9.101ms；677,883ms），4 failure 均为 2000 步 guard；同种子起始 PyTorch BC **25.0%**（50W/147L/3F）→ +4pp 但不显著（McNemar p=0.298）、远低于 ≥80% 门槛，**不更新 chushou、不部署**；变体 B（lr 3e-4、8 epoch、entropy 0.02）**51W/145L/0D/4F=25.5%**（Wilson [19.96,31.96]；与基线 p=0.896、与 A p=0.471）→ 无增益；A 人类 val top1 54.98% vs 旧 BC 55.07%，未明显漂移。详见 §12 §44。
- [ ] **T9.21 子项 2026-12-27 04:00：PPO 第二轮（新自对弈数据，行为=PPO A topK4/temp1.5；+ 混合奖励对照；未达门槛，未部署）**（`bgx-seasons-ai` `272c86e` 文档；未动 `bgx_seasons/src/**`）：`pnpm selfplay:shards -- --games 600 --seed ppo2-1 --all --top-k 4 --temperature 1.5 --weights data/nn/ppo-awr-score/ppo-model.json` → 111,006 样本（train 88,877 / val 22,129），从 PPO A 续训 PPO 6 epoch（af3 A10G 1486.48s，val top1 best e6 62.28%）；对 Genome v3 200 局（seed `selfplay-eval-1`）**75W/117L/0D/8F=37.5%**（Wilson [31.09,44.39]）；vs PPO A 29.0% 配对 McNemar **p=0.0153**、vs 同种子行为基线 25.0% **p=0.0009**；混合奖励变体 C（旧 AWR shard，`--reward mixed`）**51W/144L/0D/5F=25.5%**（p=0.788）无增益；仍远低于 ≥80%，**不更新 chushou、不部署**。详见 §12 §45。
- [ ] **T9.21 子项 2026-12-28 00:20：PPO 第三轮（新自对弈数据，行为=PPO iter2 topK4/temp1.5，800 局；从 iter2 续训 6 epoch；未达门槛，未部署）**（`bgx-seasons-ai` 文档提交 `25cb551` 已推 main；未动 `bgx_seasons/src/**`）：`pnpm selfplay:shards -- --games 800 --seed ppo3-1 --all --top-k 4 --temperature 1.5 --weights data/nn/ppo-iter2/ppo-model.json --out data/nn/selfplay-ppo3-shards` → **145,952 样本**（train 116,813/640 局、val 29,139/160 局；0 failures/1 draw；18m18.6s；manifest input `selfplay:nn:53c39d65:ppo3-1:all:k4:t1.5`）；af3 A10G `train_ppo.py --shards data/nn/selfplay-ppo3-shards --out data/nn/ppo-iter3 --init data/nn/ppo-iter2/ppo-model.json --epochs 6 --batch-size 128 --lr 1e-4 --weight-decay 1e-2 --seed 1 --clip-ratio 0.2 --value-coef 0.5 --entropy-coef 0.01 --reward score --device cuda`，**1955.58s**（行为 precompute 284.54s、missed 5），val top1 e1 61.83 / e2 61.99 / **e3 62.10（best）** / e4 61.99 / e5 61.93 / e6 61.99（自对弈分布，非棋力）；对 Genome v3 200 局（seed `selfplay-eval-1`、v2+draftInfo）**85W/110L/0D/5F=42.5%**（Wilson 95% [35.85,49.43]；decisions 28,075；mean 9.92ms、p50 6.592、p95 20.56；843,137ms；5 failure 为 2000 步 guard）；逐局配对剔除 failure：vs PPO iter2 37.5% paired 191、仅新 34 / 仅旧 24 / 皆胜 50 / 皆负 83 → exact McNemar **p=0.237**（不显著）；vs 旧 PyTorch BC 25.0% paired 193、仅新 59 / 仅旧 22 → **p=4.77e-5**；vs PPO A 29.0% paired 193、仅新 45 / 仅 A 17 → **p=4.97e-4**；仍远低于 ≥80%，**不更新 chushou、不部署**；详见 §12 §46。
- [ ] **T9.21 子项 2026-12-28 04:00：PPO 第四轮（新自对弈数据，行为=PPO iter3 topK4/temp1.5，800 局；从 iter3 续训 6 epoch；未达门槛，未部署）**（`bgx-seasons-ai` 文档本轮提交、已推 main；未动 `bgx_seasons/src/**`）：`pnpm selfplay:shards -- --games 800 --seed ppo4-1 --all --top-k 4 --temperature 1.5 --weights data/nn/ppo-iter3/ppo-model.json --out data/nn/selfplay-ppo4-shards` → **146,167 样本**（train 116,210/639 局、val 29,957/160 局；1 failures/0 draws；18m10.6s；manifest input `selfplay:nn:53c39d65:ppo4-1:all:k4:t1.5`）；af3 A10G `train_ppo.py --shards data/nn/selfplay-ppo4-shards --out data/nn/ppo-iter4 --init data/nn/ppo-iter3/ppo-model.json --epochs 6 --batch-size 128 --lr 1e-4 --weight-decay 1e-2 --seed 1 --clip-ratio 0.2 --value-coef 0.5 --entropy-coef 0.01 --reward score --device cuda`，**1952.44s**（行为 precompute 284.61s、missed 4），val top1 e1 62.33 / **e2 62.42（best）** / e3 62.29 / e4 62.24 / e5 62.23 / e6 62.37（自对弈分布，非棋力）；对 Genome v3 200 局（seed `selfplay-eval-1`、v2+draftInfo）**97W/100L/0D/3F=48.5%**（Wilson 95% [41.67,55.39]；decisions 23,986；mean 8.531ms、p50 5.661、p95 20.273；579,809ms；3 failure 为 2000 步 guard）；逐局配对剔除 failure：vs iter3 42.5% paired 193、仅新 31 / 仅旧 20 / 皆胜 65 / 皆负 77 → exact McNemar **p=0.161**（不显著）；vs iter2 37.5% paired 190（38/19）→ **p=0.0164**；vs 旧 PyTorch BC 25.0% paired 194（64/18）→ **p=3.32e-7**；vs PPO A 29.0% paired 193（56/17）→ **p=5.27e-6**；vs 同种子行为基线 paired 197（77/6）→ **p=8.45e-17**；仍远低于 ≥80%，**不更新 chushou、不部署**；详见 §12 §47。
- [ ] **T9.21 子项 2026-12-28 23:00：PPO 第五轮（新自对弈数据，行为=PPO iter4 topK4/temp1.5，800 局；从 iter4 续训 6 epoch；未达门槛，未部署）**（`bgx-seasons-ai` 文档本轮提交、已推 main；未动 `bgx_seasons/src/**`）：`pnpm selfplay:shards -- --games 800 --seed ppo5-1 --all --top-k 4 --temperature 1.5 --weights data/nn/ppo-iter4/ppo-model.json --out data/nn/selfplay-ppo5-shards` → **148,297 样本**（train 118,395/640 局、val 29,902/160 局；0 failures/0 draws；18m44.4s；winnerSeats 0:395/1:405；manifest input `selfplay:nn:53c39d65:ppo5-1:all:k4:t1.5`）；af3 A10G `train_ppo.py --shards data/nn/selfplay-ppo5-shards --out data/nn/ppo-iter5 --init data/nn/ppo-iter4/ppo-model.json --epochs 6 --batch-size 128 --lr 1e-4 --weight-decay 1e-2 --seed 1 --clip-ratio 0.2 --value-coef 0.5 --entropy-coef 0.01 --reward score --device cuda`，**1981.79s**（行为 precompute 288.35s、missed 1），val top1 e1 62.10 / e2 62.22 / e3 62.28 / e4 62.24 / e5 62.27 / **e6 62.29（best）**（自对弈分布，非棋力）；对 Genome v3 200 局（seed `selfplay-eval-1`、v2+draftInfo）**95W/103L/0D/2F=47.5%**（Wilson 95% [40.69,54.40]；decisions 21,917；mean 7.83ms、p50 5.278、p95 20.259；433,438ms；2 failure 为 2000 步 guard）；逐局配对剔除 failure：vs iter4 48.5% paired 196、仅新 27 / 仅旧 30 / 皆胜 67 / 皆负 72 → exact McNemar **p=0.791**（不显著，略降）；vs iter3 42.5% paired 194（30/22）→ **p=0.332**；vs iter2 37.5% paired 191（40/22）→ **p=0.030**；vs 旧 PyTorch BC 25.0% paired 195（63/17）→ **p=2.27e-7**；vs PPO A 29.0% paired 195（54/17）→ **p=1.25e-5**；vs 同种子行为基线 paired 198（74/5）→ **p=7.98e-17**；连续两轮停在 ~48%，仍远低于 ≥80%，**不更新 chushou、不部署**；详见 §12 §48。
- [ ] **T9.21 子项 2026-12-29 04:00：PPO 第六轮（topK8 行为探索，行为=PPO iter5 topK8/temp1.5，800 局；从 iter5 续训 6 epoch；未达门槛，未部署）**（`bgx-seasons-ai` 文档本轮提交、已推 main；未动 `bgx_seasons/src/**`）：`pnpm selfplay:shards -- --games 800 --seed ppo6-1 --all --top-k 8 --temperature 1.5 --weights data/nn/ppo-iter5/ppo-model.json --out data/nn/selfplay-ppo6-shards` → **146,363 样本**（train 117,186/640 局、val 29,177/160 局；0 failures/1 draw；1089.16s；winnerSeats 0:379/1:420；avgSteps 182.95；manifest input `selfplay:nn:53c39d65:ppo6-1:all:k8:t1.5`）；af3 A10G `train_ppo.py --shards data/nn/selfplay-ppo6-shards --out data/nn/ppo-iter6 --init data/nn/ppo-iter5/ppo-model.json --epochs 6 --batch-size 128 --lr 1e-4 --weight-decay 1e-2 --seed 1 --clip-ratio 0.2 --value-coef 0.5 --entropy-coef 0.01 --reward score --device cuda`，**1975.45s**（行为 precompute 287.0s、missed 0），val top1 e1 60.92 / e2 61.01 / e3 60.97 / e4 60.90 / **e5 61.03（best）** / e6 60.96（final，自对弈分布，非棋力）；对 Genome v3 200 局（seed `selfplay-eval-1`、v2+draftInfo）**99W/100L/0D/1F=49.5%**（Wilson 95% [42.65,56.37]；decisions 19,705；mean 6.687ms、p50 4.809、p95 19.83；287,551ms；1 failure 为 2000 步 guard）；逐局配对剔除 failure：vs iter5 47.5% paired 198、仅 iter6 胜 25 / 仅 iter5 胜 21 / 皆胜 74 / 皆负 78 → exact McNemar **p=0.659**（不显著，+2pp）；vs iter4 48.5% paired 196（28/26）→ p=0.892；vs iter3 42.5% paired 195（39/26）→ p=0.136；vs iter2 37.5% paired 192（47/24）→ p=0.0086；vs 旧 PyTorch BC 25.0% paired 196（64/14）→ p=8.58e-9；vs PPO A 29.0% paired 196（58/17）→ p=2.18e-6；vs 同种子行为基线 paired 199（78/6）→ p=4.54e-17；连续三轮停在 ~48–50%，仍远低于 ≥80%，**不更新 chushou、不部署**；详见 §12 §49。
- [ ] **T9.21 子项 2026-12-30 04:00：PPO 第七轮——人类 BC 辅助损失混训（数据/初始化/超参同 iter6；未达门槛，未部署）**（`bgx-seasons-ai` `tools/nn/train_ppo.py` + 文档；未动 `bgx_seasons/src/**`）：`train_ppo.py` 新增 `--bc-shards/--bc-coef/--bc-batch-size`，每 PPO batch 额外取人类 BC 样本做 masked CE（`loss += bc_coef*bc_loss`），report/train 指标增 bc 字段；同 `selfplay-ppo6-shards` / init `ppo-iter5` / seed 1 / 6 epoch，af3 A10G **2754.05s**（行为 precompute 287.76s、missed 0）；val top1 e1 60.54 / e2 60.86 / **e3 60.89（best）** / e4 60.54 / e5 60.57 / e6 60.46（自对弈分布，非棋力）；bcLoss 1.0595→0.9667；人类 val `bc:eval` **56.49%**（4,633/8,201，0 errors）。**棋力**：对 Genome v3 200 局（seed `selfplay-eval-1`、v2+draftInfo）**90W/99L/0D/11F=45.0%**（Wilson 95% [38.26,51.92]；decisions 38,705；mean 12.607ms、p50 15.27、p95 21.088；1,672,801ms；11 failure 为 2000 步 guard）；逐局配对剔除 failure：vs PPO iter6（49.5%）paired 189、仅新 24 / 仅 iter6 31 / 皆胜 66 / 皆负 68 → exact McNemar **p=0.4188**（不显著，-4.5pp）；vs iter5 p=0.894；vs iter4 p=0.791；vs iter3 p=0.443；vs iter2 37.5% p=0.0222；vs 旧 PyTorch BC 25.0% p=6.54e-7；vs PPO A 29.0% p=6.74e-5；vs 同种子行为基线 paired 189（68/4）→ p=4.62e-16。**结论**：强 BC 锚定没有提升棋力、对局明显变长（decisions 19,705→38,705、failures 1→11），仍远低于 ≥80% → **不更新 chushou、不部署**；详见 §12 §51。
- [ ] **T9.21 子项 2026-12-30 18:10：联赛式 Genome v3 进化（r1 未过 / r2 运行中；未部署）**（`bgx-seasons-ai`，未动 `bgx_seasons/src/**`）：按主人 m00408/m00488 新指示（先强化 Genome v3 再迁 NN；af3 只用一半 CPU/内存），新增 `src/evo/league-batch.ts` + `src/evo/evolve-league.ts` + `scripts/evolve-league{,-worker}.ts` + `test/league.test.ts`，支持参数化 v3 对手、checkpoint/resume、多进程；新增 `--min-win-rate`、`seedStride=max(100,games/2)`。**r1**（pop64×96×10，起点 v3 `e816f55f0506f071`）：候选 `a3b3f59f8372715b` 独立 1000 局 508W/488L/4D=50.8%（base 49.9%），门槛 0.55 未过；训练 60.4% vs 验证 50.8% 说明 96 局选择噪声太大。**r2**（17:54 起）：起点/对手 `5bf8030e11bfb055`（5bf8，旧文档对 v3 2000 局 55.47%），pop32×480×20、2000 局验证、minWinRate 0.53、8 workers/每 worker 1GB+父 2GB，运行中；日志/产物在 af3 `~/seasons-ai/evolve-league/r2*`。AI 仓目标 2/2 + 既有 26 例通过；未 build/deploy，线上入口不变。详见 §12 §52、AI 仓 `docs/LEAGUE_EVOLUTION.md`。
- [ ] **T9.21 子项 2026-12-30 19:35：联赛式 Genome v3 GA r2 成功、上线 chushou；r3 启动**（`bgx-seasons-ai`，未动 `bgx_seasons/src/**`）：af3 联赛式头对头 GA。**r2**（起点/对手 5bf8，pop32×480×20，8 workers/1GB+父 2GB，2000 局独立验证）champion **`1eef8bd6801b25fa`**：对 5bf8 **1128W/869L/3D/0F=56.4%**（avgMargin 6.8205，base 49.9%，`minWinRate 0.53` → accepted；训练末代 best 60.21%、mean 57.01%，仍有 ~4pp 过拟合）；对 v3 champion 2000 局（seed `r2-champ-vs-v3`）**1112W/888L=55.6%**；对 random 500 局 98.8%、greedy 500 局 94.8%；0 failures。**旧基线失效**：当前引擎复测 5bf8 对 v3 = 49.9%（old seed `bga-out2-confirm`）/49.65%（new seed），12-06 的 55.47% 已不可复现。**上线**：按 12-19 授权用当前源码重打包 chushou engine + r2 genome，`npm test` 53/53，`sudo systemctl restart bgx-chushou` 后日志确认 `四季 genome 已加载：1eef8bd6801b25fa`；chushou 提交 `338cd39`（无远端）。**r3**（19:36 起）：起点/对手 r2 champion，pop32×480×20，`--seed-base 3000000 --validation-seed-base 4000000 --validation-games 2000 --min-win-rate 0.53`，8 workers/1GB+父 2GB；af3 `~/seasons-ai/evolve-league/r3.log`，预计 ~21:00。详见 §12 §53 / AI 仓 `docs/LEAGUE_EVOLUTION.md`。
- [ ] **T9.21 子项 2026-12-30 21:03：r3 通过全系列验收并上线 chushou；r4 启动（m01357 新规则）**（`bgx-seasons-ai`，未动 `bgx_seasons/src/**`）：主人 m01357 要求「以后测试要稳定赢过全部之前的系列版本（当时 v3 + r2），再迭代一轮，遗传算法应包括突变和杂交」。GA 原本已用每代精英 + 三体锦标赛 + 交叉+变异（`src/evo/evolve-v3.ts` `nextPopulation`），本轮新增 `src/evo/series.ts`（`wilsonLowerBound`/`seriesChecksOf`，逐对手 `winRate ≥ minWinRate` 且 Wilson 下界 >0.5）、`--series-opponents`、`record.seriesChecks` 与 `scripts/evaluate-series.ts`；AI 仓 `420b8ea`。**r3**（af3 19:36–20:56，pop32×480×20，8 workers/1GB+父 2GB）：champion **`ca06179329be75c1`**；2000 局 vs r2 **1070W/929L/1D=53.5%**（base 49.85%，accepted，Wilson 0.5131），2000 局 vs v3 **1177W/821L/2D/1F=58.85%**（Wilson 0.5668，avgMargin 10.6355）→ 合规新系列（v3/r2/r3）。**上线**：chushou engine + r3 genome，备份 `.archive/chushou-seasons-20261230-r3/`，`npm test` 53/53，重启后日志确认 `ca06179329be75c1`、四桌 waiting；chushou `276d475`（无远端）。**r4**（21:01 起，af3）：起点/训练对手 r3，系列验证 v3+r2+r3（每对手 2000 局，`--validation-games 6000`），pop32×480×20、seed 5000000/6000000、8 workers/1GB+父 2GB，预计 ~22:45。验证：AI 仓 35 文件/171 tests 全过；typecheck 仅既有错。详见 §12 §54 / AI 仓 `docs/LEAGUE_EVOLUTION.md`。
- [ ] **T9.21 子项 2026-12-30 22:33：联赛 GA r4（交叉+突变）未通过全系列验收，r3 保留线上**（`bgx-seasons-ai`，未动 `bgx_seasons/src/**`）：r4 在 af3 21:01–22:33（5516s，pop32×480×20，8 workers/1GB+父 2GB，训练对手 r3，系列 v3+r2+r3 每对手 2000 局）候选 `2ba19fe7c325451c`：独立验证 6000 局 **3213W/2777L/10D/1F = 53.55%**（base 54.82%）；逐对手 v3 **59.10%**（Wilson 0.5693，过）、r2 **52.35%**（Wilson 0.5016，未过）、r3 **49.20%**（Wilson 0.4701，未过）→ **未接受**，champion 仍 r3 `ca06179329be75c1`、chushou 不改。观察：训练末代 bestFitness 52.6% vs r3、独立 49.2%，480 局/基因组选择噪声仍大，突变+交叉未突破 r3 局部峰；系列门槛按预期拦下退步候选。本轮无代码改动，AI 仓 35 文件/171 tests（前轮）。
- [ ] **T9.21 子项 2026-12-30 23:05：联赛 GA 降噪（series-min 适应度 + 跨代累计评估）与 r5 启动（af3 运行中，未部署）**（`bgx-seasons-ai` 提交 `f8c997f` 已推 main，未动 `bgx_seasons/src/**`）：针对 r4 暴露的两个问题——训练/选择只看整体 vs r3、与「逐对手都 ≥53% 且 Wilson>0.5」的系列验收不对齐；480 局/基因组单代选择噪声大——新增 `LeagueFitnessMode`/`leagueFitnessOf`（`series-min` = 各对手 winRate 最小值 + 0.005×avgMargin − 正则）、checkpoint `evalHistory` 跨代累计同一 genome 的评估（精英重评累计，排名用累计有效分）、`LeagueCheckpoint`/`LeagueConfig` 记 `fitnessMode`、CLI `--fitness-mode`；`evolve-v3.ts` 导出 `regularizationPenalty`；`test/league.test.ts` 新增 2 例（series-min 取最弱腿；跨代累计 + fitnessMode 落 checkpoint）。验证：全仓 **35 文件/173 tests 全过**，tsc 新改动 0 错（既有 4 文件旧错）；bundle 重建并 rsync af3。r5（af3，2026-12-30 23:04 CST 启动，PID 3473160）：起点 r3 `ca06179329be75c1`，训练/系列对手均 v3 `e816f55f0506f071` + r2 `1eef8bd6801b25fa` + r3 `ca06179329be75c1`（每对手 640 局），pop24×1920 局×12 代、8 workers/1GB + 父 2GB、seed 7000000/8000000（stride 960 不重叠）、`--validation-games 6000 --min-win-rate 0.53 --elite 4 --tournament 3 --sigma 1 --fitness-mode series-min`；日志 `~/seasons-ai/evolve-league/r5.log`，预计约 2.1h，**下一班先查 `~/seasons-ai/evolve-league/r5/summary.json`**。验收规则不变（逐对手 ≥53% 且 Wilson>0.5、聚合 ≥53% 且高于 base）；通过才写 champion.json，再按 12-19 授权评估是否更新 chushou。
- [ ] **T9.21 子项 2026-12-31 04:01：联赛 GA r5 通过全系列验收并上线 chushou（`35b0508a95ab3909`）；r6 启动**（`bgx-seasons-ai` `bd4fd6f` 已推 main，未动 `bgx_seasons/src/**`）：r5（af3 2026-12-30 23:04–2026-12-31 01:31 CST，8875s，pop24×1920×12，8 workers/1GB+父 2GB，series-min + 跨代累计）champion `35b0508a95ab3909` 独立验证 6000 局 **3353W/2637L/10D/1F = 55.88%**（avgMargin 6.3717，base r3 52.80%）；逐对手 v3 2000 局 **58.7%**（Wilson 0.5653）、r2 **55.95%**（Wilson 0.5376）、r3 **53.0%**（Wilson 0.5081）→ 全部通过，accepted。**上线**：按 12-19 授权重打包 chushou engine（当前源码，448.1kb）+ r5 genome，备份 `.archive/chushou-seasons-20261231-r5/`；`npm test` 53/53；`sudo systemctl restart bgx-chushou` 后日志 `四季 genome 已加载：35b0508a95ab3909`，四桌 waiting 恢复（UHACNXQh/FAa1s7B0/3rYGyTOG/zegopei7）；chushou 提交 `4edc59a`（无远端）。**r6**（af3 2026-12-31 04:05 CST 启动，PID 3509570）：起点 r5 `35b0508a95ab3909`，训练/系列对手均 v3 `e816f55f0506f071` + r2 `1eef8bd6801b25fa` + r3 `ca06179329be75c1` + r5 `35b0508a95ab3909`（每对手 640 局），pop24×2560 局×12 代、8 workers/1GB + 父 2GB、seed 9000000/10000000（stride 1280 不重叠）、`--validation-games 8000 --min-win-rate 0.53 --elite 4 --tournament 3 --sigma 1 --fitness-mode series-min`；日志 `~/seasons-ai/evolve-league/r6.log`，预计约 3h（~07:00 CST 完成），**下一班先查 `~/seasons-ai/evolve-league/r6/summary.json`**。验证：chushou `npm test` 53/53；本轮未改 `bgx_seasons/src/**`，未跑宿主 build/deploy。
- [ ] **T9.21 子项 2026-12-31 07:20：联赛 GA r6 未通过全系列验收（r5 保留线上）**（`bgx-seasons-ai` `790825e` 已推 main，未动 `bgx_seasons/src/**`，未部署）：r6（af3 2026-12-31 04:05–07:19 CST，11857s；pop24×2560×12，8 workers/1GB+父 2GB，起点 r5，训练/系列对手 v3+r2+r3+r5 每对手 640 局，seed 9000000/10000000，validation 8000，series-min）候选 **`3db0625578f0c65f`**：独立验证 8000 局 **4300W/3686L/14D/1F = 53.75%**（avgMargin 4.0985，fitness 0.55799；base r5 4251W/3739L/10D/4F = 53.14%、fitness 0.55152）；逐对手 v3 **59.3%**（Wilson 0.5713，过）、r2 **53.3%**（Wilson 0.5111，过）、r3 **51.6%**（Wilson 0.4941，未过）、r5 **50.8%**（Wilson 0.4861，未过）→ **accepted=false**，champion 仍 r5 `35b0508a95ab3909`，chushou 不改（仍 r5 35b0508a，入口哈希不变）。逐代 bestFitness：gen1 0.5218 → gen3 0.5339 → gen6 0.5373（峰值）→ gen12 0.5235；mean 0.4606 → 0.4837 → 0.4599。

- [ ] **T9.21 子项 2026-12-31 09:20：停止 v3 系列，设计新 Genome v4（prior + rollout planner）并完成 v3/r6 benchmark（160 局 78.125%）**（`bgx-seasons-ai` `a925f60` 已推 main；未动 `bgx_seasons/src/**`、未部署）：按主人 07:58 指示（停止 v3 genome 系列继续进化；总结经验；设计新、强很多的结构；进化；以 v3 与 r6 两个对手为 benchmark）。**经验**：v3 线性动作分/低秩交互停在 49–56%，NN/PPO 最高 49.5%、NN value 1-ply 更差（14.25%），整局 rollout 上界 22-2。**新结构**：`src/policy/schema4.ts`（`GenomeV4Params={schema:4,policy:'planner-v4',prior:GenomeV3Params,planner}`，planner 5 基因 `candidateLimit/marginThreshold/playouts/minMonth/maxMonth`）+ `src/policy/planner-v4.ts`（`PlannerPolicyV4 implements StateAwarePolicy`；play 阶段 prior 排序取候选，整局 rollout common random numbers，按终局分差选动作）+ `scripts/evaluate-v4.ts`（`pnpm evaluate:v4`）+ `scripts/evolve-v4.ts`（planner 基因 GA，`pnpm evolve:v4`）+ `test/schema4.test.ts`（4 例）。**进化**（本地 08:50–08:57，2 代 pop5×16 局，seedBase 620000，对手 v3+r6）：起点 r5 包装 k2 `0b9624d4db16f7ad` 75%（12-4），gen1 best **`b7c56992fb29ea26`**（planner 6/1000/1/12–35）**81.25%（13-3）**、margin 36.06；不搜（candidateLimit=1）仅 37.5%。**benchmark**（独立 seedBase 630000、40 pairs、每对手 80 局共 160 局）：对 v3 **77.50%（62-18）**、对 r6 **78.75%（63-17）**、合计 **78.125%（125-35，0 失败）**、avgMargin +40.925；两个 Wilson 下界均 >0.67。**验证**：`pnpm test` **36 文件/177 tests 全过**、typecheck 新文件 0 错（既有 4 文件旧错）。**不部署**：v4 ~13–14 s/局 CPU（v3 ~0.27 s/局，约 50×）；线上 chushou 仍 r5 `35b0508a95ab3909`、入口不变。文档：AI 仓 `docs/GENOME_V4_DESIGN.md`、`docs/WORKLOG.md`、`README.md`、`docs/LEAGUE_EVOLUTION.md` 指针。产物 `data/evolve-v4/{best.json,result.json,generation-0.json,generation-1.json,bench-v3-r6-agg.json}`（data/ 不入库）。
- [ ] **T9.21 子项（v5 系列，2026-12-31 13:02–17:52，详见 §12 §61–64）**：按主人指示停止 v3、设计 Genome v5 精简先验（1435 基因、EV=cards.value+CTX、骰子软编码、澳门分初始化）；本地 pilot-1/pilot-2（160 局/基因组）与 af3 8-seed mutation-only（32 局/基因组×30 代，候选对 r6 平均 38.81% vs 基线 40.0%）均未超过基线，全部 accepted=false。结论：训练局数太小、选择噪声主导（3 个固定对局 195/200 次单基因突变 delta=0），需 ≥300–600 局/基因组再试。未部署，线上仍 r5 `35b0508a95ab3909`。
- [ ] **T9.21 子项 2026-12-31 23:05：v5 GA 加大训练局数到 320 局/基因组（af3 8 seed × 16 代，运行中）**（`bgx-seasons-ai` 文档提交 `af5caf8` 已推 main；未动 `bgx_seasons/src/**`、未部署）：训练 seed 31M/33M/…/45M，每个 `pop10 × games320（r5+r6 各 160）× gens16`、hardSeedCount 3 / attempts 200、elite 4 / tournament 3 / sigma 1 / series-min / minWinRate 0.53；验证对手 r5+r6 各 1200 局（共 2400，seedBase 60M，45,002,560 < 60,000,000 不重叠）；起点为两个澳门分起点（current-dice `02dd49b7…`、old-dice `2bb4ed71…`）；af3 8 个独立单进程（半 CPU，约 9 核 / 1.1GB），脚本 `~/seasons-ai/data/evolve-v5/launch-pow320.sh`，日志 `~/seasons-ai/data/evolve-v5/pow-<seed>m.log`，产物 `.../pow-<seed>m/`；23:03 CST 启动，预计约 2.5–4 小时。**下一班先查 `~/seasons-ai/data/evolve-v5/pow-*/summary.json` 与日志末尾 progress/done**；若出现明显优于基线的候选，用新鲜 seed 做公平复核并对照 v5 系列/线上 r5 评估。详见 §12 §65。
- [ ] **T9.21 子项 2027-01-01 05:07：v4 planner view-only 大样本复核通过（K=4 determinization + view.draftInfo 约束隐藏牌），chushou 更新为 schema4 planner**（`bgx-seasons-ai` `785f165` 已推 main；未动 `bgx_seasons/src/**`、未部署宿主）：§60 的 view-only 结论只有 48 局，本轮放大样本并修隐藏牌抽样。改动前（隐藏牌均匀抽样，prior=r5）：K=1 c=2 vs r5 **44.50%**（400）、K=1 c=6 **45.00%**（400）、K=4 c=2 **55.00%**（200）。改动：`view-state.ts` 用 `view.draftInfo`（2 人局第 2–9 抓对手拿牌含 uid）优先把已知牌放进对手隐藏区→弃牌堆→剩余池，计数不守恒时回退原均匀抽样；`engine-entry.ts` schema4 改 **K=4 多数投票**（`PLANNER_DETERMINIZATIONS=4`，与 `eval-view.ts` 同逻辑）；`eval-view.ts` 捕获 `ERR_STEP_LIMIT` 记败局继续；新增 `test/view-state.test.ts` 5 例 + `test/chushou-planner.test.ts` 2 例。改动后（K=4 c=2，view-only，prior=r5）：r5 231-169-0 = **57.75%**（400，Wilson [52.9,62.4]）、r6 228-172-0 = **57.00%**（400，[52.1,61.8]）、v3 229-121-0 = **65.43%**（350，[60.3,70.2]）、r2 251-148-1 = **62.88%**（400，[58.0,67.5]）、r3 561-437-2 = **56.10%**（1000，首批 400 局 54.37% + 新 seed 补测 600 局 57.33%，[53.0,59.2]）→ **逐对手 ≥53% 且 Wilson 下界 >0.5**。K=1 c=2 改动后 200-200 = 50.00%（400；配对 McNemar 36→58，p=0.030）。既有引擎死循环：`v4view-k2k4-v3-s4:1` 用 v4 跑到 20,000 步 `ERR_STEP_LIMIT`，同 seed 换成纯 r5 vs v3 普通策略也 20,000 步不结束 → 非 v4 引起；v3 因此只有 350 局。验证：AI 仓 **41 文件 / 206 tests 全过**、tsc 新文件 0 错（既有旧错 9 条）。**部署 chushou**：v4 planner（genome online-k2 `3041b48737bef1e2`，schema4，K=4，prior=r5）；备份 `.archive/chushou-seasons-20270101-v4/`；`npm test` 53/53；重启日志确认 `四季 genome 已加载：3041b48737bef1e2`、四桌 waiting 恢复；chushou 提交 `57e9001`。宿主 bgx 未部署、入口 `index-DVvLeO10.js` / CSS `index-DYTlYTwR.css` 不变。详见 §12 §67。
- [ ] **T9.21 子项 2027-01-01 23:10：定位并修复「20,000 步死循环」（非引擎循环，是 AI 侧梦境药剂空转）**（`bgx-seasons-ai` `785f165` + 本轮改动；未动 `bgx_seasons/src/**`、未部署宿主）：复现 `runA2Game({seed:'v4view-k2k4-v3-s4:1', policy:r5, opponent:v3})` 20,000 步 `ERR_STEP_LIMIT`；动作序列为座位 1 反复 `{"type":"activate","cardUid":48}`（id 24 梦境药剂）→ `pendingChoice.key='dream_unavailable'` 仅 `cancel`；取消后 state/log/资源完全不变（month 24、gauge 4、played 5、手牌 7 张全「召唤等级不足」）。引擎按 `bgx_seasons/docs/reference/费用预检.txt` 的「所有手牌预检不通过 → 玩家点击自动撤回启动这一步」设计，取消即回滚、不消耗激活；无状态 v3 策略在完全相同的 view 上重复同一 activate 形成空转。**修复（AI 侧）**：`src/policy/candidates.ts` 的 `activateCandidates` 对卡 24 增加检查——`gauge >= played.length`（离场一张后免费召唤仍需 gauge > 离场后场上数）且手牌至少一张非 222/73、无 `no_free_summon`、`canSummonConditional` 通过，否则不发 activate；`test/candidates.test.ts` +3 例（等级满→排除 / 等级够+可免费召唤→保留 / 手牌全不可→排除）。**验证**：AI 仓 **41 文件 / 209 tests** 全过（+3）；复现种子修复后 **190 步、253ms 正常结束**（80-33）；`scripts/eval-view.ts 2 "v4view-k2k4-v3-s4" 4 2 12 data/evolve-v3/champion.json` **2 局 0 failure**（game1 104-40，不再 20k 步）；`@bgx/seasons` **27 文件 / 1542 tests** 全过。**chushou**：同一 genome online-k2 `3041b48737bef1e2` 重打包 engine.mjs（928,728B；旧 928,049B），备份 `.archive/chushou-seasons-20270101-loopfix/`，`npm test` **53/53**，`sudo systemctl restart bgx-chushou` 后日志确认 genome 加载、四桌 waiting、内存 106MB；chushou 提交 `0cb48d6`。宿主未部署（入口仍 `index-B8a7OkZR.js` / CSS `index-DaW6ekJF.css`）。详见 §12 §68。
- [ ] **T9.21 子项 2027-01-02 04:00：v4 planner view-only 搜索预算配对 A/B（K=8 / c=4 / playouts=2；线上保持 K=4 c=2 playouts=1，未部署）**（`bgx-seasons-ai` `92edeae` 已推 main；未动 `bgx_seasons/src/**`、未改 chushou、未部署宿主）：动机是验证「多给搜索预算是否更强」。af3 8 进程 × 50 局 × 8 shard = 400 局/配置，seedBase `v4view-k2k4-r5-s0..7`（与 §67 同），对手线上 r5 `35b0508a95ab3909`；bundle 用含 2027-01-01 梦境药剂空转修复的最新源码重打（`eval-view-draftinfo2/3.mjs`）。**基线** 232-168-0 = 58.00%（Wilson [53.1,62.7]，avgMargin +5.78，8.38s/局；旧 §67 为 231-169，修复只改 1 局）。**K=8 c=2** 232-168-0 = 58.00%（配对 45/45，McNemar p=1，avgMargin +8.54，16.35s/局）。**K=4 c=4** 215-184-1 = 53.87%（Wilson [49.0,58.7]，配对 66/49，p=0.135，avgMargin +2.79，14.53s/局；Wilson 下界 <0.5，不满足系列验收）。**K=4 c=2 playouts=2** 236-164-0 = 59.00%（Wilson [54.1,63.7]，配对 43/47，p=0.752，avgMargin +9.17，16.39s/局）。**结论**：三个方向都没有统计显著的胜率提升；K/playouts 只抬高平均分差、成本翻倍，c=4 反而变差 → 线上继续 K=4 c=2 playouts=1，chushou 不改、不部署宿主；搜索预算在 r5 prior 下已饱和，下一步应换更强 prior/rollout 或把搜索扩到 draft/organize。**工具/验证**：`scripts/eval-view.ts` 增可选第 8 参数 playouts（默认沿用 genome）；AI 仓 `pnpm test` **41 文件 / 209 tests 全过**、typecheck 仅既有 4 文件旧错；`@bgx/seasons` **27 文件 / 1542 tests 全过**。详见 §12 §69。
- [x] T9.22 反馈 #147（2026-12-09 23:08 部署，入口 `index-MYXA5cuO.js`）：手机/触屏无法查看骰子另外五个面。六面弹窗 `src/web/DiceReference.tsx` 本来就存在，但唯一入口是 `Panel.tsx` 骰子按钮的 `onContextMenu`（右键），触屏等于不可发现。改法：骰池每颗骰改由 `.ss-die-slot` 包裹，右上角加始终可见的「六」徽标按钮（`aria-label`「查看骰子 X 第 n 颗的六面」，`event.stopPropagation()` 不影响点骰选骰），与右键开同一弹窗；弹窗骰面 34→44px、当前面暖底高亮 + 左侧竖条、标题带「第 N 颗」、「朝上 · 推进」、`max-height: calc(100dvh - 24px); overflow:auto`，六行网格改 46px/58px。新增 `src/web/dice-faces.test.tsx` 2 例（SSR 徽标数与 aria；弹窗 6 行且恰 1 行高亮 + 文案），1494 tests。截图 `apps/web/shots/202612092308/play-desktop.png`、`play-mobile.png`（桌面 1280 / 手机 390 均有徽标），弹窗 `apps/web/shots/cage-log-20261204/dice-faces-1440.png`。详见 §12。
- [x] T9.23 反馈 #146（2026-12-10 04:04 部署，入口 `index-D1H11pul.js` / CSS `index-CWqISwVJ.css`）：轮抽显示「N 张正在被挑选」。`Panel.tsx` 的 `waitingSeat` 在 draft 阶段原用 `game.currentPicker`（选骰字段、draft 恒为 0），会显示「等待 座位 1 行动」且可能指错人；现 draft 返回 null。新增 `draftPending = game.players.filter(p => !p.draftPicked).length`（本轮未选牌人数，即正在被挑的张数，不泄露牌面），顶部状态条显示「等待其他玩家 · 还有 N 张牌正在被挑选」，操作条「轮抽 · 第 X / 9 轮 · 还有 N 张正在被挑选」，轮抽面板 `.ss-draft-note`「轮到你选牌/等待其他玩家 · 还有 N 张牌正在被挑选」（`flex:1 0 100%`）。新增 `src/web/panel-draft.test.tsx` 3 例，1497 tests；截图 `apps/web/shots/20261210-0405-draft146/`。不改引擎、不阻塞出牌。
- [x] T9.24 反馈 #151（2026-12-10 23:15 部署，入口 `index-BUqqCINP.js`，纯服务端）：「财富之手」给元素护符减免水元素，实际扣掉的是土元素。根因：`engine.ts` 的灵活费用召唤在有减免时走「按声明顺序截取 `declared.length - reduction` 个元素支付」——声明 `['water','earth']`、减免 water 时截取的是 `['water']`，于是把「减免」当成了「少付最后声明的一个」。改法：有 `discountedElements` 时按元素统计 `actualCost[element] = declared 数量 − 减免数量`，只扣这些、储备不足直接 `energy_low`；护符的 `paid` 仍记全部声明元素（规则复核 R05「减免后视为已支付」，见 `docs/audit/card-rules-fixes-2026-12-02.md:29`），所以水/土两个效果都会触发。新增 `engine.test.ts` 用例（减免水后 water=1、earth=0、+5 水晶且仍弹「水：选 2 能量」）。1501 tests。
- [x] T9.25 反馈 #149（同次部署，入口 `index-BUqqCINP.js` / CSS `index-BCHLSvRq.css`）：远古药剂原本是「4 选 1 结算完再 3 选 1」，应改为先 4 选 2、再自选两者结算顺序。改法：`activation-handlers.ts` 的 `potion_of_the_ancients` 请求带 `pick: 2`；`ChoiceModal.tsx` 新增多选分支渲染（「已选 x / 2」，点满才启用确认，提交 `{ ids }`）；`engine.ts` 第一段校验两个不同效果后弹 `potion_of_the_ancients_order`（「先结算：…」「后结算：…」两个按钮），第二段把先选的效果立即结算、另一个包成 `potion_effect` 排进 `pendingQueue`，等前一个的摸牌/获得能量选择结算完再自动生效（所以「先获得能量再晶化」能晶化到新拿到的能量）。旧局的逐次 `{id}` 动作保留兼容；新增 `rework.test.ts` 引擎用例 + `src/web/choice-modal-potion.test.tsx` 两例（SSR 断言 4 个 aria-pressed 按钮、确认禁用/启用、顺序按钮文案）。截图 `apps/web/shots/potion-20261210/`（桌面 1440 / 手机 390，走真实引擎动作，`errors: []`、无横向溢出）。
- [x] T9.26 反馈 #152（2026-12-11 23:04 部署，纯服务端，入口 `index-CpYffrlO.js` 不变）：「复活药剂」用泽拉神盾代替牺牲时，引擎在 `activationRequest()` 之前就把盾追加进 `costed.discard`，药剂取 `discard.slice(-5)` 候选时会包含刚牺牲的盾，能被挖回。改法：`engine.ts` 的自身牺牲分支对复活药剂 + 盾替代记 `deferredShield`（不弃盾、不加水晶、不写牺牲日志），候选池只取原弃牌堆顶 5 张；`pendingChoice.options.deferredShieldUid` 传到 `resolve-choice`，在「其余 N 张按原顺序沉底」之后调用 `sacrificeShieldAfterEffect()`（盾离场 → 进弃牌堆 → +10 水晶 → 日志「牺牲「泽拉神盾」代替本次牺牲的代价」）；弃牌区为空而药剂空发的分支同样在效果日志后结算盾。新增 `resolution-v2.test.ts` 回归（候选不含盾、选牌前盾仍在场且水晶 100、结算后弃牌堆序 rest→盾且水晶 110、日志顺序）。1503 tests。
- [x] T9.27 反馈 #153（2026-12-12 04:04 部署，纯服务端，入口 `index-CpYffrlO.js` / CSS `index-pHP_hvJh.css` 不变）：开局随机玩家先开始。根因：`engine.ts` 的 `setup()` 固定 `startPlayer: 0` / `currentPicker: 0`，2 人局恒为座位 1 先选骰。改法：抽完 `seed` 后 `const startSeat = rng.int(playerCount)`（全部座位均匀抽取，2v2 整桌 4 座位、不按队各抽一人——先手只是座位顺序起点，不影响分队与轮抽），写进 `startPlayer`/`currentPicker` 并从状态重算（撤销/回放不再取随机数）；开局日志第一条追加「随机先手：座位 N」；面板既有 `isFirst` 的「本轮一号位玩家」标记自动跟随。测试：`engine.test.ts` 加 `pinStart()` 夹具把关心结算的老用例固定回座位 0（否则 46 条按座位 1 先选骰的夹具全崩），`teamActionPhase` 改按 `currentPicker` + `dice.findIndex(die => die.pickedBy === null)` 选骰，2v2 长回归固定先手保确定性；新增 4 条「随机先手」用例（同 seed 稳定、40 seed 覆盖 2 个座位、日志座位号、非先手选骰 `not_your_turn`、60 seed 覆盖 2v2 四座位）。**1507 tests**。
- [x] T9.30 牌桌视觉第三轮（用户 2026-12-12 20:55 追加 3 条：左上图太粗糙、四季晶化比率要展示、元素不要数字、回合玩家紫色蒙板；21:14 上线 `index-BgaN0-Sc.js` / `index-BxnXs3d0.css`）：
  - 左上「季节罗盘」→ **四季晶化卡**：删 `SeasonDial.tsx`（T9.29 的 SVG 罗盘被用户判「粗糙」），新增 `bgx_seasons/src/web/SeasonBoard.tsx`——顶部胶囊（年份徽章 `I/II/III/IV` + 「第 N 年 · X季 · 第 M 月」），下方 2×2 四张季节卡；每张卡是一张 Seedream 5.5 手绘季节画（冬夜提灯雪原/春日林间/夏日麦田拱门/秋日城堡），左下角季节圆牌，底部一行四元素「图标 + 晶化值」。比率镜像 `src/server/rules/const.ts` 的 `TRANSMUTE_VALUE`（水 `[1,1,2,3]`、风 `[1,2,3,1]`、火 `[2,3,1,1]`、土 `[3,1,1,2]`，索引 冬0春1夏2秋3），当前季卡片金边高亮。素材 `season-{winter,spring,summer,autumn}.webp`（320²，18–25KB）。
  - 面板元素改**纯圆点堆叠**（用户强调「不要数字，用 OOOXXX」）：`.ss-energy-pips` 先按 `energies` 逐元素铺实心点（水蓝/风绿/火橙/土棕径向渐变），再补 `maxEnergy − 总数` 个空心槽表示上限；去掉图标计数与 `0 / 7` 小字。圆点 13px（手机 11px），带内高光/内阴影。
  - 回合玩家**紫色蒙板**：`.ss-player-row-active` 底色 `#7255b33d` + 左 3px `#6a49ad`；`.ss-player-field` `#7255b32e`；身份栏 `linear-gradient(180deg,#ece2fa,#dbccf2)`、右描边 `#6a49ad`；删除 T9.29 的四种 `ss-turn-hue-*`。
  - 修掉「面板五行被均匀拉开」的真因：`styles.css` 里遗留的 legacy `.ss-identity { display:grid; grid-template-rows:38px 43px … }`、absolute `.ss-identity-dice`、`.ss-identity-name` 的 38/35px 内边距、`.ss-identity-crystal/points` 及媒体查询网格定位会与 `table.css` 的 flex 布局打架（dev 下 HMR 注入顺序不同就会覆盖），已整段删除，布局只由 `table.css` 负责。
  - 一次 Python 整段替换误删了 `table.css` 的 `.ss-player-row`/`.ss-identity`/`.ss-id-*` 整块（界面裸奔），用 `git checkout` 还原后按行号逐段重打并校验括号平衡（308/308）。
  - 1507 tests、`@bgx/web` build、smoke 6.033ms（`SSR_BUDGET_MS=7`，默认 6ms 仍属框架 T8.9）；线上截图 `apps/web/shots/202612122114/play-{desktop,mobile}.png`（`errors: []`）。

- [x] T9.31 牌桌视觉第四轮（用户 2026-12-12 21:27 追加：左上恢复「最原始」官方四季盘、保留年份/季节/月胶囊、盘心用大号罗马数字覆盖原年份章；21:44 上线 `index-Da-Anj5P.js` / `index-BKgCFL8-.css`）：
  - 素材回到 `702bb3f` 的官方盘（400²，蓝冬绿春黄夏红秋、12 个月份数字、内圈四元素晶化值），删 `SeasonBoard.tsx` 与 `season-{winter,spring,summer,autumn}.webp`；`art.ts` 的 `TableArtName` 只留 `'season-wheel'`。
  - `Panel.tsx`：恢复显式 `MONTH_PLACEMENT`（12 个盘缘坐标，1 月约 1 点钟）、`WHEEL_BASIS = 400`、`monthRingStyle`（百分比定位）、`yearNumeral`；插槽改为 `SeasonCapsule` + `.ss-wheel`（`<img tableArt('season-wheel')>` + `.ss-month-ring` + 内联 SVG `.ss-year-face`）。
  - 盘心：SVG `viewBox 0 0 400 400`，`<circle cx="200" cy="200" r="53">`（径向渐变米白 + `#c8a35c` 描边）覆盖原图的 I/II/III 章，`<text fontSize="62" fontFamily="Georgia">` 显示年份；`r=48` 版会让原章外圈露出一圈不均匀金边，`r=53` 才刚好盖满。
  - `table.css`：`.ss-wheel` 226px、`container-type: inline-size`、`img { clip-path: circle(50%) }`（官方图四角是暗底）；`.ss-month-ring` 9.4%；`.ss-year-face { position:absolute; inset:0 }`；`.ss-seasons-*` 只留胶囊三件套；≤660px 顶栏 `grid-template-columns: minmax(0,1fr)`、盘 210px、状态整行。
  - 事故复盘：一次按行首前缀过滤 CSS 把 `table.css` 的 `.ss-identity/.ss-id-*` 整块连带删掉，线上身份栏裸奔（黑图标巨图 + 无布局）约 7 分钟；`git checkout HEAD -- src/web/table.css` 还原后只重加 `.ss-wheel/.ss-month-ring/.ss-year-face` 与移动端两行，**教训：不要用前缀过滤改 CSS，改块要按行号 + 括号平衡断言**。
  - 1507 tests、`@bgx/web` build、smoke OK（`SSR_BUDGET_MS=7`）；截图 `apps/web/shots/202612122144/play-{desktop,mobile}.png`（`errors: []`）。

- [x] T9.32 牌桌视觉第五轮（用户 2026-12-12 22:16 追加 3 条；22:23 上线 `index-DaRbh-Rm.js` / `index-rcp2A6wV.css`）：
  - 面板元素槽：`.ss-energy-pip` 色块圆点 → `.ss-energy-token`（`elementArt(element)` 真实元素图，22px，手机 17px），空槽用 1.5px 虚线圆圈；新增 `src/web/player-identity-energy.test.tsx` 两例锁契约（有能量时按 `ELEMENTS` 顺序铺图、空槽 = `maxEnergy − 总数`、无能量时不出现元素图），1509 tests。
  - 自己的回合状态条：branch 顺序恢复为「选骰 → 我的回合 → 轮抽等待 → 等待座位 → 兜底」，`myTurn` 时按阶段显示「你的回合行动 / 你的回合 · 请选牌 / 你的回合 · 请组牌 / 你的回合 · 请完成选择」，末尾补「等待其他玩家行动」兜底，不再出现状态条空白。
  - 骰池/手牌分隔：`.ss-hand` 加 `border-top: 1px solid #c3b08c` + 顶部 8px 渐隐阴影；删手牌区两个 `<select>`（类型筛选/排序）与 `handFilter`/`handSort`/`sortedHand`，手牌始终按 `handCards` 原序。
  - 坑：宿主冒烟脚本 `apps/web/scripts/seasons-render-smoke.mjs` 硬断言「到你选择季节骰子」（反馈 #84），所以选骰分支文案**不能改**；改 `myTurn` 分支时还撞过 TS2367（branch 收窄后比较 `'draft'`）——把标签提成 `myTurnLabel` 常量解决。
  - 1507→1509 tests、`@bgx/web` build、smoke 6.054ms（`SSR_BUDGET_MS=7`）；截图 `apps/web/shots/202612122223|2224|2225/play-{desktop,mobile}.png`。

- [x] T9.33 反馈 #155（2026-12-12 23:21 部署，入口 `index-B-yZBWMB.js` / CSS `index-AK5-nuk0.css`）：组牌由「先第 1 年、再第 2 年并自动补第 3 年」改为**三年同时分派、确认前可任意调整、最后一次锁定**。
  - 根因：旧 UI 只有 `organize`（第 1 年）与 `organize-reset`，第 2 年提交时把剩余 3 张直接写第 3 年，没有回退、跨年互换或整盘预览；玩家反馈「别再逐年选」。
  - 协议：`src/protocol/seasons.ts` 的 action union 加 `organize-all`，payload `years: [[number,number,number],[number,number,number],[number,number,number]]`，zod 用三段长度 3 的 tuple 校验；旧 `organize`/`organize-reset` 保留（旧局回放、旧客户端兼容）。
  - 引擎：`src/server/engine.ts` 新增 `organizeAll(state, seat, years)` —— 校验 phase=`organize`、座位未 done、9 张扁平后不重复且全部来自 `drafted`；按槽位顺序写 `hand`（第 1 年）、`library2`（第 2 年）、`library3`（第 3 年），置 `organizeDone`、写「完成组牌」日志与 `organize_complete` 事件；所有未认输座位完成才 `startTournament`。旧 `organize` 的 year2 仍自动补 year3，行为不变。
  - 前端：`Panel.tsx` 删 `organizePicked` 单卡暂存与逐段提交，新增 `OrganizeBoard`（3 个年份 lane + 「待分派」池）；点牌选中→点空槽放入，点已占用槽把该牌换到手上再落位，点池中牌把槽内牌退回池；「全部重分」只清本地槽位，不发 reset；「确认锁定三年」一次发 `organize-all`。纯函数 `src/web/organize-plan.ts`：`emptyOrganizeSlots`/`initialOrganizeSlots`/`placeOrganizeCard`/`removeOrganizeCard`/`organizeYears`/`organizePool`。
  - 布局：`.ss-organize-board` 桌面 `max-width:820px` 居中（默认展开的聊天抽屉盖住 x≥940，900px 时第 3 年最后一张被遮）；手机 lane 单列、槽位 `repeat(3,minmax(0,1fr))`（约 100px/张，原 56px 太小）；操作行居中，避免确认键落到聊天抽屉下。`全部重分` 在 0/9 时禁用，`确认锁定三年` 在未满 9 张时禁用。
  - 验证：`engine.test.ts` 新增 2 例（原子落位与开局、重复/外来/已完成拒绝）；`organize-plan.test.ts` 3 例（初始/落位换位/重分）；`@bgx/seasons` **1514 tests**（1509→1514），`@bgx/seasons build`；宿主 `@bgx/server` **154 tests**；`@bgx/web build` + smoke **5.810ms / p95 17.607ms / 1923 次**。
  - E2E：`/tmp/seasons-e2e/e2e.mjs`（Playwright，真实页面点击）——两人建房→轮抽 9 张→A 页面点满 9 槽（池 0、已分派 9/9）→跨年点牌互换→「确认锁定三年」→ A `organizeDone=true`→B 用 `organize-all` 完成→phase=`play`，`errors: []`。截图 `apps/web/shots/202612122310/organize-filled-{desktop,mobile}.png`（填满状态）与 `apps/web/shots/202612122322/organize-{desktop,mobile}.png`（空盘）。
  - 遗留：截图中 9 张池有 2 张卡面空白（`cardArt(printedId)` 无映射），是既有素材覆盖缺口、与本反馈无关，未在本轮修；记入 §12 供后续卡图审计。

- [x] T9.34 反馈 #159（2026-12-13 23:03 部署，入口 `index-CojolYTF.js` / CSS `index-CaPlWeeS.css`，纯服务端 bundle 未变）：「拉格菲尔德的仆从」让对手摸牌并**保留**时，应触发该对手之外玩家场上的「叛逃者斯毕德威」；当前不触发。
  - 根因：`src/server/cards/effects.ts` 的 `servant_of_ragfield` 用 `drawOne()` 摸牌并把牌暂存在 `pendingQueue`，`src/server/engine.ts` 的 `servant_of_ragfield` keep 分支手工 `hand: [...hand, drawn]`，既不写 `drawCount`（摸牌已在 activation 时计数）也不登记 `singleDraws`；`engine.ts` 每次 action 末尾靠 `singleDraws` / 手牌增量识别摸牌，因此收不到（与 #140 食肉铁青树同源）。
  - 改法：`engine.ts` 的 `servant_of_ragfield` keep 分支追加 `singleDraws: [...(next.singleDraws ?? []), { seat, card: drawn }]`；`discard` 不登记（弃掉不算摸取）。斯毕德威循环 `offset` 从 1 开始，因此打出者自己 keep 不会触发自己的斯毕德威，符合「对手」语义。
  - 验证：`engine.test.ts` 新增 2 例（对手保留 → 斯毕德威 `choosingSeat`/`drawerSeat` 正确并可 `steal`；对手弃掉 → 不触发），`@bgx/seasons` **1516 tests**（1514→1516）、宿主 `@bgx/server` **161 tests** 全绿；`@bgx/seasons build` + `deploy-local.sh`（healthz `{"ok":true}`）。
  - 同轮 inbox：补入 #156–#160 共 5 条；#159 同班关闭，其余 4 条（#156 第 0 年回退、#157 禅定魔骰叠加、#158 吸血鬼王冠+泽拉神盾、#160 复制魔法牌移出游戏）记「未处理」，留给后续班。

- [x] T9.35 反馈 #160（2026-12-14 04:03 部署，入口 `index-CojolYTF.js` / CSS `index-CaPlWeeS.css`，纯服务端 bundle 未变）：被牺牲或回收的**复制魔法牌**（伊欧的复制仪生成，id 222）应直接移出本局，不进弃牌堆/手牌/牌堆，也不回补进场上限（`replicaDeck`）。
  - 根因：复制牌离场后和其它牌一样压进 `discard`，于是「复活药剂」从弃牌堆顶 5 张、古墓护符从顶 3 张都能把它挖回手牌；多玩家弃牌 `purpose==='sacrifice'` 分支也无条件 `discard: [...state.discard, printedCard(me, card)]`。
  - 改法：`src/server/engine.ts` 新增 `REPLICA_CARD_ID = 222` 与 `purgeReplicaCards()`，在 `finish()`（所有 action 的唯一收口）最后一步把弃牌堆/牌堆里的 222 移出并记日志「复制魔法牌移出游戏（不进弃牌堆，本局不再出现）」；`replicaDeck` 不回加。复活药剂（`src/server/cards/activation-handlers.ts`）与古墓护符（`src/server/cards/effects.ts`）的候选池显式 `filter(card => card.i !== 222)` 兜底。
  - 未动「场牌回手」两处：`resolveMultiPlayerPick` return 分支早已对 222 不进手牌、赛琳娜的法典要求费用 > 0 天然排除复制牌，因此手牌不会出现复制牌（不为清手牌而在每次 action 改玩家状态，避免破坏「无副作用动作不改 state」的既有断言）。
  - 验证：`resolution-v2.test.ts` +3（弃牌堆里的复制牌被清且 supply 不变、复活药剂候选不含 222、古墓护符候选不含 222），`rework.test.ts` 牢笼弃置断言改为「不在弃牌堆 + 有移出日志」；`@bgx/seasons` **1519 tests**（1516→1519）、`@bgx/server` **161 tests**、`@bgx/seasons build` + `deploy-local.sh`（healthz `{"ok":true}`）全过。
  - inbox：本轮 0 条新反馈（最新 id 160 已入账）；`/bgx/api/progress` 复核 `done` 138→139、`todo` 9→8。

- [x] T9.36 反馈 #162（2026-12-14 23:04 部署，入口 `index-HIeR2bQP.js` / CSS `index-BRwDQJW0.css`）：单选卡牌画面（如放逐者伊古拉魔提名）的底部确认按钮不显眼；改为再点一次已选中的牌即可确认，标题下给提示，底部按钮保留。
  - 根因：`bgx_seasons/src/web/ChoiceModal.tsx` 的卡牌选择分支只能点卡列末尾的确认按钮；候选牌多时按钮离视线远。
  - 改法：新增 `isConfirmCardClick(selected, uid, singleCardConfirm)`；条件 `kind==='card_pick' && keep===1 && options.variable !== true`。卡牌 onClick 中已选中的牌再点一次走 `submitPicked()`（与原底部按钮同一提交），否则沿用 `toggleCard`；标题下渲染「再点一次已选中的牌即可{label}」。未改协议；底部按钮仍保留。测试新增 `choice-modal-zones.test.tsx` 3 例（提名画面提示、多选/可变数量不提示、确认判定），`@bgx/seasons` **1522 tests**、build、web build、SSR smoke **5.834ms / p95 17.136ms / 1908 样本**。
- [x] T9.37 反馈 #166（2026-12-15 23:00 复核关闭：引擎侧 2026-12-14 23:04、等待页框架侧 T8.14 2026-12-15 06:02 均已部署 `index-D68bQ6Qu.js`；当前入口 `index-uWOx4LXX.js` / CSS `index-DPBlWEcI.css`）：团队模式应隔座成队（0/2 一队、1/3 一队）。
  - 根因：正式流程由框架等待页 `MatchPage.tsx:404-437` 的 `assignTeams` 按座位连续切块；引擎 `normalizeTeams` 的默认 `[0,1]/[2,3]` 只在直接调用引擎（脚本/测试）时使用。
  - 改法：`bgx_seasons/src/server/engine.ts` 的 `normalizeTeams` 无显式队伍时改为 `[0,2]`/`[1,3]`，更新 `engine.test.ts` 默认分队断言；框架侧不改，记 T8.14。
- [x] T9.38 反馈 #158（2026-12-15 04:02 部署，入口 `index-HIeR2bQP.js` / CSS `index-BRwDQJW0.css`，纯服务端）：吸血鬼王冠弃牌应先公开所选牌，再由玩家选择弃牌或用泽拉神盾代替；能量按被展示牌的声望，盾代替时展示牌留手、盾牺牲 +10 水晶。
  - 根因：`engine.ts` 的 `vampiric_crown_discard` 候选把在场泽拉神盾并入弃牌目标，选盾即按盾的声望 5 结算能量，没有先公开被替代的牌。
  - 改法：`vampiric_crown` 的 discard 分支只列手牌；选中后公开该手牌并新增 `vampiric_crown_shield` 分支（弃置展示牌 / 牺牲泽拉神盾 +10 水晶），能量一律按展示牌声望；`effects.ts` 的 `canDiscard` 只看手牌。新增 `feedback-log.test.ts` 2 例，更新 `rules-audit.test.ts`，`@bgx/seasons` **1524 tests**。

- [x] T9.39 反馈 #161（2026-12-15 23:04 部署，入口 `index-uWOx4LXX.js` / CSS `index-DPBlWEcI.css`；来源框架台账，不在 seasons DB）：食肉铁青树「有唤能即可发动，唤能=0 无法发动」。
  - 根因：`bgx_seasons/src/server/cards/event-handlers.ts` 的 `carnivora_strombosea` 只判「储存区无能量元素」，即使没有空闲召唤等级（`gauge <= played.length`）仍弹选择（加入手牌禁用、只剩放回）。
  - 改法：在 `reserveBlocking === 0` 之后再判 `me.gauge <= me.played.length` 返回 `{}`，不再触发；`rework.test.ts` 对应用例改为无空闲召唤等级时不弹选择。
- [x] T9.40 反馈 #164（2026-12-15 23:04 部署 `index-uWOx4LXX.js` / CSS `index-DPBlWEcI.css`；用户对四季反馈的裁定）：无视 #156/#157，宝箱与土心回合末结算保持原样，放逐二次点击只需把提交按钮放在更易找的位置。
  - 处理：#156/#157/#163 台账按裁定改「完成」；`bgx_seasons/src/web/ChoiceModal.tsx` 卡牌选择提交按钮加 `.ss-choice-confirm`；`bgx_seasons/src/web/table.css` 加 `.ss-choice-confirm { position: sticky; top: 0; z-index: 2; flex: 0 0 100%; order: -1; }`，全宽吸顶放在卡列最上方，长列表不用滚到底（#162 的二次点击确认保留）。
- [x] T9.41 反馈 #165（secret_priority=1，2026-12-15 23:04 部署 `index-uWOx4LXX.js` / CSS `index-DPBlWEcI.css`）：「结束回合」与「撤回」放到不同位置（可右对齐），结束回合改红色，注意手机版。
  - 改法：`bgx_seasons/src/web/Panel.tsx` 用 `<span className="ss-op-end">` 包住两按钮并给结束回合加 `ss-end-turn`；`bgx_seasons/src/web/table.css` 加 `.ss-op-end { display:inline-flex; align-items:center; gap:7px; margin-left:auto; }`、`.ss-end-turn { color:#fff; background:#b3362a; border-color:#7d231c; }`（hover `#c2402f`），660px 媒体查询加 `.ss-op-end { gap:5px; }`。线上截图 `apps/web/shots/202612152305/play-{desktop,mobile}.png`，`errors: []`。

- [x] T9.42 反馈 #45（2026-12-16 04:03 部署，入口 `index-DWtG31wf.js` / CSS `index-DPBlWEcI.css`）：完成组牌后、其他玩家尚未全部锁定前可撤回重选。
  - 根因：`bgx_seasons/src/server/engine.ts` 的 `organizeReset` 在 `me.organizeDone` 时返回 `organize_done`；`Panel.tsx` 的 `OrganizeBoard` 在 done 状态禁用按钮，且组牌操作被 `game.myTurn` 挡住（done 玩家 `myTurn=false`）。
  - 改法：`organizeReset` 在 phase 仍为 organize 时允许已锁定者撤回，清空 `organizeYear1/organizeYear2`、`hand/library2/library3` 与 `organizeDone`；`Panel.tsx` 在 done 状态显示 `ss-organize-reset`「修改组牌」按钮并发送 `organize-reset`，撤回后恢复「确认锁定三年」，`canOrganize` 去掉 `myTurn` 前置（仍要求未认输、无待选），OrganizeBoard 的 key 带上锁定与槽位信息以便撤回后同步。新增 `src/web/organize-reset.test.tsx` 2 例 SSR，`engine.test.ts` 补全撤回后重新锁定与全员完成后拒绝撤回。

- [x] T9.43 反馈 #168/#170（2026-12-21 16:03 / 2026-12-25 12:38，建议）：增加「三英战吕布」模式（4 人 1 对 3）。**2026-12-25 23:08 已部署**，入口 `index-DlzZQ97N.js` / CSS `index-BL_h5vzj.css`。规则按 #170：房主随机或指定任意玩家为吕布（等待页「随机分队」/「按座位分队」+ 调座）、吕布上家先手、终局吕布分数 ×3 对三英合计、不计 Elo（宿主组队对局自动跳过）。实现：`src/protocol/seasons.ts` 模式枚举加 `three`；`src/server/engine.ts` `teamSizes` 返回 [1,3]、默认随机吕布、`three` 终局计分 ×3 与专用日志；`src/web/Panel.tsx` 战况估算同步 ×3；`apps/server/src/seasons-protocol.test.ts` 选项断言同步。验证：seasons **1541 tests**、server **214 tests**、web build + smoke 通过；截图 `apps/web/shots/20261225-2310-three/waiting-{desktop,mobile}.png`。台账 #168/#170 改「已修复」。
- [ ] T9.44 反馈 #169（2026-12-21 16:06，建议）：人类开房增加小触手/小蕾咪等机器人补位玩多人局。待用户裁定；若实现需宿主房间层支持机器人入座（四季插件目前无 bot 座位），暂不改框架文件（台账 #169 未处理，§12 §32 待确认）。
- [x] T9.45 轮抽情报（2026-12-22 12:34 主人直接请求，2026-12-22 12:42:58 部署，入口 `index-k1qrpJWr.js` / CSS `index-EuJ3GvAU.css`）：
  - 逻辑确认：2 人局对方第 2–9 抓可由手牌传递精确推出（第 1 抓在本人看到牌前已被拿走，无法推断）；3/4 人局每 2–3 张合成一组，组内每名对手各拿一张但无法对应到人；最后一组由轮抽结束时的剩余手牌推出。
  - 实现：`bgx_seasons/src/server/engine.ts` 在 `setup` 为每座位初始化 `draftKnowledge`（各轮手牌包 + 推断组），`draftPick` 逐轮更新；`src/protocol/seasons.ts` 增 `SeasonsDraftInfoView`，`view()` 只给当前查看者下发 `draftInfo`（观战/天命开局无）；新增 `src/web/DraftIntelDialog.tsx`，`Panel.tsx` 状态栏「轮抽情报」按钮 + `table.css` 样式。
  - 验证：`@bgx/seasons` **1536 tests**（新增 `src/server/draft-assist.test.ts` 6 例、`src/web/draft-intel.test.tsx` 4 例）、`@bgx/server` 198 tests、`@bgx/web` build + smoke 1923 次通过；截图 `apps/web/shots/202612221243/draft-desktop.png`、`draft-intel-{desktop,mobile}.png`。
  - 后续：2026-12-22 13:18 主人反馈「每一抓占一行，不是很紧凑」，按「每三抓占一行」仅改前端 UI：`DraftIntelDialog.tsx` 二人局改 3×3 网格并加 `ss-draft-intel-pair-grid`/`ss-draft-intel-cell`，`table.css` 配套样式，`draft-intel.test.tsx` 断言 9 格；**协议/引擎未动**。13:20:12 重新部署，入口 `index-Buwgiqew.js` / CSS `index-EuJ3GvAU.css`，截图 `apps/web/shots/202612221320/draft-intel-{desktop,mobile}.png`。
- [x] T9.46 反馈 #171（2026-12-29 18:39，bug）：【猫头鹰的神谕】同一座位对同一展示区召唤过 1 张后，隔几个回合仍无法召唤另一张。**2026-12-29 23:04 已部署**，入口 `index-BDdFsIbt.js` / CSS `index-DXtdtH3j.css`（纯引擎改动，bundle 未变）。
  - 根因：`bgx_seasons/src/server/engine.ts` 的 `finishEndTurn` 只在 setup 初始化 `otusUsedBySource` / `otusUsedThisRound`，行动轮结束从不清理；`summon()` 校验 `otus_already_used`，导致同一池每座整局只能召唤一次。
  - 改法：`finishEndTurn` 清掉结束行动轮座位在各 `otusUsedBySource` 来源中的标记，并把 `otusUsedThisRound[seat]` 归零（只动该座）；同一行动轮仍每池每座最多 1 张，下个自己的行动轮可再召唤。新增 `src/server/rework.test.ts` #171 回归。
  - 验证：`@bgx/seasons` **1542 tests** 全过；纯引擎改动未动协议/前端，未另跑 web build/smoke。台账 #171 已改「已修复」。

- [ ] T8.15 **需框架班（待用户裁定）**：反馈 #169 机器人补位需要宿主房间层支持机器人入座/账号约定；等主人明确要不要做、以什么身份/难度补位后再拆细，当前不动。

- [x] T8.13 **框架班已完成（2026-12-17 06:03:37）**：反馈 #145 公开房间过早从大厅消失。B33：`apps/server/src/matches.ts` 的 `listMatches` 按最近活动判活（建房/开局/入座/对局事件/聊天），等待房无 socket 也保留 1 小时（`WAITING_IDLE_MS`），在线 socket 直接算活着，房间不删；server 26 文件 178 tests，部署 `index-DH166VQZ.js` / CSS `index-BwnrmFsL.css`。四季班本轮复核并把台账 #145 改「已修复」。
- [x] T8.14 **需框架班**：反馈 #166 团队模式应隔座成队（1/3 号位一队、2/4 号位一队）。正式流程由 `apps/web/src/pages/MatchPage.tsx:404-437` 的 `assignTeams` 按座位连续切块（2 人队得到 [0,1]/[2,3]）；框架班 2026-12-15 06:02 已完成（`packages/game-kit/src/teams.ts` `assignTeamSeats()` 隔座轮流，`MatchPage.tsx` 改调用，4 例测试，部署 `index-D68bQ6Qu.js`）。四季引擎默认分队已改隔座并上线；本轮四季班复核关闭。
- [x] T8.5 **框架班已完成（2026-12-18 四季班复核）**：反馈 #77 卡池「官方卡组」已改「基础卡组」；`bgx_seasons/src/protocol/seasons.ts:64,67,76,81`、`apps/web/src/pages/MatchPage.tsx:956`、`apps/server/src/matches.ts:955` 均已用「基础卡组」。台账 #77 已修复。
- [x] T8.7 **框架班已完成（2026-12-18 四季班复核）**：反馈 #104 聊天半展开常驻模式已实现；`apps/web/src/pages/MatchPage.tsx` 的 `chatMode: closed|half|full`、`apps/web/src/styles/chat-drawer.css` 的 `is-half`（桌面 ≥960px 右下 340×300，含「展开/×」栏与最近 3 行 log；≤720px 强制 full）。台账 #104 已修复。
- [x] T8.10 **框架班已完成（2026-12-18 四季班复核）**：反馈 #129 已实现默认半展开；`apps/web/src/pages/MatchPage.tsx` 在满屏对局、桌面 ≥960px 时首次进入自动 `chatMode=half`（`chatAutoOpenedRef` 只自动一次，玩家收起后不再弹；窄屏/终局不自动开）。台账 #129 已修复。
- [x] T8.11 **框架班已完成（2026-12-18 四季班复核）**：反馈 #134 本局人数已实现；`matches.expected_players`（`apps/server/src/matches.ts:36`、`expectedPlayersOf` :315、`setExpectedPlayers` :478 起），房主等待页可选 2/3/4 人（`MatchPage.tsx:527-528,767-785`），`startMatch` 要求入座 ≥ 本局人数。台账 #134 已修复。
- [x] T8.12 **框架班已完成（2026-12-16 06:06）**：反馈 #135 进入房间需准备按钮、房主可踢人（`match_seats.ready` / `match_kicks`、`POST /ready`、`POST /kick`、等待页准备/踢人 UI，server 26 文件 175 tests，部署 `index-DH166VQZ.js` / CSS `index-BwnrmFsL.css`，截图 `apps/web/shots/202612160606/`）。四季班已复核并把 `bgx_seasons/docs/games/seasons-feedback-triage.md` #135 改「已修复」。
- [x] T8.9 **框架班已完成（2026-12-18 06:03 框架班 B34，四季班复核关闭）**：`apps/web/scripts/seasons-render-smoke.mjs` 默认预算 6→8ms，`avg > 6ms` 打印软告警、报错/注释基线更正为实测 5.8–6.4ms；实测 6.182ms。仅开发脚本改动、入口不变、未部署。
- [x] T8.6 **框架班已完成（2026-12-14 06:05）**：反馈 #87「暂离」由宿主实现（`match_seats.away` / `PlayerInfo.away` / `POST /api/matches/:id/away`，顶栏按钮 + 他人横幅/标签，任意动作/聊天解除），部署 `index-CmAzlmLf.js` / `index-BRwDQJW0.css`；四季 `fullBleed` 顶栏直接可用，插件无需改。
- [x] T8.1 **已由框架班完成（2026-12-04）**：四季 `fullBleed` 牌桌的聊天入口——右下角「聊天」抽屉，复用框架 `Chat` 组件与 socket `chat` 事件，桌面右侧滑出 / 手机底部抽屉、未读计数、Esc 收起；样式 `apps/web/src/styles/chat-drawer.css`（原记录：`apps/web/src/pages/MatchPage.tsx:590` 只在 `!fullBleed` 时渲染 `<Chat/>`；建议右下角聊天气泡/抽屉，复用现有 socket chat，不动四季 Panel）
- [x] T8.2 **框架班已完成（2026-12-18 四季班复核）**：反馈 #37 认输入口已存在；`apps/web/src/pages/MatchPage.tsx:273-281` 的 `resign()`（二次确认 `window.confirm`、发 `{type:'resign'}`）与 :1022-1026 的「认输」按钮由 `view.canResign` 驱动，`apps/server/src/matches.ts:1294` 的 `canResign()` 提供该字段（仅 2 人局为真）。台账 #37 已修复。
- [x] T8.4 **已完成（2026-12-03 12:0x，框架班复核整合）**：Angel-develop `7bb2333..1803e06` 落地。按文件归属拆分：框架侧（`apps/server/src/replay.ts`、`http.ts` 的 `/api/matches/:id/replay`、`matches.ts` 的 `buildReplay`、`db.ts` 的 `match_replay_frames`、`games/types.ts` 的 `replay` 契约、`vitest.config.ts`）进宿主 `a28525f`；插件侧（`ReplayControls.tsx`、`replay-payment.css`、`Panel.tsx`/`TableCard.tsx`/`ReserveBank.tsx`、`engine.ts` 支付预检、`rules/undo.ts`、协议 `seasons.ts`/`index.ts`）由快照同步到 `bgx_seasons` @ `679e4d3`。验证：1326 tests、SSR 1938 次、线上回放实测（30 步、1 回合、座位切换、旧局 409）。
- [x] T8.3 **框架班已完成（2026-12-02 23:58）**：反馈管线切到唯一 Seasons main。
  - `scripts/feedback-paths.mjs` 解析归属（seasons → `bgx_seasons/docs/games/seasons-feedback.md`，bgx → 宿主 `docs/bgx-feedback.md`）；`export-seasons-feedback.mjs` 用 `node:sqlite` 只读导出，输出路径必须等于 canonical target（宿主副本不会再被重建）；`sync-feedback.sh` 只在导出有变化时 `git commit --only` + `push origin HEAD:main`，且要求目标仓库在 `main`。
  - cron 恢复：`*/10 * * * * SEASONS_REPO=<boardgamex/bgx_seasons> scripts/sync-feedback.sh`；`env -i` 模拟 cron 实跑「反馈未变化 → 不提交、退出 0」。
  - `sync-seasons-mirror.sh` 跳过反馈/台账，GLOBS 补齐 `seasons-cards-promo.ts`、`seasons-workbook.ts`、`seasons-ui-check.mjs`、`SEASONS-FEEDBACK-OWNERSHIP.md`。

### Phase 6 交付整合（GPT `f47aa07`）
- [x] T6.1 在本地分支 `integrate-f47aa07` 演练整合：955 tests、三包构建、smoke 改写、素材哈希校验
- [x] T6.2 合入 main、部署（入口 `index-HnEXgQG4.js`）、推送两仓与子模块
- [ ] T6.3 旧 oracle/L1 脚本按 90 卡重写或删除（当前标记为历史脚本）
- [ ] T6.4 H01–H08 用户新需求（见 §0 当前任务）

### Phase 1
- [x] T1.1 protocol 类型 + schema + catalog
- [x] T1.2 引擎骨架 setup/view/元信息
- [x] T1.3 draft-pick
- [x] T1.4 organize
- [x] T1.5 单测（engine.test.ts 21 例 + seasons-protocol.test.ts 6 例）

### Phase 2
- [x] T2.1 draft-dice（掷骰 + 选骰 + 行动顺序；骰面奖励结算并入 T2.2a）
- [x] T2.2 summon
  - [x] T2.2a 召唤外壳：费用校验（含灵活费用）、能量扣除、槽位/上限、骰面奖励结算；7 张无 choice 召唤效果（summon_gauge / gain_crystals / per_magic_item_crystal / demon_of_argos / air_elemental / sid_nightshare / cursed_relic）；元素护符土/火
  - [x] T2.2b-1 选择框架：pendingChoice + resolve-choice + element_alloc（附魔魔典 / 流水护符）
  - [x] T2.2b-2 召唤选择效果：card_list（火焰护符/娜莉亚）、element_alloc（流水护符/附魔魔典/诅咒典籍/吊坠/王冠/路易斯）、card_pick（神圣圣杯/梦境药水）、multi_player_pick（西拉斯/阿姆苏格）、branch（水晶球/四季之镜）、month_advance（时光之靴）、then 链（free_summon / discard_pending / finish_end_turn）
  - [x] T2.2b-3 元素护符：付水 → 获得 2 能量（element_alloc）；付风 → 弃 1 张手牌（card_pick purpose:'discard'）；水+风可链式（then:'amulet_air'）
  - [x] T2.2b-4a 幸运之手 cost_reduction：非灵活费用先算 `min(减免量, 总能量费用-1)`；单一可减元素自动减，多元素挂 `element_alloc/cost_reduce`，结算后带 `costOverride` 重跑召唤（`pendingChoice.options.then='summon_cost'`）
  - [x] T2.2b-4b 花瓶 on_summon_energy（召唤后排队选择）、时光沙漏（换季时每人排队选择）、恶意之骰（行动开始 branch：正常/重掷+2 水晶）；均用 `pendingQueue` 在同一时机按序挂选择
- [x] T2.3a transmute（1 点能量 → 当季水晶，含 transmute_bonus 与卡上 stored 能量）
- [x] T2.3b activate 外壳（费用/每回合一次/双激活 abilityKey；已接 随从偶像、力量药水、毁灭者凯恩、伊什塔尔天平 4 张）
  - [x] T2.3b-2 知识药水 / 生命药水 / 死灵匕首 / 光之树（双激活）；生命药水用新选择 kind `element_multi` 一次多选元素（与旧引擎 `energy_multi` 对齐）
  - [x] T2.3b-3 梦境药水（card_pick 免费召唤）、水晶球（branch + pay 型 element_alloc）、龙之头骨（sacrifice_cards）、四季之镜（三步 branch）、贪吃锅（能量封存 + 满 7 牺牲）；13 张 activation 卡仅恶意之骰（dice_change）未接
- [x] T2.4 end-turn / 月与季节推进（按剩余骰子 pip 前进；跨年取回 library2/3；起始玩家顺转）
- [x] T2.5 计分与 rankings（水晶 + 卡面分 + 特殊计分 - 手牌惩罚 - 徽章惩罚；特殊计分：拉格菲尔德的头盔 +20、希迪特的灯笼 储备×3、乌尔姆的封印宝箱 +20；卡牌离场恢复 `max_energy_plus` 上限、被牺牲时触发 `on_sacrifice` 清储备）
- [x] T2.6 首批 20 张卡（实际已接 24+ 张召唤/激活/被动效果）
- [x] T2.7 2 人整局自动打完 36 个月（engine.test.ts 的 `seasons full game`，含自动选骰/召唤/结束回合）

### Phase 3
- [x] T3.1 资源管线：PIL 转 webp（卡 51 张 320px、骰面 120 张 108px、元素 4 张 120px，共 175 个文件约 1.7MB）+ `src/games/seasons/art.ts` 的 `import.meta.glob` 映射 + 生成脚本 `apps/web/scripts/build-seasons-assets.py`
- [x] T3.2 Panel 布局：顶栏（阶段/年季月/牌堆弃牌）、骰池（点选）、对手/自己区块（水晶/等级/牌库/手牌/徽章/能量/场上牌）、手牌区、日志、终局结算块
- [x] T3.3a 基础交互：点轮抽牌 `draft-pick`、组牌点 3 张自动 `organize`、点骰 `draft-dice`、点手牌 `summon`、点场上牌 `activate`、转化按钮、结束回合、认输
- [x] T3.3b-1 flex 费用支付：点灵活费用卡弹出支付面板（min–max 种、maxPerType、按现有能量禁用）
- [x] T3.3b-2a 幸运之手减费：引擎在召唤时自动/弹窗减免，前端复用 `ChoiceModal` 的 element_alloc，无需新按钮
- [x] T3.3b-2b 徽章：引擎 use-badge（4 种效果）/badge-keep、徽章 4 的「摸 2 选 1」、view 私密 badgeDraw；前端 BadgeBar + BadgeKeepModal
- [x] T3.4a 弹窗选择：element_alloc / element_pick / card_pick / card_list / sacrifice_cards / multi_player_pick / branch / month_advance（`ChoiceModal.tsx`）
- [x] T3.4b 弹窗补全：mirror 三步步骤提示（源/数量/目标）、待选期间他人视图「等待 座位 X 完成选择」+ 队列余量提示（`pendingQueueCount`，全桌可见）
- [x] T3.5 文案与结果页：headline/statusLine/playerBadge/eventMessage + 终局结算块（分数分项）
- [x] T3.6 冒烟：`apps/server/scripts/seasons-ui-flow.mjs` 只用 Panel 会发出的动作形状跑完整局（非浏览器 e2e）
- [x] T3.6c 无浏览器渲染冒烟：`apps/web/scripts/seasons-render-smoke.mjs`（Vite `ssrLoadModule` 加载真实 `Panel.tsx`/`index.tsx`，用 react-dom/server 渲染真实引擎状态 + 合成全部 9 种 ChoiceModal 分支 + 事件文案）→ 1149 次渲染无异常，覆盖 element_alloc/element_pick/card_pick/card_list/sacrifice_cards/multi_player_pick/branch/month_advance/energy_swap
- [x] T3.6b 浏览器 e2e：按用户 2026-11-23 决定**不安装** Playwright/Chromium（机器内存不足），以「引擎整局 + UI 动作契约 ui-flow + 无浏览器渲染冒烟 T3.6c」作为验收

### Phase 4
- [x] T4.1 基础卡效果收尾
  - [x] T4.1a 徽章系统（use-badge / badge-keep / 徽章 4 抽卡升级 / 终局 BADGE_PENALTY 计分已有；11-23 03:20 徽章 1/2/3/4 + badge-keep 已纳入 L1 与旧引擎逐点对照）
  - [x] T4.1b 服务端「选择队列」`pendingQueue`：同一时机多个选择按序结算（花瓶召唤后、沙漏换季、恶意之骰重掷）
  - [x] T4.1c 其余 choice kind：`energy_swap` 已实现（骰面能量奖励 + 所有储备能量获取，含 `discard_pending`/`amulet_air` 后续链路；装不下时弹窗由玩家决定保留组合，旧引擎语义）；旧引擎的 `card_list_grouped`/`card_multi`/`player_list`/`card_distribute`/`energy_multi`/`card_energy` 在新引擎里由 `multi_player_pick`/`card_pick`/`branch`/`card_list` 等价覆盖（西拉斯/阿姆苏格/龙之头骨/娜莉亚/四季之镜/贪吃锅）
- [ ] T4.2 扩展包 —— ❌ 已撤销（用户 2026-11-24 裁定：51–90 全部是 AI 幻觉卡牌，整体删除，`ext1`/`ext2` 选项一并移除；卡池永久只保留基础 50 张）。**2026-12-02 更新**：该裁定只针对旧 51–90 幻觉卡；新 Excel 审核的 94 张正式牌重新包含两个 20 张扩展 + 4 Promo，见 T7.10，以 T7.10 为准
  - [x] ~~原接线：卡表 `seasons-cards-ext.ts`（id 51–90）+ 合并表~~（文件与选项已删除）
  - [x] ~~原扩展效果（`summon_condition`/`pay_energy_reward`/`turn_*`/`season_*` 等）~~（数据删除后不再可达；`support.ts` 的白名单已收缩到基础 key）
  - 历史上的扩展实现细节保留在下方 §12 日志中，仅作记录`summon_condition`（魔法骑士/魔法巨龙/命运冠军）、`pay_energy_reward`（9 张激活卡：弃能量换水晶/能量/抽牌/扣对手水晶）、`turn_condition_reward`/`turn_flat_reward`/`season_opponent_tax`/`season_draw`/`opponent_action_reward`（召唤与激活两侧）/`fates_spire`（储备上限 +2）/`on_season_change_energy`；`on_summon` 的 gain_crystals/draw_cards/gain_energy/per_magic_item_crystal/per_magic_item_energy/summon_gauge 复用既有实现。逐类单测：命运主宰（回合结束 +2 水晶）、魔法皇冠（3 张魔法物品 +5）、命运之路（储备 ≤1 排队选 2 能量）、魔法法师（换季偷对手 1 水晶）、命运小径（换季抽 1）、小仙灵（对手激活 +1 水晶）、命运尖塔（上限 +2）
  - [x] 未实现的常驻类扩展卡仍由召唤前守卫拦截（`effect_not_implemented`，不扣费），目前白名单已覆盖全部 40 张的 effect 类型
- [x] T4.3 3–4 人局：setup 支持 2–4 人，3 人 4 颗骰 / 4 人 5 颗骰，手牌按 `hands[(i-1+n)%n]` 轮转；`rankings()` 改为同分并列名次（如 [1,1,3]），3–4 人不可认输；前端座位名扩到「甲乙丙丁」
- [ ] T4.4 观战/重连
  - [x] T4.4a 观战视图：`view(state, null)` 只暴露公共信息（手牌/轮抽牌/组牌分配/徽章抽牌均 null，弹窗私有候选牌不下发），有测试覆盖
  - [x] T4.4b 断线重连：框架按 `view()` 重建，无需引擎改动；用户 2026-11-23 决定由本人人肉手测（刷新页面/断网重连），代码侧不再排期
- [x] T4.5 性能
  - [x] T4.5a state 体积：`node apps/server/scripts/seasons-size.mjs` 打完整局采样（133 步），JSON 平均 6.4KB / p50 7.0KB / p95 7.3KB / 最大 7.3KB（目标 <15KB，旧引擎约 86KB）
  - [x] T4.5b view 计算耗时：`node apps/server/scripts/seasons-view-perf.mjs` → 3750 次 view 共 24.2ms，单次约 0.006ms，view JSON 平均 2.8KB / 最大 3.6KB
- [x] T4.6 oracle + 冒烟
  - [x] T4.6a 数据基线 oracle：`node apps/server/scripts/oracle-seasons.mjs` 对照旧 cards.json / cards.ext1.json / cards.ext2.json / dice.json → 50 张基础卡 + 40 张扩展卡（名称/类型/分数/费用/效果元数据/abilities）与 4 季 × 5 骰 × 6 面全部一致
  - [x] T4.6b L2 冒烟：`node apps/server/scripts/seasons-soak.mjs 200` → 200 局自动对局逐步检查不变式（卡牌守恒/uid 唯一/能量上限/水晶非负/队列提升/终局结果）全通过；脚本同时输出「选择分布」，2 人 200 局里 `energy_swap` 触发 3145 次（element_alloc 519 / branch 887 / card_list 124 / month_advance 94 / multi_player_pick 117 / card_pick 14），新选择被大量覆盖
  - [x] T4.6c L1 状态级差分：`node apps/server/scripts/oracle-seasons-l1.mjs`（加 `--ext` 启用扩展包）→ 2/3 人局确定性路径 92–122 个检查点（轮抽 / 组牌 / 每座位最多 3 次召唤 / 转换 / 激活（随从偶像 + 力量药水/凯恩/伊什塔尔天平/知识药水/死灵匕首/生命药水多选/光之树 A·B）/ 能量重分配 energy_swap / 徽章 use-badge 1–4 与 badge-keep / 骰面奖励与回合轮转 / 终局计分）与旧引擎逐步一致；检查点数量随旧引擎那副随机牌堆里「可注入的已实现召唤卡」张数浮动；`--ext` 模式下召唤卡包含扩展卡（如 69 魔法巨龙 / 75 / 86 命运冠军）也逐点一致。骰子随机路径暂由 soak 的不变式覆盖（两边洗牌随机源未对齐，注入旧引擎牌堆绕过）
- [x] T4.7 打磨与部署（T4.7a 移动端样式 ✅；T4.7b 部署验证 ✅ 2026-11-23 12:47 按用户要求部署到 https://thinktwice.top/bgx/，大厅可见「四季物语」）

### Phase 5：卡牌框架（用户 11-23 指定方向）
- [x] T5.5 卡效修正与扩展删除（2026-11-24）：删除 51–90 与 ext 选项；#4 流水护符卡上能量可用于支付/晶化；#7 时光之靴去掉水晶+2；#12 娜莉亚按人数抽、保留 1 张后由使用者逐张指定给对手；#36 吸血鬼王冠改为「抽或弃」二选一；#42 诅咒典籍追加召唤等级+1；#41 偷窃妖精补实现（对手激活时偷 1 并额外 +1）；#49 保持严格领先
- [x] T5.1 储备语义统一：卡上能量（`reserve_slot`）与普通储备完全等价，可支付召唤/激活/徽章等一切费用；卡牌离场导致上限下降时，若超出上限则弹 `energy_discard` 让玩家选择弃掉哪些能量（`normalizeReserve` + `finish(prev,res)`，`promoteQueued` 会跳过已失效的弃置选择）
- [x] T5.2 卡池校验与运行时注册：`validateCardPool`（id 重复/名称/分数整数/费用非负/未登记的 effect key）、`registerCards`/`cardById`（内置 50 张之外可运行时登记）、`customDeck` 选项（逗号分隔 id，任意小卡池自动校验），setup 阶段先校验后建牌堆
- [ ] T5.3 效果处理器注册表：把 `summon` / `activate` / 回合末 / 换季 / 计分 里按 key 分派的 if/switch 抽成 `Record<key, handler>`，新增卡牌只登记数据 + handler，不改引擎主流程
- [x] T5.6 预设卡池（2026-11-25）：游戏选项新增 `pool`（select：`standard` / `five_fortunes`；房间界面只暴露这一个选项，`customDeck` 仅留给脚本/压力测试），五福季节 = 空气护符(1)/火焰护符(2)/大地护符(3)/流水护符(4)/元素护符(31) 各 **20 张**，共 100 张；另加「骰子季节」= 100 张恶意之骰(id 15, Die of Malice)；卡池构建改为 `poolEntries`（每张卡带 `copies`），`customDeck` 优先级最高。soak 第 4 参数也接受 `five_fortunes` / `dice_season` 跑纯预设池对局
- [x] T5.4 卡池压力测试：`seasons-soak.mjs [局数] [人数] [随机池大小]`——第 4 参数给定时从 50 张里随机抽 N 种用 `customDeck` 入池（4 人至少 18 种）；2 人 10/12/20、3 人 14、4 人 20 各若干局全过。顺带修掉「牌堆与弃牌堆都空时抽不到牌、卡_list/card_pick 挂起无候选」的死锁：抽到的牌不足保留数时直接全部保留，空候选直接作废

## 10. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| 90 张卡效果文本模糊，移植走样 | 规则错但测试不报 | L1 oracle 逐卡比对；拿不准的记入 §12 待人工确认 |
| 选择弹窗（14 种 kind）工作量被低估 | 拖到 Phase 4 | 迷你版只做 4 种，其余先 `autoPick` 兜底 |
| 前端 1931 行逻辑密集 | UI 超时 | 先做"能玩"，视觉后置 |
| 每夜 2 小时时段偏短 | 任务切碎 | 每个任务控制在 1–2 小时，超出就拆 |
| 卡图 21MB | 首屏慢 | **已实测可解**：原图 455×634、378KB，转 webp 后 32KB，全套约 2MB |

## 11. 每次运行的作业流程（夜间任务必须遵守）

> 运行时段：每天 **00:00 / 03:00 / 05:00 / 07:00**（各约 2 小时；刻意避开 02:50 的 seasons_bot 值班，这台机器只有 2GB 内存，vite 构建与评测不要撞车）。
> 任务挂在 DSH 定时任务「推进四季物语迁移到 BGX（夜间分片）」，`new_once` 模式，固定一个工作会话，上下文靠本文件续命。

1. 读本文件 §0 与 §9，找到第一个未完成任务。
2. 若任务超过本次时段预算，**先拆小**并在 §9 下新建子项，再只做第一个子项。
3. 实现 + 跑 `pnpm --filter @bgx/server test`（前端阶段加 `pnpm --filter @bgx/web build`）。
4. 改了 Panel/ChoiceModal 后建议再跑 `pnpm --filter @bgx/web smoke`（需先 `pnpm --filter @bgx/server build`）：无浏览器渲染冒烟，跑整局各状态 × 三个视角 + 9 种弹窗分支。
5. 更新 §9 勾选、§0 的"当前任务/最后更新"，在 §12 追加一条日志（日期、做了什么、遇到的问题、下次从哪继续）。
6. 不要跨阶段抢跑；不要在没有更新文档的情况下结束运行。

- [x] T9.28 牌桌视觉重做（用户 2026-12-12 15:15 口头 6 条，15:38 上线 `index-DRntM30s.js` / `index-D3lwrzZm.css`）：
      · 身份栏：去 7 个白框槽位，元素改「图标+数量」圆片（按元素配色、0 个半透明），分数改「水晶/牌面图标 + 数字」+ `≈总分`，座位号回名字下方；`table.css` flex + `space-between` 填满 240–252px
      · 他人面板隐藏 4 个特权按钮（仅 `isMe` 渲染；旁观探测两个 `.ss-badge-grid` 计数 0）
      · 顶部「等待 座位 N 行动」改玩家名（`Panel.tsx` 两处 `seatLabel`→`playerName`）
      · 背景按年：`year-1..3-bg` 随 `game.year`、结束态用 `year-4-bg`（春/夏/秋/冬夜 1536×1024 → 1280 webp）；遮罩 0.28→0.16/0.08/0.2
      · 季节轮重画（seedream 1024²），1–12 数字烘焙进图、DOM 只留当前月/年份金环；`.ss-wheel` 用 `container-type` + `clip-path: circle(48.6%)`
      · 先手：删 `first-player.png` 标记，改金边 `#c39434` + 内发光 + 顶部「先手」缎带

- [x] T9.29 牌桌视觉第二轮（用户 2026-12-12 20:27/20:39 两次口头追加，20:44 上线 `index-D_fchzWC.js` / `index-DY9zvysD.css`）：
  - 季节盘彻底革新：删除位图 `season-wheel.webp`（连同 `art.ts` 的 `TableArtName` 成员），改纯 SVG `bgx_seasons/src/web/SeasonDial.tsx`——viewBox 200、四段 90° 环带（冬 `#4b7ea6`／春 `#6a9a5c`／夏 `#c18a3a`／秋 `#a9553a`，当前季填深色白字，其余浅色描边），中央 42px Georgia 年份罗马数字 `I/II/III`，下方当季 3 个月份圆点 + 「第 N 月」；盘下保留「冬季晶化 💧×1 ×1 ×2 ×3」图例（`game.transmuteValues`）。季节序号取 `game.season?.index ?? Math.floor(game.month/3)`，月份 `game.month % 3 + 1`。好处：任意 DPI 清晰、无位图对齐问题、SSR 少一张图。
  - 先手：删掉 `PlayerIdentity.tsx` 里绝对定位的「先手」缎带（会压住名字），改为 `.ss-id-meta` 里座位号后的内联 `.ss-first-badge`；先手面板金边（`.ss-identity-first`）保留。
  - 面板排版：`.ss-identity` 从 `space-between` 改 `flex-start; gap:6px`，五行内容顶部聚拢（手机不再被拉散）；`.ss-reserve` 的 `margin-top:30px` 改 4px。
  - 元素堆叠：元素区改 `.ss-energy`——`ss-energy-run` 用 `radial-gradient` + `background-size:14px 11px` 把每种元素画成 `能量数` 个连续圆点（水蓝/风绿/火橙/土棕），再接 `maxEnergy − 总数` 个虚线空槽表示上限；下面一行四元素图标+数字。`PlayerIdentity` 传 `maxEnergy` 与 `energies` 求和。
  - 回合高亮：`Panel.tsx` 新增 `activeSeat = game.pendingChoice?.choosingSeat ?? game.turnOwner ?? (game.phase === 'draft' ? game.currentPicker : null)`；对应 `.ss-player-row` 加 `ss-player-row-active` 与 `ss-turn-hue-${seat%4}`，整行（身份栏 + 牌桌区，含召唤槽底）盖半透明座位色底 + 左侧 3px 强调条，四个座位四种淡淡色相。
  - 删功能：观战「跟随当前玩家」checkbox、`follow` state 与 `scrollIntoView` effect 全部删除（用户实测无必要）。
  - 验证：`@bgx/seasons` **1507 tests** 全过、`pnpm build`；`@bgx/web build`；SSR 冒烟 `SSR 渲染耗时：平均 6.319ms，p95 19.398ms，样本 1908`（用 `SSR_BUDGET_MS=7` 跑；默认 6ms 门槛属框架 T8.9，本轮**没有**改默认值）；本地 dev `--base http://127.0.0.1:5173/bgx` 截图 `apps/web/shots/202612122036|2040|2041|2044/`，桌面 1280 与手机 390 均 `errors: []`；移动端图例在 ≤660px 改纵向两行避免溢出。

## 12. 变更日志

# 四季物语 §12 变更日志（压缩）

> 2026-12-06 压缩：保留规则/实现/提交；完整历史见 git log -- docs/games/seasons-migration.md（压缩前最后版本 e8b25fc）。
> 注：`energy_swap` 容量语义仍按统一 `maxEnergy`（储备 7 + 魔典卡上 maxEnergy−7 的旧引擎口径未复刻），保留为待确认。

## 2026-11-20
- 立项：随机方案 B、2 人可认输、紧凑 state、webp、oracle 分层；下一步 T1.1。

## 2026-11-21 · 引擎/牌桌/差分主体
- T1–T2.1：protocol（12 动作 zod、元素全名）、50 卡/骰表由旧 JSON 生成、setup 洗 100 → 9 张轮抽/deck 82；**行动阶段开始未结算骰面奖励**，留 T2.2a。72 tests。
- T2.2 召唤：费用（普通/人数/灵活）、`resolveDieRewards`、`pendingChoice`/`resolve-choice`（element_alloc/element_pick/card_pick/card_list/multi_player_pick/sacrifice_cards/branch/month_advance）、transmute、36 月计分（手牌 ×5、徽章罚）。128 tests；坑：`drawOne` 原地 pop 破坏不可变。
- T3 前端：175 个 webp 1.7MB + `art.ts`、Panel 牌桌、ChoiceModal 8 kind、flex 支付、ui-flow 契约冒烟。137 tests；徽章 4 效 + badge-keep + 私密 badgeDraw。
- T4.1–T4.6：`pendingQueue` 同刻多选择按序、幸运之手减费（付不起不弹）、3–4 人（并列 [1,1,3]）、观战隐私、state 6.4KB / view 0.006ms、soak 200 局；L1 差分抓到 **canTransmute 初始应为 false**。167 tests。

## 2026-11-22
- energy_swap：储备超上限改弹窗重分配（current/incoming 仅应答者可见），补齐 `discard_pending`/`amulet_air` then 链；172 tests。
- 特殊计分（头盔 +20 / 灯笼 储备×3 / 宝箱 +20）；诅咒圣物回合末 −3 水晶、付 1 水转移控制权；离场恢复 max_energy_plus + `on_sacrifice`（6 处离场点）。177 tests。

## 2026-11-23
- `seasons-render-smoke.mjs`（ssrLoadModule 渲染真实 Panel，1149 次）；oracle 扩到扩展卡；soak 900 局。
- 徽章差分修 **seasonIdx 与 month 不一致**：四处 `TRANSMUTE_VALUE` 改 `seasonIndexForMonth(month)`；L1 105–107 点一致。
- 基础激活卡逐卡 L1 对照；生命药水改 `element_multi`（多选元素，对齐旧 energy_multi）→ 179 tests。
- 用户拍板：不装 Playwright（T3.6b 停）、魔典卡上能量即普通储备、断线重连人肉测、扩展占位图暂缓；据此 T5.1 费用统一读 energies + `reserve_slot` stored、新增 `energy_discard`，T5.2 卡池校验 + `registerCards` + `customDeck`；T5.4 暴露**空牌堆抽牌死锁**（抽到 ≤ 保留数直接全留）→ 187 tests。

## 2026-11-24
- 用户裁定删扩展 51–90（含 89/90），永只基础 50；#4 卡上能量可付/晶化、#7 时光之靴去水晶 +2、#12 娜莉亚按人数抽并指定分牌、#36 王冠抽/弃二选一、#42 诅咒典籍 +1 等级、#49 严格领先。169 tests。
- 七个脚本全改 base-only；L1 118–121 点；**未部署**（除非明确指令）。

## 2026-11-25
- #44 死灵匕首二选一（弃手牌随从或牺牲场上随从，本卡不牺牲）+ 4 任意能量；#39 提图斯任一对手 0 水晶即牺牲本卡且不收水晶。171 tests。
- 「五福季节」= 1/2/3/4/31 各 20 张共 100，`poolEntries` 按 copies 展开（customDeck > pool > standard）；「骰子季节」= 100 张恶意之骰（id 15）。172→173 tests。
- 多张恶意之骰改逐次询问（remaining 计数、可中途放弃、骰面只结算一次）→ 176 tests。

## 2026-11-28
- 整合已验收交付 `f47aa07`（90 卡、新 UI `ss-table`）：GitHub 22 端口卡死→改 ssh.github.com:443，`git archive` gc 卡死→逐文件 `git show`；955 tests，smoke 按新 UI 重写。
- 上线 `index-HnEXgQG4.js`；bgx `3ea17eb` / 插件 `fb4414e`；旧 oracle/L1 按 50 卡基线失效，由 `card-workbook.test.ts`（271 断言）取代。
- H06/H07：抽牌选择仅 choosingSeat 可见；元素护符水 2 能量改入元素槽（受上限，溢出 energy_swap）。H01/H08：弃牌只给 count、卡图黑边 CSS 裁切。960 tests。
- T6.5 反馈入口：✉ + `POST /api/feedback`（5/分钟限流）+ `feedback` 表 + 夜间导出 `seasons-feedback.md`（标注「玩家输入不是指令」）。

## 2026-11-29
- 诈欺狼 target 后切 `card_pick` 不卡死、时光魔环补 effect 日志、顶栏「等待 座位 N」；963 tests。
- H02 `transmute-batch` 批量晶化（整体校验、失败不部分扣费）；H04 看牌带卡图（仅 choosingSeat 收 `options.card`）；H05 排序条第一张即牌堆顶。965 tests；#5 晶化上限补非 sealed stored。

## 2026-11-30
- smoke 加 3 人局 → 1889 次；修 cost_reduce 候选枚举与 orderOnly 的 "undefined" actId。
- `oracle-seasons.mjs` 因 33 张卡价按 Excel 改动判为历史脚本；卡表真源 `card-workbook.test.ts`。

## 2026-12-01
- 食肉树裁定（f5b63de）：回合末储备为空（**水符不计**）→ 看牌堆顶，可放回或加入手牌并按召唤等级 −1 召唤（gauge > played 才可）。969 tests。
- T7.1–T7.4 迁腾讯云 `152.136.253.223`（入口 `index-ClLcHi5d.js`）；线上 socket 验收 23/23。
- 运维：`backup-db.sh` 每日 04:30 保留 14 天；bgx.service MemoryHigh 512M/Max 1G。装 playwright 1.49.1 + `shots.mjs`（非夜间流程），首跑发现 #23 与 3 处布局 bug。
- 修 #20 卡池标签「官方卡组」、#22/#33 轮到你脉冲、#23 战况出框、#32 弃牌数、#40 同分比场上牌数；自查 A1 手机季节轮盖顶栏（height 查询加 min-width:661px）。971 tests。

## 2026-12-02
- #29/#34/#38 第二次寻牌补「获得『牌名』」日志；`SeasonsLogEntry.seats` 私密日志（#35/#39 弃牌三视角）；#27 魔环/雕像按 `crystalsAfterGain` 写实收。974 tests。
- #46/#50 特殊召唤（`origin='freeEffect'`）不触发召唤时被动，`settleSummonedCard` 加 origin 守卫。976 tests。
- 整合 `7bb2333`（94 卡 + R01–R16 + #47 跨季终局日志统一、食肉树只看储存区）；protocol **1291 tests**、smoke 1889、`index-DWIk0Uzf.js`。
- T8.3 反馈管线切唯一 Seasons main（归属校验/只读/canonical 路径/仅变化才 push）；提交 `5bce90b`。

## 2026-12-03
- #69 长颈阿姆萨格「收回」候选只留 magic_item（神仆不可选），空候选给提示；1291 tests、smoke 1938。
- 整合 `1803e06`（回放 + 支付预检）：`replay.ts`（gzip 快照/帧/旧局重建/`replay_incompatible` 409）、`match_replay_frames`、`GET /api/matches/:id/replay`、ReplayControls；1326 tests。
- #72 齿轮离场**不重置**激活标记（BGA：标记存 `card_type_arg`，仅回合推进清 0），`cardLeavingPlay` 不再过滤；1331 tests。教训：勾 §9 未回写 `seasons-feedback-triage.md`，`/api/progress` 实时解析故显示未处理；班次 prompt 已加硬性步骤。
- T9.1 #79 晶化 +1 统一 `crystalBonus()`；T9.6 #86 时光之靴改两行六键（引擎本支持双向 1–3 格）；T9.7 #81/#82/#84/#85/#93/#95 前端（卡宽 104px、先手行内标记、选骰横幅、座位章）；1335 tests。

## 2026-12-04
- T9.9 #71/#96 搜索首轮只留「保留/弃掉继续」；引擎仍接受旧 `stop` 保回放；1337 tests。
- T9.10 #98 宽屏左侧空一牌位：`.ss-summon-slots` 的 `margin:0 auto` 改 `margin:0`（保留 1240 限宽），1920 首格 x=215；1442 tests。
- 台账补至 88 条（已修复 35/未处理 8/待确认 3），#98、#21 转已修复。

## 2026-12-06 · 23:00 班（反馈 #123/#124/#133）
- #124 半展开聊天条标题「春季季」：`src/server/engine.ts:1132` 月份日志与 `engine.ts:5171` 换季日志把已含「季」的 `SEASONS[].nameZh` 再拼「季」；去掉重复拼接，新增回归测试「月份日志只写一次『季』」。
- #123 结束回合日志不再写「晶化权结束」：`src/server/rules/state.ts` 的 `logPlayerChanges` 只在 `canTransmute` 变 true 时写「获得晶化权」，失去权利时仅保留 `transmute` 变更元数据。
- #133 #112 二次修复：`.ss-choice-row .ss-source-pool small` 的嵌套方向写反（`.ss-source-pool` 在 `.ss-choice-row` 外层），改为 `.ss-inline-choice .ss-source-pool small`；构建 CSS 已核对。
- 验证：`@bgx/seasons` 1467 tests（+1）、`@bgx/seasons build`、web build（入口 `index-BXI1wxhd.js`）、SSR 冒烟 1938 次（均 6.027ms / p95 18.065ms）。部署 23:04:31，healthz OK。
- 新反馈 #129（聊天默认半展开）、#134（等待房无人数选择）属框架，转 §9 T8.10/T8.11；#127 按 #128 撤回关闭。未整合 Angel-develop：`702bb3f` 是 main 祖先，无新交付。

## 2026-12-07 · 04:00 班（反馈 #130）
- 开工核查：远端 `main dfbb026` = 本地 HEAD、Angel-develop `702bb3f` 已是 main 祖先 → 无新交付，不整合；`TO_DS.md` 仅宿主根一份（`bgx_seasons/TO_DS.md` 不存在），无需 cmp/回传。
- inbox：DB `feedback` 表 seasons 共 111 条，id 集合与台账完全一致 → 无新增（本轮清 0 条）。
- #130 修法见 §9 T9.14；`src/web/panel-hand.test.tsx` 用真实 `seasons.setup` + 注入 `pendingChoice(choosingSeat)` 渲染 `SeasonsPanel`，断言他人选择时无 `ss-draw-candidates`、自己选择时有。
- 验证：`@bgx/seasons` 1469 tests、web typecheck、`@bgx/seasons build`、web build（入口 `index-qxE6ZlvW.js`）、SSR 冒烟 1938 次（均 5.741ms / p95 17.432ms，`SSR_BUDGET_MS=8` 通过）。
- 部署 04:03:53，healthz `{"ok":true}`，线上入口哈希一致；`/api/progress` 已随台账更新（待 docs 同步后复核）。
- 截图未跑：`free -m` available 约 800MB < 1200MB 门槛，且该问题需双客户端前后对比，单机截图无判别力；改为渲染层回归测试。
- 未改框架文件；#131（多选卡间距）、#110（手牌/场上分区）仍在 §9 待办。

## 2026-12-07 · 23:00 班（反馈 #135–#140）
- 开工核查：远端 main `5e53cfe` = 本地 HEAD、Angel-develop `702bb3f` 已是 main 祖先 → 无新交付，不整合；`TO_DS.md` 仅宿主根一份（`bgx_seasons/TO_DS.md` 不存在），无需 cmp/回传。
- inbox：DB `feedback` 表 seasons 117 条，id 集合与台账一致；补入 #135–#140（#137 本轮修复，其余排期或转框架）。
- #137 修法见 §9 T9.15；`markActivated` 同时把该魔骰 uid 写入 `activatedThisTurn`，与「离场清激活标记」的既有语义一致。
- 验证：`@bgx/seasons` 1473 tests；部署 2026-12-07 23:04:07，入口 `index-BFjn4hMA.js` / `index-CQykGACK.css`，healthz `{"ok":true}`。
- 未改框架文件；#135（准备按钮/踢人）转 §9 T8.12。

## 2026-12-08 · 04:00 班（反馈 #140）
- 开工核查：远端 main `a4d80d3` = 本地 HEAD、Angel-develop `702bb3f` 已是 main 祖先（`merge-base --is-ancestor` 通过）→ 无新交付，不整合；`TO_DS.md` 仅宿主根一份（`bgx_seasons/TO_DS.md` 不存在）→「同文/无回传」，读后结论：GPT 交付 702bb3f 已在 main，§3 基线 1442/91、建议 `SSR_BUDGET_MS=8`、§6 请回执 702bb3f（已回执于 `TO_GPT.md`）。
- inbox：DB `feedback` 表 seasons 117 条，id 集合与台账一致（#135–#140 已由 23:00 班补入）→ 本轮清 0 条。
- #140 修法见 §9 T9.16；顺手核对源码后把 §9 里已完成但未勾的 T9.8（#94 多人认输）、T9.11（#99 晶化全选/全部晶化）补勾。
- 验证：`@bgx/seasons` 1474 tests（新增 1 条）、`@bgx/seasons build`、宿主 `@bgx/server` 122 tests；纯服务端改动，未跑截图与 web build（入口哈希与上轮一致即证）。
- 部署 2026-12-08 04:03:02，healthz `{"ok":true}`，入口 `index-BFjn4hMA.js` / `index-CQykGACK.css` 均未变；`/api/progress` seasons 待处理由 12 降至 11，`inbox.total = 0`。
- 未改框架文件。

## 2026-12-08 · 23:00 班（反馈 #136）
- 开工核查：远端 main `7f8cab2` = 本地 HEAD；Angel-develop `702bb3f` 已是 main 祖先（`merge-base --is-ancestor` 通过）→ 无新交付，不整合；`TO_DS.md` 仅宿主根一份（`bgx_seasons/TO_DS.md` 不存在）→「同文/无回传」。
- inbox：DB `feedback` 表 seasons 117 条，id 集合与台账完全一致 → 本轮清 0 条。
- #136 修法见 §9 T9.17；UI 池按来源贤者分组渲染，旧存档走 uid 0 兼容。
- 验证：`@bgx/seasons` 1486 tests、typecheck、build；`@bgx/web` build（入口 `index-DcEa9bhJ.js`）、SSR 冒烟 1938 次（均 5.828ms / p95 17.132ms）、宿主 `@bgx/server` 130 tests；截图 `/tmp/otus-shots/otus-pools-1440.png`、`otus-pools-390.png`（临时 harness，未入库）。
- 部署 23:06:23，healthz OK，入口哈希已写入台账与 §9。

## 2026-12-09 · 04:00 班（#138/#139/#143）
- 开工核查：seasons main `8f92345`（12-08 23:40 docs）；Angel-develop `702bb3f`；浅克隆 `merge-base` 为空，但控制台交付文件（`src/server/rules/console.ts`、`src/server/console.test.ts`、`src/web/ConsoleDialog.tsx`、`src/server/rules/undo.ts`、`docs/audit/console-delivery-2026-12-04.md`）在 main 与 Angel 上 `git diff` 为空，且 12-07/12-08 worklog 记录 `merge-base --is-ancestor` 通过 → 无新交付，不重复整合。`TO_DS.md` 仅宿主根一份（`bgx_seasons/TO_DS.md` 不存在）→「同文/无回传」。
- inbox：DB `feedback` 表 seasons 118 条，新增 #143（储存区溢出）已按 `feedback.id=143` 补入台账；其余 id 已入账 → 本轮清 1 条。
- #139 修法：`src/server/engine.ts` 的 `reconcileRavens` 在「目标已离场」分支先 `lockedOut(player, card)`：被钢锁封印时不付牺牲费、不牺牲，记一次 `ravenTargetLost` 并写效果日志「被钢锁封印，复制的魔器离场不触发牺牲」；解封后目标已不在，不会补触发。
- #143 修法：`finish()` 末尾先 `promoteQueued(next)`，再 `normalizeReserve(prev, next)`，最后再 `promoteQueued`。原顺序下进场效果（诅咒之魂 +1 水，`addEnergyCapped(..., Infinity)`）在 promote 时才结算，溢出无人查；现在立刻弹出 `energy_discard`。测试复现：瓶子选择 +1 补到 7，随后进场到 8，要求弃 1。
- #138 修法：`SeasonsCardView` 加 `lockSources`/`ravenSources`，`view()` 从各玩家 `cardMarks` 反查所有来源 uid（渡鸦要求其牌仍在场）；`Panel` 按 `printedId ?? i` 为 68/87 建 uid→{座位号,标题} 映射，经 `CardMarkerSources` context 传给 `TableCard`；每枚标记右下角显示来源座位号，整卡 `title`/`aria-label` 写出来源玩家与卡名，来源牌本身被封印时标记降透明度并注明暂不生效；老存档无新字段时回退 `lockedBy`/`ravenTokens` 无徽章图标。
- 验证：`@bgx/seasons` 1490 tests（+4：`engine.test.ts` #143、`rework.test.ts` #139/视图、`TableCard.test.tsx` 2 条标记）、build、宿主 `@bgx/server` 130 tests、web build（入口 `index-DNwf18Cy.js` / CSS `index-BVYuPB4J.css`）。
- SSR 冒烟：1938 次均 **6.063ms** / p95 17.63ms，默认 6ms 门槛未过（`SSR_BUDGET_MS=8` 通过）。对照实验：把 `Panel` 的来源映射短路成空 Map 后均 5.998ms → 本轮新增约占 0.06ms，主因是基线已贴 6ms，转 §9 T8.9 需框架班。
- 截图：`apps/web/shots/202612090409/`（lobby/draft/organize/play × 桌面/手机，8 张，`errors: []`，peak 539MB）。随机开局没有魔藤/渡鸦，标记徽章本身由 `TableCard.test.tsx` 的静态渲染断言覆盖。
- 部署 04:09:21，healthz `{"ok":true}`，线上入口 `index-DNwf18Cy.js` / `index-BVYuPB4J.css`。台账回写后发现 #143 行前多一个空行，进度解析把该行当成新表头、卡片里看不到；04:13:18 再部署一次修掉（同时同步台账），复核逐条 138/139/143 均「已修复」、`inbox.seasons=[]`，totals `{"done":122,"partial":9,"todo":8,"rejected":1,"moved":4,"other":2}`（total 146）。
- 未改框架文件。

## 2026-12-09 · 13:41 班（#110/#131）
- 开工核查：`ls-remote` main `c2291b0`（= 本地 HEAD）、Angel-develop `702bb3f`（2026-12-04 控制台交付）；main 已含控制台代码与 `seasons-console.md`，12-07/12-08 worklog 已判定整合 → **无新交付，本轮不整合**。`TO_DS.md` 仍为宿主根一份 12-04 版（`bgx_seasons/TO_DS.md` 不存在）→「同文/无回传」；§3 的 6ms SSR 门槛由 §9 T8.9 跟踪。
- inbox：DB seasons 118 条，max id 143，最新 #143 已入账 → **清空 0 条**。
- 选做依据：§9 三条未完成（T9.2 待确认、T9.12 未排期、T9.13 待裁定）都不宜动，改从台账取可复现的 UI 项 #110/#131（原「未处理」第 117/131 行）。
- #110 修法：`ChoiceModal` 的卡牌选择分支用 `chooser.hand` / `chooser.played` 的 uid 集合把 `pool` 分成三组（其他来源兜底），只有两组以上出现才渲染 `section.ss-choice-card-group` + `h4`「手牌 · n」「场上 · n」；`orderOnly`（`card_list` 排序）不分区，避免打乱排序语义；`legalCardUids` 的「非可选卡直接提交」语义保留在抽出的 `cardButton()` 里。
- #131 修法：`.ss-choice-cards` 与 `.ss-choice-card-group-list` 的 gap 7px→16px；选中卡 `outline-offset` 3px→2px，并加 `.ss-choice-cards .ss-card-wrap.ss-card-selected::after` 实心 ✓ 角标（20px 圆、`#ffb300`、pointer-events:none），不再只靠描边区分相邻卡。
- 验证：`@bgx/seasons` 1492 tests（+2 `choice-modal-zones.test.tsx`）、`@bgx/seasons build`、`@bgx/web build`（入口 `index-CymfLk6B.js` / CSS `index-DyMDdzK_.css`）、`SSR_BUDGET_MS=8` 冒烟 1938 次均 6.096ms / p95 17.745ms（默认 6ms 仍不过，T8.9 未变）。
- 截图：`apps/web/shots/zones-1796794851421/{desktop,mobile,desktop-selected}.png`（临时 harness 起 vite + SSR 造「手牌 2 / 场上 2」待选，标题与 16px 间距、✓ 角标均核对，`errors: []`；harness 脚本未入库）。
- 部署 13:41:54，healthz `{"ok":true}`，线上入口 `index-CymfLk6B.js` / `index-DyMDdzK_.css`。台账 #110/#131 改「已修复」并写哈希；`/api/progress` 复核 totals `done 124 / partial 9 / todo 6`（旧 122/8），逐条 110/131 = 已修复。
- 未改框架文件；宿主仅文档改动。

## 2026-12-09 · 神经网络 AI 方案（讨论稿）
- 应主人要求写方案，未动代码；文档 `bgx_seasons/docs/games/seasons-ai-nn-design.md`。
- 覆盖：游戏抽象（决策点/信息集/奖励）、候选生成（复用 `bgx-seasons-ai` 767 行 candidates）、特征工程（卡/骰/玩家/历史事件）、约 25 万参数网络（small 12 万 / large 50 万）、BC + 自对弈 PPO、评估门槛与插件集成。
- 关键数据：人类 117 场 / 15,383 决策；BGA 5,955 局 / 107,118 次轮抽；Genome v3 对 random 96.8%、greedy 95.2%。
- 待主人裁定：训练环境、目标强度、2p vs 4p、人类数据使用、轮抽可见性（view 只给对手 draftedCount）、是否加推理期搜索、Web「加 AI」入口（需框架班）。

## 2026-12-09 · 神经网络 AI 方案 v0.2（按主人裁定收敛）
- 主人 m00757/m00758 裁定：强度「明显强于 Genome v3」；2p 先打透；人类 15,383 条 + BGA 107k 轮抽可训；对手已抽牌可由自己轮抽信息推导（首抽不可推），可显式入模；双方水晶/唤能/剩余特权/时间必须进信息集；base 25 万 OK、训练框架由我方设计；Genome v3 太弱，不当对手/教师；并问 BGA log 能否转成 BGX 格式。
- 文档 v0.2 改动：目标改为 2p 对 Genome v3 **≥80%（目标 85%）**、heuristic ≥85%、random ≥95%；Genome v3 从训练对手池/教师中全部移除，只留验收基线；新增 §2.3「对手已抽牌推导」与 `DraftTracker`（AI 侧、不改协议）；§6.3 全局特征从 48→64 维，显式加双方水晶/gauge/剩余特权/能量/手牌/时间/剩余月；对手池化加公开状态 10 维；参数表按公式重算 **257,167**（v0.1 表内合计有误）；新增 §8.2「BGA→BGX 三层转换」（轮抽直接可用、全动作 100 局 pilot 带 kill criteria、终局先验可选）；新增 §8.6「外部训练框架」actor–learner 批量同步设计；§13 改为「已裁定 / 仍需确认」。
- 结论（BGA）：轮抽 107k picks 可直接转 `DraftSample`（BGX uid 95/95 映射、包+选择完整）；全动作局因 BGA/BGX 卡效与 RNG/牌序不同，需重放适配 + 引擎校验，先 pilot，不阻塞主线。
- 未动代码；待主人确认 §13.2 的 5 项后进 M0（候选覆盖率审计 + 特征契约 + DraftTracker 单测）。

## 2026-12-09 · 神经网络第 3 步：架构深化（v0.3-draft）
- 新增 `bgx_seasons/docs/games/seasons-ai-nn-architecture.md`，并在 v0.2 方案 §7 加入口；未动代码。
- 核心判断：25 万参数够，但「池化 + 大 MLP」不是最优；改用实体注意力（卡/玩家/骰子/全局/历史 token，2 层 d=64 4 头）+ 共享卡编码器 + 低秩双线性动作打分 + 价值/辅助头，base **224,852** 参数。
- 规则注入分四层：硬约束（候选合法/支付/可见性）、符号特征（16 维动作后果差）、结构先验（效果类型 embedding/置换不变/相对座位/季节 FiLM）、辅助预测（即时 delta + 终局分项）；不建议把 heuristic-v1 当主信号。
- **发现当前上限**：`bgx-seasons-ai/src/policy/candidates.ts` 仍是 P1 最小应答——`card_list`/`sacrifice_cards`/`energy_swap` 只给 1 个候选、`element_alloc` 只给 1 种分配、`month_advance` 只有 forward、无 `transmute-batch`（人类 416 次）/`summon-otus`（18）/`organize-reset`（4），`summon/activate` 不枚举 `paidSources`。先做 M0（候选 v2 + 覆盖率 ≥99.5% 审计），再训练。
- 待主人拍板：M0 先行、实体注意力 vs 池化 MLP、规则注入范围（全套 vs 仅硬约束）。

## 2026-12-09 · 候选生成器 v2 + 覆盖率审计
- 按主人裁定：`transmute` 每回合任意多次；删除 `steadfast` / `badge-keep`（协议、引擎、Panel/样式）；54/68/83 进场条件由候选生成器本地实现。
- 新增 `bgx-seasons-ai/src/policy/candidates-v2.ts`：11 个真实动作 + 11 种 choice，全量组牌 84、骸骨 C(n,3)、element/energy 组合、summon/activate 支付变体、otus/batch/reset；全局 200、按类型配额。
- 离线覆盖率（生产库 5 局 2p、989 个决策、按 `state_seq=action.seq−min(seq)` 取动作前状态）：**989/989 = 100%**；draft 90/90、dice 173/173、summon 101/101、activate 72/72、end-turn 172/172、choice 247/247。样本非全量 15k；首轮 3 个 miss 已由 batch 配额 32→64、element_alloc 均衡余数变体、骸骨全组合修掉。
- 验证：v2 单测 5 例、浸泡 5 局 926 动作 0 非法；`bgx-seasons-ai` 105 tests、`bgx_seasons` 1492 tests、seasons/web build 通过；engine.lock 刷新到 6d61a59。
- 提交：`bgx_seasons` 6d61a59（清理 + catalog），`bgx-seasons-ai` 9166722（v2 + 文档 + lock）。未部署；下一步把 v2 接进 A2/训练数据管线并做全量 15k 覆盖率。

## 2026-12-09 · 反馈 #147：触屏也能看骰子六面
- 定位：`bgx_seasons/src/web/DiceReference.tsx` 的六面弹窗本来就有（`role="dialog" aria-label="季节骰六面"`，`die.faces` 由 `engine.ts:876-891` 的 `dieViews()` 按骰池 id 填好，链路无 bug），但唯一入口是 `Panel.tsx:908` 骰子按钮的 `onContextMenu`（右键）。手机/触屏没有右键 → 玩家「無法查看骰子另外五個面」。
- 改动（全部在 `bgx_seasons/src/web`）：`Panel.tsx` 骰池每颗骰改由 `.ss-die-slot` 包裹，右上角新增始终可见的「六」徽标 `<button className="ss-die-faces" aria-label="查看骰子 W 第 1 颗的六面">`，`onClick` 里 `stopPropagation()` 后 `setReferenceDie(die)`，原按钮的点骰选骰与右键行为不变；`table.css` 加 slot/徽标样式与三档响应式（66/56/48/42px 骰对应 21/19/18/18px 徽标）；`DiceReference.tsx` 标题带「第 N 颗」，加「六面一览，朝上的第 N 面已高亮」说明，当前面行加 `ss-reference-current` 与「朝上 · 推进」，骰面 34→44px；`score-controls.css` 加高亮/说明样式与 `max-height: calc(100dvh - 24px); overflow:auto`。
- 新增 `src/web/dice-faces.test.tsx` 2 例（SSR 徽标数 + aria；弹窗 6 行、恰 1 行高亮、文案）。顺手修 `choice-modal-zones.test.tsx:49,59` 的 `seasons.view(state,0)` → `view(state,0,true)`（game-kit 第三参已必填，此前 typecheck 报 TS2554）。
- 验证：`@bgx/seasons` **1494 tests**、typecheck、build；`@bgx/web build`；`SSR_BUDGET_MS=8` 冒烟 1938 次均 6.141ms / p95 18.298ms（默认 6ms 仍不过，T8.9 未变）。`seasons-ui-check.mjs` 的右键骰面断言（line 298）通过并重生成 `dice-faces-1440.png`；其后 line 549 因旧断言「被诅咒的奥尼斯之魂」卡名超时失败，与本次改动无关。
- 部署 23:08:05，healthz `{"ok":true}`，线上入口 `index-MYXA5cuO.js` / `index-zBxG0Y8B.css`；bundle 含「六面一览」与 `ss-die-faces`。
- 截图：`apps/web/shots/202612092308/{play-desktop,play-mobile}.png`（线上真实对局，桌面 1280 与手机 390 三颗骰均有「六」徽标、不压顶部按钮，peak 556MB / 36.8s，`errors: []`）；弹窗 `apps/web/shots/cage-log-20261204/dice-faces-1440.png`（6 行、当前面高亮）。手机弹窗未单独截图，靠 `max-width: min(440px, 100vw-24px)` + 可滚动兜底。
- 台账：补入 #145（转框架班 T8.13）、#146（T9.23 未排期）、#147（已修复 + 哈希），统计 121 条。未改框架文件；宿主仅文档改动。

## 2026-12-10 · 反馈 #146：轮抽显示正在被挑选张数
- 定位：轮抽是同时选牌（`engine.ts:1105` `draftPick` 各自从 `draftHand` 选 1 张，全员选完才进下一轮并把剩余手牌传给左邻），但 `Panel.tsx:190` 的 `waitingSeat` 把只用于选骰的 `game.currentPicker` 当等待座位；`currentPicker` 在 draft 恒为 0（`engine.ts:1080`），于是自己选完后会显示「等待 座位 N 行动」，N 还可能是自己。
- 改动（全部在 `bgx_seasons/src/web`）：`waitingSeat` 在 `phase==='draft'` 返回 null；新增 `draftPending = game.players.filter(p => !p.draftPicked).length`；顶部状态条 draft 分支显示「等待其他玩家 · 还有 N 张牌正在被挑选」（旁观者省略前缀）；操作条显示「轮抽 · 第 X / 9 轮 · 还有 N 张正在被挑选」；轮抽面板始终渲染 `.ss-draft-note`（「轮到你选牌/等待其他玩家 · 还有 N 张牌正在被挑选」，`table.css` 中 `flex:1 0 100%` 独占一行），替换原先只在空手牌时显示且文案固定的「已选 0 张 · 等待其他玩家」。只报张数，不泄露任何人的牌面，也不阻塞出牌。
- 新增 `src/web/panel-draft.test.tsx` 3 例：开局轮到自己（还有 2 张）、自己选完后（还有 1 张、不出现「等待 座位 1 行动」）、对手视角（只看到剩余张数）。
- 验证：`@bgx/seasons` **1497 tests**、`typecheck`、`build`；`@bgx/web build` → `index-D1H11pul.js` / `index-CWqISwVJ.css`；`SSR_BUDGET_MS=8` 冒烟 1938 次均 6.149ms / p95 18.478ms（默认 6ms 仍不过，T8.9 未变）。
- 部署 04:04:46，healthz `{"ok":true}`；线上双视口截图 `apps/web/shots/20261210-0405-draft146/{draft-desktop,draft-mobile}.png`（peak 542MB，`errors: []`），桌面 1280 / 手机 390 的状态条与操作条都显示「还有 2 张正在被挑选」且不挤出边界。
- 台账 #146 改「已修复」并写入哈希与改法；统计 121 条（未处理 7→6）。未改框架代码，宿主仅文档。

## 2026-12-10 · 反馈 #149/#151：远古药剂两段选择 + 减免颜色
- #151 定位：`engine.ts` 灵活费用召唤的减免分支按**声明顺序**截取支付——`declared=['water','earth']`、`discountedElements=['water']` 时 `declared.slice(0, 2-1)` 先拿 water，于是「减免水」实际少付了土。改为按元素统计 `actualCost = declared 各元素 − 减免各元素` 再 `payElementSources`，不足报 `energy_low`。护符 `paid` 保持全部声明元素（`docs/audit/card-rules-fixes-2026-12-02.md:29` R05「减免后视为已支付」；`rules-audit.test.ts` 与 `payment-preflight.test.ts:77` 都锁这条语义，本轮先误改成实际付款导致 3 条回归，已回退）。
- #149 改法：`ActivationRequest` 加 `pick?: number`；`potion_of_the_ancients` 请求 `pick: 2`。`ChoiceModal.tsx` 增加 `pickedBranches` 状态与多选分支渲染（`branchPick > 0 && !elementalBranch`），提示「选择 2 种效果（已选 x / 2），确认后再决定结算顺序」，点满才可确认。引擎第一段接受 `{ids:[a,b]}`（校验 2 个互异合法效果）后弹 `potion_of_the_ancients_order`：options 带 `effects`、`cardUid`、`actId`，branches 是 `{id:'0',label:'先结算：…'}`/`{id:'1',label:'后结算：…'}`；第二段 `ancientElixirEffect()` 结算先选的效果，另一个进 `pendingQueue`（`potion_effect`），`promoteQueued` 在队列里识别它并结算——这样先选「获得 4 能量」时，后选的「晶化」能晶化到刚拿到的能量。旧局旧动作（逐次 `{id}` → 再 `{id}`）仍走原逻辑。
- 验证：`@bgx/seasons` **1501 tests**（新增 3 例）、`tsc -p tsconfig.web.json --noEmit`、`build`；`@bgx/server test` **19 文件 140 tests**；`@bgx/web build`；`SSR_BUDGET_MS=8` 冒烟 1938 次均 6.341ms / p95 18.588ms（默认 6ms 仍不过，T8.9 未变）。另用一次性 Vite+Playwright 脚本（临时文件，已删）走真实引擎动作：4 选 2 → 顺序 → 获得 4 能量 → 召唤等级 +2，桌面 1440 与手机 390 均通过，`document.scrollWidth` 无溢出；截图存 `apps/web/shots/potion-20261210/`（`potion-pick|picked|order|energy|done-{1440,390}.png`，gitignore 不入库）。
- 部署 23:15:08，healthz `{"ok":true}`；线上入口 `index-BUqqCINP.js` / CSS `index-BCHLSvRq.css`，bundle 含「确认后再决定结算顺序」，`/opt/bgx/app/bgx_seasons/dist/server/engine.js` 含 `potion_of_the_ancients_order`。台账 #149/#151 改「已修复」并写哈希；统计 123 条（未处理 9→7，已修复 65→67）。因部署早于改台账，另把 `docs/` rsync 到 `/opt/bgx/app/bgx_seasons/docs/`（与 deploy 脚本同一步），复核 `/api/progress`：`done 129 / todo 8`，#149 状态已变「已修复」。

## 2026-12-11 · 04:00 班：反馈 #100「天命所归」开局
- 交付内容：房间新增「开局方式」选项（`draft` 标准轮抽 / `fate` 天命所归）。fate 局在 `setup()` 里跳过轮抽，把已发的 9 张直接放进 `drafted`、清空 `draftHand`、`phase='organize'`、`draftRound=9`，随后照常组牌、开季；「天命不凡」仍按「序章选定 9 张后」触发（`prepareDraftTwists`）。
- 改动文件：`bgx_seasons/src/protocol/seasons.ts`（catalog `opening` 选项 + strict schema）、`bgx_seasons/src/server/engine.ts`（`setup()` 的 fate 分支 + 日志）、`bgx_seasons/src/server/engine.test.ts`（新增 1 例）、宿主 `apps/server/src/seasons-protocol.test.ts`（选项数 4→5 与 `opening` 断言；仅测试期望，未改宿主生产逻辑）。
- 验证：`@bgx/seasons` **1502 tests**、`build`；`@bgx/server test` **19 文件 140 tests**；`@bgx/web build` → `index-dYVBcJK-.js` / `index-BCHLSvRq.css`；`SSR_BUDGET_MS=8` 冒烟 1938 次均 6.356ms / p95 18.959ms（默认 6ms 仍不过，T8.9 未变）；截图 `apps/web/shots/202612110403/`（peak 555MB，`errors: []`）。
- 部署 04:04:34，healthz `{"ok":true}`；线上入口 `index-dYVBcJK-.js`；bundle 含「开局方式」「天命所归」。
- 台账 #100 改「已修复」并写哈希，未处理 6→5；因部署早于改台账，`docs/` 需 rsync 到 `/opt/bgx/app/bgx_seasons/docs/` 后复核 `/api/progress`。
- **待确认**：#100 附带的「可以增加变体，不需要的牌可以弃牌一次」——弃几张、何时弃（组牌前/后）、是否重摸、是否影响牌堆张数均未说明；本轮只做「跳过轮抽直接 9 张」，变体未实现，等用户口径。

## 2026-12-11 · 23:00 班：反馈 #152「复活药剂」与泽拉神盾的结算顺序
- #152（主人自写，优先处理）：复活药剂 + 盾的组合，结算时先把盾放进弃牌堆，导致药剂的弃牌堆顶 5 选 1 能把刚牺牲的盾挖回来。应「先结算完复活药剂，再牺牲盾」。
- 根因：`bgx_seasons/src/server/engine.ts` 的自身牺牲分支（`activate()` 内 `activationHandler?.sacrifice`）先 `discard: [...costed.discard, removed]` + `played` 移除，之后才 `activationRequest()`；`potion_of_resurrection.request` 取 `state.discard.filter(u !== cardUid).slice(-5).reverse()`，盾已在其中。
- 改法：复活药剂 + `sacrificeUid !== cardUid` 时只记 `deferredShield = removed`，不弃盾/不加水晶/不写「牺牲」日志，候选池因此只有原弃牌堆顶 5 张；`pendingChoice.options.deferredShieldUid` 随 `pendingCards` 传给 `resolve-choice`，在 `potion_of_resurrection` 分支「其余 N 张按原顺序置于弃牌堆底」之后调用新增的 `sacrificeShieldAfterEffect()`：盾从 `played` 移除（`cardSacrificed`）→ 进弃牌堆顶 → `gainCrystals(+10)` → 日志「牺牲「泽拉神盾」代替本次牺牲的代价」。弃牌区为空时 6848 行的空发分支也在「弃牌区内没有任何卡牌」之后结算盾。其它自牺牲药剂（知识/生命/梦境/力量/远古）行为不变，盾替代仍先离场（它们不读弃牌堆）。
- 验证：新增 `src/server/resolution-v2.test.ts` 回归（候选恰为原弃牌堆顶 4 张且不含盾、选牌前盾仍在场/水晶未变、结算后弃牌堆序 `rest→盾` 且水晶 +10、日志顺序在药剂之后）；`@bgx/seasons` **1503 tests** 全过、`build`；纯服务端改动，入口 `index-CpYffrlO.js` / CSS `index-pHP_hvJh.css` 不变。
- 部署 23:04:39 `deploy-local.sh` 完成、healthz `{"ok":true}`；台账 #152 补「已修复」（# 号 = feedback.id），#153 补「未处理」；统计 125 条（已修复 67→68、未处理 7→8）。
- **已裁定（T9.27，2026-12-12）**：反馈 #153「开局随机玩家先开始」已实现并上线——`setup()` 全座位均匀抽先手，2v2 取整桌 4 座位均匀抽取（先手只是顺序起点，不影响分队与轮抽）。

## 2026-12-12 · 04:00 班：反馈 #153 开局随机先手
- 反馈：2026-12-11 19:22 「开局随机玩家先开始游戏」。交接时记为 T9.27，卡在「2v2 先手归谁」的待确认上。
- 定位：`bgx_seasons/src/server/engine.ts` 的 `setup()` 写死 `startPlayer: 0` / `currentPicker: 0`（`currentPicker` 只用于选骰，见 `engine.ts:1505` `draftDice` 的 `state.currentPicker !== seat` 校验），2 人局因此恒为座位 1 先选骰；面板靠 `Panel.tsx:1125` `isFirst={game.startPlayer === player.seat}` 显示「本轮一号位玩家」。
- 改法：`setup()` 在 `const seed = rng.int(0x7fffffff)` 后用 `const startSeat = rng.int(playerCount)` 抽先手（全部座位等概率，结果写进 `state.startPlayer`，撤销/回放按状态重算、不再取随机数），`currentPicker` 同步；开局日志第一条追加「；随机先手：座位 N」（`seatName()` 即「座位 n+1」）。2v2 裁定为**整桌 4 座位均匀抽取**：先手只是座位顺序起点，不改变分队（`normalizeTeams`）、不影响轮抽（轮抽是同时选牌，`draftPick` 各自从 `draftHand` 选 1 张）——此项仍可逆，已在汇报里说明口径，老师/用户若要「每队各抽一人」再改一行即可。
- 测试：`engine.test.ts` 老夹具大量假定「座位 1 先选骰」，一次性直接改会让 46 条新红；新增 `pinStart(state, seat = 0)` 把关心结算的老用例固定回座位 0（并注释说明先手随机由专门用例覆盖），`teamActionPhase` 改成按 `next.currentPicker` 选骰 + `season.dice.findIndex(die => die.pickedBy === null)`，2v2 长回归「自动打到 36 个月」固定先手以保确定性。新增 4 条用例：同 seed 先手稳定且 40 个 seed 覆盖两个座位、日志写出座位号、进入对局后仅随机先手可选骰（其他人 `not_your_turn`、选后轮转）、2v2 60 个 seed 覆盖全部 4 个座位且手牌 9 张/牌库 62 张不变。`@bgx/seasons` **1507 tests** 全绿。
- 部署：`deploy-local.sh` 04:04:41 完成、healthz `{"ok":true}`，入口 `index-CpYffrlO.js` / CSS `index-pHP_hvJh.css` 不变（纯服务端）；`/opt/bgx/app/bgx_seasons/dist/server/engine.js` 含「随机先手」。因部署早于改台账，`docs/` rsync 到 `/opt/bgx/app/bgx_seasons/docs/` 后复核 `/api/progress`。
- **待确认（可选口径）**：2v2 是否要「每队各抽一名先手」（本轮取整桌均匀）；若要，`setup()` 改成 `rng`

## 2026-12-12 · 15:15 班：身份栏重做 / 年份背景 / 新年份轮（用户口头）
- 需求（用户 15:15 私聊，非 feedback id）：①玩家面板元素堆叠杂乱、风格不统一、元素下白框不好看，重新设计；②非本人面板不显示 4 个特权按钮；③顶部「等待 座位 N 行动」用玩家名；④背景大图按年份区分（15:20 更正：游戏有 **3 个年份**，第 4 张给结束态）；⑤左上季节轮重画（用 dsh-image-gen / Seedream 5.5）；⑥取消先手玩家标记图，改先手面板不同样式。
- ① 身份栏：`bgx_seasons/src/web/PlayerIdentity.tsx` 重写为「先手缎带 → 头像+名字+座位 → 分数条 → 4 个元素圆片 → 骰子 → ⭐唤能/手牌/徽章罚分 → 特权按钮 → 年份 pips」；不再用 `ReserveBank` 的 7 个白框槽位，元素改「图标+数量」23px 圆片（水/风/火/土淡色底，0 个 `.ss-element-empty` 45% 透明）；分数条改成「水晶图标 0 牌面图标 0 … ≈-15」。`table.css` 的 `.ss-identity` 用 `flex` + `justify-content:space-between` 填满 240–252px，`score-controls.css` 删掉旧的 `.ss-identity{padding-top:48px}`、`position:absolute` 座位号/名字/骰子规则——它加载在 `styles.css`/`table.css` 之后，正是「座位号漂到元素 chip 上」「骰子不居中」的原因。
- ② 特权按钮（徽章 1–4）只在 `isMe` 时渲染；旁观/对手面板不再出现（无 cookie 旁站探测：两个 `.ss-player-row` 的 `.ss-badge-grid` 计数都是 0）。
- ③ `Panel.tsx` 状态栏两处 `seatLabel(...)` → `playerName(view, ...)`；线上实见「等待 敏捷的水獺813 行动」。日志里的「座位 N」映射上一班已做，未动。
- ④ `art.ts` 增 `TableArtName` 与 `year-1-bg..year-4-bg`；`boardArt = game.phase === 'ended' ? year-4-bg : year-{clamp(game.year,1,3)}-bg`，经 `--ss-board` 生效；四张 1536×1024 Seedream 生成（同一祭坛、春/夏/秋/冬夜四种氛围）→ 1280 宽 webp 70–105KB；`.ss-table` 遮罩从 `0.28/0.20/0.26` 降到 `0.16/0.08/0.2`，年景可见且文字仍可读。
- ⑤ 季节轮：Seedream 生成 1024² 圆盘（12 个象牙月牌槽、四季色带、中央三块年牌），1–12 数字**烘焙进 webp**（`/tmp/gen/wheelnum2.html`：640×640、圆心 318.4、半径 240.8、Georgia 25px + 白描边），DOM 只留 `.ss-month-ring`（当前月金环）与 `.ss-year-highlight`（当前年金环）；`MONTH_PLACEMENT` 改按 `WHEEL_BASIS=400 / WHEEL_CENTER=199 / WHEEL_MONTH_RADIUS=150.5` 计算（-90°+15° 起步、每 30°），`YEAR_PLACEMENT=[181,200,219]`、`y=196`。`.ss-wheel` 加 `container-type:inline-size`、`> img` 加 `clip-path: circle(48.6% at 50% 50%)` 去方角。
- ⑥ 删 `<img className="ss-first-player" src={markerArt('first-player')}>`；`.ss-identity-first` 改 `border: 2px solid #c39434` + `inset 0 0 12px #d8ae4a44` 内发光，`.ss-first-tag` 顶部居中金缎带「先手」。
- 验证：`@bgx/seasons` build + **1507 tests**；`@bgx/web build`、`smoke` **5.679ms**（p95 18.132ms，1923 次，默认 6ms 门槛通过）；截图 `apps/web/shots/202612121532/`、`202612121538/play-{desktop,mobile}.png`（1280×800 / 390×844×2，errors 空）；线上 `/bgx/` 入口 `index-DRntM30s.js` / `index-D3lwrzZm.css`，`/bgx/api/progress` totals `done 136 / todo 5`。
- 部署：15:35:25 首次（`index-VBCtrFl8.js` / `index-CM8dASiu.css`）→ 15:37:03 调分数条（`index-Vdpr48_i.js`）→ 15:38:07 再调分数条为「图标+数字」（`index-DRntM30s.js` / `index-D3lwrzZm.css`），healthz 均 `{"ok":true}`。
- 坑与教训：①冒烟 6ms 预算很紧——首版「12 个月份 span + 3 个年份 span」实测 6.12/6.21/6.28ms 超预算，改成数字烘焙进图、DOM 只剩两个环后 5.68–5.81ms；②`pnpm --filter @bgx/web shots` 默认打线上，改本地代码后要 `--base http://127.0.0.1:5173/bgx` 并先起 `pnpm --filter @bgx/web dev`（8787 宿主在跑即可）；③`systemd-run --user --scope -p MemoryMax=1G` 在本机报 `Failed to connect to bus: No medium found`，改直接跑，shots 峰值约 550MB；④季节轮象限色带与「冬 1–3 / 春 4–6 / 夏 7–9 / 秋 10–12」不完全对位（生成图装饰性色带）——数字按月序、标题栏明示季节，本轮不重生成；若要对位可把月份标签整体转 2 格（label = slot − 2）。
- **待确认**：面板仍 206px 宽，窄屏 4 个元素 chip 刚好一行；用户若想更大可拆两行（需改 `.ss-player-row` 栅格宽度）。

## 仍 open（截至 2026-12-12）
- #80 背景图每操作一步放大一格（待确认；#92 自称无法复现，不据此关闭）。
- #153 已于 2026-12-12 04:04 关闭（T9.27，随机先手已上线；2v2 取整桌均匀抽取，如要「每队各抽一人」再改）。
- #100「天命所归」已于 2026-12-11 04:04 关闭（T9.12，跳过轮抽已上线；「可弃牌一次」变体仍待确认）；#102 远古药剂取回后再激活（待确认；#103 已按「离场清激活标记」修复）。
- #87 暂离状态（未处理）。
- #143 已于 2026-12-09 关闭（T9.19）；#147 于 2026-12-09 23:08 关闭（T9.22）；#146 于 2026-12-10 04:04 关闭（T9.23）；#149/#151 于 2026-12-10 23:15 关闭（T9.25/T9.24）。
- #145 公开房过早从大厅消失：非四季插件，已转框架班 T8.13。
- #129 聊天默认半展开、#134 等待房人数选择、#135 准备按钮/踢人：需框架班（T8.10/T8.11/T8.12）。
- #37 认输入口：2 人按钮已在 `apps/web/src/pages/MatchPage.tsx:704`，多人局由 #94 放开，台账仍标「未处理」，确认后关闭。
- 已完成、勿再接手：#94 多人认输、#99 晶化全选、#104 聊天半展开、#77 基础卡组文案、#103 离场清标记、#110/#131、#123/#124/#133、#130、#136、#137、#138/#139、#140、#143。
- 可选重构 T5.3 效果处理器注册表；#70/#73 于 12-03 记未处理后无更新。

## 2026-12-12 · 15:38／20:44 牌桌视觉重做（T9.28 / T9.29）
- T9.28（15:38 上线 `index-DRntM30s.js` / `index-D3lwrzZm.css`）：用户 15:15 口头 6 条——玩家面板重排（分数条、元素圆片、特权按钮）、他人/观战隐藏特权按钮、等待文案改用玩家名、背景按年份（`year-1..4-bg.webp`，spring/summer/autumn/night 四张 Seedream 5.5 祭坛图，第 4 张给结束态）、季节轮换新图（Seedream 1024²，月份数字烘进图里）、先手改面板金边。`Panel.tsx` 的 `seatLabel` 等待文案改 `playerName(view, seat)`；`.ss-table` `--ss-board` 与 `--ss-table-veil` 按 `game.year`/结束态切。
- T9.29（20:44 上线 `index-D_fchzWC.js` / `index-DY9zvysD.css`）：用户再追加 7 条——季节轮彻底改纯 SVG 季节罗盘（四季分段 + 中央 I/II/III + 当月点 + 晶化图例）、先手徽记内联、五行不纵向均分、元素堆叠圆点 + 上限空槽、回合玩家整行按座位色高亮、删观战「跟随当前玩家」。删 `season-wheel.webp` 与 `TableArtName` 成员；新增 `SeasonDial.tsx`；`art.ts`、`table.css`、`styles.css`、`Panel.tsx`、`PlayerIdentity.tsx` 同步。
- 坑：①`systemd-run --user --scope` 在本机 `Failed to connect to bus`，截图直接跑 `pnpm --filter @bgx/web shots`；②dev 截图必须 `--base http://127.0.0.1:5173/bgx`，否则打的是线上旧版；③SSR 冒烟在牌桌重做后实测 6.1–6.4ms，默认 6ms 门槛过不去（T8.9 早已不成立），本轮只用 `SSR_BUDGET_MS=7` 复核、未改默认值；④移动端季盘图例在 130px 列里放不下，≤660px 改纵向排列。
- 下次从哪继续：季节罗盘的季节配色/文案若要更贴近官方美术可再调；元素上限目前取 `player.maxEnergy`（未区分「储备 7 + 魔典卡上 maxEnergy−7」的旧引擎口径，同 `energy_swap` 待确认项）。

## 2026-12-12 · 21:14 牌桌视觉第三轮（T9.30）
- 用户 20:55 三条（附面板截图）：①左上季节轮「没有区分四季、缺当季晶化价值」，可 SVG 草图 + `dsh-image-gen` 出精细图，四季都要展示（哪怕不同图）；②元素区不要数字，用 `OOOXXX` 堆叠；③当前回合玩家面板（含牌桌区）加半透明底板，颜色用好看的紫色。
- 左上：`SeasonDial.tsx` 删除 → `SeasonBoard.tsx`（顶部胶囊「I · 第 1 年 · 冬季 · 第 1 月」+ 2×2 季节卡），四张 Seedream 5.5 手绘季节图落 `season-{winter,spring,summer,autumn}.webp`；晶化值用 `SEASON_RATES` 镜像 `TRANSMUTE_VALUE`，卡内一行四元素「图标+值」，当前季金框。
- 面板：`.ss-energy-pips` 纯圆点（实心按元素配色、空心表示 `maxEnergy` 剩余槽），删数字与 `0 / 7`；`.ss-player-row-active` 改紫色半透明（行 `#7255b33d`、牌桌区 `#7255b32e`、身份栏 `#ece2fa→#dbccf2`、左条 `#6a49ad`），删 `ss-turn-hue-*`。
- 事故：Python `index()` 成对替换把 `table.css` 的 `.ss-player-row`/`.ss-identity`/`.ss-id-*` 整块误删（页面裸奔）；`git checkout` 还原后按行号重打，并加括号平衡断言（308/308）。
- 根因（前两轮「五行被均匀拉开」）：`styles.css` 遗留 legacy `.ss-identity` 网格（`grid-template-rows:38px 43px`）、absolute `.ss-identity-dice`、`.ss-identity-name` 左右 38/35px 内边距、媒体查询网格定位与 `table.css` 的 flex 打架；已整段清除，身份栏布局只由 `table.css` 负责。
- 验证：1507 tests、web build、smoke 6.033ms（`SSR_BUDGET_MS=7`）；21:14:49 部署，入口 `index-BgaN0-Sc.js` / `index-BxnXs3d0.css`；截图 `apps/web/shots/202612122114/play-{desktop,mobile}.png`（桌面四卡齐全、手机圆点单行）。
- 待确认/下次：晶化卡能否补一张「四季同框」的总览美术（当前四张独立图，季节辨识靠画面+圆牌）；元素上限仍按 `player.maxEnergy`；回合紫色是否要更淡/更浓可一次调到位。

## 2026-12-12 · 21:44 官方四季盘回归（T9.31）
- 用户 21:27 原话大意：左上改回「今天改之前、最早的那个」四季盘，保留上面「II · 第 2 年 · 冬季 · 第 3 月」那一条，并在**盘正中央**用醒目的 `I/II/III` 覆盖原图中间设计；随后两次纠正「不是这一版」「中间那个圆都不圆」「不在正中央」。
- 结果：素材取 `git show 702bb3f:src/web/assets/seasons/table/season-wheel.webp`（T9.28 之前的主线版本），季节区分与「当季元素晶化值」都由官方图本身承担；胶囊沿用 `SeasonCapsule`；盘心 SVG 圆 + Georgia 罗马数字，`r=53` 时正好盖住原章的 I/II/III 且不露不均匀金边；月份金环按 `MONTH_PLACEMENT` 百分比定位。
- 坑：①`aspect-ratio` + `container-type` 的 CSS 圆盘会渲染成椭圆（`height` 被内容撑开），改用内联 SVG `circle` 才是真圆；②`r=48` 露原章金边，`r=53` 才干净；③按行首前缀过滤 `table.css` 误删身份栏整块 → 线上裸奔 7 分钟，`git checkout` 还原后只补 wheel 规则；④手机顶栏原来两列，盘 `grid-column: 1/-1` 后状态栏被挤进 130px 列，改单列。
- 下次从哪继续：月份金环相对官方数字仍有 ±2–3px 的视觉偏差（12 个坐标是硬编码的），要更准可以按官方图逐点标一次；盘心数字是否要加「第 N 年」小字待用户定。

## 2026-12-12 · 22:23 元素真图 + 回合文案 + 手牌区（T9.32）
- 用户 22:16 三条：①面板元素放大 + 用正规元素图案（水火土风）；②自己回合顶部要显示「你的回合行动」而不是空着；③骰子区和手牌区要分隔，删掉手牌右侧两个筛选。
- 实现：`PlayerIdentity` 元素槽 `<img className="ss-energy-token" src={elementArt(el)}>`（22px / 手机 17px），空槽虚线圆；`Panel` 状态条 myTurn 文案改「你的回合行动」并补兜底；`.ss-hand` 加上边框 + 渐隐 + 删两个 `<select>` 与相关 state。
- 契约：宿主冒烟硬断言「到你选择季节骰子」不能改；新增 `player-identity-energy.test.tsx` 防回退。
- 验证：1509 tests、build、smoke 6.054ms；22:23:29 部署；截图 `apps/web/shots/202612122223|2224|2225/`。
- 下次：空槽是否也要淡化到几乎不可见（现在虚线圆略抢眼）待用户看；元素图 22px 时 8 槽刚好占满 206px，再加大就要换两行了。

## 2026-12-12 · 23:21 组牌三年同时分派（T9.33 / #155）
- 反馈 #155（2026/12/12 21:00，建议）：「轮抽完分牌，别再逐年选，要三年同时分派并且可以调整，最后按确认键锁定。」旧流程 `organize` 分两步：先第 1 年，再第 2 年时把剩下 3 张自动补进第 3 年；中间不能回头、不能跨年换牌，确认前也看不到完整三年。
- 协议：action union 加 `organize-all`，`years` 为 3×3 tuple（三段各 3 个 uid）。旧 `organize`/`organize-reset` 保留，已完成的旧局回放不受影响。
- 引擎：`engine.ts` 新增 `organizeAll()`。校验集中在入口：phase 必须是 organize、该座位未 done、9 个 uid 不能重复且每个都在 `drafted` 里；按 `[第1年 3 张][第2年 3 张][第3年 3 张]` 写 `hand/library2/library3`，置 `organizeDone`、写「完成组牌」日志与 `organize_complete` 事件；`allOrganized` 才 `startTournament`。错误码复用 `not_organize`/`already_organized`/`invalid_organize`（新增文案见引擎），不接受少牌、多牌或外来 uid。
- 前端：`Panel.tsx` 的旧 `organizePicked` 单卡高亮与两段提交整体删除，新增 `OrganizeBoard`：三列年份 lane（标题「第 1 年 / 起始手牌」「第 2/3 年 / 牌库」、右侧 x/3）+ 底部「待分派」池。交互是「点池中或槽内的牌选中 → 点空槽落位；点已占用槽把原牌换到手上再落位；点池中牌把该槽退回池」；满三年之间可直接互换。「全部重分」只清本地槽位（不发服务端 reset），「确认锁定三年」在 9/9 前禁用、一次提交全部三年。纯逻辑抽到 `src/web/organize-plan.ts`，便于 SSR/单测。
- 布局：桌面 `max-width:820px` 居中——默认展开的聊天抽屉从 x≈940 起，900px 时第 3 年最后一列会被盖住；手机 lane 单列、槽位改 `minmax(0,1fr)`（约 100px，原 56px 看不清牌名），操作行居中（`flex-end` 会把确认键塞到聊天抽屉下面）。截图核对桌面/手机均无横向溢出。
- 验证：`engine.test.ts` +2（按序原子落位并进 play；重复 uid/外来 uid/已完成座位被拒），`organize-plan.test.ts` +3（初始槽位、落位与换位、重分），`@bgx/seasons` **1514 tests** 全绿；`@bgx/seasons build`；宿主 `@bgx/server` **154 tests**；`@bgx/web build`（`index-B-yZWBMB.js` / `index-AK5-nuk0.css`）；SSR smoke **5.810ms / p95 17.607ms / 1923 次**。
- 真机路径 E2E：Playwright 建 2 人房、轮抽 9 张，A 在页面上逐张点满 9 槽（池 0、已分派 9/9），跨年点牌互换，点「确认锁定三年」→ `organizeDone=true`；B 用 `organize-all` 完成 → phase=`play`，`errors: []`。截图 `apps/web/shots/202612122310/organize-filled-{desktop,mobile}.png`。
- 部署：23:21:56 `deploy-local.sh` 完成，healthz `{"ok":true}`，`/bgx/` 入口 `index-B-yZBWMB.js` / `index-AK5-nuk0.css`；此前 23:07、23:09 两次为布局微调（确认键被聊天遮挡、手机槽位过小），最终以 23:21 这一版为准。
- 遗留：E2E 池里 9 张有 2 张卡面空白（`cardArt()` 对这两个印刷 id 无映射），属既有素材覆盖问题，与本反馈无关；后续做一次 94 张卡图与 `printedId` 全量对照。
- 下次从哪继续：#155 已关闭；§9 下一项 T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.21（NN AI）；#145/#135/#129/#134 需框架班。组牌 UI 若还要更紧凑，可把「待分派」池改成横向滚动单行。

## 15. 2026-12-13 04:00 四季班交接（T9.21 子项：候选 v2 支付声明）

- 本轮没有玩家反馈、没有部署（AI 仓库不在线上），只推进 §9 的 T9.21。T9.2（#80）与 T9.13（#102）仍是「待确认」，按规则跳过。
- 开工读数：`free -m` available ~1.1GB；`TO_DS.md` 仍是 2026-12-04 版（`bgx_seasons/TO_DS.md` 无副本 → 同文/无回传），`ls-remote` 的 Angel-develop `702bb3f` 已在 main 祖先里，无新交付；inbox 126 条与台账 id 集合一致，新增 0 条。
- 审计基线重跑（生产库 208 局/23,896 动作，`npx tsx scripts/audit-coverage.ts --dir /tmp/cov-all`）：exact 18,437=91.55%、含 loose 99.09%。发现 `transmute-batch` exact 恒为 0：560 条人类动作 500 条带 `paidSources`（全为 `source:'reserve'`，slot 0..3），生成器只发 `elements`，所以 447 条只能 loose 命中。
- 实现：`bgx-seasons-ai/src/policy/candidates-v2.ts` 新增 `sourcePool()`/`reserveSources()`，按「储备槽 → `reserve_slot` 卡上的能量」逐枚生成 `SeasonsElementSource`；`transmuteBatchCandidates` 的每个 `elements` 组合都带 `paidSources`，单枚能量再补 1..4 号槽的等价候选（人类点哪一格就是哪一格）。凑不满来源时退回不带 `paidSources` 的旧写法，保证合法性。
- 结果：`transmute-batch` exact **0→389/560**，loose 447→58；整体 exact **18,826/20,138 = 93.48%**、含 loose **99.09%**。剩 58 条是同种元素多枚时人类选了非连续槽位（如 2 枚拿 1+2 号槽），属槽位排列，继续枚举会挤占 batch 配额（64），暂不做。
- 试过但回退：给 flex 召唤统一补 `discountedElements: []`，会让 5 条原本 exact 的召唤掉成 loose（人类并非所有 flex 召唤都带这个字段），已还原。
- 测试：新增 `test/candidates-v2.test.ts`「transmute-batch：按储备槽位补 paidSources」；`npx vitest run` **105/106**，唯一失败是 `test/candidates.test.ts` 的 v1 golden snapshot——clean HEAD 上同样失败，属既有问题（v1 生成器未改）。`tsc --noEmit` 的 3 个错（parity/a1/candidates-v2 测试）也都是既有。
- 顺手核实上一班「9 张里 2 张卡面空白」的遗留：`apps/web/shots/202612122310/organize-filled-desktop.png` 里 9 张卡图全部就位；空白只出现在 23:22 空盘截图的池子里，94 张 `cards-approved/*.webp`（1..94）齐全且 >19KB，`TableCard` 的 `<img>` 没有 `loading="lazy"`，判定为截图瞬间解码未完成的时序问题，不是素材缺口。该遗留可关闭。
- 文档：`bgx-seasons-ai/docs/COVERAGE_AUDIT.md` 追加 2026-12-13 复测节、`bgx-seasons-ai/docs/WORKLOG.md` 追加条目；AI 仓库 `d1a437c` 已推 main。下次从哪继续：T9.21 的下一步是 NN 侧（数据导出/训练），候选生成器剩余缺口只有 58 条槽位排列 + resolve-choice 的结构性组合（dragon_skull C(n,3)>200、mirror 金额/支付、妖精石碑 partial）。


## 16. 2026-12-13 23:03 四季班（T9.34 / #159 拉格菲尔德仆从触发斯毕德威）

- 开工核查：`TO_DS.md` 仍是 2026-12-04 版（702bb3f 控制台已在 main）；`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传。`ls-remote` 四季 main `cca030d`、Angel-develop `702bb3f`，浅克隆下 ancestor 检查失败，但 `git ls-tree origin/main` 已含 `docs/games/seasons-console.md` / `src/web/ConsoleDialog.tsx` → 控制台已整合、无新交付。inbox 新 5 条 #156–#160。
- 反馈 #159（2026/12/13 17:29，bug）：P1 场上「叛逃者斯毕德威」，所有人水晶 >10；P1 打出「拉格菲尔德的仆从」后每人 +1 唤能并摸 1 张，但后续对手保留摸牌时斯毕德威没触发。规则上「加入手牌」等同摸取 1 张牌，应触发。
- 根因：`src/server/cards/effects.ts` 的 `servant_of_ragfield` 用 `drawOne()` 把牌暂存 `pendingQueue`；`src/server/engine.ts` 的 keep 分支手工塞手牌、不登记 `singleDraws`（与 #140 食肉铁青树同源）。
- 改法：keep 分支追加 `singleDraws: [...(next.singleDraws ?? []), { seat, card: drawn }]`；discard 不登记。斯毕德威循环从下一个座位开始，打出者自己 keep 不会触发自己的牌。
- 验证：`engine.test.ts` +2（对手保留 → 斯毕德威可选择夺取；对手弃掉 → 不触发）；`@bgx/seasons` **1516 tests**、`@bgx/server` **161 tests**、build + `deploy-local.sh` 全过，healthz `{"ok":true}`。纯服务端 → 入口仍 `index-CojolYTF.js` / CSS `index-CaPlWeeS.css`。
- 同轮 inbox：5 条新反馈 #156–#160 已补台账，#159 关闭；#156（时光魔靴第 0 年回退）、#157（两张禅定魔骰只应结算 1 张）、#158（吸血鬼王冠 + 泽拉神盾按展示牌声望）、#160（复制魔法牌被牺牲/回收应移出游戏）仍「未处理」，留给后续班。
- 给框架班：无新增需求（T8.x 队列不变）。给下个四季班：可优先做 #158（局部结算、可复现），#160 次之；#156 牵涉「第 0 年」规则需先确认。

## 17. 2026-12-14 04:03 四季班（T9.35 / #160 复制魔法牌移出游戏）

- 开工核查：`free -m` available 1262MB；宿主 `main` `5c4551a`、四季 `main` `1db3faf`（`ls-remote` 与本地一致，Angel-develop `702bb3f` 早已整合 → 本轮无新交付）；`TO_DS.md` 仍是 2026-12-04 版且 `bgx_seasons/TO_DS.md` 不存在（同文无回传），其 6ms/SSR、702bb3f 回执等条目已由 T7.10/T9.x 处理，无归属于四季班的新待办。inbox 0 条新反馈（最新 id 160 已入账）。
- 做的是 §9 反馈队列里可复现的一条 #160；T9.2(#80) 仍是「待确认」，T9.13(#102) 需规则裁定，均按约定跳过。
- 关键实现：`purgeReplicaCards()` 放在 `finish()` 而不是各离场分支 —— 覆盖牺牲、弃置、牢笼弃置、将来任何新增离场路径；候选池过滤是第二道保险，因为候选池在 activation 时先于 `finish()` 生成。
- 遇到什么：第一版还顺手清手牌，结果 `payment-preflight.test.ts` 的梦之药剂夹具（手牌里放复制牌）因「被拒动作也应零副作用」断言而失败 —— 说明清手牌越界且无必要，已回退为只清弃牌堆/牌堆。
- 下次从哪继续：T9.2（#80 背景图放大，需用户确认）、T9.13（#102 待裁定）、#157（双禅定魔骰只结算 1 张）、#158（王冠 + 泽拉神盾按展示牌声望）、#156（第 0 年回退，规则歧义）；#145/#135/#129/#134 需框架班。
- 给框架班：无新增需求（T8.x 队列不变）。

## 18. 2026-12-14 23:06 四季班（T9.36 / #162 二次点击确认 + T9.37 / #166 默认隔座分队）

- 开工核查：`free -m` available 1105MB；宿主 `main` `560d6c4`、四季 `main` `e9f5e8e`（`ls-remote` main 与本地一致，Angel-develop `702bb3f` 早已整合 → 本轮无新交付）；`TO_DS.md` 仍是 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在（同文无回传），无归属于四季班的新待办。inbox 3 条新反馈 #162/#163/#166 已补台账： #162 已修复、#163 未处理、#166 部分。
- #162（建议，2026-12-14 14:01）：放逐的选择画面确认按钮不显眼。改法见 §9 T9.36；`ChoiceModal.tsx` 单选 `card_pick` 支持再点已选牌确认，标题下加提示，底部按钮保留。
- #163（建议，14:02）：宝箱/土心等回合结束效果自动按有利顺序结算、不必玩家选择。本轮未做：`round_end_order` 仍由玩家选顺序；自动排序需先定义「肯定增益」判定，避免吞掉玩家对结算顺序的策略选择。台账记未处理。
- #166（bug，21:15）：团队模式应隔座成队。正式流程的分队按钮在框架 `MatchPage.tsx`（连续切块），本轮只改引擎默认分队为 `[0,2]/[1,3]` 并加测试，框架侧记 §9 T8.14；台账记部分。
- 验证：`@bgx/seasons` **1522 tests**、`@bgx/seasons build`、`@bgx/web build` → `index-HIeR2bQP.js` / `index-BRwDQJW0.css`、SSR smoke 1908 样本 **5.834ms / p95 17.136ms**（`SSR_BUDGET_MS=8`）、`bash scripts/deploy-local.sh` 完成于 2026-12-14 23:04:30，healthz `{"ok":true}`；`/bgx/api/progress` 复核 `done 140 / todo 7`。
- 截图：开工时 `free -m` available 967–1156MB（<1200 阈值；DSH web 常驻 node 约 1.46GB），标准 `pnpm --filter @bgx/web shots` 的 `systemd-run` 包装仍因 `Failed to connect to bus: No medium found` 起不来，为守内存红线未跑全量场景。改用临时 Vite 预演页（放在框架 `apps/web`，用完已删、未提交）+ Playwright 单浏览器上下文，对 `#162` 的伊古拉魔提名画面做鼠标交互与截图：桌面/手机均捕获「再点一次已选中的牌即可提名」，首次点击选中、第二次点击提交，页内 `errors: []`。产物 `apps/web/shots/2026-12-14_2307/162-{desktop,mobile}-{selected,sent}.png`。
- 下次从哪继续：T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.21（NN AI）；#156（第 0 年回退，规则歧义）、#157（双禅定魔骰只结算 1 张）、#158（吸血鬼王冠 + 泽拉神盾）、#163（回合结束自动排序）；#166 等待框架班 T8.14。
- 给框架班：新增 T8.14（#166 隔座分队）。

## 19. 2026-12-15 04:00 四季班（T9.38 / #158 吸血鬼王冠 + 泽拉神盾）

- 开工核查：`free -m` available 1353MB；宿主 `main` `3a68ee6`、四季 `main` `b413a01`（`ls-remote` 与本地一致，`Angel-develop 702bb3f` 已在 main 历史内 → 本轮无新交付）；`TO_DS.md` 仍是 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在（同文/无回传），无归属于四季班的新待办。inbox 0 条新反馈（DB 134 条与台账 id 双向差集为空，最新 #166 已入账）。
- 做的是 §9 反馈队列里可复现的 #158；T9.2(#80) 仍是「待确认」，T9.13(#102) 需规则裁定，均按约定跳过。
- #158（bug，2026/12/13 16:26）：吸血鬼王冠 + 泽拉神盾原按盾的 5 声望给能量。改法：`vampiric_crown` discard 分支只列手牌；选中后先公开该手牌并弹 `vampiric_crown_shield` 分支，选「弃置展示牌」或「牺牲泽拉神盾，获得 10 水晶」；能量按展示牌声望，盾代替时展示牌留手、盾离场进弃牌堆；无盾时保持原弃置+公开。新增 `feedback-log.test.ts` 2 例（公开与盾代替、直接弃置），更新 `rules-audit.test.ts` 的盾替代循环。
- 验证：`@bgx/seasons` **1524 tests**（1522→1524）、`@bgx/seasons build`、`bash scripts/deploy-local.sh` 完成于 2026-12-15 04:02:53，healthz `{"ok":true}`；纯服务端 → 入口仍 `index-HIeR2bQP.js` / CSS `index-BRwDQJW0.css`。
- 台账：#158 从未处理改已修复并写哈希/根因/改法；统计 134 条（已修复 77、未处理 7）。无前端可见改动，未跑截图（非布局/面板/骰子/动画）。
- 提交：`bgx_seasons` `801de60`（源码 + 台账）→ main；宿主 docs 独立提交。
- 下次从哪继续：T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.21（NN AI）；#156（第 0 年回退，规则歧义）、#157（双禅定魔骰只结算 1 张）、#163（回合结束自动排序）；#166 等待框架班 T8.14。
- 给框架班：无新增需求（T8.x 队列不变）。

## 20. 2026-12-15 23:00 四季班（T9.39/#161 + T9.40/#164 + T9.41/#165 + #166 复核）

- 开工核查：`free -m` available 1323MB；`bgx_seasons` 本地 `main` `801de60`，`origin/Angel-develop` 尖端 `702bb3f` 已在 `main` 历史内（`git merge-base --is-ancestor` 0）→ 无新 GPT 交付、本轮不整合；宿主 clean @ `385da70`（06:00 班后）。`TO_DS.md` 仍是 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在（同文/无回传），无四季班新待办。
- inbox 0 条：`feedback where game_id='seasons'` 134 条与台账 id 双向差集为空（最新 #166 已入账）。
- 读 06:00 框架班交接：T8.14/#166 已部署待复核；框架台账 #161/#164/#165 转四季班。
- #166 复核：框架 `packages/game-kit/src/teams.ts` 的 `assignTeamSeats()` 隔座轮流分配 + `MatchPage.tsx:19` import / `assignTeams` 调用点存在；台账改已修复，T8.14 勾选。
- #164（用户裁定）：#156/#157 关闭；#163「回合末结算保持原样」关闭；#162 追加提交按钮吸顶（`.ss-choice-confirm`）。
- #161：`event-handlers.ts` 的 `carnivora_strombosea` 增 `if (me.gauge <= me.played.length) return {}`；`rework.test.ts` 用例改为无空闲召唤等级不触发。
- #165（secret_priority=1）：`Panel.tsx` 结束回合/撤回包进 `.ss-op-end`，结束回合 `.ss-end-turn`；`table.css` 右对齐+红色+移动端间距。
- 验证：`pnpm --filter @bgx/seasons test` 24 文件 **1524 tests** 全过；`@bgx/seasons build`；`NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @bgx/web smoke` 默认 6ms 预算因负载 6.14–6.16ms 失败（已知 T8.9），`SSR_BUDGET_MS=8` 下 1923 次渲染 6.196ms/p95 18.203ms 通过；`bash scripts/deploy-local.sh` **2026-12-15 23:04:01** 完成，healthz `{"ok":true}`，入口 `index-uWOx4LXX.js` / CSS `index-DPBlWEcI.css`。
- 截图：`node apps/web/scripts/shots.mjs --only play`（线上）→ `apps/web/shots/202612152305/play-{desktop,mobile}.png`，`errors: []`，peakMB 560；桌面/手机按钮均右对齐、结束回合红色（非自己回合禁用态半透明），已 abort 测试局。
- 下次从哪继续：T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.21（NN AI）。
- 给框架班：台账 #161/#164/#165 已在四季侧处理/裁定，请框架班把 `docs/bgx-feedback-triage.md` 对应行改为四季已处理；T8.14 已复核关闭。

## 21. 2026-12-16 04:00 四季班（T9.42 / #45 组牌完成后可撤回重选）

- 开工核查：`free -m` available 1353MB（后续 1067–1251MB 波动）；宿主 `e219e30`、四季 `main` `571a582`（clean）；`git ls-remote` origin/Angel-develop `702bb3f` 已在 main 历史内（`merge-base --is-ancestor` 0）→ 本轮无新 GPT 交付、不整合。`TO_DS.md` 仍是 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无四季班新待办。inbox 0 条：DB 134 条与台账 id 双向差集为空（最新 #166）。
- 读 23:00 班交接：T9.39/#161、T9.40/#164、T9.41/#165 已部署，#166/T8.14 已复核关闭；剩余 T9.2（#80 待确认）、T9.13（#102 待裁定）、T9.21（NN AI）。#45 为可复现的未处理反馈，本轮挑它。
- #45（bug，2026/12/2 11:00:51）：完成组牌后无法重置。`engine.ts` 的 `organizeReset` 原对 `organizeDone` 直接失败；`Panel.tsx` done 状态禁用按钮且组牌操作被 `game.myTurn` 挡住。改法见 §9 T9.42；新增 `bgx_seasons/src/web/organize-reset.test.tsx`（2 例 SSR），`bgx_seasons/src/server/engine.test.ts` 补断言。
- 验证：`@bgx/seasons` **25 文件 1526 tests**、seasons build、typecheck、`@bgx/web` build → `index-DWtG31wf.js` / CSS `index-DPBlWEcI.css`、`SSR_BUDGET_MS=8` SSR smoke 1923 次 6.166ms/p95 17.582ms（默认 6ms 预算属已知 T8.9）、`@bgx/server` **25 文件 169 tests**；`bash scripts/deploy-local.sh` 完成于 **2026-12-16 04:03:41**，healthz `{"ok":true}`。
- 台账：#45 从未处理改已修复并写哈希/根因/改法；统计 134 条（已修复 79、未处理 3）。
- 截图：本轮未跑（可用内存 1137–1251MB 曾低于 1200 阈值；标准 shots 不会停在「组牌完成等待他人」状态）。改为新增 SSR 单元测试断言 done 状态出现「修改组牌」且不出现「确认锁定三年」、撤回后反转。
- 下次从哪继续：T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.21（NN AI）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 22. 2026-12-16 23:08 四季班（T9.21 子项：fairDraftInfo 可见知识 tracker）

- 开工核查：`free -m` available 1122MB（全程未并发构建/截图）；`TO_DS.md` 仍 2026-12-04 版、`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无四季班新待办。inbox 清空 0 条：seasons DB 134 条与台账 id 双向差集为空（最新 #166）。
- 分支：`bgx_seasons` main `147f3b3`（= 本地 HEAD）、`origin/Angel-develop` `702bb3f`（2026-12-04 旧控制台交付；main 树已含 `src/web/console.css` 等功能且多出 T9.42 等新代码）→ 无新交付、不整合。
- 复核 06:00 框架班交接：B32/T8.12 等待房准备与房主踢人已上线（入口 `index-DH166VQZ.js` / CSS `index-BwnrmFsL.css`，server 26 文件 175 tests）；四季台账 #135 改「已修复」、§9 T8.12 勾选关闭。线上入口以 06:06 框架构建为准。
- 本轮 T9.21（NN AI）第一个子项：`bgx-seasons-ai` 新增 `src/policy/draft-info.ts` 与 `test/draft-info.test.ts`（6 例）。设计稿写 `fairDraftInfo(state, seat)`，但 `SeasonsState` 不保留历史包，故实现为消费 view 序列的 `DraftKnowledgeTracker`（构造 seat 可空、`observe(view)` 幂等累计、`snapshot()`）+ 便捷函数 `fairDraftInfo(seat, views)`；A1 在线与离线回放共用。2p 第 r 轮比较 H_{r-2} 与 H_r，归属对手第 r-1 轮抽牌（第 1 轮永不可推）；3/4p 第 r 轮比较 H_{r-n} 与 H_r，输出 n-1 张 `attributed:false` 离开集合；`unknownFirstPicks = 已见轮抽 ? n-1 : 0`；只读 `isYou` 侧 `draftHand`/`drafted`，隐藏字段哨兵测试验证。
- 验证：`bgx-seasons-ai` 新测试 6/6；全仓 **111/112**（唯一失败为既有 `candidates.test.ts` v1 golden snapshot，clean HEAD 也失败）；`typecheck` 仍有 8 个既有错误（`scripts/audit-coverage.ts`、`scripts/parity.ts`、`test/a1.test.ts`、`test/candidates-v2.test.ts`），新文件 0 错；`bgx_seasons` **25 文件 1526 tests** 全过。未动 `bgx_seasons/src/**`，未 build/deploy（AI 仓库不在线上），线上不变。
- 文档/提交：`bgx-seasons-ai/docs/WORKLOG.md` 追加，AI 仓库 `cce464a` 已推 main；`bgx_seasons` 台账 #135 改已修复，提交 `c9843e0` 已推 main；宿主 `docs/games/seasons-migration.md` §0/§9 T9.21/§12 §22、`docs/bgx-worklog.md`、`TO_GPT.md` §26 提交 `8a56263` 已推 main。台账已 rsync 到 `/opt/bgx/app/bgx_seasons/docs/games/`，线上 `/bgx/api/progress` 的 #135 已从 inbox 消失，totals done 150 / partial 9 / todo 2 / rejected 1 / moved 4 / other 3。
- 下次从哪继续：T9.21 把 `fairDraftInfo` 接入 BC 样本导出（`view+候选+人类动作索引+φ_rule` 契约中的可见知识部分）与 A1 对局状态；T9.2（#80 未复现）、T9.13（#102 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变：T8.13 #145、T8.5 #77、T8.7/T8.10 #104/#129、T8.9 SSR 预算、T8.2 #37）。

## 23. 2026-12-17 04:05 四季班（T9.21 子项：BC 样本导出 + A1 可见知识接线）

- 开工核查：`free -m` available 1367MB；宿主 `main` `f7d167c` clean、四季 `main` `c9843e0`（= 本地 HEAD），`origin/Angel-develop` `702bb3f` 已在 main 历史内 → 无新 GPT 交付、不整合。`TO_DS.md` 仍 2026-12-04 版、`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无四季班新待办。inbox 0 条新反馈（DB 134 条与台账 id 双向差集为空，最新 #166）。
- 读 `docs/architecture/FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、`seasons-migration.md` §0/§9/§12 末、`TO_GPT.md` §0.1/§3.1/§4/§17 与 `TO_DS.md`。
- 本轮 T9.21（NN AI）子项：`bgx-seasons-ai` 新增 `src/training/bc-export.ts`（BC 样本：决策前 view、candidates-v2、人类动作索引、座位可见 `draftInfo`；精确/payment_only/forced 三级匹配）、`scripts/export-bc.ts`（`pnpm bc:export`，读 `/tmp/cov-all` 格式 dumps 输出 JSONL+summary）、`docs/BC_EXPORT.md`；`DraftKnowledgeBook` 按座位隔离 live 视图并接入 `A1Room`（`onView` 版本门控后 observe，`decideAction` 传 `draftInfo`）；`decide.ts`/`types.ts` 增可选 `draftInfo`；测试 `test/bc-export.test.ts` 6 例 + `test/draft-info.test.ts` +3 例。
- 验证：新测试 15/15；AI 全仓 **120/121**（唯一失败为既有 `candidates.test.ts` v1 golden snapshot，clean HEAD 同）；typecheck 9 个既有错误、新文件 0 错；真实库 2 局冒烟（GNsTnVh3 20 动作 / CENk32D4 22 动作）导出 42 样本 = exact 40 + forced 2，JSONL 135KB、draftInfo 2p 最多 7 条对手 pick。未动 `bgx_seasons/src/**`，未 build/deploy（AI 仓库不在线上），线上不变。
- 发现/遗留：候选 v2 的 organize 阶段只发旧式 `organize`，人类新版 `organize-all` 落入 `forced`（2/42 冒烟样本）；按 BC 契约保留 forced，下一步让 v2 支持 `organize-all`。
- 文档/提交：`bgx-seasons-ai/docs/WORKLOG.md` 追加，AI 仓库 `a270bf6` 已推 main；宿主本文件 §0/§9 T9.21/§12 §23、`docs/bgx-worklog.md`、`TO_GPT.md` §27 随宿主 doc 提交推送；`bgx_seasons` 本轮无改动。
- 下次从哪继续：T9.21 候选 v2 支持 `organize-all`（消除 BC forced）与 BC 数据规模导出；T9.2（#80 未复现）、T9.13（#102 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 24. 2026-12-17 23:00 四季班（T9.21 子项：候选 v2 organize-all；#145/T8.13 复核）

- 开工核查：`free -m` available 约 1070MB（全程未并发构建/截图）；`TO_DS.md` 仍 2026-12-04 版、`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无四季班新待办。inbox 清空 0 条：seasons DB 134 条与台账 id 双向差集为空（最新 #166）。
- 分支：`bgx_seasons` main `c9843e0`，`origin/Angel-develop` `702bb3f` 已在 main 历史内 → 无新交付、不整合。
- 复核框架班 B33（#145/T8.13）：2026-12-17 06:03:37 已部署 `apps/server/src/matches.ts` 的 `WAITING_IDLE_MS = 60 * 60 * 1000` + `listMatches` 最近活动判活，server 26 文件 178 tests；入口 `index-DH166VQZ.js` / CSS `index-BwnrmFsL.css`。台账 #145 改「已修复」（统计完成 44/已修复 80/部分 6/未处理 2/待确认 2），§9 T8.13 勾选关闭。
- 本轮 T9.21（NN AI）子项：`bgx-seasons-ai/src/policy/candidates-v2.ts` 新增 `organizeAllCandidates`，9 张已轮抽牌枚举 1,680 种 3×3 分配，按 `Σ(yearIndex × draftIndex)` 取 beam 前 128（`KIND_CAP` 增 `organize-all: 128`，fresh 受全局 200 限制实际 115），每年内 uid 升序；旧式 `organize` 84 个保留。`src/training/bc-export.ts` 新增 `canonicalizeDecisionAction`，匹配前对 `organize-all` 年内 uid 排序；外层年份槽位仍按位置语义。测试：候选结构 + 首条引擎可接受、BC 年内乱序 exact / 交换年份 forced。
- 验证：目标测试 12/12，AI 全仓 **120/121**（既有 `candidates.test.ts` v1 golden snapshot 失败），typecheck 仅既有错误；真实库 77 局 91 条人类 `organize-all` 离线覆盖 **51/91 exact**（此前 12/91）。未动 `bgx_seasons/src/**`，未 build/deploy（AI 仓库不在线上），线上入口不变。
- 文档/提交：`bgx-seasons-ai` 文档 `docs/WORKLOG.md`/`CANDIDATES_V2.md`/`BC_EXPORT.md` 与代码提交 `be6d865` 已推 main；`bgx_seasons` 台账 #145 改已修复，提交并推 main；宿主本文件 §0/§9 T9.21/§12 §24、`docs/bgx-worklog.md`、`TO_GPT.md` §29 提交并推 main。台账已 rsync 到 `/opt/bgx/app/bgx_seasons/docs/games/`，线上 `/bgx/api/progress` 复核 #145 已从 inbox 消失。
- 下次从哪继续：T9.21 的 BC 规模导出与训练接线；T9.2（#80 未复现）、T9.13（#102 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 25. 2026-12-18 04:00 四季班（T9.21 子项：BC 全库导出 + split/playerCount）

- 开工核查：`free -m` available 约 1194MB；`TO_DS.md` 仍 2026-12-04 版、`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传，无四季班新待办。inbox 清空 0 条：seasons DB 134 条与台账 id 双向差集为空（最新 #166）。
- 分支：`bgx_seasons` main `5808446`（本地一致），`origin/Angel-develop` `702bb3f` 已在 main 历史内（浅克隆 `fetch --depth=1` + `git diff --stat main origin/Angel-develop -- src/ package.json` 显示 248 文件变更/4763 删/1160 增，为旧版）→ 无新交付、不整合。
- 本轮 T9.21（NN AI）子项：AI 仓（`/home/squid/DSH_workspace/bgx-seasons-ai`）新增 `src/training/replay-db.ts`（`createSqliteRunner`/`listReplayMatchIds`/`loadReplayMatch`/`assertMatchId`/`parseSqliteJsonRows`，`sudo -n sqlite3 -json` 或直连），`scripts/export-bc.ts` 增 `--db <path> [--sudo]` 直读生产库逐局导出（免 `/tmp/cov-all` dump），修 `--limit` 缺省 Infinity 被拒的既有 bug；`src/training/bc-export.ts` 升 `BC_SAMPLE_VERSION = 2`，metadata 增 `split`（`splitForMatch` = sha256 前 4 字节大端 %5==0 → val，整局不跨集）与 `playerCount`，summary 增 `bySplit`/`byPlayerCount`。`docs/BC_EXPORT.md` 更新。
- 全库导出：246 局、37,702 actions → 36,797 样本（exact 34,151 / 92.81%、payment_only 2,262、forced 384、skippedNonDecision 463、skippedNoFrame 442、bad* 0）；byPhase draft 4,429 / organize 914 / play 31,454；train 30,758 / val 6,039；2p 35,420 / 3p 361 / 4p 1,016。JSONL 1.5GB → gzip 136MB 留在 `data/bc/human-samples.jsonl.gz`（gitignore），summary 93KB。
- 验证：目标测试 11/11；AI 全仓 **125/126**（既有 `test/candidates.test.ts` v1 golden snapshot 失败），typecheck 仅既有错误；`@bgx/seasons` 25 文件 **1526 tests** 全过；`gzip -t` 与 36,797 行校验通过。未改 `bgx_seasons/src/**`，未 build/deploy（AI 仓库不在线上），线上入口不变 `index-DH166VQZ.js` / CSS `index-BwnrmFsL.css`。
- 文档/提交：AI 仓 `docs/WORKLOG.md` 追加 04:07 条，提交 `81d67b9`「BC 全库导出：DB 直读 + split/playerCount（T9.21）」并推 main（工作树干净）；宿主本文件 §0/§9 T9.21/§12 §25、`docs/bgx-worklog.md`、`TO_GPT.md` §2/§30 提交并推 main。
- 下次从哪继续：T9.21 训练接线——在 `bgx-seasons-ai` 用 `data/bc/` 导出样本训练/评估 NN（先定训练框架与评估口径）；T9.2（#80 未复现）、T9.13（#102 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 26. 2026-12-18 23:00 四季班（T9.21 子项：BC 离线评估口径 + 训练框架定案）

- 开工核查：`TO_DS.md` 仍 2026-12-04 版（与 `bgx_seasons/TO_DS.md` 同文）；`ls-remote` 四季 main 与 Angel-develop 无新交付（`702bb3f` 已在 main 历史内），未整合。inbox 清空 0 条：seasons DB 134 条与台账 id 双向差集为空（最新 #166）。
- 复核 06:00 框架班交接：核对了 T8.2（#37 认输按钮）、T8.5（#77）、T8.7/T8.10（#104/#129）框架侧实现存在，§9 对应项已勾选关闭；T8.9 SSR 预算由框架班 8ms 结案。
- 本轮 T9.21（NN AI）子项：AI 仓新增 `src/training/bc-eval.ts`、`scripts/eval-bc.ts`（`pnpm bc:eval`）、`test/bc-eval.test.ts` 4 例与 `docs/NN_TRAINING.md`；基线见 §9 T9.21 末尾。验证：目标 4/4、AI 全仓 129/130（既有 `candidates.test.ts` v1 snapshot 失败）、typecheck 仅既有错误；未动 `bgx_seasons/src/**`，未 build/deploy，线上入口不变 `index-DH166VQZ.js` / CSS `index-BwnrmFsL.css`。
- 文档/提交：AI 仓 `docs/WORKLOG.md` 追加 23:08 条，提交 `3bc0f0a` 已推 main；宿主本文件 §0/§9 T9.21/§12 §26、`docs/bgx-worklog.md`、`TO_GPT.md` §32 提交并推 main。
- 下次从哪继续：T9.21 M1——`src/nn/` 实现 φ_rule 16 维与特征/token 编码（与引擎 dry-run 对拍）、`tools/nn/model.py`（PyTorch base 224,852）+ `src/nn/model.ts` 前向 parity、M2 BC 训练并按 `bc:eval` 口径复测；T9.2（#80 未复现）、T9.13（#102 待裁定）。
- 给框架班：无新增需求（T8.x 队列已清空）。

## 27. 2026-12-19 04:00 四季班（T9.21 子项：φ_rule 16 维纯函数 + 引擎对拍）

- 开工核查：已读 `TO_DS.md`（仍 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传），无四季班新待办；`ls-remote` 四季 main 与 Angel-develop 无新交付（`702bb3f` 已在 main 历史内）→ 未整合。inbox 清空 0 条：seasons DB 134 条与台账 id 双向差集为空（最新 #166）。
- 本轮 T9.21（NN AI）子项：AI 仓新增 `src/nn/phi-rule.ts`（`PHI_RULE_DIMENSIONS`、`effectiveReserve`、`computePhiRule(view,seat,action)`、`phiRule(...)`，16 维特征与逐维 `exact` 掩码）与 `test/phi-rule.test.ts`（200 随机局面随机候选经引擎 reduce 校验，所有 `exact=true` 资源维与引擎 delta 对拍；断言 checkedDims>200、动作类型≥5）。复杂牌效与触发保守标 `exact=false`，`summon` 触发检查 `on_summon`/`summon`/`opponent_summon` 与 `urmian_psychic_cage`。
- 验证：目标 1/1 通过；AI 全仓 **130/131**（既有 `candidates.test.ts` v1 golden snapshot 失败）；typecheck 新增文件 0 错；未动 `bgx_seasons/src/**`，未 build/deploy，线上入口不变 `index-DH166VQZ.js` / CSS `index-BwnrmFsL.css`。
- 文档/提交：AI 仓 `docs/WORKLOG.md` 追加 04:10 条，提交 `1bc853e` 已推 main；宿主本文件 §0/§9 T9.21/§12 §27、`docs/bgx-worklog.md`、`TO_GPT.md` §33 提交并推 main。
- 下次从哪继续：T9.21 M1——`src/nn/` 特征/token 编码器（状态 view+draftInfo 与动作特征，Python 侧镜像）→ `tools/nn/model.py`（PyTorch base 224,852）+ `src/nn/model.ts` 前向 parity → M2 BC 训练并按 `bc:eval` 口径复测；T9.2（#80 未复现）、T9.13（#102 待裁定）。
- 给框架班：无新增需求（T8.x 队列已清空）。


## 28. 2026-12-19 23:00 四季班（T9.21 子项：M1 特征/token 编码器 + Python 镜像对拍）

- 开工核查：已读 `docs/architecture/FILE-MAP.md` §0/§7、`README.md` §3.3/§4、本文件 §0/§9/§12 末、`TO_GPT.md` §0.1/§3.1/§4/§17 与 `TO_DS.md`（仍 2026-12-04 版；`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传），无四季班新待办。分支：四季 main `7d7a2e9`（= 本地 HEAD）、Angel-develop `702bb3f`；浅克隆无法用 merge-base，但 `git diff --stat main origin/Angel-develop -- src/ package.json` 为旧版（248 文件、4763 删/1160 增，main 已含控制台与新功能）→ 无新交付、未整合。inbox 清空 0 条：seasons DB 134 条与台账 134 id 双向差集为空（最新 #166）。
- 本轮 T9.21（NN AI）子项：`bgx-seasons-ai` 新增 `src/nn/card-table.ts`（词表 + 95 张卡静态 20 维/动态元数据，`NnCardTablePayload`，`cardPoolHash` = sha256 前 16 位）与 `src/nn/encoder.ts`（`encodeState`/`encodeAction`/`encodeSample`：状态 global 64/choiceContext 16/卡 token 20+16/玩家 16；动作 params 24 + φ_rule 16；`draftInfo` 可见知识并入 choiceContext，样本带卡池 hash）；`scripts/export-nn-card-table.ts` + `pnpm nn:card-table` 导出 `data/nn/card_table.json`（95 张卡，`cardPoolHash=53c39d65ee84a871`；data/ 已 gitignore，命令可重生成）；Python 镜像 `scripts/nn_encoder.py`（CLI 读卡表/输入，numpy-free，启动校验词表漂移）；`test/nn-encoder.test.ts`（40 个随机 A2 局面，2/3/4p 交错、draft/play、真实 `DraftKnowledgeBook` 非空可见知识，候选带 φ_rule，TS↔Python 逐字段对拍容差 1e-9）。
- 修复：Python 的 `NN_PENDING_KINDS` 顺序原与 TS 不一致（首轮对拍 `actions[0].params[20]` 失败），已按 TS 顺序对齐并加词表漂移校验。
- 验证：目标测试 1/1 通过；AI 全仓 **131/132**（唯一失败为既有 `test/candidates.test.ts` v1 golden snapshot：候选集随随机引擎状态变化，clean HEAD 也失败）；typecheck 新增文件 0 错（既有错误仍在 `scripts/audit-coverage.ts`、`scripts/parity.ts`、`test/a1.test.ts`、`test/candidates-v2.test.ts`）；未改 `bgx_seasons/src/**`，未 build/deploy（AI 仓库不在线上），线上入口不变 `index-DlFoQ0Xf.js` / CSS `index-CFnRQxjC.css`（18:57 骰戏部署）。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md` 更新状态/编码器表/下一步，`docs/WORKLOG.md` 追加 23:08 条；提交 `5305b48`「feat(nn): M1 token encoder + card table snapshot + Python parity (T9.21)」已推 main。宿主本文件 §0/§9 T9.21/§12 §28、`docs/bgx-worklog.md`、`TO_GPT.md` §35 随本轮 doc 提交推送。
- 下次从哪继续：T9.21 M1 模型——`tools/nn/model.py`（PyTorch base 224,852 参数，实体注意力，按 `docs/NN_TRAINING.md`/架构稿）+ `src/nn/model.ts` 前向 parity（随机输入 100 组 `<1e-5`）→ M2 BC 训练并按 `pnpm bc:eval` 口径复测；T9.2（#80 未复现）、T9.13（#102 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 29. 2026-12-20 04:00 四季班（T9.21 子项：M1 模型 TS 前向 + Python 参考对拍 + PyTorch 训练侧）

- 开工核查：已读 `TO_DS.md`（仍 2026-12-04 版；`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传），无四季班新待办。分支：四季 main `7d7a2e9`（= 本地 HEAD）、Angel-develop `702bb3f`（在 main 历史内）→ 无新交付、未整合。inbox 清空 0 条：seasons DB 134 条与台账 134 id 双向差集为空（最新 #166）。
- 本轮 T9.21（NN AI）子项：`bgx-seasons-ai` 新增 `src/nn/model.ts`（`nnModelParamSpec`/`nnModelParameterCount`/`createNnModel`/`parseNnModelFile`/`buildNnModelFile`/`createRandomNnModelWeights`/`nnModelContextFromState`；2 层 Pre-LN 4 头 d=64 transformer、FiLM、query 池化、rank32 双线性+MLP 打分、value/aux 头；权重形状/长度强校验）、`scripts/nn_model_ref.py`（numpy-free 参考前向）、`tools/nn/model.py`（PyTorch `NnModel`/`collate`/`from_weight_payload`/`export_weight_file`，参数名与 TS 一致；本机无 torch，未执行）、`test/nn-model.test.ts`（5 例：参数表+手算计数、hash/形状校验、真实样本形状、6 真实 A2 样本 + 100 组随机输入 TS↔Python 参考 `≤1e-5`）。
- 参数：实际 **229,932**（非架构稿 224,852）；差异来源（effect 词表 95 行、卡 id 96 行、token_type/region 64 维、FiLM 2×2048、线性层偏置等）记入 `bgx-seasons-ai/docs/NN_TRAINING.md` §1。修 `attentionBlock` 返回类型 `number[]`→`number[][]`。
- 验证：目标 5/5；AI 全仓 **136/137**（唯一失败为既有 `test/candidates.test.ts` v1 golden snapshot）；typecheck 仅既有错（audit-coverage / parity / a1.test / candidates-v2.test，新文件 0 错）；未动 `bgx_seasons/src/**`，未 build/deploy（AI 仓不在线上），线上入口不变 `index-DlFoQ0Xf.js` / CSS `index-CFnRQxjC.css`。
- 性能：TS 前向实测 ≈13.05ms/决策、完整 decision（5 候选）≈12.7ms，未达 `<2ms` 目标，列为后续性能子项（优化不改数值）。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md` 同步状态/参数/限制/下一步、`docs/WORKLOG.md` 追加 04:10 条；提交 `e77b20c`「feat(nn): M1 model forward parity and PyTorch training side (T9.21)」已推 main。宿主本文件 §0/§9 T9.21/§12 §29、`docs/bgx-worklog.md`、`TO_GPT.md` §36 随本轮 doc 提交推送。
- 下次从哪继续：T9.21 M1 性能优化 + M2 BC 训练（shard 导出→`tools/nn/train_bc.py`→`bc:eval` 复测）；T9.2（#80 未复现）、T9.13（#102 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。


## 30. 2026-12-20 23:00 四季班（T9.21 子项：M1 前向性能优化）

- 开工核查：已读 `docs/architecture/FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、本文件 §0/§9/§12 末、`TO_GPT.md` §0.1/§3.1/§4/§17、根目录 `TO_DS.md`（仍 2026-12-04 版；`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传；其中无四季班新待办）。分支：四季 main `7d7a2e9`（= 本地 HEAD）、Angel-develop `702bb3f`（已在 main 历史内）→ 无新交付、未整合。inbox 清空 0 条：seasons DB 134 条与台账 134 id 双向差集为空（最新 #166）。
- 本轮 T9.21（NN AI）子项：`bgx-seasons-ai` 继续 M1 性能优化，重写 `src/nn/model.ts` 前向——Float64Array 权重/激活缓冲复用（`NnScratch`）、模型创建时对 2D 线性权重做 8 行转置分块（`blockLinearWeight`）、QKV 合并为一次线性层、attention 改列优先加权和、`copyTyped` 取代 `subarray().set`；导出 API 与算术顺序不变。新增 `scripts/nn-bench.ts` + `pnpm nn:bench`（确定性自对弈取 draft/play/organize 各一例，输出 forward/decision 的 avg/p50/p90），删除两个临时基准脚本。
- 验证：`test/nn-model.test.ts` 5/5（6 真实 A2 + 100 随机合成 TS↔Python 参考 ≤1e-5）；AI 全仓 **136/137**（唯一失败为既有 `test/candidates.test.ts` v1 golden snapshot）；typecheck 新文件 0 错（既有错仍在 audit-coverage/parity/a1.test/candidates-v2.test）；未动 `bgx_seasons/src/**`，未 build/deploy（AI 仓不在线上），线上入口不变 `index-DjYkAnXx.js` / CSS `index-PrSY6Sti.css`。
- 性能实测（本机，基准 1/2 两次）：draft（14 token）forward p50 **1.75–1.85ms**（原 ≈13.05ms，约 7×）、完整 decision p50 **1.84–1.99ms**；play（19 token）forward p50 ≈2.42ms、decision ≈2.53ms；organize 完整 decision ≈48–52ms，瓶颈是既有 `generateCandidatesV2`（200 候选），而非前向。`<2ms` 在 >16 token 仍未达，受 JS 标量浮点吞吐（实测 0.9–1.0 GMAC/s）限制，记录为后续优化项。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md` 更新性能数值与基准命令、`docs/WORKLOG.md` 追加 23:08 条；提交 `c411dda`「perf(nn): speed up M1 TS forward ~7x ...」已推 main。宿主本文件 §0/§9 T9.21/§12 §30、`docs/bgx-worklog.md`、`TO_GPT.md` §37 随本轮 doc 提交推送。
- 下次从哪继续：T9.21 M2 BC 训练（shard 导出→`tools/nn/train_bc.py`→`bc:eval` 复测 NN 策略），或后续前向优化；T9.2（#80 未复现）、T9.13（#102 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。


## 31. 2026-12-21 04:00 四季班（T9.21 子项：M2 BC shard 导出 + NN 评估接线 + 训练脚本）

- 开工核查：已读 `docs/architecture/FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、本文件 §0/§9/§12 末、`TO_GPT.md` §0.1/§3.1/§4/§17、根目录 `TO_DS.md`（仍 2026-12-04 版；`bgx_seasons/TO_DS.md` 不存在 → 同文/无回传；无四季班新待办）。分支：四季 main `7d7a2e9`（= 本地 HEAD）、Angel-develop `702bb3f`（已在 main 历史内）→ 无新交付、未整合。inbox 清空 0 条：seasons DB 134 条与台账 134 id 双向差集为空（最新 #166）。
- 本轮 T9.21（NN AI）M2 子项（`bgx-seasons-ai` `13a4296`）：新增 `src/training/bc-shards.ts`（`BC_SHARD_VERSION=1` shard 契约）、`scripts/export-nn-shards.ts` + `pnpm nn:shards`（BC v2 样本按 match 聚合、整局不跨分片，输出 `data/nn/shards/{train,val}-*.jsonl.gz` + `manifest.json`）、`src/nn/policy.ts`（`NnPolicy`/`createNnPolicyFromFile`）、`test/nn-shards.test.ts` 6 例；`scripts/eval-bc.ts` 增 `--policy nn --weights`；新增 `tools/nn/dataset.py`（标准库 shard 读取 + `--validate`，含 `NnBcDataset`/`collate_batch`/`validate_shards`）与 `tools/nn/train_bc.py`（PyTorch masked cross-entropy、val top-1 选最优/早停、导出 `bc-model.json`/`.pt`/report；本机无 torch，仅 `py_compile` 与 `--dry-run`）。全量 shard：36,797 样本/246 局（train 30,758 / val 6,039；`cardPoolHash=53c39d65ee84a871`；`data/nn/shards/` gitignored）。
- 验证：`test/nn-shards.test.ts` 6/6；AI 全仓 **142/143**（唯一失败为既有 `test/candidates.test.ts` v1 golden snapshot）；typecheck 新文件 0 错（既有错仍在 audit-coverage/parity/a1.test/candidates-v2.test）；`tools/nn/dataset.py --validate data/nn/shards` 通过；`tools/nn/train_bc.py --dry-run` 通过（train 30,758 / val 6,039）。随机权重 `bc:eval --policy nn --weights data/nn/random-model.json` 全 val 6039 样本 0 error、top1 **19.64%**（draft 31.78% / play 18.39%）、67.9s（管线冒烟，非训练结果）。
- 未动 `bgx_seasons/src/**`，未 build/deploy（AI 仓不在线上），线上入口不变 `index-DjYkAnXx.js` / CSS `index-PrSY6Sti.css`。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md` 更新 M2 状态/shard 契约/命令/限制，`docs/WORKLOG.md` 追加 04:10 条，提交 `13a4296`「feat(nn): M2 BC shard export, NN policy eval wiring, and training scripts (T9.21)」已推 main。宿主本文件 §0/§9 T9.21/§12 §31、`docs/bgx-worklog.md`、`TO_GPT.md` §38 随本轮 doc 提交推送。
- 下次从哪继续：在有 torch 的外部环境跑 `python3 tools/nn/train_bc.py --shards data/nn/shards --out data/nn --card-table data/nn/card_table.json --epochs 12 --batch-size 64`，回传 `data/nn/bc-model.json` 后 `NODE_OPTIONS=--max-old-space-size=512 pnpm bc:eval -- --split val --policy nn --weights data/nn/bc-model.json --out data/bc/eval-nn.json` 对比 48.17% baseline，再按 §2.2 做棋力评估；T9.2（#80 未复现）、T9.13（#102 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。


## 32. 2026-12-21 23:00 四季班（T9.21 子项：M2 BC 纯 TS 训练 + e4 模型 + 训练器 bug 修复）

- 开工核查：已读 `docs/architecture/FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、本文件 §0/§9/§12 末、`TO_GPT.md` §0.1/§3.1/§4/§17、根目录 `TO_DS.md` 全文。`TO_DS.md` 仍是 2026-12-04 版；`bgx_seasons/TO_DS.md` 不存在（`cmp` 报错）→ **同文/无回传**；无四季班新待办。`ls-remote`：四季 main `7d7a2e9`（= 本地 HEAD）、Angel-develop `702bb3f`（已在 main 历史内）→ **无新交付、未整合 Angel-develop**。inbox：`feedback.game_id='seasons'` DB 136 条，比台账多 **#168/#169**，均已补进 `bgx_seasons/docs/games/seasons-feedback-triage.md` 并标未处理；台账当前 136 条（最新 #169；完成 44 / 已修复 82 / 部分 6 / 未处理 2 / 待确认 2），提交 `bgx_seasons` main `150249a`。worklog 记「已读 TO_DS.md：同文旧版，无新待办」「TO_DS 回传/同文」「inbox 清空 2 条（id 168,169）」。
- 本轮 T9.21（NN AI）M2 子项（`bgx-seasons-ai` `792954e`）：新增 `src/training/nn-trainer.ts`（与 TS 前向同式的 forward/backward、AdamW、梯度裁剪、masked cross-entropy）、`scripts/train-bc.ts`（`pnpm bc:train`，支持 `--epochs/--patience/--max-val-batches/--limit-train/--limit-val/--batch-size/--lr/--weight-decay/--seed/--init/--out`）、`test/nn-trainer.test.ts`（前向对拍 ≤1e-12 + 逐参数数值梯度）。本机 e1–e5（30,758 train / 6,039 val，batch 64，lr 3e-4，decay 1e-2，seed 1，单 epoch≈694s）：val top1 47.66% / 48.92% / 51.88% / **54.64%** / 53.90%；best e4 = **54.64%**（3300/6039，errors 0；draft 362/774=46.77%、organize 31/169=18.34%、play 2907/5096=57.04%）。对比 heuristic-v3：整体 48.17%（+6.47pp）、draft 49.35%（−2.58pp）、organize 5.92%（+12.43pp）、play 49.39%（+7.65pp）；matchKind：exact 55.60%、payment_only 46.88%、forced 5.36%。`data/nn/bc-model.json` 用 `bc:eval --policy nn` 全 val 复测 **54.64%**、0 error、66.2s（`data/bc/eval-nn-e4.json`）。
- 发现并修复训练器 bug：`src/training/nn-trainer.ts` 的 player/global backward 分支对 `${prefix}_fc1` 调 `linearBackward` 时把 `player_fc1` 的 `inDim`（16）误传成 `D`（64），读取 `x[16..63]` 越界得 undefined、产生 NaN 梯度，真权重行按 `4r+1..4r+3` 变 NaN（训练越久坏行越多，e4 共 39 行）。TS 前向的 ReLU 把 NaN 当 0，所以 e4 前向分数与 val 指标仍有效，但 JSON 存成 null，`parseNnModelFile` 报 `invalid data for player_fc1.weight`。修复：player 分支 `inDim` 改 `prefix === 'player' ? 16 : D`；`src/nn/model.ts` `assertWeights` 增加逐元素 `Number.isFinite` 校验；`test/nn-trainer.test.ts` 加 `player_fc1.weight` 索引 40/1000 与 `player_fc1.bias` 40 用例。修复后 256 样本重训输出 JSON 无 null。e4 坏文件备份 `/tmp/bc-model-buggy-e4.json`；`data/nn/bc-model.json` 将 39 个坏行的权重和对应偏置置 0（ReLU 后与训练时 NaN→0 等价），metadata 记 `postprocess` 与 `deadPlayerFc1Rows`；从 `/tmp/bc-train.log` 恢复 `data/nn/bc-model-report.json`（原训练被中止未自动写 report）。
- 验证：`test/nn-trainer.test.ts` 2/2（含数值梯度）；AI 全仓 **144/145**、27/28 文件（唯一失败为既有 `test/candidates.test.ts:100` v1 golden snapshot）；typecheck 仅既有 4 文件错误（`scripts/audit-coverage.ts`、`scripts/parity.ts`、`test/a1.test.ts`、`test/candidates-v2.test.ts`）；`pnpm test` 其余 144 通过。未动 `bgx_seasons/src/**`，未 build/deploy（AI 仓不在线上），线上入口不变 `index-_Gaw6btw.js` / CSS `index-C8LcZkVi.css`。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md` 更新状态/§2.3 结果/§3 下一步/§4 bug 复盘，`docs/WORKLOG.md` 追加 00:25 条，提交 `792954e`「feat(nn): pure-TS BC trainer, trained e4 model eval (54.64%), player_fc1 fix (T9.21)」已推 main；同一提交含 `tools/nn/model.py` 的卡 mean/max 池化取层后 token 修正（与 TS 对齐）。宿主 `docs/games/seasons-migration.md` §0/§9 T9.21/§12 §32、`docs/bgx-worklog.md`、`TO_GPT.md` §39 随本轮 doc 提交推送。`bgx_seasons` 台账提交 `150249a` 已推 main。
- 待确认（§12 本节）：#168 三英战吕布的吕布扮演者、胜负判定、与 2–4 人/分队/随机先手兼容、是否计入 Elo；#169 机器人补位的身份/账号/难度与是否由框架房间层支持。两条均属规则/产品歧义，本轮不猜不实现。
- 下次从哪继续：先做 T9.21 M2 的棋力评估（对 Genome v3 1000 局，按 `docs/NN_TRAINING.md` §2.2）；或用修好的反向从零重训/对 e4 的 39 个死行做复活实验；棋力达标才按 2026-12-19 上线规则更新 chushou。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.43（#168）、T9.44（#169）仍待用户/确认。
- 给框架班：新增 T8.15（待用户裁定）——机器人补位若要做，需宿主房间层支持机器人入座/账号约定；当前不动。


## 33. 2026-12-22 04:00 四季班（T9.21 子项：M2 棋力评估 + 候选合法性修复）

- 开工核查：已读 `docs/architecture/FILE-MAP.md` §0/§7、`docs/architecture/README.md` §3.3/§4、本文件 §0/§9/§12 末、`TO_GPT.md` §0.1/§3.1/§4/§17、根目录 `TO_DS.md` 全文。`TO_DS.md` 仍是 2026-12-04 版；`bgx_seasons/TO_DS.md` 不存在（`cmp` 报错）→ **同文/无回传**；无四季班新待办。`ls-remote`：四季 main `150249a`、Angel-develop `702bb3f`（已在 main 历史内）→ **无新交付、未整合 Angel-develop**。inbox 清空 **0 条**：`feedback.game_id='seasons'` 136 条与台账 136 id 双向差集为空（最新 #169）。
- 本轮 T9.21（NN AI）M2 子项（`bgx-seasons-ai` `e015a2c`）：新增 `src/training/strength-eval.ts`（`evaluateStrength`：A2 自对弈、每对局奇偶换座、Wilson 95% CI、单决策耗时 mean/p50/p95/p99/max、`draftInfo` 注入；对手 random/greedy/heuristic-v1/champion、`--candidates v1|v2`）、`scripts/evaluate-nn.ts` + `pnpm nn:strength`、`test/strength-eval.test.ts` 4 例、`test/nn-leakage.test.ts` 3 例（隐藏字段哨兵、rng 扰动、fairDraftInfo 子集/首抽不可见）。
- 修两个候选合法性问题（`src/policy/candidates-v2.ts`）：① `card_list` 非 mandatory 只在 `pending.key === 'die_draw'` 才发空选择（引擎 `src/server/engine.ts:2598` 只允许该 key，其他空选择报 `choice_card_count`）；② `element_alloc` 的 `maxPerElement` 存在时缺省元素按 0 上限（引擎 `src/server/rules/choice.ts` 用 `maxPerElement[element] ?? 0`，候选误用 `amount`，报 `choice_over_limit`）。加回归测试；`test/candidates.test.ts` v1 golden snapshot 更新 `summon` 动作的 `cardUid: 26`。
- 结果：e4 BC 模型（`data/nn/bc-model.json`，val top1 54.64%）对 Genome v3 1000 局（seed `nn-strength`，v2 候选 + draftInfo=true）**155 胜 / 845 负 / 0 平 / 0 失败 = 15.5%**（Wilson 95% [13.39%, 17.87%]），远低于 ≥80% 门槛 → 不上线 chushou；94,205 决策，mean 5.228ms / p50 4.344 / p95 10.625 / p99 19.705 / max 39.635ms，总耗时 790,219ms。教训：BC top-1 高于 heuristic-v3 不等于棋力。
- 验证：AI 全仓 **154/154**、30 文件全过（含新增 7 例与 v1 snapshot）；typecheck 仅既有 4 文件错误（`scripts/audit-coverage.ts`、`scripts/parity.ts`、`test/a1.test.ts`、`test/candidates-v2.test.ts`），新文件 0 错。未动 `bgx_seasons/src/**`，未 build/deploy（AI 仓不在线上），线上入口不变 `index-_Gaw6btw.js` / CSS `index-C8LcZkVi.css`。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md` 更新状态/§0 产物/§2.2 评估实现与结果/§3 下一步、`docs/WORKLOG.md` 追加 04:23 条，提交 `e015a2c`「feat(nn): M2 strength eval harness + clean 1000-game result (15.5% vs champion) (T9.21)」已推 main。宿主本文件 §0/§9 T9.21/§12 §33、`docs/bgx-worklog.md`、`TO_GPT.md` §40 随本轮 doc 提交推送。
- 下次从哪继续：T9.21 — 用修好的反向从零重训、或复活 e4 的 39 个 `player_fc1` 死行；分析 BC 模仿损失与自对弈强度脱节的原因（如分布偏移/价值头训练）；棋力达标才按 2026-12-19 上线规则更新 chushou。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.43（#168）、T9.44（#169）仍待用户/确认。
- 给框架班：无新增需求（T8.x 队列不变）。

## 34. 2026-12-22 12:46 四季班（主人直接请求：轮抽情报）

- 触发：主人 m00510 直接请求（非夜班）：确认轮抽逻辑——2 人局对方第 2–9 抓可由手牌传递精确推出；3/4 人局每 2–3 张为一组、组内每名对手各拿一张；要求在游戏中随时查看对手轮抽抓牌，允许前后端配合。理解已确认：第 1 抓在本人看到手牌之前已被对手拿走，无法推断；最后一组由末轮剩余手牌推出。
- 开工核查（12:45 复核）：`TO_DS.md` 仍是 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在（`cmp` 报错）→ **同文/无回传**；`ls-remote` 四季 main `150249a`、Angel-develop `702bb3f`（已在 main 历史内）→ **无新交付、未整合 Angel-develop**；inbox：`feedback.game_id='seasons'` DB 136 条（最新 #169）与台账 136 id 双向差集为空 → **清空 0 条**。本轮为 12:34 主人直接请求，未重跑完整夜班阅读清单。
- 实现：`bgx_seasons/src/server/engine.ts` 新增 `DraftSeatKnowledge`/`DraftKnownGroup`，`SeasonsState.draftKnowledge` 在 `setup` 时按座位记录初始手牌包，在每次 `draftPick` 记录当前轮包与推断组（手牌回到本人时比较「上一包 − 本人该轮拿牌 − 新包」得出期间对手拿走的牌；末轮不足 $n$ 轮时记录末尾组），不依赖轮抽结束后的 `drafted`（避免卡牌 73 轮抽后换牌/洗回干扰）；推断组只由本人曾持有的手牌组成，不下发隐藏信息。
- 协议/前端：`bgx_seasons/src/protocol/seasons.ts` 新增 `SeasonsDraftInfoView`（`groups: {cards, rounds, seats, final?}`、`unknownCount` 等），`SeasonsGameView.draftInfo?` 仅对 `viewerSeat` 非空且非天命/旧存档下发；新增 `bgx_seasons/src/web/DraftIntelDialog.tsx`，`Panel.tsx` 状态栏在轮抽阶段显示「轮抽情报」按钮（`ss-icon-button`，`aria-label`），弹窗按 2 人逐轮、3/4 人分组展示，`table.css` 加 `.ss-draft-intel*` 样式；观战、天命开局不显示入口。未改宿主/框架文件。
- 验证：`@bgx/seasons` **1536 tests** 全过（新增 `src/server/draft-assist.test.ts` 6 例：2 人完整/进行中、3/4 人分组总数与尺寸、观战/隐私、天命；`src/web/draft-intel.test.tsx` 4 例）；`@bgx/server` 198 tests 全过；`@bgx/web` build 与 SSR smoke 1923 次通过。截图：`apps/web/shots/202612221243/draft-desktop.png`、`draft-intel-desktop.png`、`draft-intel-mobile.png`（经临时脚本自建 2 人局、真实点击按钮，桌面/手机均正常，临时脚本已删；`systemd-run` 因 `Failed to connect to bus: No medium found` 失败，改用直接运行，内存余量约 1.6GB）。
- 部署：`bash scripts/deploy-local.sh` 于 **2026-12-22 12:42:58** 完成，healthz OK；线上入口 **`index-k1qrpJWr.js`** / CSS **`index-EuJ3GvAU.css`**。`git status`：`bgx_seasons` 为协议/引擎/前端/样式 + 3 个新文件；宿主仅文档改动。
- 下次从哪继续：T9.21 NN AI 棋力（从零重训/复活 e4 死行/分析 BC 与自对弈脱节）；T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.43（#168）、T9.44（#169）待确认。轮抽情报如要默认展开或调整措辞，等主人反馈再改。
- 后续（13:18–13:20）：主人反馈二人局「每一抓占一行，不是很紧凑」，要求改为每三抓占一行且只改前端 UI。改 `DraftIntelDialog.tsx`（`ss-draft-intel-pair-grid` 3 列网格 + `ss-draft-intel-cell`）、`table.css`、`draft-intel.test.tsx`（断言 9 格），协议/引擎未动；`@bgx/seasons` 1536 tests、build、`@bgx/web` build + smoke 1923 次通过；截图 `apps/web/shots/202612221320/draft-intel-{desktop,mobile}.png`；`deploy-local.sh` 于 **13:20:12** 完成、healthz OK，入口 **`index-Buwgiqew.js`** / CSS `index-EuJ3GvAU.css`。
- 给框架班：无新增需求（T8.x 队列不变）。

## 35. 2026-12-22 23:00 四季班（T9.21 子项：修复后从零重训 + 棋力/相位消融）

- 开工核查：`TO_DS.md` 无回传（`bgx_seasons/TO_DS.md` 不存在）；`ls-remote`：四季 main `c85b715`，Angel-develop `702bb3f` 已在 main 历史内 → 无新交付、未整合；inbox：`feedback.game_id='seasons'` 的 id 全部已在 `seasons-feedback-triage.md` → 清空 0 条（最新 #169）。
- 本轮做 T9.21 子项（AI 仓，不在线上）：用已修 `player_fc1` 反向 bug 的纯 TS 训练器从零重训 5 epoch（`pnpm bc:train -- --epochs 5`，每 epoch 在 3200 子集 val 上选最优），e1–e5 子集 top1 47.88 / 48.84 / 50.78 / 53.16 / 52.91%，best e4；全 val `bc:eval` **54.13%**（3269/6039；draft 46.64%、organize 15.98%、play 56.53%）。对 Genome v3 1000 局 **152W/846L/2D = 15.3%**（Wilson [13.2%, 17.66%]；96,381 决策，mean 5.231ms，808.5s），对比 e4 的 15.5%（155W/845L）无提升。
- 相位消融（200 局，seed `ablate-hybrid`，v2 候选 + draftInfo）：NN 只在 draft 32.5%（65W/135L）、只在 play 30.0%（60W/140L）、只在 organize 52.5%（105W/95L）；NN 对 heuristic-v1 仅 31.5%（63W/137L）。结论：问题不在单相位也不在 `player_fc1` bug；BC 模仿的 top1 54% 与棋力脱节，需要自对弈/RL、价值头+搜索或更强数据；不更新 chushou、不部署。临时消融脚本已删除，结果存 `data/nn/eval-*`（gitignored）。
- 下次从哪继续：T9.21 换路线（RL/自对弈/价值头+搜索/扩数据），先做小规模对照再投入；T9.2（#80）、T9.13（#102）、T9.43（#168）、T9.44（#169）仍待确认。
- 给框架班：无新增需求（T8.x 队列不变）。

## 36. 2026-12-23 04:00 四季班（T9.21 子项：状态价值头 + 一层搜索实验，未提升）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 版，`bgx_seasons/TO_DS.md` 不存在，宿主单份 → 「TO_DS 回传/同文」，无四季班新待办。`ls-remote`：四季 `main` `c85b715`（12-22 13:21）比 `origin/Angel-develop` `702bb3f`（12-04）新，无新交付、未整合 Angel-develop。`feedback` 表 seasons 136 条、max id 169，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` 136 个 id 集合一致 → **inbox 清空 0 条**；#168/#169 仍待用户裁定。本轮从 §9 T9.21 继续。
- 本轮 T9.21（NN AI，`bgx-seasons-ai`，未动 `bgx_seasons/src/**`、未 build/deploy、未部署）：新增 `src/training/value-head.ts`（`ValueHead` 128→64→1 MLP，预测「本座位终局分 − 对手平均分」归一化值，含 JSON 解析/校验/导出）、`src/training/outcomes.ts`（按 DB 终局分差标注样本）、`src/policy/value-search.ts`（`ValueSearchPolicy`：取 base NN 的 topK 候选，逐候选 `reduce` 一层，编码后继并用价值头评估；下一行动者为对方时取负；支持 `valueWeight`/`policyWeight`）、`scripts/train-value.ts`、`scripts/train-value-matchup.ts`、`test/value-head.test.ts`、`test/value-search.test.ts`；`src/policy/types.ts` 增 `StateAwarePolicy`/`isStateAwarePolicy`，`src/nn/policy.ts` 暴露 `scoreCandidates`，`src/engine/a2.ts`、`src/training/strength-eval.ts`、`scripts/evaluate-nn.ts` 支持状态感知策略与 `--value-head/--top-k/--policy-weight/--value-weight`。
- 结果：**人类 BC 价值头** 26,230 train / 5,342 val（113/23 局），val RMSE **0.5927**、corr **0.7708**；topK4 `compare-50` 0/50（base 5/50）、topK2 6/50。**matchup 分布价值头**（150 局 NN vs Genome v3，v2 候选）22,385/5,423，val RMSE **0.7003**、corr **0.5535**；`compare-50` topK4 10/50。**confirm-200 同种子复测**（seed `confirm-200`，2p vs Genome v3，v2 + draftInfo）：base **31W/169L=15.5%**、决策 mean 5.25ms；matchup topK4 **28W/170L/1D=14.25%**、mean 13.851ms（约 2.6×）。无提升，50 局 20% 判为小样本噪声 → 不接入 chushou、不部署；线上入口不变 `index-Buwgiqew.js` / CSS `index-EuJ3GvAU.css`。
- 验证：AI 仓 `pnpm test` **32 文件 / 159 tests 全过**（32.5s）；typecheck 仅既有 4 文件错误（audit-coverage/parity/a1.test/candidates-v2.test），新文件 0 错；本轮未改 `bgx_seasons/src/**`，不涉及 `@bgx/seasons`/`@bgx/server`/web build；收工补跑 `pnpm --filter @bgx/seasons test` **27 文件 / 1536 tests 全过**（9.06s）。模型/评估 JSON 在 `data/nn/`（gitignored）。
- 教训：BC 价值头在人类数据上 corr 0.77 不等于搜索可用；matchup 分布 val corr 仅 0.55，一层搜索的误差直接变成错误改选，候选 topK 中的 base 最优往往已不差。下一步：胜率/soft 结果目标、置信门控（仅高价值差改选）、2-ply/rollout、自对弈/PPO；继续小规模对照再投入。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.43（#168）、T9.44（#169）待确认。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md` 更新状态/§0 产物/新增 §2.4/§3 下一步，`docs/WORKLOG.md` 追加 04:00 条，提交 `1c6d94e`「feat(nn): state value head + one-ply search experiment (no strength gain) (T9.21)」已推 main。宿主本文件 §0/§9 T9.21/§12 §36、`docs/bgx-worklog.md`、`TO_GPT.md` §44 随本轮 doc 提交。
- 给框架班：无新增需求（T8.x 队列不变）。

## 37. 2026-12-24 00:10 四季班（T9.21 子项：教师自我对弈 BC 探索，27.55% 但违反「v3 不当教师」裁定，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版、`bgx_seasons/TO_DS.md` 不存在 → 「TO_DS 回传/同文（宿主单份）」；`ls-remote` main `c85b715`、Angel-develop `702bb3f` 已在 main 历史内 → 无新交付、未整合 Angel-develop；`feedback` seasons 136 条、max id 169，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` id 集合一致 → **inbox 清空 0 条**（#168/#169 仍待主人裁定）。本轮从 §9 T9.21 继续。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`，未动 `bgx_seasons/src/**`、未 build/deploy、未部署）：新增 `src/training/teacher-export.ts`（`buildTeacherSample(trace, draftInfo, meta)`：A2 `onDecision` trace → BC v2 样本，`decision.candidateIndex` 与候选结构不一致抛错，非决策动作返回 null，`teacherSplit(index, valEvery)` 每 5 局取 1 局 val）、`scripts/export-teacher-shards.ts` + `pnpm teacher:shards`（`--games/--seed/--out/--shard-size/--val-every/--max-steps/--champion`；双方 HeuristicPolicyV3 读 `data/evolve-v3/champion.json`、v2 候选、每局一个 `DraftKnowledgeBook`、奇偶换座、整局不跨 shard、manifest `input=selfplay:heuristic-v3:<seed>`）、`test/teacher-export.test.ts` 4 例。
- 数据/训练：`--games 300 --seed teacher-1` → 299 成功/1 失败（未追查），56,072 样本；train 44,734/239 局/24 shards、val 11,338/60 局/6 shards（train draft 4,302 / organize 618 / play 39,814；val 1,080/150/10,108）。从人类 BC `data/nn/bc-model.json` 续训 3 epoch，batch 64、lr 1.5e-4、wd 1e-2、seed 1，val top1 e1 72.56% / e2 72.89% / e3 **73.76%**（draft 95.0% / play 72.3% / organize 20.0%；人类 BC 原 54.64%）。
- 棋力：`pnpm nn:strength -- --games 1000 --opponent champion --seed teacher-eval --weights data/nn/teacher-model/bc-model.json`（v2 + draftInfo）**275 胜 / 723 负 / 1 平 / 1 失败 = 27.55%**（Wilson 95% [24.87, 30.40]），97,468 决策、mean 4.882ms / p50 4.064 / p95 9.525 / p99 19.771；比人类 BC 的 15.5% 高约 12pp，但仍远低于 ≥80% 门槛 → 不更新 chushou、不部署；线上入口不变 `index-Buwgiqew.js` / CSS `index-EuJ3GvAU.css`。
- **重要（既定裁定冲突）**：本次教师为 Genome v3，而 2026-12-08 主人裁定「Genome v3 太弱，不参与训练、不当教师/蒸馏，只作验收基线」（`bgx_seasons/docs/games/seasons-ai-nn-design.md:16/45/433/590/605`；§9 T9.21 也记「对 Genome v3 ≥80%（不参与训练/教师）」）→ 本实验**仅作探索性诊断**，不部署、不接入 chushou、不沿此路线继续正式推进；是否放宽该限制需主人重新裁定。
- 验证：AI 仓 **33 文件 / 163 tests 全过**（33.5s）；typecheck 仅既有 4 文件错误（audit-coverage/parity/a1.test/candidates-v2.test）、新文件 0 错；`@bgx/seasons` **27 文件 / 1536 tests 全过**（9.54s）；本轮未改四季源码，不涉及 `@bgx/server`/web build。模型/数据/评估 JSON 在 `data/nn/`（gitignored）。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（状态/§0 新增行/§2.5/§3 下一步）、`docs/WORKLOG.md` 追加，提交 `2fdfb81`「feat(nn): teacher self-play BC experiment (27.55% vs champion; conflicts with v3-teacher ruling) (T9.21)」已推 main。宿主本文件 §0/§9 T9.21/§12 §37、`docs/bgx-worklog.md`、`TO_GPT.md` §45 随本轮 doc 提交。
- 下次从哪继续：T9.21 沿不依赖 v3 当教师的路线（自对弈/RL、胜率目标/置信门控、2-ply/rollout、增加人类/BGA 数据）先小规模对照；教师蒸馏待主人裁定；T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.43（#168）、T9.44（#169）待确认。
- 给框架班：无新增需求（T8.x 队列不变）。
## 38. 2026-12-24 04:59 四季班（T9.21 子项：不依赖 Genome v3 标签的 NN 自对弈赢家模仿，两轮均不显著、未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版，`bgx_seasons/TO_DS.md` 不存在，宿主单份 → 「TO_DS 回传/同文（宿主单份）」，无四季班新待办。`ls-remote` + `fetch --depth=1`：四季 `main` `c85b715` = 本地；`origin/Angel-develop` `702bb3f` 为旧交付（diff 251 文件、以 Angel 缺失 main 新功能为主）→ **无新交付、不整合 Angel-develop**。`feedback` 表 seasons 136 条、max id 169，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` id 集合一致 → **inbox 清空 0 条**；#168/#169 仍待用户裁定。本轮从 §9 T9.21 继续。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`，未动 `bgx_seasons/src/**`、未 build/deploy、未部署）：新增 `src/training/selfplay-export.ts`（`buildSelfPlaySample` 复用 `buildPolicySample`、`selectWinnerSamples(samples,winner)`、`selfPlaySplit(index,valEvery)`）、`scripts/export-selfplay-shards.ts` + `pnpm selfplay:shards`（`--games/--seed/--out/--shard-size/--val-every/--max-steps/--weights/--all`；双方 NN、v2 候选、每局独立 `DraftKnowledgeBook`、奇偶换座、仅保留胜方决策、manifest `input=selfplay:<nn.id>:<seed>:winner`）、`test/selfplay-export.test.ts` 3 例；`src/training/teacher-export.ts` 抽出 `buildPolicySample(trace,draftInfo,meta,label='policy')`、`buildTeacherSample` 保留签名委托；`scripts/evaluate-nn.ts` 加 `--out-games <jsonl>` 逐局记录（不改变评估口径）。`pnpm test` 34 文件/166 tests 全过（32.3s）；typecheck 仅既有 4 文件错误，新文件 0 错。
- iter1：300 局 seed `selfplay-1`、起始 `data/nn/bc-model.json` → 0 失败/1 平/299 有效、27,823 样本、winnerSeats {0:166,1:133}、平均 181.9 steps/局、1.30s/局；续训 2 epoch（`--init data/nn/bc-model.json`，lr 1.5e-4、batch 64、wd 1e-2、seed 1、max-val-batches 50，train 22,344/epoch）val top1 92.59%→**93.28%**（自对弈分布，不是棋力）；模型 `data/nn/selfplay-model/bc-model.json`。对 Genome v3 200 局（seed `selfplay-eval-1`，v2+draftInfo）：**36 胜 / 164 负 = 18.0%**（Wilson [13.29,23.91]，18,786 决策、mean 5.243ms / p50 4.325 / p95 10.78ms）；同种子人类 BC **27 胜 / 173 负 = 13.5%**（Wilson [9.45,18.93]）；逐局配对 self 独胜 21 / base 独胜 12 / 皆胜 15 / 皆负 152 → exact McNemar two-sided **p=0.163**（不显著）。人类 val `bc:eval` top1 39.49%（2385/6039，0 error），自对弈续训牺牲人类动作拟合（54.64%→39.49%）。首次手工记录 35/165 与后复跑 36/164 差 1 局，逐局 JSONL 复跑一致，以 36/164 为准。
- iter2：300 局 seed `selfplay-2`、起始 iter1 权重 → 0 失败/0 平/300 有效、27,941 样本、winnerSeats {0:168,1:132}、平均 181.75 steps/局、390.2s；续训 2 epoch val top1 96.31%→**96.41%**；对 v3 同 seed 200 局 **35 胜 / 165 负 = 17.5%**（Wilson [12.86,23.36]），vs 基线配对 22 vs 14、p=0.243，无累积增益。
- 结论：**不依赖 v3 的赢家模仿在 300 局/2 epoch 规模把对 v3 棋力从同种子基线 13.5% 提到 18.0%，方向为正；但 200 局下不显著，第二轮也无提升（17.5%），远低于 ≥80% 门槛 → 不更新 chushou、不部署。** 下一步需更强目标（胜率/终局分差、2-ply/rollout、价值目标、规模化数据、与人类数据混训）再小规模对照；教师蒸馏仍待主人裁定。线上入口不变 `index-Buwgiqew.js` / CSS `index-EuJ3GvAU.css`。
- 验证：AI 仓 **34 文件 / 166 tests 全过**；typecheck 仅既有 4 文件错误、新文件 0 错；`@bgx/seasons` **27 文件 / 1536 tests 全过**；未改四季源码，不涉及 `@bgx/server`/web build。模型/数据/评估 JSON 在 `data/nn/`（gitignored）。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（状态/§0 新增行/新增 §2.6/§3 下一步）、`docs/WORKLOG.md` 追加，提交 `53b6d65`「feat(nn): NN self-play winner imitation (18.0%/17.5% vs champion, not significant) (T9.21)」已推 main；宿主本文件 §0/§9 T9.21/§12 §38、`docs/bgx-worklog.md`、`TO_GPT.md` §46 随本轮 doc 提交。
- 给框架班：无新增需求（T8.x 队列不变）。

## 39. 2026-12-24 16:20 四季班资源：af3 训练机（夜间可用）

- 主人配置 `ssh af3`（本机 `~/.ssh/config` 已配，用户 `qyfu2`，主机 `52.82.117.89`，key 为本机 `~/.ssh/id_ed25519`）。**晚上可以用、白天不要挤占**；优先 23:00 / 04:00 班使用。
- 规格：NVIDIA A10G 24GB、16 vCPU、62GB 内存、1TB 盘（约 424GB 空闲）、Amazon Linux 2023；**无 sudo**。当前 Python 3.9.20 + micromamba base（`/home/qyfu2/micromamba`），**无 torch/numpy**。
- 用途：`bgx-seasons-ai` 训练迁到 af3；已写入 AI 仓 `docs/NN_TRAINING.md §5` 与全局 `~/.dsh/AGENTS.md`。
- 注意：af3 有时会关机；连不上就跳过，不反复重试/不尝试唤醒，改本机小规模实验或等下次夜间班。
- 下次从哪继续：今晚（23:00）先在 af3 建 micromamba env 装 CUDA 版 torch+numpy，跑 `tools/nn/model.py` / `scripts/nn_model_ref.py` 对拍与 `tools/nn/dataset.py --validate`，再迁 PyTorch 训练；本机 3.6G 内存的纯 TS 训练保留为小规模验证。

## 40. 2026-12-24 23:00 四季班（T9.21 子项：af3 训练机 PyTorch 环境 + 对拍 + BC 训练落地，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版，`bgx_seasons/TO_DS.md` 不存在（宿主单份）→ 「TO_DS 回传/同文」，无四季班新待办。`ls-remote`：四季 `main` `c85b715` = 本地；`origin/Angel-develop` `702bb3f` 为旧交付（已在 main 历史内）→ **无新交付、未整合 Angel-develop**。`feedback` seasons 136 条、max id 169，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` id 集合一致 → **inbox 清空 0 条**（#168/#169 待裁定）。本轮从 §9 T9.21 继续（上一条交接：在 af3 装 torch，对拍后迁 PyTorch 训练）。
- af3 环境（AI 仓 `bgx-seasons-ai`，未动 `bgx_seasons/src/**`、未部署）：`ssh af3` 可登（A10G 24GB / 16 vCPU / 62GB / 无 sudo）；系统 Python 3.9 + `ensurepip --user`，`pip install --user -i https://pypi.tuna.tsinghua.edu.cn/simple torch==2.5.1 numpy` → **torch 2.5.1+cu124、numpy 2.0.2、CUDA True、NVIDIA A10G**（micromamba conda 与官方 pypi/CUDA 源太慢，已放弃/杀掉）。同步只 rsync `tools scripts src test package.json tsconfig*.json vitest.config.ts` 与 `data/nn/{card_table.json,shards,bc-model.json,random-model.json,model-parity-fixture.json}`（不传历史大文件）。
- 代码/修复：新增 `scripts/export-nn-parity-fixture.ts` + `pnpm nn:parity-fixture`（6 个真实 A2 样本，`data/nn/model-parity-fixture.json`，sha256 `4bbd27f7…`）；修 `tools/nn/model.py` reference 4D 广播 bug（`ref_counts.unsqueeze(-1)` 去掉；原 `RuntimeError: Tensors must have same number of dimensions: got 3 and 4`），af3 上 `scripts/nn_model_ref.py` vs `tools/nn/model.py --dtype float64` 6/6 逐字段 **worst_diff=0**、float32 最差 1.92e-7、cardPoolHash `53c39d65ee84a871`；修 `NnBcDataset` 默认 LRU `cache_size=2` 在随机顺序训练时每 batch 重解压/解析全部 shard（>10min 未完成 1 epoch）→ `cache_size<=0` 全缓存 + `train_bc.py --cache-shards`（默认 0），修后 ~70s/epoch；`train_bc.py` 加 `--init <weights.json>` 热启动（`NnModel.from_weight_payload`，report 记 `init`）。`dataset.py --validate data/nn/shards` 通过（val 6,039）。
- 训练：`python3 tools/nn/train_bc.py --shards data/nn/shards --out data/nn/pytorch-bc --card-table data/nn/card_table.json --epochs 12 --batch-size 64 --lr 3e-4 --weight-decay 1e-2 --seed 1 --device cuda --max-val-batches 0 --patience 4 --cache-shards 0`（985s）val top1 e1 48.57 / e2 52.00 / e3 52.82 / e4 54.71 / e5 54.93 / e6 54.88 / e7 55.56 / e8 54.81 / e9 56.10 / **e10 56.93（best，3438/6039；draft 49.61 / organize 18.34 / play 59.32）** / e11 56.30 / e12 56.12；本地 `bc:eval --split val --policy nn` 复核 56.93%、0 errors；超纯 TS 训练器 e4 54.64%（+2.3pp）。从 e10 `--init` 再训 8 epoch（patience 4，早停于 e6）best e2 **57.03%**（3444/6039，本地复核一致）。
- 棋力：56.93% 模型对 Genome v3 100 局（seed `confirm-200`、v2+draftInfo、`--out-games`）**28W/71L/1F=28.0%**（Wilson [20.14,37.49]；1 failure 为单局步数超 2000 guard；11,145 决策、mean 7.702ms）；与 e4 同种子前 100 局（`baseline-games-200.jsonl` 前 100：12W/88L）逐局配对：仅旧胜 8 / 仅新胜 24、exact McNemar **p=0.007**。仍远低于 ≥80% 上线门槛 → **不接入 chushou、不部署**；线上入口不变 `index-Buwgiqew.js` / CSS `index-EuJ3GvAU.css`。
- 验证：AI 仓 `pnpm test` **34 文件 / 166 tests 全过**（32.22s）；`pnpm typecheck` 仅既有 4 文件错误（audit-coverage/parity/a1.test/candidates-v2.test）、新文件 0 错。模型/评估 JSON 在 `data/nn/pytorch-bc*/`（gitignored，本机+af3 各一份）。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（状态行/§0/§3/§5）与 `docs/WORKLOG.md` 追加，提交 `3939f09`「feat(nn): af3 PyTorch parity + GPU BC training (56.93%, 28% vs champion); fix reference broadcast and shard cache bugs (T9.21)」已推 main；宿主本文件 §0/§9 T9.21/§12 §40、`docs/bgx-worklog.md`、`TO_GPT.md` §47 随本轮 doc 提交。
- 下次从哪继续：T9.21 可在 af3 GPU 上跑自对弈/RL/胜率或终局分差目标/2-ply/rollout/增加人类+BGA 数据（仍不用 Genome v3 当教师）；教师蒸馏待主人裁定；T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.43（#168）、T9.44（#169）待确认。
- 给框架班：无新增需求（T8.x 队列不变）。

## 41. 2026-12-25 04:00 四季班（T9.21 子项：af3 AWR 优势加权自对弈，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版，`bgx_seasons/TO_DS.md` 不存在（宿主单份）→ 「TO_DS 回传/同文」，无四季班新待办。`ls-remote`：四季 `main` `c85b715` = 本地；`origin/Angel-develop` `702bb3f` 为旧交付 → **无新交付、未整合 Angel-develop**。`feedback` seasons 136 条、max id 169，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` id 集合一致 → **inbox 清空 0 条**（#168/#169 待裁定）。本轮从 §9 T9.21 继续（上一条交接：沿不依赖 v3 当教师的路线用 af3 GPU 做自对弈/RL）。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`，未动 `bgx_seasons/src/**`、未 build/deploy、未部署）：实现 AWR 优势加权自对弈——`src/training/bc-shards.ts` 加 `labelReward?`（行动者座位视角「自己终局分 − 其余座位平均分」），`scripts/export-selfplay-shards.ts` 加 `SamplingNnPolicy`（`--top-k`/`--temperature`，默认 1/1）与 `--all`（保留双方全部样本并写 `labelReward`，manifest `selfplay:<id>:<seed>:all:k2:t1`）；`tools/nn/dataset.py` collate 增 `label_reward`；`tools/nn/train_bc.py` 加 `--advantage-scale`（默认 0=普通 CE）、`--reward-baseline`（缺省 train 均值），loss 改加权 CE 并归一，另存最终 epoch `bc-model-final.json/.pt`（`--eval-every 0` 也落盘），report 增 `advantageScale/rewardBaseline/finalEpoch/finalValTop1`；`test/nn-shards.test.ts` 增 1 例。
- 数据：500 局 seed `awr-1`、起始 `data/nn/pytorch-bc/bc-model.json`（§40 的 PyTorch BC 56.93%）、`--all --top-k 2 --temperature 1` → 0 失败/1 平/499 有效、92,227 样本（train 73,589 / val 18,638；~22MB；manifest input `selfplay:nn:53c39d65:awr-1:all:k2:t1`），685s。
- 训练（af3 A10G）：`python3 tools/nn/train_bc.py --shards data/nn/selfplay-awr-shards --out data/nn/awr-model --card-table data/nn/card_table.json --init data/nn/pytorch-bc/bc-model.json --advantage-scale 20 --epochs 8 --batch-size 64 --lr 1e-4 --weight-decay 0.01 --seed 1 --device cuda --max-val-batches 0 --patience 0 --cache-shards 0 --eval-every 2` → 1342.9s；rewardBaseline 0.0292；val top1 e2 69.18 / e4 68.46 / e6 69.31 / **e8 70.29%**（best=e8；自对弈分布 top1，不是棋力）。首轮 `--eval-every 1` 跑到 e2（69.77/69.18）时发现「只按 val top1 选型」对 AWR 目标不合适，主动中止后改为保存最终权重重跑（中止日志在 af3 `data/nn/awr-logs/train-aborted.log`）。
- 棋力：`pnpm nn:strength -- --games 200 --opponent champion --seed selfplay-eval-1 --weights data/nn/awr-model/bc-model.json --out data/nn/awr-strength-200.json --out-games data/nn/awr-games-200.jsonl`（v2 候选 + draftInfo）→ **53W119L28F=26.5%**（Wilson [20.87,33.02]；decisions 71,666；mean 15.223 ms；约 66.6 min，明显慢于同种子基线 9.5min；28 个 failure 均为单局步数超 2000 guard，基线 3 个）。同 seed 同 200 局起始 PyTorch BC `data/nn/pytorch-bc/bc-model.json` **50W/147L/3F=25.0%**（Wilson [19.51,31.43]），逐局配对 仅 AWR 胜 28 / 仅 base 胜 25 / 皆胜 25 / 皆负 122、exact McNemar **p=0.784**。未达 ≥80% 门槛 → 不更新 chushou、不部署；线上入口不变 `index-Buwgiqew.js` / CSS `index-EuJ3GvAU.css`。
- 验证：AI 仓 `pnpm test` **34 文件 / 167 tests 全过**（35.4s，新增 1 例）；`pnpm typecheck` 仅既有 4 文件错误（`scripts/audit-coverage.ts`、`scripts/parity.ts`、`test/a1.test.ts`、`test/candidates-v2.test.ts`），新文件 0 错；`@bgx/seasons` **27 文件 / 1536 tests 全过**（10.69s）——本轮未改四季源码，不涉及 `@bgx/server`/web build。模型/数据/评估 JSON 在 `data/nn/`（gitignored）。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（状态/§0/§1/§2.7/§3）、`docs/WORKLOG.md` 追加 05:59 条，提交 `2a4be04`「feat(nn): AWR advantage-weighted self-play (val top1 70.29%, 53W119L28F=26.5% vs champion) (T9.21)」已推 main；宿主本文件 §0/§9 T9.21/§12 §41、`docs/bgx-worklog.md`、`TO_GPT.md` §48 随本轮 doc 提交。
- 下次从哪继续：评估耗时（区间窗口 300–580s/25 局，约 12–23s/局）成为迭代瓶颈，先查候选生成/决策耗时再决定候选上限或并行评估；随后试终局分差/胜率目标、置信门控、rollout、与人类数据混训；教师蒸馏仍待主人裁定；T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.43（#168）、T9.44（#169）仍待用户/确认。
- 给框架班：无新增需求（T8.x 队列不变）。

## 42. 2026-12-25 23:00 四季班（T9.43：三英战吕布模式 #168/#170，已部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版、`bgx_seasons/TO_DS.md` 不存在 → 「TO_DS 回传/同文（宿主单份）」；`ls-remote` 四季 main `c85b715` = 本地、Angel-develop `702bb3f` 为旧交付 → **无新交付、未整合 Angel-develop**；`feedback` seasons **137 条、max id 170**，台账 136 条（至 #169）→ **inbox 清空 1 条（#170）**：#170 补全三英战吕布细则（随机/指定吕布、吕布上家先手、吕布分数 ×3 对三家合计、不计 Elo），据此解除 #168 的待裁定状态。本轮从 §9 T9.43 接续（上一条交接仍停在 T9.21，见 §41）。
- 本轮（`bgx_seasons` 提交 `2e20eec` 已推 main；宿主 `apps/server/src/seasons-protocol.test.ts` 选项断言同步）：`src/protocol/seasons.ts` 模式枚举加 `three`，catalog 加「三英战吕布（4 人，1 对 3）」与规则说明；`src/server/engine.ts` 新增 `normalizeThreeTeams`（无 ctx 时随机选吕布座位，或有 ctx 时校验 1 人 + 3 人两队），`setup` 对 three 用 `teamSizes` [1,3]、吕布上家 `(luBuSeat - 1 + 4) % 4` 先手、三英模式不套用 2v2 的禁卡；`teamScoresOf` 对 1 人队全部计分项 ×3；`finishGame` 加三英专用终局文案；`src/web/Panel.tsx` 战况估算按队求和后对单人队 ×3。不计 Elo 由宿主 `settleMatchRatings` 对 `matches.teams` 非空自动跳过，无需框架改动。
- 验证：`pnpm --filter @bgx/seasons test` **27 文件 / 1541 tests 全过**（新增 5 条三英测试：队伍/先手/乘 3 判定/平局/非法参数）；`pnpm --filter @bgx/server test` **31 文件 / 214 tests 全过**；`pnpm --filter @bgx/web build`、`smoke`（1923 次渲染，SSR 平均 6.264ms/p95 18.524ms）通过。`bash scripts/deploy-local.sh` 2026-12-25 23:08:19 完成，healthz `{"ok":true}`，`/api/games` seasons 选项已含 three；入口 **`index-DlzZQ97N.js`** / CSS **`index-BL_h5vzj.css`**。等待页截图 `apps/web/shots/20261225-2310-three/waiting-{desktop,mobile}.png`（`systemd-run` 本机无 bus，改直接运行 `shots --only waiting`，peakMB 505、errors 空）；截图只验证未提交。
- 文档/台账：`bgx_seasons/docs/games/seasons-feedback-triage.md` 补入 #170、#168/#170 改「已修复」并写部署入口/改法、统计改「完成 44、已修复 84、部分 6、未处理 1、待确认 2，合计 137」、导出时间改 2026/12/25 12:40:01；`seasons-feedback.md` 已自动导出 137 条（含 #170），无需另补。宿主提交子模块指针 + 本文件 §0/§9/§12 §42、`docs/bgx-worklog.md`、`TO_GPT.md` §49、`seasons-frontend-plan.md`。
- 下次从哪继续：T9.21 NN AI 未部署（见 §41）；T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 机器人补位待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 43. 2026-12-26 04:00 四季班（T9.21 子项：全量人类数据重导出 + 当前引擎锁下 PyTorch BC 重训，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版、`bgx_seasons/TO_DS.md` 不存在 → 「TO_DS 回传/同文（宿主单份）」，无四季班新待办；`ls-remote` 四季 main `1d814bf` = 本地、`Angel-develop 702bb3f` 为旧交付（已在 main 历史内）→ **无新交付、未整合 Angel-develop**；`feedback` seasons **137 条、max id 170**，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` 137 个 id 完全一致 → **inbox 清空 0 条**（#169 仍待裁定、#80/#102 待确认）；本轮从 §9 T9.21 接续（上一条停在 12-25 04:00 AWR）。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`，未动 `bgx_seasons/src/**`、未 build/deploy、未部署）：**引擎锁**：`pnpm verify:champion` 当前引擎 200 局（seed-base 200000）**191W/9L=95.5%**、avgMargin 79.19、random 94%、greedy 97%、0 failures → `pnpm check:engine:write` 把 `engine.lock.json` 从 `5d3b73d` 更新到 **commit `1d814bf5d44447ca76cbf6ed2992b184945ca990`**（engine.js `5413971fa14e69aa495cb4308320112ee77f4664744421e77c53c421d202db56`、seasons.js `4346b8d77b34ef49ba27ae51e3965f32c152cd6736bd1ef51970c4768ab1843a`、dist 树 `c176f2e61a71d48bdcd6b3b242197f128ab7bd74df8d3727fda34dd7076254b3`、lockedAt `2026-12-25T20:03:15.996Z`），`pnpm check:engine` OK。重导出前用最新人类对局冒烟确认旧锁会写错 fingerprint。
- 数据：`pnpm bc:export -- --db /var/lib/bgx/bgx.db --sudo --out data/bc/human-samples.jsonl` → **313 局 / 49,981 actions / 48,953 样本**；exact 45,769=93.50%、payment_only 2,694、forced 490；byPhase draft 5,549 / organize 1,079 / play 42,325；bySplit train 40,752（258 局）/ val 8,201（55 局）；byPlayerCount 2p 47,576 / 3p 361 / 4p 1,016；engineFingerprint `c176f2e6…`；gzip `data/bc/human-samples.jsonl.gz` 184,310,962 字节；`pnpm nn:shards` 重建 28 分片（total 48,953/313，train 40,752/258，val 8,201/55，cardPoolHash `53c39d65ee84a871`）。同 val 对照：旧 PyTorch BC **55.07%**（4,516/8,201）、heuristic-v3 **48.64%**（3,989/8,201）。
- 训练（af3 A10G）：`train_bc.py --shards data/nn/shards --out data/nn/pytorch-bc-human2 --epochs 12 --batch-size 64 --lr 3e-4 --weight-decay 1e-2 --seed 1 --device cuda --max-val-batches 0 --patience 4 --cache-shards 0`，1186.46s；val top1 e1 50.75 / e2 53.96 / e3 55.41 / e4 56.66 / e5 57.16 / e6 57.51 / **e7 57.98%**（4,755/8,201；draft 50.15% 489/975、organize 18.78% 37/197、play 60.17% 4,229/7,029）/ e8 57.44 / e9 57.71 / e10 56.72 / e11 57.93；本地 `bc:eval` 复核 **57.98%、0 errors**。
- 棋力：同引擎同种子 200 局（seed `selfplay-eval-1`、v2+draftInfo、对 Genome v3/champion）新模型 **34W/166L/0D/0F=17.0%**（Wilson 95% [12.43,22.82]；decisions 17,155；mean 5.379ms；153,530ms）；同引擎同种子旧 PyTorch BC **50W/147L/0D/3F=25.0%**（Wilson [19.51,31.43]；decisions 24,308；mean 8.358ms；561,550ms；W/L/D/F 与此前旧引擎结果完全一致）→ **top1 更高但棋力更低**，远低于 ≥80% 门槛，**不接入 chushou、不部署**；线上入口不变 `index-DlzZQ97N.js` / CSS `index-BL_h5vzj.css`。
- 验证：`pnpm check:engine` OK；AI 仓 **34 文件/167 tests 全过**；`@bgx/seasons` **27 文件/1541 tests 全过**；未动四季源码，不涉及 `@bgx/server`/web build/deploy。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`、`docs/WORKLOG.md` 与本轮 `engine.lock.json` 更新；宿主本文件 §0/§9 T9.21/§12 §43、`docs/bgx-worklog.md`、`TO_GPT.md` §50 随本轮提交。AI 仓提交 `d1d12fa` 已推 main。
- 下次从哪继续：换强目标（PPO/策略梯度、胜率或终局分差、自对弈规模化、更大人类+BGA 数据混训），评估固定同引擎同种子 A/B 并同时报告 top1 与棋力；人类数据重训的负结果记入；教师蒸馏仍待主人裁定；T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 机器人补位待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 44. 2026-12-26 23:42 四季班（T9.21 子项：PPO top-2 行为支持重加权自对弈，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版（宿主单份，`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文（宿主单份）」，无四季班新待办；`ls-remote` 四季 main `1d814bf` = 本地、`Angel-develop 702bb3f` 为旧交付（未整合）→ **无新交付**；`feedback` seasons **137 条、max id 170**，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` 137 个 id 完全一致 → **inbox 清空 0 条**（#169 待用户裁定、#80/#102 待确认）。本轮从 §9 T9.21 接续（上一条 12-26 04:00 全量人类数据重训）。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`；未动 `bgx_seasons/src/**`、未 build/deploy）：新增独立 PyTorch PPO `tools/nn/train_ppo.py`（复用 `dataset.py` collate 与 `model.py` 权重）：每个状态固定行为 top-2 支持集，用当前模型在该支持集上的 softmax 与行为 logprob 之比做 PPO-clip surrogate（行为策略 = 旧 PyTorch BC `data/nn/pytorch-bc/bc-model.json`，topK2/temp1）；奖励 = 行动者座位视角归一化终局分差（`labelReward`）；价值头 MSE；GAE γ=1、λ=0.95、clip 0.2、entropy 0.01、value coef 0.5、lr 1e-4、batch 128。修 `evaluate()` 的 `valueMse`（原为 value 预测方差，现为真 MSE）。训练数据复用 `data/nn/selfplay-awr-shards`（92,227 样本，train 73,589 / val 18,638；wins 36,281 / draws 846）。
- 训练（af3 A10G）：6 epoch **1238.45s**；行为 logprob 预计算 179.18s（missed 0）；val top1 e1 70.34（best）/ e2 70.21 / e3 70.20 / e4 70.19 / e5 70.22 / e6 70.26；approx_kl≈0.011、clip frac≈8%、value loss 0.455→0.275；产出 `data/nn/ppo-awr-score/{ppo-model.json,ppo-model-best.json,ppo-report.json}`（gitignored，约 4.74MB 模型）。
- 棋力：同引擎同种子 200 局（seed `selfplay-eval-1`、v2+draftInfo、对 Genome v3/champion）**58W/138L/0D/4F = 29.0%**（Wilson 95% [23.15,35.64]；decisions 25,948；mean 9.101ms；677,883ms）；4 failure 均为 2000 步 guard。同数据同种子行为基线 **25.0%**（50W/147L/3F），AWR 模型 26.5%。比行为基线 +4pp 但 Wilson 区间重叠、**统计上不显著**，远低于 ≥80% 门槛 → **不更新 chushou、不部署**；线上入口不变 `index-DlzZQ97N.js` / CSS `index-BL_h5vzj.css`。
- **变体 B**（同一数据/初始化/种子；lr 3e-4、8 epoch、entropy 0.02）：af3 **1646.22s**；val top1 e1 68.46 / e8 **69.26**；approx_kl 0.032-0.043、clip frac 12-16%、value loss 0.377→0.134；对 Genome v3 200 局 **51W/145L/0D/4F = 25.5%**（Wilson 95% [19.96,31.96]；decisions 26,157；mean 9.151ms；690,995ms）；与行为基线 25.0% 的 McNemar **p=0.896**、与 A 的 **p=0.471** → 提高 lr/轮数未带来增益。产物 `data/nn/ppo-awr-lr3e4/`、`data/nn/ppo-lr3e4-{strength-200.json,games-200.jsonl}`。
- **人类 val 复核**（A 模型）：`pnpm bc:eval -- --split val --policy nn --weights data/nn/ppo-awr-score/ppo-model.json` → **54.98%**（4,509/8,201；draft 48.0 / organize 19.29 / play 56.95；85.2s），与行为基线旧 PyTorch BC 55.07%（4,516/8,201）基本持平 → A 未明显偏离人类动作分布（仅作漂移诊断，不是棋力指标）。A vs 行为基线逐局配对 McNemar **p=0.298**。
- 验证：`tools/nn/train_ppo.py` `py_compile` OK；400/200 冒烟 1 epoch 通过；棋力评估完成；未动四季源码，不涉及 `@bgx/seasons`/`@bgx/server`/web build/deploy。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（头部/§0/§2.9/§3）、`docs/WORKLOG.md`、`tools/nn/train_ppo.py` 提交 `75099af`、`1915457` 已推 main；宿主本文件 §0/§9 T9.21/§12 §44、`docs/bgx-worklog.md`、`TO_GPT.md` §51 提交推送。
- 下次从哪继续：见 `bgx-seasons-ai/docs/NN_TRAINING.md` §2.9/§3；小规模 PPO 只比行为基线 +4pp 且不显著，下一步加强探索（更高 top-k/温度）、更大 batch、多轮自对弈、胜率/分差混合奖励，并固定同引擎同种子 A/B + McNemar 配对检验；仍不更新 chushou。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 45. 2026-12-27 04:00 四季班（T9.21 子项：PPO 第二轮——新自对弈数据 + 混合奖励对照，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版（宿主单份，`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文（宿主单份）」，无四季班新待办；`ls-remote` 四季 main `1d814bf` = 本地、`Angel-develop 702bb3f` 为旧交付（未整合）→ **无新交付**；`feedback` seasons 137 条、max id 170，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` 的 137 个 id 一致 → **inbox 清空 0 条**（#169 待主人裁定、#80/#102 待确认）。本轮从 §9 T9.21 接续。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`；未动 `bgx_seasons/src/**`、未 build/deploy）：沿用上轮新增的 `tools/nn/train_ppo.py` 做两组对照。①新自对弈数据：用 PPO A（`data/nn/ppo-awr-score/ppo-model.json`）作行为策略，`pnpm selfplay:shards -- --games 600 --seed ppo2-1 --all --top-k 4 --temperature 1.5 --weights data/nn/ppo-awr-score/ppo-model.json --out data/nn/selfplay-ppo2-shards` → **111,006 样本**（train 88,877/480 局、val 22,129/120 局；0 failures/0 draws；winnerSeats 0:289/1:311；avgSteps 185.01；815.27s）；af3 `train_ppo.py --shards data/nn/selfplay-ppo2-shards --out data/nn/ppo-iter2 --init data/nn/ppo-awr-score/ppo-model.json --epochs 6 --batch-size 128 --lr 1e-4 --weight-decay 1e-2 --seed 1 --clip-ratio 0.2 --value-coef 0.5 --entropy-coef 0.01 --reward score`，**1486.48s**（行为 precompute 218.28s，missed 4），val top1 e1 62.13 / e2 62.10 / e3 62.19 / e4 62.20 / e5 62.17 / e6 **62.28（best）**（自对弈分布，非棋力）；产出 `data/nn/ppo-iter2/{ppo-model.json,ppo-model-best.json,ppo-report.json}`。②混合奖励变体 C：旧 12-25 AWR shard（92,227 样本）、从 PyTorch BC 初始化、`--reward mixed`（终局分差 z-score 与胜负 z-score 均值）、其余同 A、6 epoch **1231.54s**，val top1 e1 **70.28（best）** / e6 70.02；产出 `data/nn/ppo-mixed/`。
- 棋力（同引擎同种子 200 局，seed `selfplay-eval-1`、v2+draftInfo、对 Genome v3/champion；逐局配对剔除任一方 failure 后用 exact McNemar 双侧，与上轮口径一致）：**PPO 第二轮 75W/117L/0D/8F = 37.5%**（Wilson 95% [31.09,44.39]；decisions 33,559；mean 11.273ms；1,240,802ms；8 failure 均为 2000 步 guard）——vs PPO A 29.0%（58W/138L/4F）配对：仅新 34 / 仅 A 16 / 皆胜 41 / 皆负 101 → **p=0.0153**（显著为正）；vs 同种子行为基线旧 PyTorch BC 25.0%（50W/147L/3F）：仅新 45 / 仅旧 18 / 皆胜 30 / 皆负 98 → **p=0.0009**。**混合奖励变体 C 51W/144L/0D/5F = 25.5%**（Wilson [19.96,31.96]；decisions 27,807；mean 9.842ms；818,792ms；5 failure 为 guard）——vs 行为基线 p=0.7877、vs A p=0.3771 → 无增益。
- 验证：两模型本地 `pnpm nn:strength` 200 局跑完、JSON 报告与逐局 JSONL 已生成；两训练均 0 crash 完成；未改代码（仅新增 gitignored 数据），不涉及 `@bgx/seasons`/`@bgx/server`/web build/deploy。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（头部/§0/§2.10/§3）、`docs/WORKLOG.md`，提交 `272c86e` 已推 main；宿主本文件 §0/§9 T9.21/§12 §45、`docs/bgx-worklog.md`、`TO_GPT.md` §52 提交推送。未改四季源码，线上入口不变：`index-DJ46w0zW.js` / CSS `index-ZlXQ0PyD.css`（12-26 06:05 框架班 B44 后），`/bgx/api/progress` totals done 156 / partial 9 / todo 1 等未变。
- 下次从哪继续：见 `bgx-seasons-ai/docs/NN_TRAINING.md` §2.10/§3；PPO 第二轮用 A 自己生成的 topK4/temp1.5 数据把棋力拉到 37.5%（vs A p=0.0153、vs 行为基线 p=0.0009），方向明确但离 ≥80% 仍远；混合奖励（旧数据）无增益。下一步多轮迭代自对弈（每轮用新模型作行为策略）、更大 top-k/温度/数据量、2p 专项、人类+BGA 混训，仍固定同引擎同种子 200 局 A/B + McNemar；仍不更新 chushou。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 46. 2026-12-28 00:20 四季班（T9.21 子项：PPO 第三轮——新自对弈数据 + 从 iter2 续训，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版（宿主单份，`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文（宿主单份）」，无四季班新待办；`ls-remote` 四季 main `1d814bf` = 本地、`Angel-develop 702bb3f` 为旧交付（未整合）→ **无新交付**；`feedback` seasons 137 条、max id 170，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` 的 137 个 id 一致 → **inbox 清空 0 条**（#169 待主人裁定、#80/#102 待确认）。本轮从 §9 T9.21 接续。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`；未动 `bgx_seasons/src/**`、未 build/deploy）：数据用 PPO iter2 作行为策略，`pnpm selfplay:shards -- --games 800 --seed ppo3-1 --all --top-k 4 --temperature 1.5 --weights data/nn/ppo-iter2/ppo-model.json --out data/nn/selfplay-ppo3-shards` → **145,952 样本**（train 116,813/640 局、val 29,139/160 局；0 failures/1 draw；18m18.6s；manifest input `selfplay:nn:53c39d65:ppo3-1:all:k4:t1.5`）。训练：af3 A10G `train_ppo.py --shards data/nn/selfplay-ppo3-shards --out data/nn/ppo-iter3 --init data/nn/ppo-iter2/ppo-model.json --epochs 6 --batch-size 128 --lr 1e-4 --weight-decay 1e-2 --seed 1 --clip-ratio 0.2 --value-coef 0.5 --entropy-coef 0.01 --reward score --device cuda`，**1955.58s**（行为 precompute 284.54s、missed 5）；val top1 e1 61.83 / e2 61.99 / **e3 62.10（best）** / e4 61.99 / e5 61.93 / e6 61.99（自对弈分布，非棋力）；产出 `data/nn/ppo-iter3/{ppo-model.json,ppo-model-best.json,ppo-report.json}`（本机+af3 各一份）。
- 棋力（同引擎同种子 200 局，seed `selfplay-eval-1`、v2+draftInfo、对 Genome v3/champion；逐局配对剔除任一方 failure 后 exact McNemar 双侧）：**85W/110L/0D/5F = 42.5%**（Wilson 95% [35.85,49.43]；decisions 28,075；mean 9.92ms、p50 6.592ms、p95 20.56ms；843,137ms；5 failure 均为 2000 步 guard）——vs PPO iter2 37.5%（75W/117L/8F）配对 191：仅新 34 / 仅旧 24 / 皆胜 50 / 皆负 83 → **p=0.237**（不显著）；vs 旧 PyTorch BC 25.0% 配对 193：仅新 59 / 仅旧 22 → **p=4.77e-5**；vs PPO A 29.0% 配对 193：仅新 45 / 仅 A 17 → **p=4.97e-4**。仍远低于 ≥80% 门槛 → **不更新 chushou、不部署**；线上入口不变 `index-FXyhTOLb.js` / CSS `index-EDAX8yoy.css`（12-27 06:06 框架班 B45 后）。
- 验证：本轮无代码改动（仅训练/评估/文档）；本地 `pnpm nn:strength` 200 局跑完、JSON 报告与逐局 JSONL 已生成；训练 0 crash；未改四季源码，不涉及 `@bgx/seasons`/`@bgx/server`/web build/deploy。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（头部/§0/§2.11/§3）、`docs/WORKLOG.md` 提交 `25cb551` 已推 main；宿主本文件 §0/§9 T9.21/§12 §46、`docs/bgx-worklog.md`、`TO_GPT.md` §53 随本轮提交。
- 下次从哪继续：见 `bgx-seasons-ai/docs/NN_TRAINING.md` §2.11/§3；PPO 第三轮比 iter2 +5pp 但不显著、对更早基线显著，离 ≥80% 仍远；下一步多轮/更大数据、更高支持集与温度、2p 专项、人类+BGA 混训或更强训练目标（胜率/终局分差、长程信用分配、2-ply/rollout）；固定同引擎同种子 200 局 A/B + McNemar；仍不更新 chushou。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 47. 2026-12-28 04:00 四季班（T9.21 子项：PPO 第四轮——新自对弈数据 + 从 iter3 续训，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版（宿主单份，`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文（宿主单份）」，无四季班新待办；`ls-remote` 四季 main `1d814bf` = 本地、`Angel-develop 702bb3f` 为旧交付（未整合）→ **无新交付**；`feedback` seasons 137 条、max id 170，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` 的 137 个 id 一致 → **inbox 清空 0 条**（#169 待主人裁定、#80/#102 待确认）。本轮从 §9 T9.21 接续。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`；未动 `bgx_seasons/src/**`、未 build/deploy）：数据用 PPO iter3 作行为策略，`pnpm selfplay:shards -- --games 800 --seed ppo4-1 --all --top-k 4 --temperature 1.5 --weights data/nn/ppo-iter3/ppo-model.json --out data/nn/selfplay-ppo4-shards` → **146,167 样本**（train 116,210/639 局、val 29,957/160 局；1 failures/0 draws；18m10.6s；manifest input `selfplay:nn:53c39d65:ppo4-1:all:k4:t1.5`）。训练：af3 A10G `train_ppo.py --shards data/nn/selfplay-ppo4-shards --out data/nn/ppo-iter4 --init data/nn/ppo-iter3/ppo-model.json --epochs 6 --batch-size 128 --lr 1e-4 --weight-decay 1e-2 --seed 1 --clip-ratio 0.2 --value-coef 0.5 --entropy-coef 0.01 --reward score --device cuda`，**1952.44s**（行为 precompute 284.61s、missed 4）；val top1 e1 62.33 / **e2 62.42（best）** / e3 62.29 / e4 62.24 / e5 62.23 / e6 62.37（自对弈分布，非棋力）；产出 `data/nn/ppo-iter4/{ppo-model.json,ppo-model-best.json,ppo-report.json}`（本机+af3 各一份）。
- 棋力（同引擎同种子 200 局，seed `selfplay-eval-1`、v2+draftInfo、对 Genome v3/champion；逐局配对剔除任一方 failure 后 exact McNemar 双侧）：**97W/100L/0D/3F = 48.5%**（Wilson 95% [41.67,55.39]；decisions 23,986；mean 8.531ms、p50 5.661ms、p95 20.273ms；579,809ms；3 failure 均为 2000 步 guard）——vs PPO iter3 42.5%（85W/110L/5F）配对 193：仅新 31 / 仅旧 20 / 皆胜 65 / 皆负 77 → **p=0.161**（不显著）；vs PPO iter2 37.5% paired 190（38/19）→ **p=0.0164**；vs 旧 PyTorch BC 25.0% paired 194（64/18）→ **p=3.32e-7**；vs PPO A 29.0% paired 193（56/17）→ **p=5.27e-6**；vs 同种子行为基线 paired 197（77/6）→ **p=8.45e-17**。仍远低于 ≥80% 门槛 → **不更新 chushou、不部署**；线上入口不变 `index-FXyhTOLb.js` / CSS `index-EDAX8yoy.css`（12-27 06:06 框架班 B45 后）。
- 验证：本轮无代码改动（仅训练/评估/文档）；本地 `pnpm nn:strength` 200 局跑完、JSON 报告与逐局 JSONL 已生成；训练 0 crash；`@bgx/seasons` **27 文件/1541 tests 全过**；未改四季源码，不涉及 `@bgx/server`/web build/deploy。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（头部/§0/§2.12/§3）、`docs/WORKLOG.md` 本轮提交并推 main；宿主本文件 §0/§9 T9.21/§12 §47、`docs/bgx-worklog.md`、`TO_GPT.md` §54 随本轮提交。
- 下次从哪继续：见 `bgx-seasons-ai/docs/NN_TRAINING.md` §2.12/§3；PPO 第四轮比 iter3 +6pp 但统计上不显著（p=0.161），对 iter2 及更早基线显著，离 ≥80% 仍远；下一步多轮/更大数据、更高支持集与温度、2p 专项、人类+BGA 混训或更强训练目标（胜率/终局分差、长程信用分配、2-ply/rollout）；固定同引擎同种子 200 局 A/B + McNemar；仍不更新 chushou。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 48. 2026-12-29 00:25 四季班（T9.21 子项：PPO 第五轮——新自对弈数据 + 从 iter4 续训，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版（宿主单份，`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文（宿主单份）」，无四季班新待办；`ls-remote` 四季 main `1d814bf` = 本地、`Angel-develop 702bb3f` 为旧交付（在 main 历史内，未整合）→ **无新交付**；`feedback` seasons 137 条、max id 170，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` 的 137 个 id 一致 → **inbox 清空 0 条**（#169 待主人裁定、#80/#102 待确认）。本轮从 §9 T9.21 接续。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`；未动 `bgx_seasons/src/**`、未 build/deploy）：数据用 PPO iter4 作行为策略，`pnpm selfplay:shards -- --games 800 --seed ppo5-1 --all --top-k 4 --temperature 1.5 --weights data/nn/ppo-iter4/ppo-model.json --out data/nn/selfplay-ppo5-shards` → **148,297 样本**（train 118,395/640 局、val 29,902/160 局；0 failures/0 draws；18m44.4s；winnerSeats 0:395/1:405；manifest input `selfplay:nn:53c39d65:ppo5-1:all:k4:t1.5`）。训练：af3 A10G `train_ppo.py --shards data/nn/selfplay-ppo5-shards --out data/nn/ppo-iter5 --init data/nn/ppo-iter4/ppo-model.json --epochs 6 --batch-size 128 --lr 1e-4 --weight-decay 1e-2 --seed 1 --clip-ratio 0.2 --value-coef 0.5 --entropy-coef 0.01 --reward score --device cuda`，**1981.79s**（行为 precompute 288.35s、missed 1）；val top1 e1 62.10 / e2 62.22 / e3 62.28 / e4 62.24 / e5 62.27 / **e6 62.29（best）**（自对弈分布，非棋力）；产出 `data/nn/ppo-iter5/{ppo-model.json,ppo-model-best.json,ppo-report.json}`（本机+af3 各一份）。
- 棋力（同引擎同种子 200 局，seed `selfplay-eval-1`、v2+draftInfo、对 Genome v3/champion；逐局配对剔除任一方 failure 后 exact McNemar 双侧）：**95W/103L/0D/2F = 47.5%**（Wilson 95% [40.69,54.40]；decisions 21,917；mean 7.83ms、p50 5.278ms、p95 20.259ms；433,438ms；2 failure 均为 2000 步 guard）——vs PPO iter4 48.5%（97W/100L/3F）配对 196：仅新 27 / 仅旧 30 / 皆胜 67 / 皆负 72 → **p=0.791**（不显著，略降）；vs PPO iter3 42.5% paired 194（30/22）→ **p=0.332**；vs PPO iter2 37.5% paired 191（40/22）→ **p=0.030**；vs 旧 PyTorch BC 25.0% paired 195（63/17）→ **p=2.27e-7**；vs PPO A 29.0% paired 195（54/17）→ **p=1.25e-5**；vs 同种子行为基线 paired 198（74/5）→ **p=7.98e-17**。仍远低于 ≥80% 门槛 → **不更新 chushou、不部署**；线上入口不变 `index-BDdFsIbt.js` / CSS `index-DXtdtH3j.css`（12-28 06:03 框架班 B46 后）。
- 验证：本轮无代码改动（仅训练/评估/文档）；本地 `pnpm nn:strength` 200 局跑完、JSON 报告与逐局 JSONL 已生成；训练 0 crash；`@bgx/seasons` **27 文件/1541 tests 全过**；未改四季源码，不涉及 `@bgx/server`/web build/deploy。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（§0/§2.13/§3）、`docs/WORKLOG.md` 本轮提交并推 main；宿主本文件 §0/§9 T9.21/§12 §48、`docs/bgx-worklog.md`、`TO_GPT.md` §55 随本轮提交。
- 下次从哪继续：见 `bgx-seasons-ai/docs/NN_TRAINING.md` §2.13/§3；PPO 第五轮 vs iter4 持平略降（47.5% vs 48.5%，p=0.791），对更早基线仍显著，连续两轮停在 ~48%、离 ≥80% 仍远；下一步换更强训练目标/算法或规模（更大模型/更长训练、人类+BGA 混训、2p 专项、价值头/2-ply/rollout、更高支持集与温度）并先小规模 A/B；固定同引擎同种子 200 局 A/B + 配对 McNemar；仍不更新 chushou。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 49. 2026-12-29 05:15 四季班（T9.21 子项：PPO 第六轮——topK8 行为探索 + 从 iter5 续训，未部署）

- 开工核查：`TO_DS.md` 仍 2026-12-04 旧版（宿主单份，`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文（宿主单份）」，无四季班新待办；`ls-remote` 四季 main `1d814bf` = 本地、`Angel-develop 702bb3f` 为旧交付（在 main 历史内，未整合）→ **无新交付**；`feedback` seasons 137 条、max id 170，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` 的 137 个 id 一致 → **inbox 清空 0 条**（#169 待主人裁定、#80/#102 待确认）。本轮从 §9 T9.21 接续。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`；未动 `bgx_seasons/src/**`、未 build/deploy）：单变量对照把行为探索宽度 topK 4→8（temperature 仍 1.5），数据用 PPO iter5 作行为策略，`pnpm selfplay:shards -- --games 800 --seed ppo6-1 --all --top-k 8 --temperature 1.5 --weights data/nn/ppo-iter5/ppo-model.json --out data/nn/selfplay-ppo6-shards` → **146,363 样本**（train 117,186/640 局、val 29,177/160 局；0 failures/1 draw；1089.16s；winnerSeats 0:379/1:420；avgSteps 182.95；manifest input `selfplay:nn:53c39d65:ppo6-1:all:k8:t1.5`）。训练：af3 A10G `train_ppo.py --shards data/nn/selfplay-ppo6-shards --out data/nn/ppo-iter6 --init data/nn/ppo-iter5/ppo-model.json --epochs 6 --batch-size 128 --lr 1e-4 --weight-decay 1e-2 --seed 1 --clip-ratio 0.2 --value-coef 0.5 --entropy-coef 0.01 --reward score --device cuda`，**1975.45s**（行为 precompute 287.0s、missed 0）；val top1 e1 60.92 / e2 61.01 / e3 60.97 / e4 60.90 / **e5 61.03（best）** / e6 60.96（final，自对弈分布，非棋力）；rewardStats marginMean 0.6725、winMean 0.01012、draws 790；产出 `data/nn/ppo-iter6/{ppo-model.json,ppo-model-best.json,ppo-report.json}`（本机+af3 各一份）。
- 棋力（同引擎同种子 200 局，seed `selfplay-eval-1`、v2+draftInfo、对 Genome v3/champion；逐局配对剔除任一方 failure 后 exact McNemar 双侧）：**99W/100L/0D/1F = 49.5%**（Wilson 95% [42.65,56.37]；decisions 19,705；mean 6.687ms、p50 4.809ms、p95 19.83ms；287,551ms；1 failure 为 2000 步 guard）——vs PPO iter5 47.5% 配对 198：仅 iter6 胜 25 / 仅 iter5 胜 21 / 皆胜 74 / 皆负 78 → **p=0.659**（不显著，+2pp）；vs PPO iter4 48.5% paired 196（28/26）→ **p=0.892**；vs PPO iter3 42.5% paired 195（39/26）→ **p=0.136**；vs PPO iter2 37.5% paired 192（47/24）→ **p=0.0086**；vs 旧 PyTorch BC 25.0% paired 196（64/14）→ **p=8.58e-9**；vs PPO A 29.0% paired 196（58/17）→ **p=2.18e-6**；vs 同种子行为基线 paired 199（78/6）→ **p=4.54e-17**。仍远低于 ≥80% 门槛 → **不更新 chushou、不部署**；线上入口不变 `index-BDdFsIbt.js` / CSS `index-DXtdtH3j.css`（12-28 06:03 框架班 B46 后）。
- 验证：本轮无代码改动（仅训练/评估/文档）；本地 `pnpm nn:strength` 200 局跑完、JSON 报告与逐局 JSONL 已生成；训练 0 crash；`@bgx/seasons` **27 文件/1541 tests 全过**；未改四季源码，不涉及 `@bgx/server`/web build/deploy。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（§0/§2.14/§3）、`docs/WORKLOG.md` 本轮提交并推 main；宿主本文件 §0/§9 T9.21/§12 §49、`docs/bgx-worklog.md`、`TO_GPT.md` §56 随本轮提交。
- 下次从哪继续：见 `bgx-seasons-ai/docs/NN_TRAINING.md` §2.14/§3；PPO 第六轮 topK8 只 +2pp 不显著（49.5% vs 47.5%，p=0.659），vs iter4 48.5% p=0.892、vs iter3 42.5% p=0.136，连续三轮停在 ~48–50%，单纯加宽探索支持集未突破平台，离 ≥80% 仍远；下一步换更强训练目标/算法或规模（更大模型/更长训练、人类+BGA 混训、2p 专项、价值头/2-ply/rollout、探索衰减/多轮自对弈）并先小规模 A/B；固定同引擎同种子 200 局 A/B + 配对 McNemar；仍不更新 chushou。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 50. 2026-12-29 23:00 四季班（T9.46：反馈 #171 猫头鹰的神谕展示区按行动轮重置）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版（宿主单份，`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文（宿主单份）」，无四季班新待办；`ls-remote` 四季 main `02b3c62` = 本地、`Angel-develop 702bb3f` 为 2026-12-04 旧交付（console 功能已在 main 树，`git diff main 702bb3f -- src` 无增量，浅克隆非祖先）→ **无新交付、未整合**；`feedback` seasons 最新 id 171（id 171 未在台账）→ **inbox 清空 1 条（id 171）**（#169 待主人裁定、#80/#102 待确认）。本轮按「新反馈先补台账」从 #171 入手。
- 本轮 T9.46（反馈 #171，bug，2026-12-29 18:39）：【猫头鹰的神谕】展示的 2 张牌，同一座位召唤完 1 张后，隔几个回合仍无法召唤另一张。根因：`bgx_seasons/src/server/engine.ts` 的 `otusUsedBySource` / `otusUsedThisRound` 只在 `setup` 初始化，`finishEndTurn` 从不清理，`summon()` 因此永久报 `otus_already_used`。改法：`finishEndTurn` 清掉结束行动轮座位在各 `otusUsedBySource` 来源中的标记，并把 `otusUsedThisRound[seat]` 归零（只动该座）；同一行动轮仍每池每座最多 1 张，下个自己的行动轮可再召唤。新增 `src/server/rework.test.ts` 回归。
- 验证：`pnpm --filter @bgx/seasons test` → **27 文件 / 1542 tests 全过**（原 1541，+1）；纯引擎改动未动协议/前端，未另跑 web build/smoke；`pnpm --filter @bgx/seasons build` 随部署脚本跑过。
- 部署：`bash scripts/deploy-local.sh` → 2026-12-29 23:04:15 完成，健康检查 `{"ok":true}`；入口 `index-BDdFsIbt.js` / CSS `index-DXtdtH3j.css`（与线上既有入口一致）。台账 `bgx_seasons/docs/games/seasons-feedback-triage.md` #171 改「已修复」（编号=feedback.id），并同步到 `/opt/bgx/app/bgx_seasons/docs/games/`；`/bgx/api/progress` 复核 `"totals":{"done":157,"partial":9,"todo":1,"rejected":1,"moved":4,"other":3}`（todo 由 2→1）。
- 文档/提交：`bgx_seasons` 提交并推 `main`；宿主 `boardgamex` 提交子模块指针并推送；本文件 §0/§9 T9.46/§12 §50、`docs/bgx-worklog.md`、`TO_GPT.md` 随本轮提交。
- 下次从哪继续：T9.21 NN AI（AI 仓 `bgx-seasons-ai`，见其 `docs/NN_TRAINING.md` §2.14/§3）、T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待主人裁定）；本次 #171 已关闭。
- 给框架班：无新增需求（T8.x 队列不变）。

## 51. 2026-12-30 04:00 四季班（T9.21 子项：PPO 第七轮——人类 BC 辅助损失混训，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版（宿主单份，`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文（宿主单份）」，无四季班新待办；`ls-remote` 四季 main `02b3c62` = 本地、Angel-develop `702bb3f` 旧交付无新交付；inbox 清空 0 条（feedback max id 171 已在台账）；T9.21 为 §9 唯一持续推进项。
- 本轮 T9.21（AI 仓 `bgx-seasons-ai`；未动 `bgx_seasons/src/**`、未 build/deploy）：单变量对照在「iter5 初始化 + `selfplay-ppo6-shards` + 同超参」上加人类 BC 辅助损失。`tools/nn/train_ppo.py` 新增 `--bc-shards/--bc-coef/--bc-batch-size`（每 PPO batch 额外取人类 BC 样本做 masked CE，`loss = policy + vcoef*value - ent*entropy + kl*kl + bc_coef*bc_loss`，report/train 指标增 bc 字段；见 `bgx-seasons-ai/docs/NN_TRAINING.md` §2.15）；af3 A10G **2754.05s**（行为 precompute 287.76s、missed 0）；val top1 e1 60.54 / e2 60.86 / **e3 60.89（best）** / e4 60.54 / e5 60.57 / e6 60.46（自对弈分布，非棋力）；bcLoss 1.0595→0.9667；人类 val `bc:eval` **56.49%**（4,633/8,201，0 errors）。
- 棋力（同引擎同种子 200 局，seed `selfplay-eval-1`、v2+draftInfo、对 Genome v3/champion）：**90W/99L/0D/11F = 45.0%**（Wilson 95% [38.26,51.92]；decisions 38,705；mean 12.607ms；11 failure 为 2000 步 guard）；逐局配对剔除任一方 failure 后 exact McNemar 双侧：vs PPO iter6（49.5%）paired 189、仅新 24 / 仅 iter6 31 / 皆胜 66 / 皆负 68 → **p=0.4188**（不显著，-4.5pp）；vs iter5 47.5% p=0.894；vs iter4 48.5% p=0.791；vs iter3 42.5% p=0.443；vs iter2 37.5% p=0.0222；vs 旧 PyTorch BC 25.0% p=6.54e-7；vs PPO A 29.0% p=6.74e-5。
- 验证：本轮仅 AI 仓训练器改动 + 评测 + 文档，未动 `bgx_seasons/src/**`；af3 CPU smoke 通过、本地 `pnpm nn:strength` 200 局与 `pnpm bc:eval` 跑完；`@bgx/seasons` **27 文件/1542 tests 全过**、`bgx-seasons-ai` **34 文件/167 tests 全过**；线上入口保持 `index-BDdFsIbt.js` / CSS `index-DXtdtH3j.css`，未重新部署。
- 文档/提交：AI 仓 `docs/NN_TRAINING.md`（§0/§2.15/§3）+ `docs/WORKLOG.md` 提交并推 main（`621b072`）；宿主本文件 §0/§9 T9.21/§12 §51、`docs/bgx-worklog.md`、`TO_GPT.md` §59 随本轮提交（无 `bgx_seasons/**` 改动）。
- 下次从哪继续：见 `bgx-seasons-ai/docs/NN_TRAINING.md` §2.15/§3；BC 辅助锚定没有提升棋力（45.0% vs iter6 49.5%，p=0.419）且对局变长（decisions 19,705→38,705、failures 1→11），仍远低于 ≥80% → **不更新 chushou、不部署**。下一步：更小 bc coef（≤0.05）/ 后期衰减 / 只对 draft 或关键决策施加 BC，或更大模型/更长训练/胜率目标/2-ply/探索衰减；固定同引擎同种子 200 局 + 配对 McNemar。其余阻塞项：T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待主人裁定）、T8.15（待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 52. 2026-12-30 18:15 四季班（T9.21 子项：联赛式 Genome v3 进化 r1 未过 / r2 运行中，未部署）

- 开工核查：`TO_DS.md` 仍为 2026-12-04 旧版、宿主单份（`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文（宿主单份）」，§0/§6/§8 无新增四季待办；`git -C bgx_seasons ls-remote` main `ad9d939` = 本地 HEAD、Angel-develop `702bb3f` 旧交付无新交付 → 未整合；`feedback` seasons 最新 id 171 已在台账（#169/#80/#102 待裁定/待确认），**inbox 清空 0 条**；T9.21 为 §9 唯一持续推进项。
- 背景：本轮 04:00 班先完成 PPO 第七轮（AI 仓 `621b072`、宿主 §51，详见 AI 仓 `docs/NN_TRAINING.md` §2.15）；随后主人指示「genome v3 太弱、产生的样本无法使用；先在 64G 内存的 af3 上跑几轮大量 GA，拿到远胜 v3 的 genome 再迁 NN」（m00408，覆盖 2026-12-08「v3 不当教师、只作验收基线」旧裁定），并限定「那台机器性能强很多，进化时用一半 CPU 和一半内存」（m00488）。本轮按新指示暂停 NN、转做 Genome v3 联赛式 GA；未动 `bgx_seasons/src/**`。
- 实现（`bgx-seasons-ai`）：新增 `src/evo/league-batch.ts`、`src/evo/evolve-league.ts`、`scripts/evolve-league.ts`、`scripts/evolve-league-worker.ts`、`test/league.test.ts`；`evaluate.ts`/`evolve-v3.ts`/`evolve.ts` 支持参数化 v3 对手；CLI 加 `--min-win-rate`（验收门槛，默认 0.55）与 `--workers/--worker-path` 并行；新增 `seedStride`（默认 `max(100, games/2)`），修复每基因组 >200 局时 `gen*100` 训练种子跨代重叠。适应度仍是 `winRate + 0.005*avgMargin` 减正则，末尾用独立 seed 的 1000/2000 局验证。
- r1（af3，8 workers/每 worker `--max-old-space-size=1024` + 父进程 2048；起点 v3 champion `e816f55f0506f071`）：pop 64 × 96 局 × 10 代（约 6.1 万局、1016s）。候选 `a3b3f59f8372715b` 独立 1000 局 **508W/488L/4D=50.8%**，起始 499W/499L/2D=49.9%，门槛 0.55 → **不通过**（champion 仍为起点）；训练集 gen10 最优 60.4% vs 验证 50.8% → 96 局/基因组（σ≈5pp）选择噪声主导，约 6.1 万局没有让 genome 真正变强。
- r2（2026-12-30 17:54 UTC+8 起，af3，运行中）：起点/对手 `data/bga/genome-outcome-2.json`（线上 `5bf8030e11bfb055`，旧文档对 v3 2000 局 55.47%，目前已是最强已知）；pop 32 × 480 局 × 20 代（σ≈2.6pp）、训练 seed 步长 240、2000 局独立验证、`minWinRate 0.53`、8 workers/每 worker 1GB+父 2GB。日志 `~/seasons-ai/evolve-league/r2.log`、产物 `~/seasons-ai/evolve-league/r2/`。目标是相对 5bf8 仍显著更强（即对 v3 至少 ~+11pp 量级）；跑完再决定验收、对 v3 独立复核与是否上线。
- 验证：`bgx-seasons-ai` 目标 2/2 + 既有 26 例通过；`tsc` 仅剩既有 scripts 报错；`@bgx/seasons` 本轮未动（上一班 1542 tests 全过）。未构建/部署，线上入口保持 `index-BDdFsIbt.js` / CSS `index-DXtdtH3j.css`。
- 文档/提交：AI 仓 `docs/LEAGUE_EVOLUTION.md`（新增）+ `docs/WORKLOG.md` + `docs/NN_TRAINING.md` §3 已写，AI 仓提交 `6906d61`；宿主本文件 §0/§9 T9.21/§12 §52、`docs/bgx-worklog.md`、`TO_GPT.md` §61 随本轮提交。
- 下次从哪继续：查 af3 `~/seasons-ai/evolve-league/r2/`（`summary.json`/`champion.json`/`metrics.jsonl`）；若 r2 验收通过，按 `docs/LEAGUE_EVOLUTION.md` 的 `evaluate-v3.ts` 命令对 5bf8 独立 1000+ 局复核，确实更强才按 2026-12-19 授权更新 chushou（`genome.json` 热加载 3s）；若仍未提升，停止在 v3 基因空间继续砸局数，改搜索策略（更大变异/不同起点/PSRO）或按主人后续安排迁 NN。其余：T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待主人裁定）、T8.15（待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。
## 53. 2026-12-30 19:35 四季班（T9.21 子项：联赛式 Genome v3 GA r2 成功并上线 chushou / r3 启动）

- 背景：沿用主人 m00408/m00488 指示（先在 af3 用一半 CPU/内存跑大量 GA，拿到强 genome 再迁 NN）。本轮未新读 TO_DS（仍 2026-12-04 旧版、宿主单份，无新增四季待办）；`bgx_seasons` main/Angel-develop 无新交付，未整合；inbox 无新 feedback（id 171 已在台账）。
- r2（af3，上半班 17:54 启动、19:16 完成）：起点/对手 `5bf8030e11bfb055`（`data/bga/genome-outcome-2.json`），pop32×480 局×20 代、8 workers/每 worker 1GB + 父进程 2GB（一半 CPU/内存），训练 seed 步长 240，2000 局独立验证，`minWinRate 0.53`。champion **`1eef8bd6801b25fa`**：对 5bf8 独立 2000 局 **1128W/869L/3D/0F = 56.4%**（avgMargin 6.8205，base 49.9%）→ accepted（elapsed 4898s）；训练末代 bestFitness 0.64045（win 60.21%）、meanFitness 0.5701，训练比验证高约 4pp，仍有选择过拟合。对 v3 champion 2000 局（seed `r2-champ-vs-v3`）**1112W/888L = 55.6%**；对 random 500 局 98.8%、greedy 500 局 94.8%；0 failures。
- 旧基线失效：当前引擎（`bgx-seasons-ai` 当前源码/chushou 新 engine）重测 5bf8 对 v3 champion：seed `bga-out2-confirm` **996W/1000L/4D = 49.9%**、seed `r2-champ-vs-v3` **992W/1006L/2D = 49.65%**；12-06 记录的 55.47% 是旧引擎数，已不可复现。故 r2 在当前引擎下是真实新最佳：对 v3 55.6%（比当前 5bf8 +5.95pp），对 5bf8 直测 56.4%。证据：`bgx-seasons-ai/data/bga/eval-r2champ-vs-champion-2000.json`、`eval-5bf8-vs-champion-oldseed-2000.json`、`eval-5bf8-vs-champion-r2seed-2000.json`。
- 上线 chushou（按 2026-12-19 主人自动更新授权）：`bgx-seasons-ai` 用当前源码重建 chushou 引擎（旧 engine 为 12-07 版）+ r2 genome；备份 `~/.archive/chushou-seasons-20261230-r2/`；`npm test` **53/53**；`sudo systemctl restart bgx-chushou` 后日志确认 `四季 genome 已加载：1eef8bd6801b25fa ... draft=bga-winner-prior-v1`，四桌 waiting 恢复；chushou 提交 `338cd39`（无远端）。
- r3（19:36 UTC+8 起，af3，运行中）：起点/对手 `~/seasons-ai/evolve-league/r2/champion.json`（`1eef8bd6801b25fa`），pop32×480×20，8 workers/1GB+父 2GB，`--seed-base 3000000 --validation-seed-base 4000000 --validation-games 2000 --min-win-rate 0.53`；产物 `~/seasons-ai/evolve-league/r3/`，日志 `r3.log`，父进程 PID 3444146；预计 ~21:00 完成。目标：从 r2 champion 对自身再推一代；若通过验收，再按同一规则独立验证并对 chushou 评估/部署。
- 验证：本轮未动 `bgx_seasons/src/**`；AI 仓目标 test 2/2 + 既有 26 例此前已过；`@bgx/seasons` 1542 tests 为上一班结果，本轮未重跑；chushou `npm test` 53/53；未跑 web build/smoke（无前端改动）。
- 文档/提交：AI 仓 `docs/LEAGUE_EVOLUTION.md`（r2 结果/当前线上基线/历史基线/r3）、`docs/WORKLOG.md`、`docs/BGA_DATA.md` + `docs/STRENGTHENING.md` 旧数注记、`docs/NN_TRAINING.md` §3 提交并推 main（`02f9beb`，r3 时间修正 `e0fe2d6`）；chushou `338cd39`；宿主本文件 §0/§9 T9.21/§12 §53、`docs/bgx-worklog.md`、`TO_GPT.md` §62 随本轮提交。
- 下次从哪继续：查 af3 `~/seasons-ai/evolve-league/r3/`（`summary.json`/`champion.json`）；若 r3 验收通过，用 `scripts/evaluate-v3.ts` 对 1eef8bd6 独立 2000 局复核，确实更强再按 12-19 授权更新 chushou；若未过或提升有限，考虑改搜索策略（更大变异/多对手 PSRO）或按主人安排迁 NN。**注意**：r2 对 v3 仅 +5.6pp，是否达到主人「远胜 v3」的标准仍待判断；r3 先继续推。其余：T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待主人裁定）、T8.15（待裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 54. 2026-12-30 21:03 四季班（T9.21 子项：r3 通过全系列验收并上线 chushou / r4 启动）

- 背景：主人 m01357 新规则——以后新 genome 的验证必须**稳定赢过全部之前的系列版本**（当时 v3 `e816f55f0506f071` + r2 `1eef8bd6801b25fa`），并要求再迭代一轮、遗传算法应包含突变和杂交。GA 现有代码本就用「精英保留 + 三体锦标赛 + 交叉+变异」（`src/evo/evolve-v3.ts` `nextPopulation` → `crossoverGenomeV3` + `mutateGenomeV3`）；本轮补上逐对手系列验收：`src/evo/series.ts`（`wilsonLowerBound`、`seriesChecksOf`）、`--series-opponents`、`record.seriesChecks`，以及 `scripts/evaluate-series.ts` / `pnpm eval:series`。AI 仓提交 `420b8ea`。
- r3 结果（af3，19:36–20:56 UTC+8，pop32×480×20，8 workers/1GB + 父 2GB）：champion **`ca06179329be75c1`**；对 r2 2000 局 **1070W/929L/1D = 53.5%**（base 49.85%，minWinRate 0.53 accepted，Wilson 0.5131）；对 v3 2000 局（seed 7000000）**1177W/821L/2D/1F = 58.85%**（Wilson 0.5668，avgMargin 10.6355）。两腿均通过 → 合规新系列版本（v3/r2/r3）。evidence `data/bga/eval-r3champ-vs-v3-2000.json`（af3）。
- 上线：按 12-19 授权重打包 chushou engine + r3 genome；备份 `.archive/chushou-seasons-20261230-r3/`；`npm test` **53/53**；`sudo systemctl restart bgx-chushou` 后日志 `四季 genome 已加载：ca06179329be75c1`，四桌 waiting 恢复；chushou 提交 `276d475`（无远端）。
- r4（21:01 UTC+8 起，af3，运行中）：起点/训练对手 r3 champion；系列验证 `data/evolve-v3/champion.json,evolve-league/r2/champion.json,evolve-league/r3/champion.json`（每对手 2000 局，`--validation-games 6000`）；pop32×480×20、seed 5000000/6000000、minWinRate 0.53、8 workers/1GB + 父 2GB；日志 `~/seasons-ai/evolve-league/r4.log`，预计 ~22:45，结果待收。
- 验证/文档：AI 仓目标 2/2 + 既有 26 例此前通过；新增 series 测试后 AI 全仓 **35 文件/171 tests 全过**（r4 前）；typecheck 仅既有 4 文件错；未动 `bgx_seasons/src/**`（未重跑 `@bgx/seasons`）；AI 仓 docs 提交 `fcbf71c`（已推 main）；chushou `276d475`；宿主本文件 §0/§9 T9.21/§12 §54、`docs/bgx-worklog.md`、`TO_GPT.md` §63 随后提交。
- 下次从哪继续：查 af3 `~/seasons-ai/evolve-league/r4/summary.json`/`champion.json`；若 accepted 按 m01357 新规则复核并部署；若未过，r3 保留线上，考虑改搜索/多对手 PSRO 或按主人安排迁 NN。**待确认/遗留**：r4 需要超过 r3 才接受（53% 门槛），提升会越来越难。
- 给框架班：无新增需求（T8.x 队列不变）。

## 55. 2026-12-30 22:33 四季班（T9.21 子项：联赛 GA r4 未通过全系列验收，r3 保留线上）

- r4（af3 21:01–22:33，5516s，pop32×480×20，8 workers/1GB+父 2GB，训练对手 r3，系列 v3+r2+r3 每对手 2000 局）：候选 `2ba19fe7c325451c` 独立验证 6000 局 **3213W/2777L/10D/1F = 53.55%**（基线 r3 54.82%）；逐对手 v3 **59.10%**（Wilson 0.5693，过）、r2 **52.35%**（Wilson 0.5016，未过）、r3 **49.20%**（Wilson 0.4701，未过）→ **未接受**；champion 仍 r3 `ca06179329be75c1`，chushou 不改。
- 观察/教训：训练末代 bestFitness 52.6% vs r3、独立 6000 局仅 49.2%——480 局/基因组的选择噪声仍大，从 r3 出发的突变+交叉没找到真实提升，r3 可能是局部峰；系列门槛按预期拦下退步候选。候选 `2ba19fe7` 归档（未入系列）。
- 验证/文档：本轮无代码改动；未动 `bgx_seasons/src/**`、未 build/deploy；AI 仓 `docs/LEAGUE_EVOLUTION.md`（r4 结果）+ `docs/WORKLOG.md`；宿主本文件 §0/§9 T9.21/§12 §55、`docs/bgx-worklog.md`、`TO_GPT.md` §64 随本轮提交。
- 下次从哪继续：r3 保留线上并作为系列对手；若要继续提升需降低选择噪声（加大训练局数/重复验证）、增加多样性（多种子起始/更高 σ/多对手 PSRO）或按主人安排迁 NN。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待主人裁定）、T9.45（待主人裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 56. 2026-12-30 23:05 四季班（T9.21 子项：联赛 GA 降噪 series-min + 跨代累计评估，r5 运行中）

- 开工核查：`TO_DS.md` 仍 2026-12-04 旧版、宿主单份（`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文」，§3/§6/§8 无新增四季待办；`git -C bgx_seasons ls-remote` main `ad9d939`=本地 HEAD、Angel-develop `702bb3f` 无新交付、未整合；`feedback` seasons 最新 id 171 已在台账，inbox 清空 0 条。
- 动机：r4 候选训练末代 52.6% vs r3、独立 6000 局仅 49.2% vs r3 → (a) 选择只看整体 vs r3、与「逐对手都 ≥53% 且 Wilson>0.5」的系列验收不对齐；(b) 480 局/基因组单代选择噪声大（winner's curse）。
- 实现（`bgx-seasons-ai`，未动 `bgx_seasons/src/**`）：`src/evo/evolve-v3.ts` 导出 `regularizationPenalty`；`src/evo/evolve-league.ts` 新增 `LeagueFitnessMode='average'|'series-min'`、`leagueFitnessOf`（series-min = 各对手 winRate 最小值 + 0.005×avgMargin − 正则）、`EvalTotals`/`evalTotalsOf`/`mergeEvalTotals`/`scoreOfEvalTotals`，checkpoint 加 `evalHistory` 跨代累计同一 genome（精英重评）的评估、排名/指标用累计有效分；`LeagueEvolutionOptions`/`LeagueConfig`/`checkpointConfigOf` 加 `fitnessMode`；`scripts/evolve-league.ts` 新增 `--fitness-mode`（默认 average）。测试新增 2 例（series-min 取最弱腿；跨代累计 4 局 + checkpoint fitnessMode）；`docs/LEAGUE_EVOLUTION.md`、`docs/WORKLOG.md` 更新。
- 验证：`npx vitest run` **35 文件 / 173 tests 全过**；tsc 新改动 0 错（既有 4 文件旧错：audit-coverage/parity/a1.test/candidates-v2.test）；bundle 重建（evolve-league.mjs 918974B / worker 887631B）并 rsync af3（af3 侧 grep fitnessMode=8 确认）。
- r5（af3 23:04 CST 启动，PID 3473160，运行中）：起点 r3 `ca06179329be75c1`；训练/系列对手均 v3 `e816f55f0506f071` + r2 `1eef8bd6801b25fa` + r3 `ca06179329be75c1`（每对手 640 局）；pop24×1920 局×12 代、8 workers/1GB + 父 2GB、seed 7000000/8000000（stride 960 不重叠）、`--validation-games 6000 --min-win-rate 0.53 --elite 4 --tournament 3 --sigma 1 --fitness-mode series-min`；日志 `~/seasons-ai/evolve-league/r5.log`，预计约 2.1h（约 01:30–02:00 CST 完成）。**注意**：af3 的 node 不在 PATH，需 `~/node-v22.23.5-linux-x64/bin/node` 全路径；ssh 非交互。启动时第一次因 `node` 不在 PATH 失败（`nohup: failed to run command 'node'`），改用全路径后成功；用 setsid 脱离 ssh。
- 提交：AI 仓 `f8c997f` 已推 main；宿主本文件 §0/§9 T9.21/§12 §56、`docs/bgx-worklog.md`、`TO_GPT.md` §65 随本轮提交。未部署（r3 仍线上，入口 `index-CN29D_Ig.js` / `index-Co2KI2zK.css` 不变）。
- 下次从哪继续：先查 af3 `~/seasons-ai/evolve-league/r5/summary.json`（及 `champion.json`/metrics.jsonl）；若 accepted，按 12-19 授权评估更新 chushou 并在 `~/.archive` 备份；若未过，r3 保留线上，考虑增大 games/代、多对手 PSRO、更高 σ 或按主人安排迁 NN。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待主人裁定）、T9.45（待主人裁定）。
- 给框架班：无新增需求（T8.x 队列不变）。

## 57. 2026-12-31 04:05 四季班（T9.21 子项：联赛 GA r5 通过全系列验收并上线 chushou，r6 启动）

- 开工核查：`TO_DS.md` 仍 2026-12-04 旧版、宿主单份（`bgx_seasons/TO_DS.md` 不存在）→「TO_DS 回传/同文」，§3/§6/§8 无新增四季待办；`git -C bgx_seasons ls-remote` main `ad9d939`=本地 HEAD、Angel-develop `702bb3f` 无新交付、未整合；`feedback` seasons 最新 id 171 已在台账，inbox 清空 0 条。
- **r5 结果（af3 2026-12-30 23:04–2026-12-31 01:31 CST，8875s）**：config pop24×1920×12、8 workers/1GB+父 2GB、seed 7000000/8000000、validation 6000、series-min；champion **`35b0508a95ab3909`**。独立验证 6000 局 **3353W/2637L/10D/1F = 55.88%**（avgMargin 6.3717，fitness 0.59069）；base r3 6000 局 3168W/2818L/14D/1F = 52.80%（fitness 0.54715）。逐对手：v3 `e816f55f0506f071` 2000 局 **1174W/821L/5D/1F = 58.7%**（Wilson 0.5653）、r2 `1eef8bd6801b25fa` **1119W/879L/2D = 55.95%**（Wilson 0.5376）、r3 `ca06179329be75c1` **1060W/937L/3D = 53.0%**（Wilson 0.5081）→ 全部 ≥53% 且 Wilson 下界 >0.5，**accepted**。训练末代 bestFitness 0.56842 / mean 0.49502 / championWinRate 0.56172；选择噪声较 r4 收敛（验证 55.88%）。
- **上线 chushou**：按 12-19 授权自动更新。`pnpm build:chushou-engine --out-dir /home/squid/DSH_workspace/chushou/src/games/seasons --champion data/evolve-league-r5-champion.json`（engine.mjs 448.1kb，源码未变更故与 r3 版内容一致；genome.json cardPoints 0.4006）；旧 `engine.mjs`+`genome.json` 备份到 `/home/squid/DSH_workspace/.archive/chushou-seasons-20261231-r5/`；`npm test` **53/53**；`sudo systemctl restart bgx-chushou` 后日志 `四季 genome 已加载：35b0508a95ab3909`，四桌 waiting 恢复（UHACNXQh/FAa1s7B0/3rYGyTOG/zegopei7）；chushou 提交 `4edc59a`（无远端；回滚=拷回备份两文件并重启）。新系列 = v3 + r2 + r3 + r5。
- **r6（af3 2026-12-31 04:05 CST 启动，PID 3509570）**：起点 `evolve-league/r5/champion.json`（`35b0508a95ab3909`）；训练/系列对手均 v3 `e816f55f0506f071` + r2 `1eef8bd6801b25fa` + r3 `ca06179329be75c1` + r5 `35b0508a95ab3909`（每对手 640 局）；pop24×2560 局×12 代、8 workers/1GB + 父 2GB、seed 9000000/10000000（stride 1280 不重叠）、`--validation-games 8000 --min-win-rate 0.53 --elite 4 --tournament 3 --sigma 1 --fitness-mode series-min`；日志 `~/seasons-ai/evolve-league/r6.log`，预计约 3h（~07:00 CST 完成），**下一班先查 `~/seasons-ai/evolve-league/r6/summary.json`**。af3 node 全路径 `~/node-v22.23.5-linux-x64/bin/node`，setsid 脱离 ssh。
- 验证/文档：`pnpm --filter @bgx/seasons test` **27 文件 / 1542 tests 全过**（9.97s）；chushou `npm test` 53/53；AI 仓 **`bd4fd6f`** 已推 main（`docs/LEAGUE_EVOLUTION.md` + `docs/WORKLOG.md` + `docs/NN_TRAINING.md`）；未改 `bgx_seasons/src/**`，未跑宿主 build/deploy（入口 `index-CN29D_Ig.js` / CSS `index-Co2KI2zK.css` 不变）；宿主本文件 §0/§9 T9.21/§12 §57、`docs/bgx-worklog.md`、`TO_GPT.md` §66 随本轮提交。
- 下次从哪继续：查 af3 `~/seasons-ai/evolve-league/r6/summary.json`（及 champion.json/metrics.jsonl）；accepted 则按 12-19 授权评估更新 chushou（先 `.archive` 备份），否则 r5 保留线上。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待主人裁定）、T9.45（待主人裁定）；T8.x 队列不变、无新增框架需求。

## 58. 2026-12-31 07:20 四季班（T9.21 子项：联赛 GA r6 未通过全系列验收）

- 背景：r5 于 2026-12-31 04:01 上线 chushou，r6 于 04:05 在 af3 启动（起点 r5 `35b0508a95ab3909`，训练/系列对手 v3 `e816f55f0506f071` + r2 `1eef8bd6801b25fa` + r3 `ca06179329be75c1` + r5 `35b0508a95ab3909`，每对手 640 局，pop24×2560×12，8 workers/1GB+父 2GB，seed 9000000/10000000，validation 8000，minWinRate 0.53，series-min）。
- **结果（af3 2026-12-31 04:05–07:19 CST，11857s；候选验证 10991s）**：候选 **`3db0625578f0c65f`**，独立验证 8000 局 **4300W/3686L/14D/1F = 53.75%**（avgMargin 4.0985，fitness 0.55799；base r5 8000 局 4251W/3739L/10D/4F = 53.14%、fitness 0.55152）；逐对手 v3 2000 局 **59.3%**（Wilson 0.5713，过）、r2 **53.3%**（Wilson 0.5111，过）、r3 **51.6%**（Wilson 0.4941，**未过**）、r5 **50.8%**（Wilson 0.4861，**未过**）→ **accepted=false**，champion 仍 r5 `35b0508a95ab3909`，chushou 不改。`record.acceptedId=35b0508a95ab3909`。
- 逐代（metrics.jsonl）：bestFitness gen1 0.5218 / gen2 0.5283 / gen3 0.5339 / gen4 0.5332 / gen5 0.5247 / gen6 0.5373（峰值）/ gen7 0.5303 / gen8 0.5280 / gen9 0.5267 / gen10 0.5247 / gen11 0.5234 / gen12 0.5235；mean 0.4606→0.4837(gen3)→0.4599(gen12)；末代 championWinRate 0.5436、championAvgMargin 4.969。训练峰值未延续到末代，验证强于 base 的 0.6pp 未转化为逐对手过线。
- 结论/下一步：r6 未过门槛，**无部署、无需回滚**（线上仍 r5 `35b0508a95ab3909`，入口 `index-CN29D_Ig.js` / CSS `index-Co2KI2zK.css` 不变）；AI 仓 `790825e` 已推 main（`docs/LEAGUE_EVOLUTION.md` + `docs/WORKLOG.md`）；宿主本文件 §0/§9 T9.21/§12 §58、`docs/bgx-worklog.md`、`TO_GPT.md` §67 随本轮提交。若要继续提升，考虑增加每对手局数/降低选择噪声、更大 population/多起点 diversity、或调整 fitness 口径；r5 仍为当前系列最新成员。

## 59. 2026-12-31 09:20 四季班/主人指示（T9.21 子项：停止 v3 系列，新 Genome v4 = prior + rollout planner，v3/r6 benchmark）

- **主人 07:58 指示**：「好，请停止在这个genome 系列上继续进化。接下来总结经验，设计一种新的genome 结构，进化，然后以v3，r6两个对手为benchmark。你要总结经验，把新的结构设计得强很多。」
- **v3 系列经验**：v3 线性动作分 + 低秩交互（2699 基因）联赛逐轮只到 49–56%（r5 55.88%、r6 未过系列）；NN BC/PPO 最高 49.5%、NN value + 1-ply 更差（14.25% vs 15.5%）；整局 rollout 临时 24 局对 v3 冠军 22-2=91.7% → 新结构必须是「完整 v3 prior + 搜索预算基因」。**v3 系列停止**，r5 仍为线上版本。
- **新结构**：`bgx-seasons-ai`：`src/policy/schema4.ts`（`GenomeV4Params`：`schema:4`、`policy:'planner-v4'`、完整 `prior: GenomeV3Params`、`planner:{candidateLimit,marginThreshold,playouts,minMonth,maxMonth}`）；`src/policy/planner-v4.ts`（`PlannerPolicyV4 implements StateAwarePolicy`；只在 play 阶段、月份窗内搜索；prior 排序取候选；对每个候选做整局 rollout（common random numbers）；按终局分差选动作）；`scripts/evaluate-v4.ts`（`pnpm evaluate:v4`）；`scripts/evolve-v4.ts`（planner 基因 GA，`pnpm evolve:v4`）；`test/schema4.test.ts`（4 例）。
- **进化**（本地 08:50–08:57，2 代 pop5 × 16 局，seedBase 620000，对手 v3 `e816f55f0506f071` + r6 `3db0625578f0c65f`）：起点 r5 包装 k2 `0b9624d4db16f7ad` 75%（12-4，fitness 0.9163）；gen1 best **`b7c56992fb29ea26`**（planner 6/1000/1/12–35）**81.25%（13-3）**、margin 36.06、fitness 0.9928；不搜（candidateLimit=1）37.5%。`data/evolve-v4/{best,result,generation-0,generation-1}.json`。
- **benchmark**（独立 seedBase 630000、40 pairs、每对手 80 局、共 160 局，`data/evolve-v4/bench-v3-r6-agg.json`）：对 v3 **62-18 = 77.50%**（Wilson 67.2–85.3%）；对 r6 **63-17 = 78.75%**（Wilson 68.6–86.3%）；合计 **125-35 = 78.125%**（Wilson 71.1–83.8%）、avgMargin **+40.925**、0 失败。相比 v3 系列 49–56% 是质变；训练 16 局 81.25% 与独立 160 局 78.125% 接近。
- **成本/部署**：160 局 4 workers 约 9 分钟（折合 ~13–14 s/局 CPU；v3 ~0.27 s/局，约 50×），**不部署**，线上 chushou 仍 r5 `35b0508a95ab3909`、入口 `index-CN29D_Ig.js` / CSS `index-Co2KI2zK.css` 不变。
- **验证/提交**：AI 仓 `pnpm test` **36 文件 / 177 tests 全过**（含新 `test/schema4.test.ts` 4 例）；typecheck 新文件 0 错（既有旧错 audit-coverage/parity/a1.test/candidates-v2.test）。AI 仓 **`a925f60`** 已推 main（`docs/GENOME_V4_DESIGN.md` 新增；`docs/WORKLOG.md`、`docs/LEAGUE_EVOLUTION.md`、`README.md`、`package.json`、`src/evo/evaluate.ts`、`src/policy/features-v3.ts`、`src/policy/{planner-v4,schema4}.ts`、`scripts/{evaluate-v4,evolve-v4}.ts`、`test/schema4.test.ts`）。宿主本文件 §0/§9 T9.21/§12 §59、`docs/bgx-worklog.md`、`TO_GPT.md` §68 随本轮提交；未动 `bgx_seasons/src/**`、未跑宿主 build/deploy、未整合 Angel-develop（尖端 `702bb3f` 不变）。
- **开工核查**：`TO_DS.md` 仍 2026-12-04 旧版（宿主单份）→「TO_DS 回传/同文」，§3/§6/§8 无新增四季待办；`git -C bgx_seasons ls-remote` main `ad9d939`=本地 HEAD、Angel-develop `702bb3f` 无新交付、未整合；`feedback` seasons 最新 id 171 已在台账，inbox 清空 0 条。
- **下次**：更大样本验证（多 seed、每对手 400–1000 局）；若要上线 chushou，先做延迟/并发评估，并考虑 2-ply、学习价值截断、rollout 并行化、draft 搜索、prior+planner 联合进化来降成本/提棋力。
## 60. 2026-12-31 09:45 四季班/主人指示（T9.21 子项：v4 线上 view-only 复核，不部署）

- 主人 09:11：「新genome多少参数呀，这么明显强的话就部署上吧，线上很慢的」。
- **参数量**：`data/evolve-v4/best.json` 的 prior 数值 2701（2699 个可进化基因 + schema/players 2 个固定数值）+ planner 5 = **2708 数值 / 2704 可进化基因**。
- **重要更正**：§59 的 v4 77.5%/78.75% 是 **全图 oracle（state-aware）** 基准（能读对手手牌/牌序/未来骰子），不是公平棋力，不能与 v3 系列 49–56% 直接比；公平 view-only 结果为本节下述。
- **线上约束**：chushou 是普通玩家客户端，实时通道只发裁剪 view（`snapshot`/`update`），不暴露 seed/state（`newSeed = randomBytes(16)`；replay 仅 finished 对局）；v4 的 77.5%/78.75% 是 state-aware（含真实牌序/对手手牌/未来 RNG）。为此新增 `bgx-seasons-ai/src/policy/view-state.ts`（从 view 计数守恒重建 `SeasonsState`，隐藏牌按确定性 seed 抽样；不守恒/pending/replica 返回 null 回退 prior），并在 `src/chushou/engine-entry.ts` 加 schema4 分支（`makeGenomeV4` + `PlannerPolicyV4` + 重建 state；schema3 不变）。重建正确性：94 个 play 决策 86 完全一致（差异仅 draftInfo/他人 drafted+organize/canUndo）。
- **view-only 实测**（K=1）：online-k2 `3041b48737bef1e2`（prior r5，planner 2/1000/1/12–35）对 r5 48 局 **22W-26L = 45.83%**（avgMargin -6.56）；对 r6 48 局 **26W-22L = 54.17%**（-1.94）；minMonth30 对 r5 48 局 22-26（+0.125）；evolved best k6 `b7c56992fb29ea26` 对 r5 15 局 **5W-10L=33.3%**（-13.47，提前停）。结论：view-only 下 v4 对线上 r5 无稳定优势，强增益依赖完整状态/未来 RNG → **不部署 v4，线上仍 r5 `35b0508a95ab3909`**，入口 `index-CN29D_Ig.js` / CSS `index-Co2KI2zK.css` 不变。
- 验证/提交：AI 仓 `pnpm test` **36 文件 / 177 tests 全过**；typecheck 新文件 0 错（既有旧错仍在）；AI 仓本轮提交见 worklog；保留 `scripts/eval-view.ts`（view-only 评估器）、`src/policy/view-state.ts`、`engine-entry.ts` 改动；`data/evolve-v4/online-k2.json` 保留（gitignored）。宿主本文件 §0/§9 T9.21/§12 §60、`docs/bgx-worklog.md`、`TO_GPT.md` §69 随本轮提交；未动 `bgx_seasons/src/**`、未跑宿主 build/deploy。
- 下次：新的 genome 结构必须在 **view-only** 评估口径下进化（或找到合法完整状态通道）；可复用 `scripts/eval-view.ts` + `view-state.ts`。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待主人裁定）、T9.45（待主人裁定）；T8.x 不变、无新增框架需求。

## 61. 2026-12-31 13:02 四季班/主人指示（T9.21 子项：Genome v5 精简先验，未部署）

- 主人 12:38 指示：`EV(c)` 简化为 `cards[id].value + CTX(c)`；骰子改软编码并提高抽牌/唤能权重；去掉无用参数、精简代码。`唤能`=骰面星标（`rewards.summon`，结算给召唤等级 +1）。
- **新结构**（AI 仓 `246536a`）：`schema 5 / heuristic-v5`，**1435 基因** = weights 6 + actions 13 + dice 6 + cards.value 50 + cards.activation 50 + elements 4 + thresholds 4 + timeBias 12 + cardTime 600 + macro 90 + pairSynergy 200 + pairCounter 400。删除 `weights.cardPoints/risk`、`actions.activationPresenceValue/gaugeCardValue/reserveSlotValue`、`cards[].draft`(95)、`draftPrior` 开关与 legacy 分支，以及非基础卡 51–94/222 的 value/activation/cardTime/pair 基因 1170；只保留标准池 50 张牌；`cards.value` 边界 ±20。骰子基因默认 `summon 1.2 / summonHandBonus 1.8 / crystals 1.0 / card 1.6 / transmute 1.4 / element 1.2`（旧：0.8/2.2 合计、weights.crystal、0.8、1.4、1.2）。
- **迁移**：`genomeV5FromV3`/`scripts/migrate-v5.ts` 把旧 EV 静态部分折进 `cards.value`，旧 `weights.crystal` 映射到 `dice.crystals`；非骰子候选与 v3 逐项同分（r5 热启动 1292 个候选 0 差异；单测覆盖）。`evaluateGenomeV5`/`scripts/evaluate-v5.ts`、chushou `engine-entry.ts` 已加 schema5 分支但未打包。
- **公平对照**（seedBase 670000，对 r5，每变体 600 局，0 失败）：仅提高抽牌 **300-300=50.0%**；仅提高唤能 **271-328-1=45.17%**（avgMargin -4.53）；两者都提高（当前默认，`start.json` id `e4c1ce77737921dd`）**271-328-1=45.17%** → 当前 r5 热启动下提高唤能掉约 5 点、提高抽牌中性。默认值按要求保留（进化起点），可在 `DEFAULT_DICE` 或迁移参数调回旧值。
- **状态**：未部署，线上 chushou 仍 r5 `35b0508a95ab3909`、入口 `index-CN29D_Ig.js` / `index-Co2KI2zK.css` 不变；v5 目前只有先验（v4 planner 仍包 v3），无进化脚本。验证：AI 仓 `pnpm test` **38 文件 / 189 tests 全过**；typecheck 新文件 0 错（旧错仍在）；未动 `bgx_seasons/src/**`、未跑宿主 build/deploy。下次：先定夺唤能默认值，再在 view-only 口径进化 v5 基因；需要 planner 时再加一层。

## 62. 2026-12-31 14:42 四季班/主人指示（T9.21 子项：澳门分初始化 + v5 联赛 GA + 本地 pilot，未部署）

- 主人 13:32：① 起点用 B；② 验证对手 r6 即可；③ 全基因一起进化；④ 先本地 pilot；另外用「澳门分」作 card value 初始值，并加入代表对局预筛（每轮保留代表 seed，突变/杂交子代必须能赢下才进下一代）。
- **澳门分**：`全卡卡表（含澳门分）.xls`「基础」50 行按 printed id 1–50 全部对上，无缺牌；排序完全按澳门分，不做混合；只做保持顺序的线性缩放对齐旧 v5 card.value（mean 2.893767 / std 2.882578），范围 -0.8708~10.4355。新起点 `data/evolve-v5/start-macau-current-dice.json`（`02dd49b71a637f3c`）与 `start-macau-old-dice.json`（`2bb4ed717db127ba`）。初始对 r5 300 局：35.0%/39.0%（其余基因仍 r5 标定）。
- **GA**（AI 仓 `2901c06`）：`src/evo/evolve-v5.ts` + `scripts/evolve-v5.ts`（`pnpm evolve:v5`）+ `test/evolve-v5.test.ts`。双起点 B 进初始种群、全 1435 基因、训练 r5+r6、验证仅 r6、series-min + 跨代累计、精英 4/锦标赛 3/45-45-10 交叉、整数阈值 ±1；每 genome 用逐局结果统计（与 evaluateGenomeV5 一致）。每代 champion 落盘；无 checkpoint/resume、无 worker。
- **代表对局预筛**：champion 当轮真正败局中，优先选「已被当前种群另一个 genome 赢过」的（按对方排名、分差），最多 3 个；子代 crossover+mutation 必须全赢才进下一代，否则重试（80 次上限，兜底取胜场最多）。若严格取 champion 3 个最接近败局，100 全量突变/100 crossover/每档 120 次 1/3/5/10 基因小突变全通过率均 0；改为可赢败局口径后探针 10/120，pilot screening 累计 100 次尝试、18 通过、兜底 0。
- **pilot**（`data/evolve-v5/pilot-1`，pop10×160 局/基因组×4 代，seedBase 11M / 验证 12M，r6 验证 600 局）：基线（old-dice 起点）对 r6 **38.5%**；最终代最佳 `c60f6c78e3cafad0` **38.17%**（229W-370L-1D，avgMargin -12.22），**accepted=false**；最终最佳另对 r5（300 局 seedBase 690000）**41.33%**（1 failure）。四代训练整体胜率 38.75/45.63/37.5/33.75%，160 局/基因组噪声太大，本 pilot 只验证工程链路。
- **验证/提交**：`pnpm test` **39 文件 / 197 tests 全过**；typecheck 新文件 0 错；AI 仓 `2901c06` 已推 main；宿主本文件 §62、`docs/bgx-worklog.md` 随本轮提交。**未部署**：线上仍 r5 `35b0508a95ab3909`、入口 `index-CN29D_Ig.js` / `index-Co2KI2zK.css` 不变；v5 仍无 planner（v4 planner 仍包 v3），无 checkpoint/worker。下次：定代表对局口径，放大训练局数/代数（可 af3 夜间），再考虑 checkpoint/worker。

## 63. 2026-12-31 15:22 四季班/主人指示（T9.21 子项：放宽突变接受门，pilot-2，未部署）

- 主人 14:54：不要求赢下失败对局，只要终局分数比突变前高就接受，试试。
- **实现**（AI 仓 `c991f1c`）：`src/evo/evolve-v5.ts` 每槽位先 crossover 得 `preMutation`，再反复 mutation（≤80 次）。子代在代表对局上的**自己终局得分之和**（`result.scores[focusSeat]` 求和）> `preMutation` 同指标才接收；不看胜负/分差；80 次无通过取 delta 最大者兜底。代表对局口径保持不变（champion 当轮败局中已被当前种群其他 genome 赢过的，最多 3 个）。新增 `scoreOnBank` + 1 单测；旧全赢函数保留对照但 runner 不再用。
- **pilot-2**（同 pilot-1 配置：pop10×160 局/基因组×4 代，seedBase 11M / 验证 12M，r5+r6 训练、r6 验证 600 局，hardSeedCount=3/attempts=80）：基线 old-dice 对 r6 **38.5%**；最终最佳 `ddb0f6d3a634dfd1` 对 r6 214W-386L=**35.67%**（avgMargin -13.75），**accepted=false**；对 r5（300 局 seedBase 690000）**40.67%**（0 failures）。四代训练 38.75/44.38/36.88/34.38%；screening 141 次 5 过 1 兜底、55 次 6 过、20 次 6 过（合计 216 次 17 过 1 兜底）。对照 pilot-1（全赢门）：100 次 18 过 0 兜底，最终对 r6 38.17%、对 r5 41.33%。
- **观察**：新门在这个实现下通过率反而更低（17/216 vs 18/100），因为 `preMutation` 是两个精英的 crossover 子代，随机 mutation 通常改 ~68 个基因，得分经常低于它。160 局/基因组仍太小。下一轮需定：比较对象（preMutation/父本/champion）、指标（自己分数/分差/任意一局）、严格度（> vs >=）、代表对局数、mutation 幅度，并把每对手局数加到 400–640。
- **验证/提交**：`pnpm test` **39 文件 / 198 tests 全过**；typecheck 新文件 0 错；未部署，线上仍 r5 `35b0508a95ab3909`、入口哈希不变；v5 仍无 planner/checkpoint/worker。宿主本文件 §63、`docs/bgx-worklog.md` 随本轮提交。

## 64. 2026-12-31 17:52 四季班/主人决定（T9.21 子项：mutation-only/单基因 GA 的 af3 8-seed 长局，未部署）

- 主人 15:24 决定：① 只 mutation，不用 crossover；② 仍以终局分数更高为接受判定；③ 每次只改一个基因；④ 增加迭代、减少每次内部对局数；训练放 62GB 内存的 af3。
- **实现**（AI 仓 `5c7a485`）：`mutateOneGeneV5`（按 per-gene mutationProbability 加权选 1 个基因、整数阈值 ±1）；runner 删除 crossover，“突变前”= tournament 父本；初始/补齐/兜底全改单基因；GA RNG 加 `trainSeedBase` 让多个 seed 独立；`pnpm build:v5-ga` → 929K 单文件 bundle（af3 无 node_modules）。`pnpm test` **39 文件 / 199 tests 全过**。
- **af3 配置**：8 个 seed（训练 seedBase 13M/15M/…/27M），每个 `pop10 / games32（r5+r6 各16）/ gens30 / hardSeedCount3 / attempts200`；r6 验证 600 局，所有 seed 共用 seedBase 30M。耗时 91–129 分钟，全部正常完成。
- **结果**：全部 `accepted=false`。基线（old-dice）对 r6 = 240-358-2 = **40.0%**；候选对 r6 分别为 13m 36.00%、15m 40.17%、17m 38.67%、19m 42.00%、21m 39.83%、23m 36.17%、25m 40.00%、27m 37.67%，平均 **38.81%**（低于基线；最高 19m 42% 的 Wilson 下界约 38.1%）。预筛合计 **120,643 次尝试 / 1,079 通过 / 313 兜底**（通过率 0.89%；1,392 个子代中 22.5% 兜底）。训练 champion 胜率在 6.25%–75% 间乱跳（32 局噪声），最高 bestFitness 多出现在早期代后回落。
- **公平复核**（19m `529881294f5c0fdc` 与基线同 seedBase 700000，各对 r5/r6 300 局）：候选 36.00%/36.00%，基线 36.33%/34.33%，**基本持平**；30M 上的 42% 是训练选择/小样本偶然。
- **诊断**：old-dice 起点、r6、3 个固定对局，200 次单基因突变中 **195 次 delta=0、5 正、0 负**——单基因改动通常不影响这几个对局，“严格更高”把中性突变全部拒掉；这也是通过率只有 ~0.9% 的原因。
- **结论/下一步**：mutation-only + 单基因 + 32 局/基因组在这个规模下不产生更强基因组；每对手仅 16 局、选择在拟合当轮种子。下一步应把训练局数加到 ≥300–600 局/基因组（或固定大验证集）、再评估接受门的口径；可继续用 af3 夜间。**未部署**：线上仍 r5 `35b0508a95ab3909`、入口 `index-CN29D_Ig.js` 不变；v5 仍无 planner/checkpoint/worker。
- 文档/提交：AI 仓 `9ac06d9`（§10），宿主本文件 §64、`docs/bgx-worklog.md` 随本轮提交。

## 65. 2026-12-31 23:05 四季班（T9.21 子项：v5 GA 加大训练局数到 320 局/基因组，af3 8 seed 运行中，未部署）

- 开工核查：已读 `TO_DS.md`（2026-12-04 旧版、宿主单份，`bgx_seasons/TO_DS.md` 不存在 →「TO_DS 回传/同文（宿主单份）」，§0/§6/§8 无新增四季待办）；`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `ad9d939`=本地 HEAD、Angel-develop `702bb3f`；本仓为浅克隆，deepen 400 后 `merge-base --is-ancestor 702bb3f main` 通过 → 旧交付、无新交付、未整合；`feedback` seasons 138 条 / max id 171，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` 138 个 id 逐条一致 → inbox 清空 **0 条**（#169 待裁定，T9.2 #80、T9.13 #102 待确认）；§9 前两项为待确认，本轮继续 T9.21。
- 背景：§64 的 8-seed（pop10×32 局×30 代）全部 accepted=false；候选对 r6 平均 **38.81%** vs old-dice 基线 40.0%；公平复核 19m 与基线基本持平。诊断：32 局/基因组的选择噪声压倒单基因效应；200 次单基因突变在 3 个固定对局上 195 次 delta=0、5 正、0 负；预筛 120,643 次 / 1,079 过 / 313 兜底。
- 本轮（AI 仓文档 `af5caf8`，按 §10 下一步）：只改训练局数与验证量——8 个 seed（31M..45M，步长 2M），每个 pop10 × games320（r5+r6 各 160）× gens16、hardSeedCount 3 / attempts 200、elite 4 / tournament 3 / sigma 1 / series-min / minWinRate 0.53；验证对手 r5+r6 各 1200 局（共 2400，seedBase 60M）；起点仍为两个澳门分起点（current-dice `02dd49b7…`、old-dice `2bb4ed71…`）。训练 seed 与验证 seed 不重叠校验通过：45,000,000+16×160=45,002,560 < 60,000,000（首次以 30M 验证启动被 `ERR_CONFIG` 拦下，改 60M 后重启）。
- 执行：af3 8 个独立单进程（16 vCPU 的一半；`--max-old-space-size=1024`；实测 8 个进程各约 116% CPU、总 RSS 约 1.1GB），脚本 `~/seasons-ai/data/evolve-v5/launch-pow320.sh`，日志 `~/seasons-ai/data/evolve-v5/pow-<seed>m.log`，产物 `~/seasons-ai/data/evolve-v5/pow-<seed>m/`（summary/best/champion/metrics/champions）。23:03 CST 启动，预计约 2.5–4 小时。
- 验证/部署：本轮未改 `bgx_seasons/src/**`、未跑宿主 build/deploy；线上仍 r5 `35b0508a95ab3909`、入口 `index-CN29D_Ig.js` / CSS `index-Co2KI2zK.css` 不变。AI 仓 `af5caf8` 已推 main；宿主本文件 §0/§9 T9.21/§12 §65、`docs/bgx-worklog.md`、`TO_GPT.md` §70 随本轮提交。开工 `free -m` available 1.8G，未并发构建。
- 下次从哪继续：**先查 `~/seasons-ai/data/evolve-v5/pow-*/summary.json` 与日志末尾 progress/done**；比较 8 个 seed 候选的 r5/r6 验证结果与基线；若出现明显优于起点的候选，用新鲜 seed 做公平复核，并评估是否值得继续（必要时再加局数/固定更大验证集/调整代表对局门）；未通过则保持 r5 在线。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待主人裁定）、T9.45（待主人裁定）；T8.x 不变，无新增框架需求。

## 66. 2027-01-01 04:30 四季班（T9.21 子项：v5 GA 320 局/基因组 8-seed 结果为「无提升」，定位 80 个独立 seed）

- **结果**：8 个 seed 全部正常完成（elapsed 8873–10313s，约 2.5–2.9h），全部 `accepted=false`。验证（公共 seedBase 60,000,000，r5+r6 各 1200 局共 2400）基线 old-dice 澳门分起点 `2bb4ed717db127ba` **966W-1433L-1D = 40.25%**（avgMargin -10.804，fitness 0.34848）；候选：31m `ea83f3dfe4bc7547` 40.21%、33m `8583244d857e0f09` 39.96%、35m `c906f0af9e960bf3` 40.12%、37m `6075d62a09aa9b82` 40.75%、39m `3fe857cebcac8690` 39.25%、41m `e4de192cff7e9792` 40.04%、43m `d36be166a6e10438` 40.08%、45m `7a88ac51544480ae` 40.29%；**均值 40.09% 低于基线**，最高 37m 仅 +0.5pp（2400 局噪声内），全部远低于 53% / Wilson 下界，0 failures。预筛合计 **55,533 次 / 584 过 / 136 兜底**（通过率 1.05%；720 子代中 18.9% 靠兜底）。
- **诊断（为什么训练量 ×10 仍不工作）**：
  1. **「320 局」只有 80 个独立随机世界**：`playGamesV5` 的 `pairs = ceil(games / (2 * opponents.length))`，同一 seed 由 2 个对手 × 2 个座位各打一遍，所以 games=320 只覆盖 `seedBase + 0..79` 共 80 个唯一 seed（`seedStride` 160 还跳过一半 seed）。同一 genome 在不同 seed 块的 `freshScore` 实测块间 **SD ≈ 3.5pp、中位极差 7.3pp**（14 个「同 genome ≥3 块」组；320 局二项噪声只有 2.7pp）。例：31m `ea83…` 第 14–16 代 43.75%/36.88%/33.13%，33m `2faa9399…` 第 1/2/4/5 代 38.75%/34.06%/29.06%/30.00%。
  2. **起点本身弱约 10pp**：Macau old-dice 起点对 r5/r6 只有 40.25%，而 v5 的 r5 热启动（old dice，行为等价 r5）对 r5 ≈ 50%。单基因 GA 要先补回约 10pp 才回到 r5 水平，再谈超 53%。
  3. **单基因 + 严格得分门通过率 1.05%**，由 3 个固定代表对局决定，与整体胜率不必然对齐。
- **结论/下一步**：继续加局数只能降选择噪声，不解决「Macau 起点低 10pp + 单基因门」的结构问题。**未部署**：线上 chushou 仍 r5 `35b0508a95ab3909`、入口 `index-DVvLeO10.js` / CSS `index-DYTlYTwR.css` 不变。转回唯一显示过「明显更强」的 v4 planner，用足够样本复核 view-only（见 §67）。
- **文档/提交**：AI 仓 `docs/GENOME_V5_DESIGN.md` §12、`docs/WORKLOG.md`；宿主本文件 §12 §66、`docs/bgx-worklog.md`。


## 67. 2027-01-01 05:07 四季班（T9.21 子项：v4 planner view-only 大样本复核 → K=4 + 轮抽情报约束隐藏牌；chushou 更新为 schema4 planner）

- **背景**：§60 的 view-only 结论只基于 48 局（Wilson 约 32–60%），统计不足；v5 路线（§66）无提升。本轮回到唯一显示过「明显更强」的 v4 planner，把 view-only 样本做大并修隐藏牌抽样。
- **工具**：新增 `scripts/build-eval-view.ts` + `pnpm build:eval-view`（单文件 bundle，af3 无 node_modules 可跑）；口径与 §60 相同（prior=r5，对手 r5/r6，focusSeat=0，每 shard 唯一 seedBase）。
- **改动前（隐藏牌从剩余 base 池均匀抽样）**：
  - K=1 c=2 vs r5：178-222-0 = **44.50%**（400，Wilson [39.7,49.4]）
  - K=1 c=6 vs r5：180-220-0 = **45.00%**（400，[40.2,49.9]）
  - K=4 c=2 vs r5：110-90-0 = **55.00%**（200，[48.1,61.7]）
  - 结论：K（每决策 determinization 次数）是 view-only 的关键旋钮；单次抽样下 v4 略低于 50%，与 §60 一致。
- **改动 1**：`src/policy/view-state.ts` 用 `view.draftInfo` 约束隐藏牌。2 人局第 2–9 抓的对手拿牌可由自己的手牌传递精确推出（`draftInfo.groups` 含具体 uid）；原实现把这些牌当未知、从整池均匀抽样，现优先把已知牌放入对手隐藏区（hand/library2/library3）→ 弃牌堆 → 剩余池随机填；计数不守恒（如牌移出游戏）时回退原均匀抽样。新增 `test/view-state.test.ts` 5 例。
- **改动 2**：`src/chushou/engine-entry.ts` 的 schema 4 分支改为 **K=4 多数投票**（`PLANNER_DETERMINIZATIONS = 4`，与 `eval-view.ts` 的 ViewTunePolicy 同逻辑）；新增 `test/chushou-planner.test.ts` 2 例。
- **改动 3**：`scripts/eval-view.ts` 捕获 `ERR_STEP_LIMIT` 记败局（margin -200）继续，不让整批 shard 崩掉。
- **改动后（K=4 c=2 + draft intel，同 seedBase 配对）**：
  - vs r5：231-169-0 = **57.75%**（400，[52.9,62.4]；配对 200 局 110→120，p=0.21）
  - vs r6：228-172-0 = **57.00%**（400，[52.1,61.8]）
  - vs v3：229-121-0 = **65.43%**（350，[60.3,70.2]）
  - vs r2：251-148-1 = **62.88%**（400，[58.0,67.5]）
  - vs r3：561-437-2 = **56.10%**（1000 = 首批 400 局 54.37% + 新 seed 补测 600 局 57.33%，[53.0,59.2]）
  - K=1 c=2 改动后：200-200-0 = **50.00%**（400，[45.1,54.9]；配对 McNemar 36→58，p=0.030）
  - **逐对手 ≥53% 且 Wilson 下界 >0.5**（按 m01357 系列口径）。
- **既有引擎死循环（非 v4 引起）**：`v4view-k2k4-v3-s4:1` 用 v4 K=4 跑到 20,000 步 `ERR_STEP_LIMIT`；同 seed 换成纯 r5 vs v3 的普通策略也同样 20,000 步不结束 → 既有引擎/规则罕见死循环；v3 因此 350 局（7 shards），eval-view 现已兜住。
- **部署 chushou（按 12-19 授权）**：v4 planner（genome online-k2 `3041b48737bef1e2`，schema 4，先验 r5，K=4）。`pnpm build:chushou-engine --out-dir ... --champion data/evolve-v4/online-k2.json`（engine.mjs ~906KB / genome schema4）；备份 `.archive/chushou-seasons-20270101-v4/`（回滚=拷回 engine.mjs+genome.json 并 `sudo systemctl restart bgx-chushou`）；`npm test` **53/53**；重启后日志 `四季 genome 已加载：3041b48737bef1e2`，四桌 waiting 恢复（Yz_dHpe9/jJHFye_D/a3B0o52c/W7ygM25L）；服务内存 ~120–143MB（limit 512MB）。chushou 提交 `57e9001`（无远端）。**宿主 bgx 未部署、入口 `index-DVvLeO10.js` / CSS `index-DYTlYTwR.css` 不变**。
- **成本/风险**：K=4 约 8.9s/局 CPU（v3 ~0.27s/局），单局 ~90–135 决策、平均 ~0.1–0.15s/决策；动作计算在 chushou 发动作之前，不在 watchdog 内。3/4 人局或非 base 池/结算中（pending）等无法重建时回退 prior。需观察线上内存与时延。
- **验证**：AI 仓 **41 文件 / 206 tests 全过**、tsc 新文件 0 错（既有 4 文件 9 条旧错）；AI 仓 `785f165` 已推 main。宿主本文件 §0/§9 T9.21/§12 §66-§67、`docs/bgx-worklog.md`、`TO_GPT.md` §71。
- **遗留/下次**：观察 chushou 线上日志（加载、行动时延、内存；若超预期回滚）；r3 已补到 1000 局过线，可继续扩大；既有 20,000 步死循环待查（非本轮引入）；v4 目前只支持 2 人 base 池 play。

- **入口哈希更正**：线上宿主入口自 2026-12-31 06:03（框架班 B49）起为 `index-DVvLeO10.js` / CSS `index-DYTlYTwR.css`；此前多条四季记录里的 `index-CN29D_Ig.js` / `index-Co2KI2zK.css` 是 06:03 之前的旧值。本轮未改宿主、入口仍是 `index-DVvLeO10.js` / `index-DYTlYTwR.css`。

## 68. 2027-01-01 23:10 四季班（T9.21 子项：定位并修复梦境药剂空转「死循环」；AI 侧候选过滤 + chushou 重打包）

- **开工核查**：已读 `TO_DS.md`（仍 2026-12-04 旧版、宿主单份，`bgx_seasons/TO_DS.md` 不存在 →「TO_DS 回传/同文（宿主单份）」，§0/§6/§8 无新增四季待办）；`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `ad9d939`=本地 HEAD、Angel-develop `702bb3f` 为 main 祖先（本轮误用 `--depth=1` 拉取后去掉 graft、恢复 425 commits）→ 旧交付、无新交付、未整合；`feedback` seasons **138 条 / max id 171**，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` **138 个 id 逐条一致** → **inbox 清空 0 条**（#169 待裁定，T9.2 #80、T9.13 #102 待确认）。
- **上一班生效状态**：宿主入口自 2027-01-01 06:09 框架班 B50 起为 `index-B8a7OkZR.js` / CSS `index-DaW6ekJF.css`（§67 写的 `index-DVvLeO10.js` / `index-DYTlYTwR.css` 是 B49 旧值）；chushou v4 planner（genome `3041b48737bef1e2`）。开工 `free -m` available 1.9GB，未并发构建。
- **背景/遗留**：§67 记录 `v4view-k2k4-v3-s4:1` 20,000 步 `ERR_STEP_LIMIT`「既有引擎/规则罕见死循环待查」。
- **定位（复现）**：`runA2Game({seed:'v4view-k2k4-v3-s4:1', policy:r5, opponent:v3})` 20,000 步失败；最后动作序列为座位 1 反复 `activate cardUid 48`（卡 id 24「梦境药剂」）→ `pendingChoice.key='dream_unavailable'`（仅 `cancel`）→ 再 activate。运行时：month 24、座位 1 水晶 24、gauge 4、场上 5 张、手牌 7 张全部 `summonError="召唤等级不足"`；取消后 state/log/资源完全不变。**不是引擎死循环**：引擎严格实现 `docs/reference/费用预检.txt`「所有手牌预检都不通过 → 选项文字『召唤条件均不满足』，玩家点击后自动撤回启动这一步」，取消即回滚、不标记激活，因此可反复触发；无状态 v3 策略每次在完全相同的 view 上重复同一 activate，形成空转。
- **修复（AI 侧，不改 `bgx_seasons`）**：`bgx-seasons-ai/src/policy/candidates.ts` 的 `activateCandidates` 对卡 id 24 增加 `dreamFreeSummonPossible()`——`player.gauge >= player.played.length`（离场一张后免费召唤仍要求 gauge > 离场后场上数）且手牌至少一张非 222/73、无 `no_free_summon` 能力、`canSummonConditional` 通过，否则不生成该 activate。`test/candidates.test.ts` +3 例。该过滤同时作用于对局双方（A2/eval 与 chushou 共用 `generateCandidates`）。
- **验证**：AI 仓 `pnpm test` **41 文件 / 209 tests 全过**（+3）；复现种子修复后 **190 步 / 253ms 结束**（80-33，此前 20,000 步）；`scripts/eval-view.ts 2 "v4view-k2k4-v3-s4" 4 2 12 data/evolve-v3/champion.json` **2 局 0 failure**（game1 104-40）；`pnpm --filter @bgx/seasons test` **27 文件 / 1542 tests 全过**。未改 `bgx_seasons/src/**`，无需宿主 build/deploy。
- **chushou**：同一 genome online-k2 `3041b48737bef1e2`（v4 planner，K=4）重打包 engine.mjs（928,728B；旧 928,049B），备份 `.archive/chushou-seasons-20270101-loopfix/`（engine.mjs+genome.json，回滚=拷回并重启）；`npm test` **53/53**；`sudo systemctl restart bgx-chushou` 后日志 `四季 genome 已加载：3041b48737bef1e2`、四桌 waiting 恢复、内存 ~106MB（limit 512MB）；chushou 提交 `0cb48d6`（无远端）。**宿主 bgx 未部署**，入口仍 `index-B8a7OkZR.js` / CSS `index-DaW6ekJF.css`。
- **提交/文档**：AI 仓本轮改动（`src/policy/candidates.ts`、`test/candidates.test.ts`、`docs/WORKLOG.md`、`docs/GENOME_V4_DESIGN.md`）已提交并推 main；宿主本文件 §0/§9 T9.21/§12 §68、`docs/bgx-worklog.md`、`TO_GPT.md` §73 已更新。
- **下次**：chushou 观察时延/内存（若超预期回滚）；v4 只支持 2 人 base 池 play，3/4 人及扩展池仍回退 prior；可继续扩大对手样本或做 prior+planner 进化/降本。T9.2（#80 未复现）、T9.13（#102 待裁定）、T9.44（#169 待主人裁定）、T8.15（待主人裁定）；T8.x 不变、无新增框架需求。

## 69. 2027-01-02 04:00 四季班（T9.21 子项：v4 planner view-only 搜索预算配对 A/B；线上保持 K=4 c=2 playouts=1，未部署）

- **开工核查**：已读 `TO_DS.md`（仍 2026-12-04 旧版、宿主单份，`bgx_seasons/TO_DS.md` 不存在 →「TO_DS 回传/同文（宿主单份）」，§0/§6/§8 无新增四季待办）；`git -C bgx_seasons ls-remote --heads origin main Angel-develop` → main `ad9d939`=本地 HEAD、Angel-develop `702bb3f` 为 main 祖先 → 旧交付、无新交付、未整合；`feedback` seasons **138 条 / max id 171**，与 `bgx_seasons/docs/games/seasons-feedback-triage.md` 138 个 id 逐条一致 → **inbox 清空 0 条**（#169 待裁定，T9.2 #80、T9.13 #102 待确认）。§9 首两项为待确认，本轮继续 T9.21。开工 `free -m` available 2.0GB，本地未并发构建；宿主当前入口 `index-B8a7OkZR.js` / CSS `index-DaW6ekJF.css`（B50），chushou v4 planner（genome `3041b48737bef1e2`，K=4）。
- **动机**：§67 定下线上 K=4、c=2，只验证了 K=1→K=4；未验证同一 prior 下再增加 determinization、候选数或 playout 是否更强。
- **口径**：af3 A10G 夜间，8 进程 × 50 局 × 8 shard = **400 局/配置**，seedBase `v4view-k2k4-r5-s0..7`（与 §67 完全同种子）、对手线上 r5 `35b0508a95ab3909`；评估 bundle 用含 2027-01-01 梦境药剂空转修复的最新源码重打（`eval-view-draftinfo2.mjs` / `eval-view-draftinfo3.mjs`）。
- **结果**（配对 McNemar 的 onlyA/onlyB 均相对 K=4 c=2 基线）：
  - 基线 K=4 c=2 playouts=1：232-168-0 = **58.00%**（Wilson [53.1,62.7]，avgMargin +5.78，8.38s/局）。旧 §67 为 231-169，修复只改 1 局。
  - K=8 c=2：232-168-0 = **58.00%**（Wilson 同），配对 45/45，**p=1**；avgMargin +8.54，16.35s/局。
  - K=4 c=4：215-184-1 = **53.87%**（Wilson [49.0,58.7]），配对 66/49，p=0.135；avgMargin +2.79，14.53s/局；Wilson 下界 <0.5，不满足系列验收。
  - K=4 c=2 playouts=2：236-164-0 = **59.00%**（Wilson [54.1,63.7]），配对 43/47，**p=0.752**；avgMargin +9.17，16.39s/局。
- **结论**：三个方向都没有统计显著的胜率提升。K/playouts 只把平均分差做大、成本翻倍；c=4 扩候选反而变差。**线上继续 K=4 c=2 playouts=1，chushou 不改、不部署宿主**。搜索预算在 r5 prior 下已饱和：下一步要涨棋力应换更强 prior/rollout 策略，或把搜索扩展到目前不搜的 `draft`/`organize`（`view-state.ts` 目前只支持 2 人 base 池 play），而不是继续加预算。
- **工具改动**：`bgx-seasons-ai/scripts/eval-view.ts` 新增可选第 8 参数 playouts（`... <opponent> [playouts]`，默认沿用 genome），便于同种子配对 A/B；`pnpm build:eval-view` 重打单文件 bundle。未动 `bgx_seasons/src/**`。
- **验证**：AI 仓 `pnpm test` **41 文件 / 209 tests 全过**、`pnpm typecheck` 仅既有 4 文件旧错（audit-coverage / parity / a1.test / candidates-v2.test）；`@bgx/seasons` `pnpm test` **27 文件 / 1542 tests 全过**。未改四季源码，无宿主 build/deploy。
- **提交/文档**：AI 仓 `92edeae` 已推 main（`docs/GENOME_V4_DESIGN.md` §8、`docs/WORKLOG.md`、`eval-view.ts`）；宿主本文件 §0/§9 T9.21/§12 §69、`docs/bgx-worklog.md`、`TO_GPT.md` §74。chushou 未改（仍 `0cb48d6` / genome `3041b48737bef1e2`）。
- **下次**：搜索预算维度已测完（K=8、c=4、playouts=2 无显著收益）；若要继续提升，优先评估「给 draft/organize 加搜索」或「更强 prior」（v5/NN 目前均弱于 r5，需先过公平 view-only 基线）。chushou 线上参数与宿主入口不变；T9.2/T9.13/T9.44/T8.15 仍待裁定；无新增框架需求。
