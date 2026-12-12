# BGX AI 引擎调研：能自我学习并提升实力的方案

- 日期：2026-12-05
- 范围：为 BGX（主要目标为四季物语，兼顾黑白棋/炸飞机/骰戏）寻找可复用、可自我对弈提升的引擎或框架
- 前提：**不改 `bgx_seasons` 规则代码**；AI 作为 BGX 外部协议客户端运行；本机资源有限（约 1GB available、无 GPU）
- 结论口径：按 2026 年仍可获取的版本与文档判断，不把 2024 年结论当“最新”

---

## 0. 结论先行

1. **没有能直接接上 BGX 就开始“自我学习四季”的现成引擎。** 所有通用框架都要求先把四季实现成它自己的游戏环境；这一步的工作量远大于写一个能合法对局的 bot。
2. **第一版不应从 RL/AlphaZero 开始。** 最现实的路线是：外部协议 bot + 每游戏 adapter + 规则候选生成 + 启发式评估，再用 BGX 本地自对弈做参数进化/评估。这能在 2–4 周内得到“能稳定打完、有基本策略”的 AI。
3. **若目标是研究级强 AI，OpenSpiel 是唯一完整路线**：它原生支持不完美信息、n 人、一般和博弈，CFR/NFSP/PSRO/AlphaZero 都有实现。但要把四季移植进去，周期以月计；本机没有训练条件。
4. **LightZero / RLCard 值得借鉴，但不适合直接承载完整四季。** LightZero 需要可快速模拟的 Gym 环境和大量训练；RLCard 的游戏抽象偏扑克/UNO，四季 100+ 张独特卡牌与多阶段选择套不进去。
5. **不建议现在给四季实现完整、穷举的 `GameEngine.legalActions`。** 框架加一个可选签名很轻；四季的完整合法性判断散落在 7,116 行引擎和 11 种 `pendingChoice` 里，穷举会爆炸且持续腐烂。更实际的是“外部候选生成 + 服务端 dry-run 校验（可选）”。

一句话：**先做“能打的工程”，再做“会学的系统”，最后才做“研究级的强 AI”。**

---

## 1. 评估维度

| 维度 | 说明 |
|---|---|
| 接入成本 | 要把四季规则/状态/动作接到框架里需要多少工作 |
| 自我学习能力 | 是否自带自对弈、策略迭代、价值/策略网络训练 |
| 不完美信息 | 是否原生支持隐藏手牌/牌库、信息集、CFR 类算法 |
| 多玩家/一般和 | 四季是 2–4 人，不是二人零和；AlphaZero 的假设不直接成立 |
| 随机性 | 骰子、洗牌、随机效果；需要 chance node 或随机模拟 |
| 动作空间 | 四季动作类型多、`resolve-choice` 形状是 `unknown`、支付来源组合多 |
| 本机可行性 | 3723MB 内存、约 1GB available、无 GPU、根盘剩 4.5GB |
| 维护风险 | BGX 还在开发，游戏 view/动作会变；外部 adapter 必须能隔离变化 |

---

## 2. 四季为什么难

四季不是“棋”，而是**多阶段、隐藏信息、随机、卡牌组合**游戏：

- 2–4 人，非零和；终局计分与对手行动相关。
- 手牌、牌库、未来骰子对别人隐藏；`SeasonsGameView` 只给本人可见信息。
- 每回合：选骰 → 可能触发效果 → 召唤/激活/晶化/弃牌 → 结束；还有 draft、organize、badge、steadfast 等阶段。
- 动作不止“落子”：`draft-pick`、`organize`、`draft-dice`、`summon`、`summon-otus`、`activate`、`transmute`、`use-badge`、`end-turn`、`resolve-choice` 等。
- `resolve-choice` 的 `choice` 是 `unknown`，由 `pendingChoice.kind + key + 卡牌效果` 决定；引擎里有 **11 种** pending kind：`element_alloc/card_list/card_pick/multi_player_pick/month_advance/element_pick/element_multi/sacrifice_cards/branch/energy_discard/energy_swap`。
- 没有统一 `canX`；合法性散落在 `reduce` 各分支。`paidSources` 还要组合储备、卡上能量、折扣、冬季法杖等。

直接后果：

- **AlphaZero 不能直接套**：它假设二人零和、完美信息；四季是多玩家一般和 + 隐藏信息。
- **CFR 也不能直接套**：需要显式信息集和合法动作；四季的信息集巨大，且规则不是为 CFR 写的。
- **从零 RL 样本效率极低**：动作空间大、奖励稀疏、一局几十分钟；本机 CPU 训练不现实。

---

## 3. 候选引擎对比

