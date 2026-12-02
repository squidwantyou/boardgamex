# 卡牌执行结构与 DIY 扩展入口

核对日期：2026-12-02。说明当前真实代码，不代表已有面向玩家的 DIY 编辑器。

## 1. 当前结构

这是“共享卡牌数据 + 按效果 key 分发的处理器 + 中央规则状态机”，不是每张牌一个独立类，也不是完整通用效果解释器。

| 层 | 文件 | 实际职责 |
| --- | --- | --- |
| 数据 | `packages/protocol/src/games/seasons-workbook.ts`、`seasons-cards*.ts` | 新卡表数据、费用、分数、效果参数、触发标签及静态能力；94 张正式牌含四张 Promo。 |
| 查表 | `apps/server/src/games/seasons/cards/registry.ts` | `cardById` 查运行时注册表，再回退官方卡表；已有 `registerCards/unregisterCards`。 |
| 支持检查 | `cards/support.ts` | `validateCardPool` 检查数值、已登记效果、触发和静态能力，开局拒绝不支持的卡池。 |
| 进场 | `cards/effects.ts` | `SUMMON_EFFECTS` 执行自动效果；`summonChoiceFor` 构造需要玩家回答的请求。 |
| 主动激活 | `cards/activation-handlers.ts` | `ACTIVATION_HANDLERS`，按 `request/resolve`、费用、牺牲、可用性等字段分工。 |
| 事件与计分 | `cards/event-handlers.ts` | `TURN_END_HANDLERS`、`ROUND_END_HANDLERS`、`SEASON_CHANGE_HANDLERS`、`SCORE_HANDLERS`。 |
| 通用规则 | `rules/play.ts`、`rules/state.ts`、`rules/choice.ts`、`rules/random.ts` | 费用、能力、不可变状态更新、实际水晶收入、摸牌、日志、回答解析、可复现随机。 |
| 调度 | `engine.ts` | 行动权、支付来源、牺牲税、被动、牢笼中断、选择队列、复杂卡牌续接、月份与终局。 |
| 撤回 | `rules/undo.ts` | 私有动作快照、未知信息屏障、跨玩家/跨回合限制，前端只收 `canUndo`。 |
| 显示 | `apps/web/src/games/seasons/ChoiceModal.tsx`、`Panel.tsx`、`art.ts` | 通用元素/选牌/分支交互，静态卡表名称与素材映射。规则裁定仍在服务端。 |

卡牌实例用 `u` 表示本局实例 UID，`i` 表示定义 ID；复制/锁定/珠宝/陷阱等动态状态在实例和 `cardMarks[u]`，不能把同名两张牌合成一个状态。

## 2. 本次修正后的时机

普通手牌召唤与用户指定的 Otus 付费召唤：

1. 校验行动权、召唤等级、费用替代/减费与实际支付来源。
2. 校验卡牌费用与所有水蛭前置费用均可支付；付款后才进入后续阶段。不能借尚未触发的春意权杖收入来付水蛭。
3. 处理牢笼。弃掉新牌则停止，不触发普通召唤奖励，也不触发其自身进场；已付费用不退。
4. 若以牺牲其他合法牌通过牢笼，继续成功召唤；春意权杖、对手召唤奖励、熔岩之心、花瓶先结算，花瓶和溢出选择必须答完。
5. 内部 `summon_entry` 续接卡牌自身进场效果和选择。新进场的春意权杖/花瓶不奖励它们自己的这次召唤。

特殊召唤跳过普通召唤费用/被动，但仍检查召唤位置、不能免费入场的限制、牢笼及自身进场效果。水蛭是普通召唤的前置付款，不是成功进场后的奖励。

内部续接不会显示为玩家必须点击的“触发被动”操作。真正需要选择元素/目标时才显示通用选择界面。子选择结束后再处理父流程；内部阶段也不计入可见待决数量。

回合末按玩家顺位处理，各玩家可决定自己多个效果的顺序；每步重新检查条件。月份按 `month_step` 逐格推进，跨季子选择完成才继续；跨过第三年十二月锁存终局要求，整轮与末骰效果全部结束后才计分。

