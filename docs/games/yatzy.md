# 骰戏（Yatzy / 快艇骰子，1–4 人）

BGX 的**同时行动**多人游戏。骰戏就是世界流行的「快艇骰子」（Yatzy，北美常称 Yahtzee）：5 颗六面骰、15 个计分格、15 个回合。支持 **1–4 人**：一人也能开局；多人则同一轮各自掷骰、各自填一格，等所有人都填完才进入下一轮，最后比总分。用同一套房间 / 动作 / 事件框架接入，创建时可选公开或私密：公开局会出现在大厅、任何人可以旁观，私密局只能凭邀请链接进入。

- 协议：`packages/protocol/src/games/yatzy.ts`
- 引擎：`apps/server/src/games/yatzy/engine.ts`
- 单测：`apps/server/src/games/yatzy/engine.test.ts`
- UI：`apps/web/src/games/yatzy/index.tsx` + `styles.css`
- e2e：`apps/web/scripts/e2e-yatzy.mjs`
- 框架接入测试：`apps/server/src/solo.test.ts`

## 规则

骰戏就是世界流行的「快艇骰子」（Yatzy，北美常称 Yahtzee）。下面采用斯堪的纳维亚标准：5 颗骰子、15 个格子，上区 63 分奖励 50。

### 回合

1. 一局 15 轮。每轮**所有玩家同时行动**，各自掷自己的 5 颗骰子、各自填一个还没用过的格子。
2. 每轮首掷 5 颗骰，之后最多重掷 2 次（共 3 次掷骰）。
3. 点骰子可保留/放回；重掷只掷没有保留的骰子。
4. 可以在任意一次掷骰后停止，直接填分。
5. 必须填一个还没用过的格子；填 0 也可以。填后永久关闭。
6. 所有人本轮都填完后，统一进入下一轮：所有人重新获得 5 颗骰子、重置保留，已填分数保留。
7. 填满 15 格即结束，总分 = 上区 + 上区奖励 + 下区；总分最高者获胜，同分并列。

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
| 小顺 | 必须同时含 1-2-3-4-5；顺序不限 | 固定 15 | `1 2 3 4 5` → 15 |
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
  round: number;           // 1–15
  players: Array<{
    dice: number[];        // 5 颗，1–6
    held: boolean[];       // 5 个保留标记
    rollsUsed: number;     // 本轮已掷次数，1–3
    scores: Partial<Record<YatzyCategory, number>>;
    diceByCategory: Partial<Record<YatzyCategory, number[]>>; // 每格填入时的原始五颗骰子
  }>;
  finished: boolean;
}
```

旧版单人存档通过 `normalize()` 迁移为 `players: [单人状态]`；旧存档没有 `diceByCategory` 时补 `{}`，旧对局仍可查看/回放。

动作：

```ts
{ type: 'roll' }
{ type: 'hold'; index: 0..4; held: boolean }
{ type: 'score'; category: YatzyCategory }
```

- `roll`：`rollsUsed >= 3` → `no_rolls_left`；五颗都保留 → `nothing_to_roll`。
- `hold`：只改保留标记，不消耗掷骰次数。
- `score`：格子已用 → `category_taken`；本轮已经填过 → `waiting_for_others`；填满 15 格 → `finished=true`，写 `game_over` 事件。
- 所有人本轮都填完 → `round+1`，重置所有人的骰子/保留/掷骰次数，**保留分数和逐格骰面**，写 `round_started` 事件。
- 座位不存在 → `not_your_turn`；终局后任何动作 → `game_over`。
- 同时行动没有先后手：`turn` 恒为 `null`。

`view` 返回：

```ts
{
  round, maxRounds: 15, finished,
  players: Array<{
    seat, dice, held, rollsUsed, rollsLeft,
    scores, diceByCategory, potential,
    upperSubtotal, upperBonus, upperBonusTarget, total,
    finished, waiting          // waiting = 本轮已填分，等其他人
  }>
}
```

- 还没填分、可以行动的玩家拿到 `dice` 和 `potential`；本轮已填分等待的玩家 `dice=[]`、`rollsLeft=0`、`potential` 全为 `null`。
- `winner`：唯一最高总分返回座位号；单人局或最高分并列返回 `null`。
- `rankings`：按总分降序，同分并列同名次（下一名跳号）。
- `resignable` 恒为 `false`。

## 1–4 人如何接入框架

catalog 写：

```ts
minPlayers: 1,
maxPlayers: 4,
```

- 框架不再把骰戏识别为纯单人游戏（`isSoloGame` 为 false，`MatchView.solo` 为 false）；大厅按 1–4 人房处理，1 人也能点「开始对局」。
- 公开房进入大厅、可被旁观；私密房只能凭邀请链接进入；等待页显示房间号和人数。
- 玩家主页按**实际入座人数**判断：一人完成的骰戏仍记为 `result: 'solo'`、计入 `stats.solo`、不计胜负平；2–4 人按唯一最高分记胜负，同分记平局。
- `rematch` 复制原来的座位到新的等待房，沿用原 `visibility`；**发起重开的玩家成为新房主**，任何玩家点「再来一局」后都能开始。
- UI 用玩家标签页切换计分表，默认选中自己；只有自己的标签页可以掷骰/填分，其他标签页只读。右侧「实况」消费框架透传的 `events`，显示谁掷骰、保留、填分和每轮开始。

### AI 对手

开局设置里的「AI 对手」可选 0–3 个；房主开始对局时，框架按空位补入 `AI 骰手 N` 座位。AI 与真人使用完全相同的状态和动作：自己掷骰、保留、填分，不能看对手未公开的骰子，也不会获得额外重掷。

- 引擎实现：`apps/server/src/games/yatzy/ai.ts`，通过 `GameEngine.botCount` / `botAction` 接入；`apps/server/src/matches.ts` 负责补座、串行调度和重启恢复。
- 求解器：[`precisit/yatzy-solver`](https://github.com/precisit/yatzy-solver)（MIT，v1.0.0），精确解算斯堪的纳维亚 Yatzy；最优期望总分 **248.4399894**。
- 价值表：`apps/server/assets/yatzy-scandinavian.f32.yzt.gz`（gzip 后约 4.5 MB；原始 f32 8,388,768 bytes；SHA-256 `91b0f362e2e7cd260f4b70a16cfbe6d67ee0ea66a71ee49d2cda5ab2d2323108`）。运行时解压并用 WASM `Solver.fromTable` 加载，**只留在服务端**。
- 目标函数是「最大化自己的期望总分」，不是「精确最大化本局胜率」。多人后半局它会略偏保守，但仍是强 AI；这是精确单人策略用于多人局的已知取舍。
- 若求解器/表加载失败，服务端会记录错误并让该 bot 停止行动，不会把房间卡死；重启服务会重新调度 active 的 AI 房。

验证：

```bash
BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
  node apps/web/scripts/e2e-yatzy-ai.mjs
