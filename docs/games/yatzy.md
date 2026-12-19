# 骰戏（Yatzy / 快艇骰子，1–4 人）

BGX 的**同时行动**多人游戏。骰戏就是世界流行的「快艇骰子」（Yatzy，北美常称 Yahtzee）：每人 5 颗六面骰，开局可选斯堪的纳维亚 Yatzy（15 格、上区奖励 50）、北美 Yahtzee（13 格、上区奖励 35、额外五同奖励与 Joker）或 **四季骰**（随机季节、固定使用该季 5 颗原生骰面，14 格），前两种还可启用 **EX 骰**。支持 **1–4 人**：一人也能开局；多人则同一轮各自掷骰、各自填一格，等所有人都填完才进入下一轮，最后比总分。用同一套房间 / 动作 / 事件框架接入，创建时可选公开或私密：公开局会出现在大厅、任何人可以旁观，私密局只能凭邀请链接进入。

- 协议：`packages/protocol/src/games/yatzy.ts`
- 引擎：`apps/server/src/games/yatzy/engine.ts`
- 引擎单测：`apps/server/src/games/yatzy/engine.test.ts`
- AI：`apps/server/src/games/yatzy/ai.ts`（单测 `ai.test.ts`）
- 价值表：`apps/server/assets/`（见 `assets/README.md`）
- 四季骰数据：`packages/protocol/src/games/yatzy-season-dice.ts`（逐项复制自 `bgx_seasons/src/server/rules/dice.ts`；运行时不依赖 `bgx_seasons`）
- 四季骰面图：`apps/web/public/yatzy-seasons/dice/`（120 张 webp，来自 `bgx_seasons` 原图）
- UI：`apps/web/src/games/yatzy/index.tsx` + `styles.css`
- 战绩图：`apps/web/src/games/yatzy/resultImage.ts`
- e2e：`apps/web/scripts/e2e-yatzy.mjs`、`e2e-yatzy-ai.mjs`、`e2e-yatzy-variants.mjs`、`e2e-yatzy-seasons.mjs`
- 框架接入测试：`apps/server/src/solo.test.ts`

## 规则

开局选项：

| 选项 | 取值 | 默认 | 说明 |
| --- | --- | --- | --- |
| `variant` | `scandinavian` / `american` / `seasons` | `scandinavian` | 斯堪的纳维亚 Yatzy、北美 Yahtzee 或四季骰 |
| `exDie` | `'0'` / `'1'` | `'0'` | 是否启用 EX 供应骰；与两种经典计分规则兼容；四季骰强制关闭 |
| `opponents` | `'0'`–`'3'` | `'0'` | 开局补入的 AI 对手数 |

### 回合

1. 斯堪的纳维亚一局 15 轮，北美一局 13 轮，四季骰一局 14 轮。每轮**所有玩家同时行动**，各自掷自己的 5 颗骰子、各自填一个还没用过的格子。
2. 每轮首掷 5 颗骰，之后最多重掷 2 次（共 3 次掷骰）。
3. 点骰子可保留/放回；重掷只掷没有保留的骰子。
4. 可以在任意一次掷骰后停止，直接填分。
5. 必须填一个还没用过的格子；填 0 也可以。填后永久关闭。
6. 所有人本轮都填完后，统一进入下一轮：所有人重新获得 5 颗骰子、重置保留与掷骰次数，已填分数、逐格骰面和 EX 供应骰保留。
7. 填满当前变体的全部格子即结束，总分 = 上区 + 上区奖励 + 五同奖励（仅北美）+ 下区；总分最高者获胜，同分并列。

### EX 骰

- 开局时每位玩家额外掷一颗骰子，放进自己的供应区；**这颗供应骰整局只掷这一次，跨轮保留**，不会每轮重掷。
- 玩家自己的回合计时内（从本轮首掷后到填分前，包含三次掷骰机会用完以后）都可以选择一颗手上的骰子与供应骰置换。
- 置换**不消耗掷骰次数**、不改变 `rollsUsed`；手上那颗骰子换成供应骰的点数，换下来的骰子进入供应区。
- 换进来的骰子视为未保留（`held=false`），之后可以正常保留/重掷；供应区的骰子保持原值直到下次置换。
- 可以反复置换；没有“每轮一次”限制。引擎不要求当前有重掷次数，因此最后一次掷骰后、填分前仍可置换。
- 北美与斯堪的纳维亚规则下规则完全相同；AI 也会考虑是否置换。
- 四季骰不使用 EX 骰（选 `seasons` 时 `exDie` 被强制关闭）。

