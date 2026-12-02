# BGX 工作日志（append-only）

> 用户 2026-12-01 17:33：「以后工作的每一步都要记录下来，这样以后就可以知道我们都做了什么。」
> **规则**：只追加，不改旧条目；一条一行到一小段；时间用 Asia/Shanghai；失败的尝试也记（连同原因）。
> 新条目加在文件**末尾**。跨班记忆 = 这个文件的末尾几条 + 各计划文档的 §0。

格式：`- YYYY-MM-DD HH:MM · 做了什么 · 为什么 · 结果/提交`

---

- 2026-12-01 16:17 · 接续 broken session `session-59f1f678`（cwd `/home/squid/seasons_web`，最后 5 次 `TRANSPORT` 失败，15:40 断）· 用户要求先找回工作方式 · 确认断线发生在迁移完成之后（`bgx.service` 14:56:59 起），工作未丢失；提炼 65 条真人消息存 `/tmp/broken-human.txt`
- 2026-12-01 16:20 · 线上 socket 级验收脚本 `/tmp/accept-bgx.mjs` 迭代到 v5，23/23 全过（静态资源/游客双会话/建房开局/隐私/轮抽 18 次/组牌/选骰/行动/聊天/认输）· 只验收不改代码 · 发现 #21 聊天面板被 `fullBleed` 挡掉、#20 卡池文案过时；测试房已 abort，真实活跃房未动
- 2026-12-01 16:30 · 更新 `TO_GPT.md`（§16 迁移完成、新增 §17 会话接续）与 `docs/games/seasons-migration.md`（§0 Phase 7、§9 T7.1–T7.5、§12 四条）· 让下一个我/GPT 能从文档接手 · 提交 `3995c99`（bgx_seasons `6aae7f4`/`552737d`）
- 2026-12-01 16:34 · 恢复四季夜间班：`schedule-93e1ea80` 改为 active，23:00 / 04:00 两段 · 原四段（00/03/05/07）迁机后被暂停且与 QQ bot 班次抢内存 · prompt 重写为「读文档→补台账→修一条→验证→部署→写文档→推两仓→私聊」
- 2026-12-01 16:40 · 新增 `scripts/backup-db.sh` + `/etc/cron.d/bgx-backup`（每天 04:30，保留 14 天）· 迁移后生产/开发/机器人同机，单点风险 · 首份 `/var/backups/bgx/bgx-20261201.db`（928K）核对 206 users / 49 matches / 27 feedback
- 2026-12-01 16:43 · `bgx.service` 加 cgroup 内存上限（`MemoryHigh=512M` / `MemoryMax=1G` / `MemorySwapMax=256M`）· 内存吃紧时先限 BGX 而不是拖垮 MariaDB 与 QQ bot · 未重启服务，RSS ~44MB，healthz ok
- 2026-12-01 16:47 · 评估 Playwright：装 `playwright@1.49.1`（headless chromium 131，~/.cache 860MB）· 旧机 11-23「不装」是 1.97G 内存所迫，新机 3.7G 可行 · 线上首页双视口 5.2s、无 pageerror、峰值 RSS 614MB
- 2026-12-01 16:52 · 落地截图工具 `apps/web/scripts/shots.mjs`（`pnpm --filter @bgx/web shots`）：自建 2 人局截 lobby/draft/organize/play × 桌面+手机，收尾 abort · SSR 冒烟看不见布局 · 首跑抓到首页 3 处布局 bug（记入 migration §9 T7.6，留给四季班修）；提交 `2631ea5` / `fdab1e6`
- 2026-12-01 16:56 · 用户授予完整决定权（「以后都由你来做决定吧，小触手」）· 写进 `TO_GPT.md` §0.1、`~/.dsh/AGENTS.md`、两份夜间班 prompt · 提交 `c9481cc` / `b561f75`
- 2026-12-01 17:40 · 新增 06:00 框架改进班（`schedule-4af54630`，首次 2026-12-02 06:00）+ `docs/bgx-framework-plan.md`（B1 主页反馈按钮 / B2 四季物语调最前）+ 本 worklog · 用户要求「每一步都记录」· 框架班与四季班分工写进 plan §2
- 2026-12-01 23:00–23:15 · 四季夜班：修 `apps/web/scripts/shots.mjs` 视口 bug（Playwright 只认 `viewport:{width,height}`，此前手机图全是 1280×720）→ 补反馈台账 #20–#40 + 自查 A1 → 修 #20 卡池标签、#22/#33 我的回合提示、#23「战况」出框、#32 弃牌数、#40 同分比场上牌数（含单测）、A1 手机牌桌季节轮压字 · 为什么：T7.6 三处布局是截图查出、SSR 冒烟看不见的；同分规则查了 cunlema.cn 官方速览「场上能力卡数量多者胜」才动手 · 结果：971 tests / smoke 1889 / 8 张真视口截图 36.7s·526MB / 部署 `index-C_G5t7Dw.js`（23:07）· 提交见 `boardgamex` 与 `bgx_seasons` 同轮
- 2026-12-02 04:03 · 四季夜班：修反馈 #29/#34/#38（伊斯塔卷轴/精灵捕捉网第二次寻牌自动进手无日志，补「获得『牌名』」）、#35/#39（冥界狱犬弃牌，新增 `SeasonsLogEntry.seats` 私密日志：本人见牌名、对手/观战只写张数）、#27（魔环/雕像改用 `crystalsAfterGain()` 实收，爪牙抑制时写「获得 0 水晶」）· 为什么：上一班交接指定这批「日志看不到牌名」，且弃牌属背面隐藏信息不能全公开 · 结果：974 tests（新增 3 条）、三包构建、部署 `index-CAtynEpF.js`（04:03，healthz OK）；文档 §0/§9 T7.8/§12、triage、TO_GPT §5/§19 已更新
- 2026-12-02 06:02 · 框架班 B1 实现：`FeedbackDialog` 与 `useDialog` 从 `apps/web/src/games/seasons/` 移到框架层 `apps/web/src/components/` + `apps/web/src/hooks/`，`gameId='bgx'` 时换用「网站反馈」文案（明确规则/卡牌问题请在对局内提）；大厅加入口「网站不好用，或想给框架提建议？告诉开发者」；`scripts/export-seasons-feedback.mjs` 支持 `--game=bgx` → `docs/bgx-feedback.md`；`scripts/sync-feedback.sh` 一次导出 seasons+bgx 并提交推送 · 为什么：反馈管线是框架资产，放在 seasons 插件下会让大厅依赖插件，也让反馈入口只能在对局里出现 · 结果：974 tests、web build、smoke 1889 次渲染全过
- 2026-12-02 06:03 · B1 部署与线上验收：`deploy-local.sh` 06:02:35 完成，入口 `index-1yDhhDPl.js` / `index-B-HM5jhr.css`；Playwright 在线上大厅点入口→填表→提交，收到「收到，谢谢！」，随后删除自检记录（feedback id 41，bgx 0 条）；截图 `apps/web/shots/202612020602/`（lobby 桌面/手机、feedback-dialog-desktop）；`sync-feedback.sh` 跑一次生成并提交 `docs/bgx-feedback.md`（提交 `f233652`，已推送）
- 2026-12-02 10:40 · 用户提两个担忧（m00807）：①两个班没有明显区分，框架班该只改框架、夜间推进班其实只是 bgx_seasons 一个游戏 ②新 session 缺技术文档/API/文件地图，怕影响代码质量 · 为什么：「两边同时改同一个文件」是最容易冲突也最容易让新 session 误判归属的地方；而每班都是全新 session，没有文件级导航就只能靠 grep 猜 · 结果：新增 `docs/architecture/FILE-MAP.md`（每个文件的用途 + 归属班次 + §7 越界规则），刷新 `docs/architecture/README.md` 的过时事实（三个游戏、feedback 表/路由、deploy-local.sh、备份与内存上限）；两个定时任务改名并重写 prompt（`schedule-93e1ea80` → 「bgx_seasons 游戏推进班」只改插件、`schedule-4af54630` 框架班只改框架），头一步都改成先读 FILE-MAP/README；跨班需求走计划文档（B-x / T8.x）+ worklog 一行，不直接改对方文件 · 待提交
- 2026-12-02 10:52 · 新增 `scripts/sync-seasons-mirror.sh`，排掉快照仓库的漂移雷 · 为什么：`bgx_seasons` 只能手工 cp 同步，已实测漂移 13 处（含 `Panel.tsx` 落后主仓、`FeedbackDialog.tsx`/`useDialog.ts` 已移到框架层但快照残留）+ 7 份同名旧文档副本（根目录 / `docs/` 下各一份）；两边都改、没人发现，就是下一次「修了但线上没变」的来源 · 结果：脚本按管理清单单向同步（主仓 → 快照）、`--check` 有差异退出码 1、`--write --prune` 只删被管理目录内的多余文件与显式旧副本、自动重建 `MANIFEST.md`；实跑后 0 漂移；两个夜班 prompt 已加「收工前跑一次并提交快照」 · 待提交
- 2026-12-02 12:38 · 框架班 B2 实现：游戏目录加 `order`——`GameMeta.order?: number`（缺省 100，`packages/protocol/src/index.ts`），`seasonsCatalog` 设 `order: 0`（`packages/protocol/src/games/seasons.ts`），服务端 `listGames()` 按「order → id」排（`apps/server/src/games/registry.ts` 的 `catalogOrder`），Web `gamePlugins` 同一套排序（`apps/web/src/games/types.ts` 加 `GameUiMeta.order`、`apps/web/src/games/index.ts`）。为什么：大厅游戏选择器直接用前端 `listGameUis()` 的字母序，四季物语排最后；计划里原以为 Web 排序「不影响大厅」，实测会，所以两端同改；四季 UI meta 是 `...seasonsCatalog`，自动继承，未动插件目录。新增 `apps/server/src/games/registry.test.ts`（order/缺省/同序）。结果：975 tests、web build、smoke 1889 全过。
- 2026-12-02 12:39 · B2 部署与线上验收：`deploy-local.sh` 12:39:36 完成，入口 `index-ByLwt5bp.js` / `index-B-HM5jhr.css`，`/healthz` ok，`/api/games` 首位 `seasons`（`order:0`）；Playwright 线上 lobby 桌面/手机截图（`apps/web/shots/202612021239/`，峰值 482MB），第一张卡与默认选中项都是四季物语。越界说明（FILE-MAP §7.3）：`packages/protocol/src/games/seasons.ts` 仅加 2 行展示元信息 `order: 0`，不动规则/卡表/引擎，需四季班复核。
