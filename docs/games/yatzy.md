# 骰戏（Yatzy / 快艇骰子，单人）

BGX 的第一个单人游戏。骰戏就是世界流行的「快艇骰子」（Yatzy，北美常称 Yahtzee）：5 颗六面骰、15 个计分格、15 个回合；用同一套房间 / 动作 / 事件框架接入，创建时可选公开或私密：公开局会出现在大厅、任何人可以旁观，私密局只能凭邀请链接进入。点「开始游戏」后按 1 人 `setup`。

- 协议：`packages/protocol/src/games/yatzy.ts`
- 引擎：`apps/server/src/games/yatzy/engine.ts`
- 单测：`apps/server/src/games/yatzy/engine.test.ts`
- UI：`apps/web/src/games/yatzy/index.tsx` + `styles.css`
- e2e：`apps/web/scripts/e2e-yatzy.mjs`
- 单人框架测试：`apps/server/src/solo.test.ts`

## 规则

骰戏就是世界流行的「快艇骰子」（Yatzy，北美常称 Yahtzee）。下面采用斯堪的纳维亚标准：5 颗骰子、15 个格子，上区 63 分奖励 50。

### 回合

1. 每回合首掷 5 颗骰，之后最多重掷 2 次（共 3 次掷骰）。
2. 点骰子可保留/放回；重掷只掷没有保留的骰子。
3. 可以在任意一次掷骰后停止，直接填分。
4. 必须填一个还没用过的格子；填 0 也可以。填后永久关闭。
5. 填满 15 格即结束，总分 = 上区 + 上区奖励 + 下区。

### 上区

| 格子 | 骰形定义 | 计分 | 例子 |
| --- | --- | --- | --- |
| 一点 ~ 六点 | 只数该点数的骰子，其他点数不算 | 该点数骰子之和 | `3 3 3 4 6` → 三点 = 9 |
| 上区奖励 | 上区六格填完后结算 | 小计 ≥ 63 时 +50 | `63 / 63` → +50 |

### 下区

| 格子 | 骰形定义 | 计分 | 例子 |
| --- | --- | --- | --- |
| 一对 | 至少两颗同点，取点数最大的一对；第三、四颗同点不额外计 | 该点数 × 2 | `3 3 4 4 6` → 取 4 的一对 = 8 |
| 两对 | 两个**不同**点数各至少两颗；四同点 + 一张散骰不能拆成两对 | 两个对子点数之和 | `2 2 2 3 3` → 2 的一对 + 3 的一对 = 10 |
| 三条 | 至少三颗同点；五同点也只计三颗 | 该点数 × 3 | `5 5 5 2 1` → 15 |
| 四条 | 至少四颗同点；五同点也只计四颗 | 该点数 × 4 | `5 5 5 5 2` → 20 |
| 小顺 | 必须同时含 1-2-3-4-5；第六颗不存在，顺序不限 | 固定 15 | `1 2 3 4 5` → 15 |
| 大顺 | 必须同时含 2-3-4-5-6；顺序不限 | 固定 20 | `2 3 4 5 6` → 20 |
| 葫芦 | 严格三颗同点 + 一对；五同点不算葫芦 | 五颗骰子总和 | `2 2 2 5 5` → 16 |
| 机会 | 任意骰形 | 五颗骰子总和 | `3 3 4 5 6` → 21 |
| Yatzy | 五颗完全同点 | 固定 50 | `4 4 4 4 4` → 50 |

本实现**不启用**可选 Joker / 额外 Yatzy 规则（Yatzy 格用过后再五同的额外奖励）。这是开局前就固定的规则，不需要选项。

### 示例

- `3 3 3 3 5`：一对 6、两对 0、三条 9、四条 12、葫芦 0、机会 17。
- `2 2 2 3 3`：葫芦 12；三条 6；两对 10（2 和 3 各取一对，多出的 2 不影响）；一对 6。
- `1 2 3 4 5`：小顺 15；大顺 0；机会 15。
- `6 6 6 6 6`：Yatzy 50；四条 24；三条 18；一对 12；葫芦 0。

## 状态与动作

`YatzyState` 只存服务端需要的部分：

```ts
{
  dice: number[];          // 5 颗，1–6
  held: boolean[];         // 5 个保留标记
  rollsUsed: number;       // 本回合已掷次数，1–3
  round: number;           // 1–15
  scores: Partial<Record<YatzyCategory, number>>;
  diceByCategory: Partial<Record<YatzyCategory, number[]>>; // 每格填入时的原始五颗骰子
  finished: boolean;
}
```