### 四季骰（14 格，随机季节）

开局时按服务端随机源从冬、春、夏、秋中抽一个季节，本局固定使用该季原有的 5 颗骰子；每颗骰子的 6 个面与经典骰不同，**不能把点数 1–6 当作骰面数值使用**。状态里保存的 `dice` 仍是 1–6 的面序号，具体含义按季节骰数据查表：

- 每个骰面由 `pip`（步数）、`rewards` 中的 `summon`（唤能）、`transmute`（晶化）、`card`（抽牌）、`crystals`（水晶）和四种元素组成。
- 每季 5 颗骰子只覆盖 3 种元素：最富足（×1）、次富足（×2）、最稀有（×3）；第 4 种元素完全不出现（计分表不显示该格）。
- 12 个骰面中步数 1/2/3 各出现两面，因此经典「掷骰」的 1–6 均匀分布仍然成立，只是每个面携带的符号不同。
- 四季骰不使用 EX 骰，也没有北美额外五同/Joker。

| 季节 | 最富足（×1） | 次富足（×2） | 最稀有（×3） | 不出现的元素 |
| --- | --- | --- | --- | --- |
| 冬季 | 水 | 风 | 火 | 土 |
| 春季 | 土 | 水 | 风 | 火 |
| 夏季 | 火 | 土 | 水 | 风 |
| 秋季 | 风 | 火 | 土 | 水 |

#### 上区（8 格，奖励 30 → +25）

当季 3 种元素各一格：按本局 5 颗骰子（填入时）中该元素图标总数计分，最富足 ×1、次富足 ×2、最稀有 ×3。符号区 5 格也在上区：

| 格子 | 计分 |
| --- | --- |
| 唤能 | 唤能面数 ×4 |
| 水晶 | 所有水晶点数之和 ×2 |
| 步数 | 五颗骰子的 `pip` 之和 ×2 |
| 抽牌 | 抽牌面数 ×15 |
| 晶化 | 晶化面数 ×5 |

八格小计达到 **30** 时奖励 **25**。当季不存在的元素没有格子，不能填。

#### 下区（6 格，固定分）

| 格子 | 条件 | 分数 |
| --- | --- | --- |
| 三素均衡 | 当季 3 种元素的数量相同且各至少 1 个 | 35 |
| 十全盛宴 | 五颗骰子的元素图标总数为 10（每颗骰子都是双元素面） | 20 |
| 六圆晶 | 5 颗骰子全部是「6 水晶 / 抽牌 / 晶化」面，且三种都包含 | 40 |
| 五步同值 | 5 颗骰子的步数全部相同 | 40 |
| 生命药剂 | 当季元素图标数量最大值 ×4 | 4 × max |
| 十全老人 | 同时包含步数 1、2、3，当季三种元素，6 水晶面，抽牌，晶化，唤能 | 50 |

一局填满 14 格即结束；总分 = 上区 + 上区奖励 + 下区。没有北美额外五同奖励。

### 上区

两种规则都是这 6 格，上区小计达到 63 分触发奖励；斯堪的纳维亚奖励 **50**，北美奖励 **35**。

| 格子 | 骰形定义 | 计分 | 例子 |
| --- | --- | --- | --- |
| 一点 ~ 六点 | 只数该点数的骰子，其他点数不算 | 该点数骰子之和 | `3 3 3 4 6` → 三点 = 9 |
| 上区奖励 | 上区六格填完后结算 | 小计 ≥ 63 时 +50（斯堪的纳维亚）/ +35（北美） | `63 / 63` → +50 / +35 |

### 下区：斯堪的纳维亚 Yatzy（9 格）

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