## 3. 已有可直接复用的入口

已有运行时卡牌注册入口，不需要为“换个费用/分数/数量”的 DIY 卡再写引擎分支。例如，受信任的服务端代码可以注册：

```ts
registerCards([{
  id: 9001,
  nameZh: 'DIY 测试卡',
  nameEn: 'DIY test card',
  type: 'magic_item',
  cost: { water: 0, air: 0, fire: 0, earth: 0, crystal: 0 },
  points: 2,
  desc: '进场时获得 6 水晶。',
  effect: {
    trigger: 'on_summon',
    triggers: ['on_summon'],
    type: 'gain_crystals',
    amount: 6,
  },
}]);
```

`customDeck` 可把已注册 ID 加入测试卡池；至少仍须满足人数乘九张的发牌量。普通官方开房卡池不会因为注册了 ID 就自动混入 DIY。

本次新增 `diy-extension.test.ts` 验证注册、既有处理器复用、入池、普通召唤被动先执行、撤回及未知效果拒绝。这个例子是服务端扩展契约测试，不是已开放给用户上传的功能。

可复用的基础操作：

- `patchPlayer`：不可变更新、召唤等级上限、正向水晶收入抑制及实际资源变化日志。
- `crystalsAfterGain`：考虑爪牙的实际水晶收入；日志必须按每次收入计算，不能把“支付后又收入”的净差当收益。
- `drawOne/drawToHand`：摸牌及随机游标，关联撤回未知信息屏障；普通牌名只给有权查看的人。
- `resolveCost`、支付来源工具：复用人数费用、真实储备/卡上来源及特殊费用，不直接减一个总元素数。
- 通用选择请求：元素分配、实际来源支付、选牌、分支、多人选择；复杂回答当前仍需在引擎登记续接。
- `validateCardPool`：开局前验证，不因某张卡“能入场”就宣称所有声明能力均实现。

## 4. 现在仍不适合直接开放 DIY 的地方

1. `registerCards` 是进程级 Map，并可覆盖已有 ID；没有按对局/卡包隔离、命名空间、版本冻结或完整输入校验。现在只能由受信任的开发代码使用。
2. 前端名称、描述与卡图仍多处查静态 `CARD_BY_ID`；仅服务端注册新 ID，不会自动带来完整卡面和说明。
3. 部分复杂效果仍按固定卡 ID 或 key 在 `engine.ts` 处理；换 key/改参数不等于可以随意组合。例如复制、牢笼、多段牺牲、未知信息及目标所有权均需明确调度。
4. 选择请求的 key 分发仍有旧分支和扩展分支重叠。重生王座日志被前置分发绕过就是已发现的例子，不应把现有结构称为彻底插件化。
5. 现有 `extension` 类型仅 base/ext1/ext2/promo，`customDeck` 是测试入口；没有 DIY 开房卡包目录或上传界面。

## 5. 建议下一步，不在本次做大规模改写

优先做一个受控的 `CardPack` 注册协议：`packId/version/cardDefs/art/effectKeys`，禁止覆盖官方 ID；开局把卡包版本固化到对局，而非读取随进程变化的全局定义。

随后按“注册事件 + 条件 + 允许的操作”逐步抽出效果组件：获得/支付元素、获得/支付水晶、摸牌、选目标、弃手牌、牺牲场牌、月份推进、卡上标记。所有组件复用统一调度、日志、收益抑制、牺牲税、未知信息和撤回规则。先把已有复杂牌迁入并保持回归通过，再开放组合式 DIY。

建议事件名明确区分 `before_summon_payment`、`summon_accepted`、`entry_effect`、`activation`、`round_end`、`season_crossed`、`score`，不要继续把“进场效果”和“别人召唤时的被动”都笼统称为 on_summon。

玩家上传应限经校验的 JSON 描述或受控编辑器，不运行用户提供的 JavaScript、文件路径或网络请求。新效果先通过开发者登记，不把文本描述自动当作可执行规则。