评分：5 = 最合适/最低成本，1 = 最不合适/最高成本。仅针对“接 BGX + 四季”这个任务。

| 引擎/框架 | 类型 | 接入成本 | 自学习能力 | 不完美信息 | 多玩家 | 本机可行性 | 维护风险 | 结论 |
|---|---|---:|---:|---:|---:|---:|---:|---|
| **OpenSpiel 2.0.2** | 通用博弈 RL 框架 | 1 | 5 | 5 | 5 | 1 | 4 | 唯一完整的研究级路线，但需移植四季，月级 |
| **RLCard 1.2.0** | 卡牌 RL 工具包 | 2 | 4 | 4 | 3 | 3 | 3 | 可借鉴工程范式，不足以承载完整四季 |
| **LightZero 0.3.x** | MCTS + Deep RL | 2 | 5 | 2 | 3 | 1 | 3 | 有环境才谈得上；本机无 GPU，不适合第一版 |
| **mctx** | JAX MCTS 库 | 3 | 2 | 2 | 2 | 3 | 3 | 只是搜索积木，不是完整自学习框架 |
| **ReBeL / Student of Games / Player of Games** | 研究路线 | 1 | 5 | 5 | 2–3 | 1 | 2 | 思想可参考，无即用维护代码，不适合工程第一版 |
| **Ludii** | 通用游戏系统 | 2 | 2 | 2 | 3 | 3 | 3 | 通用游戏描述 + agents，不是自学习训练框架 |
| **自建启发式 + 自对弈调参** | 定制 | 5 | 2–3 | 4 | 4 | 5 | 4 | **当前最现实**；先合法稳定，再谈学习 |

### 3.1 OpenSpiel

事实：

- PyPI `open-spiel 2.0.2`，2026-08-12 发布，Apache-2.0，Python >= 3.11；C++ core + Python。
- 支持 n-player、zero-sum/cooperative/general-sum、perfect/imperfect information、sequential/simultaneous。
- 算法表里有 AlphaZero（C++/LibTorch、Python/TF）、CFR、Deep CFR、NFSP、PSRO、IS-MCTS、PIMC、DQN、PPO、A2C、XFP 等。
- JAX `scale` 支持 PPO、MMD、AlphaZero-style search with `mctx`。

判断：

- 它是**最贴合四季理论需求**的：不完美信息、多玩家、一般和、随机、搜索+学习都有。
- 但“支持”不等于“四季能跑”。要接进去，必须实现一个 OpenSpiel `Game`/`State`：机会节点、信息集、合法动作、状态转移、终局收益；四季的卡牌效果和 11 种选择都要重写/桥接。
- 如果通过 Python 调用现有 TS 引擎，每次 tree expansion 都跨进程，CFR/AlphaZero 的速度会不可接受；只适合 PPO/NFSP 这类采样型算法，且仍要写环境。
- 结论：**研究项目可选，不是第一版工程。**

### 3.2 RLCard

事实：

- PyPI `rlcard 1.2.0`，2023-04-19，MIT；论文 IJCAI 2020。
- 面向不完美信息卡牌游戏；支持 DQN、NFSP、CFR、DeepCFR、DMC。
- 内置 Blackjack、Leduc、Limit/No-limit Hold’em、DouDizhu、Mahjong、UNO、Gin Rummy、Bridge。
- state 里有 `legal_actions`；可以自定义环境，但游戏抽象和动作编码是为扑克/UNO 类设计的。

判断：

- 它的 `legal_actions`、agent 接口、CFR/NFSP 实现值得借鉴。
- 但四季的 100+ 张独特卡牌、多阶段选择、支付来源组合，不是它的抽象能直接表达的；移植仍然等于重写规则。
- 结论：**学习其结构，不作为四季运行时。**

### 3.3 LightZero

事实：

- 文档 0.3.x；MCTS + Deep RL 统一工具；支持 AlphaZero、MuZero、EfficientZero、GumbelMuZero、Sampled MuZero/AlphaZero、StochasticMuZero、UniZero。
- 有自定义环境教程和 board game env 的专用方法；论文 NeurIPS 2023 Spotlight。
- 需要把游戏包成 Gym 风格环境，动作要离散化/采样；训练依赖大量模拟和神经网络。

判断：

- 如果已经有一个**快速、可并行**的四季模拟器，它是最现实的自对弈训练框架之一。
- 但四季是不完美信息 + 多玩家一般和；LightZero 的原生算法主要面向完美信息/单人/零和，隐藏信息需要 determinization/IS-MCTS 或额外改造。
- 本机无 GPU、内存约 1GB available；训练不现实。
- 结论：**未来有模拟器和 GPU 时再考虑。**