斯堪的纳维亚规则**不启用** Joker / 额外 Yatzy 奖励。

### 下区：北美 Yahtzee（7 格）

| 格子 | 骰形定义 | 计分 | 例子 |
| --- | --- | --- | --- |
| 三条 | 至少三颗同点 | **五颗骰子总和** | `5 5 5 2 1` → 18 |
| 四条 | 至少四颗同点 | **五颗骰子总和** | `5 5 5 5 2` → 22 |
| 葫芦 | 严格三颗同点 + 一对（Joker 时例外，见下） | 固定 25 | `2 2 2 5 5` → 25 |
| 小顺 | 任意四连顺：1-2-3-4、2-3-4-5 或 3-4-5-6 | 固定 30 | `1 2 3 4 6` → 30 |
| 大顺 | 1-2-3-4-5 或 2-3-4-5-6 | 固定 40 | `2 3 4 5 6` → 40 |
| Yahtzee | 五颗完全同点 | 固定 50 | `4 4 4 4 4` → 50 |
| 机会 | 任意骰形 | 五颗骰子总和 | `3 3 4 5 6` → 21 |

北美没有「一对」「两对」两格。

#### 额外五同与 Joker

- **额外五同奖励**：Yahtzee 格已经填入 **50** 后，之后再掷出任意五同，当格另加 +100；可累计。Yahtzee 格填的是 0 时不算。
- **Joker**：五同骰形且 Yahtzee 格已填（无论是 50 还是 0）、该五同点数对应的上区格也已填时，这颗五同可以填进尚未使用的葫芦 / 小顺 / 大顺格，分别按 **25 / 30 / 40** 计分。其他格子按各自普通规则计分。
- 本实现采用求解器的默认 **free joker（Verhoeff 规则）**：Joker 生效时**可以**填任意开放格，不强制先把 Yahtzee 格填掉；不采用 `american+forced-joker`。对应求解器期望总分见下方 AI 段落。
- 五同导致 Yahtzee 格已填、但对应上区格尚未填时，Joker 不生效；对应上区格填了 0 也算已填。

### 示例

斯堪的纳维亚：

- `3 3 3 3 5`：一对 6、两对 0、三条 9、四条 12、葫芦 0、机会 17。
- `2 2 2 3 3`：葫芦 12；三条 6；两对 10（2 和 3 各取一对，多出的 2 不影响）；一对 6。
- `1 2 3 4 5`：小顺 15；大顺 0；机会 15。
- `6 6 6 6 6`：Yatzy 50；四条 24；三条 18；一对 12；葫芦 0。

北美：

- `5 5 5 2 1`：三条 18（不是 15）；四条 0；葫芦 0；小顺 30（含 1-2-3-4-5）；大顺 0。
- `2 2 2 5 5`：葫芦 25；三条 11；四条 0。
- `1 2 3 4 6`：小顺 30；大顺 0。
- 已填 Yahtzee=50、六点=18，再掷 `6 6 6 6 6`：可填葫芦 25 / 小顺 30 / 大顺 40（任选），并额外获得 +100 五同奖励；也可填其他开放格（如三条 30、四条 30、机会 30、六点 30），同样各 +100。

## 状态与动作

`YatzyState` 只存服务端需要的部分：

```ts
{
  variant: 'scandinavian' | 'american' | 'seasons'; // 计分规则，旧对局缺省 scandinavian
  season?: YatzySeason | null;                 // 四季骰抽到的季节；其他规则为空
  exDie: boolean;                       // 是否启用 EX 骰，旧对局缺省 false
  round: number;                        // 1–15（斯堪的纳维亚）/ 1–13（北美）/ 1–14（四季骰）
  players: Array<{
    dice: number[];                     // 5 颗，1–6
    held: boolean[];                    // 5 个保留标记
    rollsUsed: number;                  // 本轮已掷次数，1–3
    scores: Partial<Record<YatzyCategory, number>>;
    diceByCategory: Partial<Record<YatzyCategory, number[]>>; // 每格填入时的原始五颗骰子
    supplyDie?: number | null;          // EX 供应骰；未启用时为 null / 缺省
    yahtzeeBonus?: number;              // 北美额外五同累计奖励
  }>;
  finished: boolean;
}
```

