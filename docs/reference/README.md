# 当前规则与素材来源

- `卡牌基本数据与效果内容.xlsx` 为当前权威卡表，“建议修改为”优先；旧第六次修订表不再参与生成。
- `seasons.pdf`、`SEASONS_EXT1_RULES_EN.pdf`、`SEASONS_EXT2_RULES_US_091013.pdf` 为逐牌核查的三份规则书，用户明确裁定优先。
- `ui-score-references/`、`ui-rule-markers/` 保存仍用于标记重建的输入。
- 正式卡图已按新表简写逐一匹配，共 94 张，生成到 `apps/web/src/assets/seasons/cards-approved/` 和 `cards-approved-full/`；卡背及复制牌单独保留在 `cards/`。
- 原始 `cards.zip` 是本地导入输入，不是运行依赖，也不提交到 Git。源码检出已包含完整运行卡图；只有重新导入时才需把原 ZIP 放到此目录，运行 `pnpm cards:audit`、`pnpm cards:images`，之后 `pnpm cards:verify`。
- 极客和异画风灵仍只作为原 ZIP 中的备用素材，不加入正式卡池。

清理已删除旧 `cards-labelled/`、`cards-bga/` 及旧图集生成入口，避免新旧卡图混用。当前资源校验入口为 `pnpm cards:verify`。
