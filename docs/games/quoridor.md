# 步步为营（Quoridor，2 人）

BGX 的经典 2 人棋盘游戏。9×9 棋盘、双方各 10 堵墙；每回合要么走一步，要么放一堵墙；先走到对面底线者获胜。完全公开信息，没有隐藏手牌。

- 协议：`packages/protocol/src/games/quoridor.ts`
- 引擎：`apps/server/src/games/quoridor/engine.ts`
- 单测：`apps/server/src/games/quoridor/engine.test.ts`
- UI：`apps/web/src/games/quoridor/index.tsx` + `Board.tsx` + `styles.css`
- e2e：`apps/web/scripts/e2e-quoridor.mjs`
- 外部 MCTS 引擎（小触手侧）：`../chushou/src/games/quoridor/`

## 规则

1. 蓝方（座位 0）从底部出发，目标是第 0 行；橙方（座位 1）从顶部出发，目标是第 8 行。蓝方先行。
2. 每回合二选一：移动自己的棋子一格，或放置一堵墙。
3. 棋子可上下左右走一格。若正前方被对手占据：
   - 对手身后那一格空着，可以直跳过去；
   - 对手身后被墙/边缘挡住，可以斜跳到对手两侧的空格（仍需检查对手到该侧格之间没有墙）。
4. 每堵墙占两个格子，横墙占左右两段，竖墙占上下两段。
5. 墙不能重叠、不能十字交叉；也不能把任何一方完全堵死（双方都必须至少保留一条到各自底线的路径）。
6. 双方各有 10 堵墙。墙用完后就只能移动棋子。
7. 先到达对面底线者获胜。也可以认输。

### 坐标

棋盘格用 `row * 9 + col`，`row=0` 是顶部，`col=0` 是左侧。起手位：

```text
蓝方 seat 0: 76 = (8, 4)
橙方 seat 1: 4  = (0, 4)
```

墙锚点用 `row * 8 + col`，表示墙的左上角：

- 横墙 `(row, col)`：夹在第 `row` 行与第 `row+1` 行之间，覆盖第 `col`、`col+1` 列，`row/col` 取 `0..7`。
- 竖墙 `(row, col)`：夹在第 `col` 列与第 `col+1` 列之间，覆盖第 `row`、`row+1` 行。

`view.legalWalls.horizontal` / `.vertical` 只包含**当前行动方**能放、且不会堵死任一方的墙。

## 状态与动作

```ts
interface QuoridorState {
  pawns: [number, number];
  horizontal: number[];       // 已放横墙锚点，升序
  vertical: number[];         // 已放竖墙锚点，升序
  wallsLeft: [number, number];
  turn: 0 | 1;
  moveCount: number;          // 已完成的半回合数
  lastAction: QuoridorLastAction | null;
  finished: boolean;
  winner: 0 | 1 | null;
}
```

动作：

```ts
{ type: 'move'; to: number }                         // 0..80
{ type: 'wall'; orientation: 'h' | 'v'; row: 0..7; col: 0..7 }
{ type: 'resign' }
```

错误码：

| 情况 | code |
| --- | --- |
| 非当前行动方 | `not_your_turn` |
| 目标格不可达 | `illegal_move` |
| 墙越界 / 重叠 / 交叉 / 堵死 | `illegal_wall` |
| 终局后行动 | `game_over` |

终局时 `state.turn` 保留最后行动方，`game.turn` 由插件转成 `null`；`view.currentSeat` 也是 `null`。UI 用 `finished` / `currentSeat` 判断，不要只看 `game.turn`。

## 视图

```ts
interface QuoridorGameView {
  pawns: [number, number];
  walls: { horizontal: number[]; vertical: number[] };
  wallsLeft: [number, number];
  turn: number;
  legalMoves: number[];       // 仅本人回合；否则 []
  legalWalls: { horizontal: number[]; vertical: number[] };
  lastAction: QuoridorLastAction | null;
  moveCount: number;
  finished: boolean;
  winner: 0 | 1 | null;
}
```

完全公开，但 `legalMoves` / `legalWalls` 只发给当前行动方，避免观战者和对手误以为可以操作。

## 引擎实现

- 墙用 `Uint8Array` 的 `upDown[9*9]` / `leftRight[9*8]` 表示被哪堵墙挡住；横墙写两格上下边，竖墙写两行左右边。
- `legalMovesFrom()` 处理直跳与斜跳；斜跳只检查对手到侧格的那条边（与上游参考实现一致）。
- `legalWalls()` 对 64 个横锚点 + 64 个竖锚点逐一试放，再用 BFS 检查双方是否都还有路；因此开局合法墙各 64。
- 墙的重叠/交叉用锚点自身和相邻锚点判断：同向相邻锚点会共享一格，不能同时放；十字同锚点不能放。
- `reduce` 是纯函数；移动/放墙后交换 `turn`，终局后不再交换。

## UI 行为

- 9×9 原生按钮网格 + 一层 SVG 墙；墙用绝对定位，按锚点绘制两格长的圆角条。
- 视角随座位旋转：蓝方（座位 0）在下方；橙方（座位 1）看到棋盘旋转 180°，自己的棋子始终在下方、目标在上方。棋子、墙、走法点、放墙锚点都按同一变换映射；观战者默认蓝方视角。
- 剩余木板以棋盘左右两侧的堆叠木条展示，不显示数字；左侧是视角下方玩家，右侧是上方玩家。
- 当前行动方看到 3 个高亮走法点；点「横墙 / 竖墙」后走法点消失，棋盘交叉点出现 64 个小圆点；点圆点放墙，再点按钮取消。
- 放墙模式在每次行动后自动收起，避免下一回合误触。
- 桌面右侧显示玩家、提示和聊天；≤520px 时玩家/提示卡片移到棋盘下方，按钮变成大触控目标。
- 观战者能看到全部棋子/墙/剩余木板，但没有可点击的走法或墙。

## 测试

```bash
pnpm --filter @bgx/server test -- quoridor
node apps/web/scripts/e2e-quoridor.mjs
```

e2e 覆盖：游戏列表、建房/加入/开局、起手位、双方 10 墙、开局合法走法 3 个、合法墙各 64、观战者、移动、非当前回合拒绝、放墙扣墙、重叠墙拒绝、蓝方到达底线终局。

## 小触手接入

机器人不在 BGX 里，属于 `chushou` 仓库：

- `chushou/src/games/quoridor/adapter.js`：开房、判断终局、从 BGX view 还原局面、调用 worker。
- `chushou/src/games/quoridor/worker.js`：在独立 worker 跑 MCTS，主线程 4.5s 超时兜底。
- `chushou/src/games/quoridor/brain.js`：把公开 view 还原成 [`gorisanson/quoridor-ai`](https://github.com/gorisanson/quoridor-ai) 的 `Game`，再映射回 BGX 动作。
- 引擎是 MIT；来源/提交/许可见 `chushou/src/games/quoridor/vendor/SOURCE.md`。

## 镜像仓库

`bgx_quoridor/` 是 BGX 的只读镜像 submodule，按 BGX 原路径保存本游戏的协议/引擎/UI/测试/文档，不能单独构建。**BGX 主仓是唯一事实来源**，同步方向是主仓 → submodule。