### 3.4 mctx

- 是 JAX 的 MCTS 库，OpenSpiel 的 JAX scale 用它做 AlphaZero-style search。
- 它不是完整训练框架：没有游戏环境、没有自对弈循环、没有评估。
- 结论：**只作为搜索积木，不作为主选。**

### 3.5 ReBeL / Student of Games / Player of Games

- 都是“不完美信息搜索 + 学习”的研究路线，理论上是四季这种游戏的正确方向。
- ReBeL 有 Facebook 开源报道，但未确认官方维护的即用代码；Student of Games 有论文和 GitHub 非官方 Rust 实现；Player of Games 是 DeepMind 2024 研究，未确认官方代码。
- 结论：**读论文可以，工程第一版不要押注。**

### 3.6 Ludii

- 通用游戏系统（Java），用 ludeme 描述游戏，自带大量游戏和 MCTS/UCT agents。
- 它不是自学习训练框架；四季的卡牌效果要用 ludeme 描述，复杂且容易失真。
- 结论：**不适合。**

### 3.7 自建启发式 + 自对弈调参

- 用 BGX 现有引擎作为模拟器（本地/进程内），或直接用 BGX 本地服打自对弈。
- 候选生成 +  heuristic 评分 + 参数（权重）搜索；用胜率/Elo 评估。
- 不是“神经网络自学习”，但能在没有 GPU、没有移植成本的情况下持续变强。
- 结论：**当前性价比最高，建议作为第一版。**

---

## 4. 推荐路线：三段式

### 阶段 0：能打的陪练 bot（2–4 周）

目标：在 BGX 上稳定建号、进房、入座、开局、按规则打完；不要求强。

架构：

```text
bgx-ai/
  core/       登录、Cookie、房间循环、socket、重连、日志、指标
  adapters/
    reversi/  用 view.game.legal
    yatzy/    用 view 的 potential/计分表
    plane-bomb/ 布置 + 射击策略
    seasons/  候选生成 + 启发式
  contracts/  每游戏本地自对弈契约测试
```

要点：

- 用 `socket.io-client` + fetch，复用 `apps/web/scripts/e2e-plane-bomb.mjs` 的模式。
- 每个 adapter 只依赖协议 view，不 import 游戏引擎；避免和 BGX 内部实现耦合。
- 未知游戏 fail closed：`/api/games` 里没有 adapter 就不加入。
- 四季先做“合法候选生成器”：draft-pick、organize、draft-dice、summon、summon-otus、activate、transmute、use-badge、end-turn、resolve-choice；按启发式排序发送，409/错误再试下一个。
- 每个游戏跑本地契约测试：完整一局、断线重连、重复 actionId、非法动作恢复。

验收：

- 黑白棋/骰戏/炸飞机各 20 局无非法动作、无卡死。
- 四季 10 局能完整结束；非法动作率 < 1%；单步决策 < 1s。
- bot 账号在大厅可见、房间不会被死房清理误杀（保持 socket）。

### 阶段 1：自对弈调参（2–4 周）

目标：不训练神经网络，靠自对弈把启发式权重调好。

做法：

- 本地起一个临时 BGX（临时 DB、独立端口），或进程内直接调用引擎做快速模拟。
- 对手池：随机、贪心、现有 soak 策略、历史版本、自己。
- 评估：胜率、平均分、非法率、决策时延；用 Elo/TrueSkill 排序。
- 搜索：CMA-ES / 网格 / 贝叶斯优化，调 heuristic 权重；保留每代最佳。
- 注意：训练用完整 state 可以做“教师”，但**上线策略只能看 view**，避免作弊。

验收：

- 对随机/贪心 baseline 胜率显著提升（例如 > 70%）。
- 对上一代版本胜率 > 55%（有持续提升）。
- 不增加非法率/时延。

### 阶段 2：学习型策略（1–3 个月，可选）

如果阶段 1 饱和，再考虑：

- 在 view 特征上训练策略/价值网络（小型 MLP/Transformer），用自对弈数据做 NFSP/PPO/行为克隆。
- 或把四季移植到 OpenSpiel，用 CFR/Deep CFR/PSRO；这是研究级路线，周期月计。
- 需要 GPU 或云端训练；本机只能做小规模 CPU 实验。

验收：

- 对阶段 1 最佳启发式胜率 > 55%，且非法率不升。
- 有可复现的训练/评估脚本和固定种子。

---

## 5. 为什么不现在做完整 legalActions

