# 文件地图与改动边界

> 给**全新 session** 用的导航：每个文件干什么、归谁改。
> 配套：`docs/architecture/README.md`（架构全貌：分层、API、数据模型、一次动作的链路）。
> 维护规则：新增/移动文件时同步更新本文件；不确定归属就写「共用」，并在 worklog 里说明挑了哪一班做。

## §0 两个班次的分工

| 班次 | 时间 | 职责 | 典型改动 |
| --- | --- | --- | --- |
| **框架改进班**（`schedule-4af54630`） | 06:00 | BGX 框架：大厅、房间、用户、聊天、反馈管线、观战、部署、工程化、架构文档 | `apps/server/src/*.ts`、`apps/server/src/games/{loader,registry}.ts`、`apps/web/src/{pages,components,lib,hooks}/*`、`apps/web/src/styles/{theme,theme-ji,preview,profile,waiting-paper,chat-drawer}.css`、`packages/{protocol,game-kit}/src/**`、`scripts/`、`docs/architecture/`、`docs/bgx-*` |
| **bgx_seasons 游戏推进班**（`schedule-93e1ea80`） | 23:00 / 04:00 | 只改四季物语这个**游戏插件**：规则、卡表、裁定、牌桌 UI、游戏内反馈处理 | `bgx_seasons/src/**`（`server/`、`web/`、`protocol/`）、`bgx_seasons/docs/games/seasons-*` |

**开工必读顺序（两个班相同，不能跳）**：本文件 §0/§7 → 本班计划文档（`docs/bgx-framework-plan.md` 或 `docs/games/seasons-migration.md`）→ `docs/bgx-worklog.md` 末尾几条 → `TO_GPT.md` → **仓库根 `TO_DS.md`（GPT 的交接，随时可能更新，不论新旧都必须读）**。读完在 `docs/bgx-worklog.md` 记一行「已读 TO_DS.md：结论/待办摘要」；`TO_DS.md` §6「下一步与负责人」里属于本班的条目要补进本班计划文档。**2026-12-03 教训**：两个班都没读 `TO_DS.md`，重复等一个已经交付的 PR，进度分叉。

**为什么分开**：框架以后会有更多游戏（新游戏 = 新插件目录，不改框架）。框架班改的是「所有游戏共用的那层」，季节班改的是「一个插件内部」。两边同时改同一个文件最容易冲突——所以默认互不越界。

## §1 顶层

| 路径 | 作用 | 归属 |
| --- | --- | --- |
| `apps/server/` | Fastify + Socket.IO 服务端 | 框架 |
| `apps/web/` | React SPA（Vite） | 框架 |
| `packages/protocol/` | 前后端共享类型与 Zod schema（对局、聊天、回放、进度） | 框架 |
| `packages/game-kit/` | 游戏插件契约与共用件：`server`（引擎/插件接口）、`web`（UI 插件接口）、`random`、`use-dialog`、`api`（HTTP 客户端）、`feedback`（反馈弹窗） | 框架 |
| `scripts/` | 部署、备份、反馈导出、资产校验、截图等运维脚本 | 框架 |
| `docs/` | 全部文档 | 按子目录分 |
| `TO_GPT.md` / `TO_DS.md` | 与远端协作者（GPT）的通信板 | 共用；TO_GPT 定期压缩，TO_DS 追加 |
| `../bgx_seasons/` | **四季物语的唯一真版本**（`@bgx/seasons`，源码 + 素材 + 文档 + 测试）；宿主以外部 workspace 包 `../bgx_seasons` 消费，通过 `@bgx/seasons/{server,web,protocol}` 解析。宿主内不再有 `bgx_seasons/` 目录或 submodule | 季节 |
| `pnpm-workspace.yaml`、根 `package.json` | 工作区与命令入口 | 框架 |

## §2 协议层 `packages/protocol/src/`

| 文件 | 作用 | 归属 |
| --- | --- | --- |
| `index.ts` | 通用类型：`MatchView`、`GameEvent`、`GameCatalog`、`GameMeta`、`GameOptionDefinition`、房间/玩家摘要 | 框架（改这里影响全部游戏，谨慎） |
| （四季协议已迁出） | 见 `bgx_seasons/src/protocol/`（通过 `@bgx/seasons/protocol` 消费） | 季节 |
| `games/reversi.ts`、`games/plane-bomb.ts` | 另外两个游戏的类型 | 框架（示例游戏，改动走框架班） |

## §3 服务端 `apps/server/src/`