旧版单人存档通过 `normalize()` 迁移为 `players: [单人状态]`；旧存档没有 `diceByCategory` / `supplyDie` / `yahtzeeBonus` 时补默认值，旧对局仍可查看/回放。旧对局选项缺 `variant`/`exDie` 时，回放也用引擎默认值补齐。

动作：

```ts
{ type: 'roll' }
{ type: 'hold'; index: 0..4; held: boolean }
{ type: 'swap'; index: 0..4 }                 // 与 EX 供应骰置换
{ type: 'score'; category: YatzyCategory }
```

- `roll`：`rollsUsed >= 3` → `no_rolls_left`；五颗都保留 → `nothing_to_roll`。
- `hold`：只改保留标记，不消耗掷骰次数。
- `swap`：未启用 EX 骰 → `ex_die_disabled`；没有供应骰 → `no_supply_die`；不在自己可行动的回合（已填分等待 / 已结束）→ `waiting_for_others` / `game_over`。置换不消耗掷骰次数，不改变 `rollsUsed`，供应骰换成换下的骰面；换入骰子 `held=false`。
- `score`：格子已用 → `category_taken`；该变体没有这一格 → `category_unavailable`；本轮已经填过 → `waiting_for_others`；填满当前变体格数 → `finished=true`，写 `game_over` 事件。北美每次填分若满足额外五同，事件带 `yahtzeeBonus` 并累加到玩家的 `yahtzeeBonus`。
- 所有人本轮都填完 → `round+1`，重置所有人的骰子/保留/掷骰次数，**保留分数、逐格骰面、EX 供应骰和额外五同奖励**，写 `round_started` 事件。
- 座位不存在 → `not_your_turn`；终局后任何动作 → `game_over`。
- 同时行动没有先后手：`turn` 恒为 `null`。

`view` 返回：

```ts
{
  variant, exDie, season,
  round, maxRounds: 15 | 13 | 14, finished,
  players: Array<{
    seat, dice, held, supplyDie, rollsUsed, rollsLeft,
    scores, diceByCategory, potential,
    potentialYahtzeeBonus,                  // 0 或 100
    upperSubtotal, upperBonus, upperBonusValue, upperBonusTarget,
    yahtzeeBonus,                           // 北美累计奖励
    lowerTotal, total,
    finished, waiting
  }>
}
```

- 还没填分、可以行动的玩家拿到 `dice` 和 `potential`；本轮已填分等待的玩家 `dice=[]`、`rollsLeft=0`、`potential` 全为 `null`。`supplyDie` 跨轮保留，等待时也仍可见。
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
- `rematch` 复制原来的座位到新的等待房，沿用原 `visibility` 和选项；**发起重开的玩家成为新房主**，任何玩家点「再来一局」后都能开始。
- UI 用玩家标签页切换计分表，默认选中自己；只有自己的标签页可以掷骰/保留/置换/填分，其他标签页只读。右侧「实况」消费框架透传的 `events`，显示谁掷骰、保留、置换、填分和每轮开始。

### AI 对手

开局设置里的「AI 对手」可选 0–3 个；房主开始对局时，框架按空位补入 `AI 骰手 N` 座位。AI 与真人使用完全相同的状态和动作：自己掷骰、保留、置换、填分，不能看对手未公开的骰子，也不会获得额外重掷。