动作：

```ts
{ type: 'roll' }
{ type: 'hold'; index: 0..4; held: boolean }
{ type: 'score'; category: YatzyCategory }
```

- `roll`：`rollsUsed >= 3` → `no_rolls_left`；五颗都保留 → `nothing_to_roll`。
- `hold`：只改保留标记，不消耗掷骰次数。
- `score`：格子已用 → `category_taken`；填满 15 格 → `finished=true`，写 `game_over` 事件；否则自动开始下一回合（新掷 5 颗，`rollsUsed=1`）。
- 非 0 号座 → `not_your_turn`；终局后任何动作 → `game_over`。

`view` 返回骰子、保留、剩余掷骰、回合、每格已填分数、每格当前可填分（`potential`）、上区小计/奖励、总分，以及 `diceByCategory`（每格填入时的原始五颗骰子；旧对局没有记录时为 `null`）。`winner` 恒为 `null`（单人没有对手），`resignable` 恒为 `false`，`turn` 未结束时为 0。

## 单人模式如何接入框架

单人判定只看人数，不需要在 catalog 里额外声明：

```ts
minPlayers: 1,
maxPlayers: 1,
```

服务端 `isSoloGame(meta)` 为真时：

- `createMatch` **尊重请求的 `visibility`**：公开单人房进大厅，私密单人房只凭邀请链接；
- `MatchView` / `MatchSummary` 带 `solo: true`，观战者 `you.spectator=true`，和多人房一样走 socket 快照；
- 公开大厅列表不过滤单人房，公开单人房会正常出现，满员后按钮显示「旁观」；
- `rematch` 沿用原房间的 `visibility`，不强制私密；
- 玩家主页把已结束的单人局记为 `result: 'solo'`，计入 `stats.solo`，不计胜负平。

前端：

- `useLobby` 暴露 `selectedSolo`，创建时提供公开/私密两种选择；
- `Preview` / `Lobby` 在选中单人游戏时显示「开始…」和「私密挑战」两个按钮；
- `MatchPage` 等待页显示「单人挑战」和房间号；公开单人房显示聊天、允许旁观，私密单人房隐藏聊天；邀请链接始终可复制；
- `MatchPage` 开始按钮文案为「开始游戏」，单人房不显示认输/加入；观战者看到「旁观 · 等待开局」和实时计分表；
- `ProfilePage` 用「单人」标签和独立统计展示挑战记录；私密单人房同时显示「单人」「私密」两个标签。

### 战绩图（纯前端）

终局后计分表下方会出现「保存战绩图」按钮，调用 `apps/web/src/games/yatzy/resultImage.ts` 在本机 `canvas` 上画一张 1080×1350 的 PNG，并触发下载：

- 包含玩家名、日期、房间号、总分、上区小计/奖励、十五格全部得分；
- 每个已填格子左侧画出**填入该格时原始掷出的五颗骰子**，而不是只画最后一次掷骰；旧对局没有逐格记录时显示「—」；
- 不请求接口、不上传分数，不增加服务端负担；
- 固定纸色/墨色，不跟随站点主题，分享出去读起来一致；
- 浏览器需要支持 Canvas 2D 与 `canvas.toBlob`；生成失败时按钮旁提示重试。

## 验证

```bash
# 本地服务（另开终端）
DB_PATH=/tmp/bgx-yatzy.db PORT=8790 HOST=127.0.0.1 node apps/server/dist/index.js

# 引擎 + 单人框架
pnpm --filter @bgx/server test

# 端到端：创建 → 开始 → 掷骰/保留 → 填 15 格 → 主页统计
BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
  node apps/web/scripts/e2e-yatzy.mjs
```

浏览器检查（Playwright，`@bgx/web` 已带 devDependency）：桌面 1440×1000 与移动 390×844 各看一遍等待页、对局页、终局页和 `/p/:id` 单人记录；确认无 pageerror、无横向溢出。

额外检查：

- 公开单人房出现在大厅，第二个游客能点「旁观」进入，开始后收到 `status=active` 快照和计分表；
- 私密单人房不出现在大厅，等待页提示「私密局不会出现在大厅」，主页同时显示「单人」「私密」标签；
- 终局点「保存战绩图」会下载 1080×1350 PNG，包含十五格分数、上区小计/奖励、总分，以及每格原始五颗骰子；下载过程不发请求。