- 框架层加 `GameEngine.legalActions?(state, seat)` 很轻：一个可选签名 + 类型 + 调用点，< 1 小时。
- 四季实现完整、权威、穷举的 legalActions 很重：
  - 合法性散落在 `reduce` 各分支，没有统一 `canX`。
  - `resolve-choice` 的 choice 形状由 kind/key/卡牌效果决定，11 种 pending kind。
  - `activate` 受 abilities、费用、每回合一次、锁定、触发条件影响。
  - `paidSources` 有储备/卡上能量/折扣/冬季法杖等组合，枚举会爆炸。
  - 还要按座位处理隐藏信息。
- 估算：简单游戏每款 0.5–2 天；四季“AI 可用候选 + 校验”3–7 天；四季“完整穷举”1–3 周起步，且规则一改就腐烂。
- 替代：外部候选生成 + 可选的服务端 dry-run 校验端点（克隆 state 调 `engine.reduce`，不落库/不广播/不返回 events，批量限流）。这不碰 `bgx_seasons`，也不会把框架绑死。

---

## 6. 风险清单

| 风险 | 影响 | 缓解 |
|---|---|---|
| BGX view/动作 schema 变化 | bot 候选生成悄悄失效 | 契约测试 + `/api/games` 哈希/commit 检测；未知游戏 fail closed |
| 四季规则改 | adapter 逻辑过期 | 固定支持的游戏列表；每次 BGX 部署跑自对弈冒烟 |
| 非法动作循环 | 房间卡死/被踢 | 每次动作后校验；连续 3 次错误离开并告警 |
| 隐藏信息泄漏 | bot 像作弊，破坏体验 | 只用 view；训练教师与上线策略分离 |
| 资源不足 | 影响 BGX/QQ bot | systemd MemoryMax、单进程、限制并发；本地模拟错峰 |
| 账号安全 | 凭证泄露 | 专用 bot 账号、环境变量/权限 600、不共用主账号 |
| 没有回合倒计时 | bot 卡住整局 | 本地决策超时；超时用保底动作/认输 |
| 伦理/体验 | 用户不知道是 AI | 昵称/简介标注 bot；不做伪装人类 |

---

## 7. 建议的选择菜单

### 方案 A：陪练机器人（推荐，先做）

- 外部 Node 进程 + 每游戏 adapter + 启发式 + 自对弈调参。
- 2–4 周；不改 BGX；本机可跑；四季先求合法稳定。
- 适合“让 BGX 有人陪玩/测试”的目标。

### 方案 B：研究型强 AI

- 移植四季到 OpenSpiel，用 CFR/Deep CFR/NFSP/PSRO。
- 3–6 个月；需要 GPU/云；本机不适合训练。
- 适合“真的想做研究/强 AI”的目标。

### 方案 C：轻量学习型 bot

- 外部 bot + view 特征 + 小型策略/价值网络，自对弈训练，CPU/小 GPU。
- 1–2 个月；介于 A/B 之间；仍有较大工程风险。
- 适合“想看到学习曲线，但不想移植规则”的目标。

### 方案 D：先做工具，不做 bot

- 观战/复盘/教练/分析，低风险；不参与对局。
- 1–2 周；适合先验证 BGX 数据和协议。

---

## 8. 我建议的下一步

1. 先确认目标：**陪练/测试**，还是**研究级强 AI**，还是**学习型实验**。
2. 若选 A：先做 `bgx-ai` 骨架 + 黑白棋/骰戏 adapter，跑通 20 局；再加炸飞机；四季最后。
3. 同时写契约测试和“BGX 变更检测”，避免游戏更新后 bot 悄悄坏掉。
4. 等 A 稳定后，再用自对弈调参决定是否值得上学习型策略。

---

## 9. 来源

- OpenSpiel PyPI：https://pypi.org/project/open-spiel/ （2.0.2，2026-08-12，Apache-2.0，Python >=3.11）
- OpenSpiel 文档：https://openspiel.readthedocs.io/en/latest/
- OpenSpiel 算法表：https://openspiel.readthedocs.io/en/latest/algorithms.html
- RLCard PyPI：https://pypi.org/project/rlcard/ （1.2.0，2023-04-19，MIT）
- RLCard 文档：https://rlcard.org/overview.html 、https://rlcard.org/algorithms.html 、https://rlcard.org/games.html
- LightZero 文档：https://opendilab.github.io/LightZero/
- LightZero 论文：https://arxiv.org/abs/2310.08348 （NeurIPS 2023 Spotlight）
- Student of Games：https://arxiv.org/abs/2112.03178
- BGX 代码：`/home/squid/DSH_workspace/boardgamex`；四季引擎：`/home/squid/DSH_workspace/bgx_seasons/src/server/engine.ts`（7,116 行，`resolveChoice` 在 4610）
