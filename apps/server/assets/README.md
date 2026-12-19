# Yatzy AI 表

两张表都来自 [precisit/yatzy-solver](https://github.com/precisit/yatzy-solver) v1.0.0（MIT，Copyright (c) 2026 Precisit），
由 `apps/server/src/games/yatzy/ai.ts` 在运行时解压、加载；只用于服务端 AI 选动作，不下发客户端。

| 文件 | 规则 | 官方 f32 表 SHA-256 | 最优期望分 |
| --- | --- | --- | --- |
| `yatzy-scandinavian.f32.yzt.gz` | 斯堪的纳维亚 Yatzy，15 格，上区 63 分 +50 | `91b0f362e2e7cd260f4b70a16cfbe6d67ee0ea66a71ee49d2cda5ab2d2323108` | 248.4399894 |
| `american.f32.yzt.gz` | 北美 Yahtzee，13 格，上区 63 分 +35，额外五同 +100，free joker | `045e5eaca9f284b43615f513780fac6b46421e7c1b5745e5ef4a6ccb89227f6d` | 254.5896095 |

- 原始 f32 表来自该项目的 GitHub release v1.0.0，gzip 后分别为 4.5 MB / 1.8 MB；两张表都保留原始表字节，校验的是解压后内容。
- `american` 采用求解器默认的 **free joker（Verhoeff 规则）**：Yahtzee 盒与当前五同点数对应的上区格都已填（分数可为 0）时，
  五同可在葫芦/小顺/大顺格按 25/30/40 计分，并可填任意开放格；Yahtzee 盒为 50 时每个额外五同再 +100。
  这是本项目选定的北美规则变体，不采用 `american+forced-joker`（官方强制放格）；两者期望分差约 0.0019。
- MIT 许可证副本：`LICENSE-yatzy-solver.txt`。