- 引擎实现：`apps/server/src/games/yatzy/ai.ts`，通过 `GameEngine.botCount` / `botAction` 接入；`apps/server/src/matches.ts` 负责补座、串行调度和重启恢复。
- 四季骰没有外部求解器价值表：AI 用单次重掷枚举（保留掩码 + 重掷结果）估算各开放格期望，择优填分或继续重掷；只使用本局已经公开的骰面。
- 求解器：[`precisit/yatzy-solver`](https://github.com/precisit/yatzy-solver)（MIT，v1.0.0）。它同时提供斯堪的纳维亚与北美变体。
- 两张精确表都只在服务端解压加载、不下发客户端：
  - 斯堪的纳维亚：`apps/server/assets/yatzy-scandinavian.f32.yzt.gz`，解压后 SHA-256 `91b0f362e2e7cd260f4b70a16cfbe6d67ee0ea66a71ee49d2cda5ab2d2323108`，最优期望总分 **248.4399894**。
  - 北美（free joker）：`apps/server/assets/american.f32.yzt.gz`，解压后 SHA-256 `045e5eaca9f284b43615f513780fac6b46421e7c1b5745e5ef4a6ccb89227f6d`，默认 `american` 最优期望总分 **254.5896095**；`american+forced-joker` 为 254.5877287，本项目不采用。
- AI 目标函数是「最大化自己的期望总分」，不是「精确最大化本局胜率」。多人后半局它会略偏保守，但仍是强 AI；这是精确单人策略用于多人局的已知取舍。
- EX 骰没有精确表：AI 在每个决策点对「当前骰形」和每个可置换候选各求一次求解器最优值，若某个置换严格更高就执行置换，否则照常选保留/填分；置换不消耗掷骰次数。
- 若求解器/表加载失败，服务端会记录错误并让该 bot 停止行动，不会把房间卡死；重启服务会重新调度 active 的 AI 房。

验证：

```bash
BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
  node apps/web/scripts/e2e-yatzy-ai.mjs
```

### 战绩图（纯前端）

终局后计分表下方会出现「保存战绩图」按钮，调用 `apps/web/src/games/yatzy/resultImage.ts` 在本机 `canvas` 上画一张 1080×1350 的 PNG，并触发下载：

- 默认导出当前选中的玩家，包含玩家名、日期、房间号、名次/总人数、总分、上区小计/奖励、当前变体的全部格子分数、额外五同奖励（北美）；
- 每个已填格子左侧画出**填入该格时原始掷出的五颗骰子**，而不是只画最后一次掷骰；旧对局没有逐格记录时显示「—」；
- 启用 EX 骰时，右上角保留最终供应骰点数；北美的 13 格下区自动压缩行高（44px），不与汇总区重叠；
- 四季骰按季节加载 30 张骰面小图，战绩图每格画出当时 5 颗骰子的真实骰面；元素格标签较长，骰面起点右移避免压字；
- 不请求接口、不上传分数，不增加服务端负担；
- 固定纸色/墨色，不跟随站点主题，分享出去读起来一致；
- 浏览器需要支持 Canvas 2D 与 `canvas.toBlob`；生成失败时按钮旁提示重试。

## 验证

```bash
# 本地服务（另开终端）
DB_PATH=/tmp/bgx-yatzy.db PORT=8790 HOST=127.0.0.1 node apps/server/dist/index.js

# 引擎 + 1–4 人框架
pnpm --filter @bgx/server test

# 前端类型检查与构建
pnpm --filter @bgx/web build

# 端到端：公开房 → 两人同时行动 → 一轮结束 → 15 轮 → 主页
BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
  node apps/web/scripts/e2e-yatzy.mjs

# 北美 + EX：单人房 → 拒绝一对/两对 → 置换不耗次数 → 供应骰跨轮保留 → 13 格终局
BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
  node apps/web/scripts/e2e-yatzy-variants.mjs

# 四季骰：随机季节 → 当季 14 格 → 缺元素格拒绝 → 终局
BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
  node apps/web/scripts/e2e-yatzy-seasons.mjs

# AI：建房补座 → 自动行动 → 斯堪的纳维亚 15 轮 / 北美 + EX 13 轮终局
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
- 北美选项：13 格、上区奖励 35、三条/四条为总和、额外五同 +100、Joker 生效条件正确；
- EX 选项：开局每人有供应骰，可置换且不消耗掷骰次数，跨轮保留；终局战绩图展示供应骰；
- 北美终局「保存战绩图」的 13 行下区与汇总区不重叠；
- 四季骰：随机抽到 4 季之一，5 颗骰面小图与当季数据一致，14 格填满终局，元素标签在战绩图中不压骰面；
- 终局「保存战绩图」下载的 PNG 含当前玩家每格原始五颗骰子、名次/总人数；下载过程不发请求。
