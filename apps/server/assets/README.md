# Yatzy AI 表

`yatzy-scandinavian.f32.yzt.gz` 是从 [precisit/yatzy-solver](https://github.com/precisit/yatzy-solver)
v1.0.0 生成（MIT）的斯堪的纳维亚 Yatzy 精确状态价值表。

- 官方 f32 表 SHA-256：`91b0f362e2e7cd260f4b70a16cfbe6d67e0ea66a71ee49d2cda5ab2d2323108`
- 解出的最优期望分：248.4399894（该项目的校验值）
- 运行时由 `apps/server/src/games/yatzy/ai.ts` 解压并加载；只用于 AI 选动作，不下发客户端。
- MIT 许可证副本：`LICENSE-yatzy-solver.txt`（Copyright (c) 2026 Precisit）。

规则与 BGX 的骰戏一致：五颗骰、三次掷、15 格、上区 63 分 +50。