| 文件 | 作用 | 归属 |
| --- | --- | --- |
| `index.ts` | 进程入口：建 Fastify、注册路由与 socket、启动后台任务、优雅关闭 | 框架（谨慎） |
| `http.ts` | 所有 REST 路由（`/healthz`、`/api/me`、auth、games、feedback、users、matches、chat） | 框架 |
| `realtime.ts` | Socket.IO：握手鉴权、`join/action/chat/leave`、`snapshot/update/chat/rematch/error` 推送、聊天限流 | 框架（谨慎） |
| `matches.ts` | 领域服务：建房/加入/开局/动作/认输/中止/再来一局/公开房列表/`buildView`/过期清理 | 框架（最核心，改前看 `TO_GPT.md` §4） |
| `replay.ts` | 完成局的 gzip 快照、日志/回合索引、撤回剪帧、旧局校验重建（`/api/matches/:id/replay`） | 框架（谨慎） |
| `db.ts` | SQLite 建表、迁移、所有 SQL（含 `feedback`、`chat_messages`、session） | 框架 |
| `auth.ts` / `password.ts` | 游客建号、注册/登录/登出、scrypt 哈希、session 生命周期 | 框架 |
| `profiles.ts` | 玩家主页统计（胜/负/和/进行中、私密局可见性、bio、Elo 与每局 delta） | 框架 |
| `ratings.ts` | Elo：`settleMatchRatings`（终局两两结算，K=40）、`listRatings`、`ratingsForGame`（对局 view 显示玩家 Elo）、`ratingChangesForMatch`（终局变化）、`backfillRatings`；初始 1500，单人/AI/中止/**组队**局不结算 | 框架（新能力，游戏插件不用实现） |
| `progress.ts` | 公开进度页数据：解析框架/四季/各游戏台账 + `feedback` 表最近 30 天，按 registry 自动覆盖所有游戏（`GET /api/progress`） | 框架 |
| `config.ts` / `errors.ts` / `random.ts` | 环境变量、统一错误、可复现随机源 | 框架 |
| `games/loader.ts` | 启动时扫描 `games/<id>/index.ts` 注册插件（顺序 = readdir 顺序） | 框架（谨慎） |
| `games/registry.ts` | 插件注册表、`getGame`、`listGames`（`/api/games` 的数据源） | 框架（谨慎） |
| `games/types.ts` | `GameEngine` / `GamePlugin` 插件契约 | 框架（契约，改动需两个班都知道） |
| `games/loader.ts` | 目录扫描 + `externalPlugins`（来自 `@bgx/seasons/server` 的注册入口） | 框架 |
| （四季引擎已迁出） | 见 `bgx_seasons/src/server/`：`index.ts`(plugin)、`engine.ts`、`rules/`、`cards/`、测试 | 季节 |
| `games/reversi/`、`games/plane-bomb/` | 另外两个游戏插件 | 框架 |

## §4 前端 `apps/web/src/`

| 文件 | 作用 | 归属 |
| --- | --- | --- |
| `main.tsx` / `App.tsx` | 入口与路由（`/`、`/m/:id`、`/p/:id`） | 框架 |
| `pages/MatchPage.tsx` | 对局页：连接、快照/增量、动作发送、聊天、认输、再来一局、`fullBleed` 布局；框架级入口都在这里：反馈弹窗（所有游戏自动有）、房主调座位、分队 | 框架（谨慎：所有游戏都跑它） |
| `pages/ProfilePage.tsx` | 玩家主页：bio 展示/编辑、每个游戏 Elo、历史对局（含每局 Elo 变化，对手头像可点进主页） | 框架 |
| `pages/lobby/useLobby.ts` | 大厅的数据与动作（games/matches 轮询、建房、房间号加入、选中棋种、toast）；`Preview.tsx` 只负责展示 | 框架 |
| `pages/Preview.tsx` | 大厅（`/`，2026-12-03 起即主页；`/preview` 等价入口），和纸书页风；四季规则末尾挂卡牌工具外链；座位圆点即玩家头像，点进 `/p/:id` | 框架 |
| `styles/theme.css` | **全站主题 token 层**：`:root` / `[data-theme='paper']`（纸墨）、`[data-theme='ink']`（墨夜暖金）、`[data-theme='ji']`（极乐旧案）三套颜色、字体、圆角、阴影变量；所有页面样式都应引用这里的变量，不要再写死 hex | 框架 |
| `styles/theme-ji.css` | 「极」主题（极乐迪斯科风）的排版层（约 1587 行；v5 六张 Seedream 5.5 素材在 `apps/web/public/ji/v5/`）：全部 `html[data-theme='ji']` 作用域。大厅 hero 为生成油画封面 + 左侧 scrim + 案卷夹标签/FILE 001 文件头/竖排「極」/侦探 ID 卡 + 胶带宝丽来，镂空 CASE FILES；棋种改旋转纸卡目录；房间区为证据板背景 + 胶带/红线/EVIDENCE 章的卡片；等待房为纸纹面板与黄铜邀请框；另改顶栏/按钮/聊天/个人主页。只动排布与颜色，不碰组件逻辑 | 框架 |
| `lib/theme.tsx` | 主题读写与切换器：`useTheme()`、`ThemeSwitch`（paper→ink→ji 三态循环）；写 `localStorage['bgx-theme']`，`index.html` 有首帧内联脚本防闪 | 框架 |
| `styles/profile.css` | 个人主页（`/p/:id`）排版层：衬线名字、朱红小标、发丝线、统计栏、账页式历史行 | 框架 |
| `styles/preview.css` | 新大厅皮肤的主题变量与组件样式；靠 `[data-theme]` 换肤，不与全局 `styles.css` 交叉 | 框架 |
| `styles/feedback.css` | 玩家反馈弹窗的「和纸」皮肤（`.fx-*` 类名自带作用域，不碰全局 `.btn`/`.dialog`，大厅与对局页共用同一个弹窗） | 框架 |
| `styles/waiting-paper.css` | 等待房间页（`/m/:id` 未开局）的纸感细节（颜色已交给 `theme.css`）：在 `body.bgx-paper` 下改顶栏、面板、邀请框、聊天、玩家行；开局后由 `body.bgx-fullbleed` 接管，互不重叠 | 框架 |
| `styles/chat-drawer.css` | 满屏对局（`fullBleed`，如四季牌桌）里的聊天抽屉：右下角 `chat-fab`（未读计数）+ 右侧/底部 `chat-drawer`，复用框架 `Chat` 组件；颜色走 `theme.css` token，纸/墨自动跟随 | 框架 |
| `components/` | `Header`、`AuthDialog`、`Chat`、`Toast`、`GameOptions`、`FeedbackDialog`（反馈弹窗；框架入口 `gameId='bgx'`，对局内自动带当前 `gameId/gameName`） | 框架 |
| `hooks/` | `useMe`、`useDialog`、`useToast`、`usePageMeta` | 框架 |
| `lib/api.ts` / `lib/socket.ts` / `lib/format.ts` | fetch 封装、Socket.IO 客户端、格式化 | 框架 |
| `public/ji/*` | 「极」主题的生成图片素材：`sea-cover.jpg`（夜海油画封面 1536×864）、`sea-photo.jpg`（风衣背影 768×768）、`stamp.png`（眼睛印章，透明底）。魔搭 `Qwen/Qwen-Image-Edit` 生成、ImageMagick 压缩；运行时按 `/bgx/ji/...` 引用 | 框架 |
| `public/progress/index.html` | 公开开发进度页的静态壳（`/bgx/progress/`）；运行时 `fetch` `/bgx/api/progress` 渲染，构建时原样进 `dist/progress/`。自动展示框架 + 每个已注册游戏，可直接按游戏提交反馈 | 框架 |
| `styles.css` | 全局样式与响应式断点（640px 等） | 框架 |
| `games/types.ts` | `GameUiPlugin` / `GameUiMeta` / `GamePanelProps` 前端插件契约 | 框架（契约） |
| `games/index.ts` | 自动发现 `games/<id>/index.tsx` | 框架 |
| （四季 UI 已迁出） | 见 `bgx_seasons/src/web/`：`index.tsx`(plugin)、`Panel.tsx`、`ChoiceModal`、`LogPanel`、`ReserveBank`、`ResultScreen`、`ReplayControls`、`Glossary`、`Onboarding`、`art.ts`、`card-copy.ts`、`styles.css`/`table.css`/`tokens.css`、`assets/seasons/` | 季节 |
| `styles/theme.css` | 主题 token（`paper` / `ink` / `ji`）与字体栈；新增主题只加一个 `[data-theme='x']` 块，布局大改另起 `theme-x.css` | 框架 |
| `lib/theme.tsx` | 主题读写、`useTheme`、`ThemeSwitch` 三态循环（`localStorage['bgx-theme']`，首帧内联脚本在 `index.html`） | 框架 |
| `games/{reversi,plane-bomb}/` | 另外两个游戏的 UI | 框架 |

## §5 脚本 `scripts/`

| 脚本 | 作用 | 归属 |
| --- | --- | --- |
| `deploy-local.sh` | **线上部署**（rsync 静态与服务端 + 重启 + healthz） | 框架 |
| `deploy.sh` | 旧部署脚本（历史，参考） | 框架 |
| `backup-db.sh` | SQLite 在线热备 + `integrity_check` + 保留 14 天；`/etc/cron.d/bgx-backup` 每天 04:30 | 框架 |
| `sync-feedback.sh` | cron 每 10 分钟：Seasons 反馈只导出到 Seasons 仓库，BGX 反馈留在宿主；各自提交推送 | 框架 |
| `export-seasons-feedback.mjs` | 导出反馈（`--game=seasons|bgx`）；目标路径由 `feedback-paths.mjs` 决定 | 框架 |
| `feedback-paths.mjs` | 反馈归属解析：seasons → bgx_seasons 仓库，bgx → 宿主；`SEASONS_REPO` 可覆盖 | 框架 |
| ~~`build-progress-page.mjs`~~ | 已删除（2026-12-03 改为后端实时供数）：进度页数据改由 `apps/server/src/progress.ts` 提供 `GET /api/progress`，不再有 cron/生成脚本 | 框架 |
| `verify-seasons-assets.mjs` | 校验四季卡图/素材哈希 | 季节 |
| `qa-seasons-browser.mjs` / `start-seasons-local.mjs` / `extract-seasons-markers.mjs` / `rebuild-seasons-full-faces.mjs` | 四季素材与本地联调工具 | 季节 |
| `make-architecture-diagram.py` / `make-plane-bomb-onepager.py` | 文档配图生成 | 框架 |

## §6 文档 `docs/`

| 路径 | 作用 | 归属 |
| --- | --- | --- |
| `architecture/README.md` | 架构全貌（分层/API/socket/数据模型/链路/部署） | 框架 |
| `architecture/FILE-MAP.md` | 本文件：文件地图 + 改动边界 | 框架 |
| `bgx-framework-plan.md` | 框架班计划（B 系列待办） | 框架 |
| `bgx-worklog.md` | 工作日志：按日期追加，定期压缩成「决策/结果/提交」；完整历史在 git | 共用 |
| `bgx-feedback.md` | 框架级玩家反馈（`gameId=bgx`，cron 自动导出） | 框架 |
| `bgx-feedback-triage.md` | 框架反馈的处理台账（唯一状态源，每班开工先读） | 框架 |
| `games/developing-games.md` | 新增游戏的完整指南；§3.10 组队、§5 框架自动能力（Elo/反馈/座位/主页）、§9 检查清单 | 框架 |
| `games/seasons-migration.md` | 四季唯一事实来源（§0 状态 / §9 看板 / §12 日志） | 季节 |
| `bgx_seasons/docs/games/seasons-feedback.md` / `-triage.md`（仓库根起算） | 四季玩家反馈与处理台账的唯一副本；禁止在宿主 docs/games 重建 | 季节 |
| `games/seasons-frontend-plan.md` | 四季前端 F 系列计划 | 季节 |
| `games/seasons-replay.md` | 回放契约、原子动作边界、隐藏信息与旧局兼容、支付预检 | 季节；框架契约双方复核 |
| `card-effects.md`、`seasons-assets.json`、`seasons-rework-*` | 四季卡牌效果与素材 | 季节 |
| `tech-selection.md` | 技术选型 | 框架 |
| `games/plane-bomb-*.md`、`games/reversi*` | 另外两个游戏的文档 | 框架 |

## §7 越界怎么办

1. **先判断**：这处改动是「所有游戏共用的框架」还是「只影响四季」？按上表归属。
2. **需要对面配合**（例如四季需要框架加一个通用能力）：不要直接改对方文件——写进 `docs/bgx-framework-plan.md` §1 作为 B 项（或反之写进 `seasons-migration.md` §9 的 T 项），在 worklog 记一行「需框架班：…」，让对方在**下一班**做。跨班协作靠文档，不靠同时改同一个文件。
3. **必须当场改**（线上坏了、阻塞本次任务）：改可以，但必须在 worklog 写清「越界原因 + 改了什么 + 需要对方复核」，并在 `TO_GPT.md` 提一句。
4. 无论哪班，改完都要跑对应验证：框架 `pnpm --filter @bgx/server test` + web build/smoke；四季另加卡表/隐私测试。
