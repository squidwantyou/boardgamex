# Yatzy（单人）

BGX 的第一个单人游戏。5 颗六面骰、15 个计分格、15 个回合；用同一套房间 / 动作 / 事件框架接入，创建房间时自动锁定为「房主一人」的私密房，点「开始游戏」后按 1 人 `setup`。

- 协议：`packages/protocol/src/games/yatzy.ts`
- 引擎：`apps/server/src/games/yatzy/engine.ts`
- 单测：`apps/server/src/games/yatzy/engine.test.ts`
- UI：`apps/web/src/games/yatzy/index.tsx` + `styles.css`
- e2e：`apps/web/scripts/e2e-yatzy.mjs`
- 单人框架测试：`apps/server/src/solo.test.ts`

## 规则

### 回合

1. 每回合首掷 5 颗骰，之后最多重掷 2 次（共 3 次掷骰）。
2. 点骰子可保留/放回；重掷只掷没有保留的骰子。
3. 可以在任意一次掷骰后停止，直接填分。
4. 必须填一个还没用过的格子；填 0 也可以。填后永久关闭。
5. 填满 15 格即结束，总分 = 上区 + 上区奖励 + 下区。

### 上区

| 格子 | 计分 |
| --- | --- |
| 一点 ~ 六点 | 对应点数的骰子之和 |
| 上区奖励 | 上区小计 ≥ 63 时 +50 |

### 下区

| 格子 | 计分 |
| --- | --- |
| 一对 | 最大的一个对子，点数 ×2 |
| 两对 | 两个不同点数的对子之和；四条 + 单张不能拆成两对 |
| 三条 | 三同点的那 3 颗之和（五同也只计 3 颗） |
| 四条 | 四同点的那 4 颗之和（五同也只计 4 颗） |
| 小顺 | 同时含 1-2-3-4-5，固定 15 |
| 大顺 | 同时含 2-3-4-5-6，固定 20 |
| 葫芦 | 严格 3+2，五颗总和；五同不算葫芦 |
| 机会 | 五颗总和 |
| Yatzy | 五同点，固定 50 |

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

`view` 返回骰子、保留、剩余掷骰、回合、每格已填分数、每格当前可填分（`potential`）、上区小计/奖励、总分。`winner` 恒为 `null`（单人没有对手），`resignable` 恒为 `false`，`turn` 未结束时为 0。

## 单人模式如何接入框架

单人判定只看人数，不需要在 catalog 里额外声明：

```ts
minPlayers: 1,
maxPlayers: 1,
```

服务端 `isSoloGame(meta)` 为真时：

- `createMatch` 强制 `visibility='private'`，即使客户端传 `public`；
- `MatchView` / `MatchSummary` 带 `solo: true`；
- 公开大厅列表防御性过滤 `solo` 房；
- 玩家主页把已结束的单人局记为 `result: 'solo'`，计入 `stats.solo`，不计胜负平。

前端：

- `useLobby` 暴露 `selectedSolo`，创建时强制私密；
- `Preview` / `Lobby` 在选中单人游戏时只显示「开始单人挑战」；
- `MatchPage` 等待页显示「单人挑战」而不是邀请码，隐藏加入/复制邀请/认输/聊天，开始按钮文案为「开始游戏」；
- `ProfilePage` 用「单人」标签和独立统计展示挑战记录。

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