```

### 战绩图（纯前端）

终局后计分表下方会出现「保存战绩图」按钮，调用 `apps/web/src/games/yatzy/resultImage.ts` 在本机 `canvas` 上画一张 1080×1350 的 PNG，并触发下载：

- 默认导出当前选中的玩家，包含玩家名、日期、房间号、名次/总人数、总分、上区小计/奖励、十五格全部得分；
- 每个已填格子左侧画出**填入该格时原始掷出的五颗骰子**，而不是只画最后一次掷骰；旧对局没有逐格记录时显示「—」；
- 不请求接口、不上传分数，不增加服务端负担；
- 固定纸色/墨色，不跟随站点主题，分享出去读起来一致；
- 浏览器需要支持 Canvas 2D 与 `canvas.toBlob`；生成失败时按钮旁提示重试。

## 验证

```bash
# 本地服务（另开终端）
DB_PATH=/tmp/bgx-yatzy.db PORT=8790 HOST=127.0.0.1 node apps/server/dist/index.js

# 引擎 + 1–4 人框架
pnpm --filter @bgx/server test

# 端到端：公开房 → 两人同时行动 → 一轮结束 → 15 轮 → 主页
BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
  node apps/web/scripts/e2e-yatzy.mjs

# AI：建房补座 → 自动行动 → 15 轮终局
BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
  node apps/web/scripts/e2e-yatzy-ai.mjs
```

浏览器检查（Playwright，`@bgx/web` 已带 devDependency）：桌面 1440×1000 与移动 390×844 各看一遍等待页、对局页、终局页和 `/p/:id` 记录；确认无 pageerror、无横向溢出。

额外检查：

- 1 人房能开始并正常结算；2–4 人房可加入，公开房可旁观；
- 两个玩家各自掷骰/保留互不影响；先填分的人显示「等待其他人」，另一人仍可继续；
- 所有人本轮填完后进入下一轮，骰子重置、分数保留；
- 标签页可切换查看所有玩家，非自己标签页不能操作；
- 「实况」每条事件只出现一次（React StrictMode 下不重复）；
- 选择 1–3 个 AI 后，开局座位数正确，AI 自动完成自己的回合；AI 等待时标签页仍显示「等待 · N 分」；
- 终局「保存战绩图」下载的 PNG 含当前玩家每格原始五颗骰子、名次/总人数；下载过程不发请求。
