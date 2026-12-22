# BGX 比赛（Tournament）设计

> 状态：2026-12-22 需求已由主人两轮问答确认，本文件是实现/验收的上位说明；跨 session 继续时先读它 + `docs/bgx-worklog.md` 末尾 + `docs/bgx-framework-plan.md` §1 B40。
> 边界：比赛属于框架层（`apps/server/src/tournaments/`、`packages/protocol`、`packages/game-kit`、`apps/web`），**与任何游戏代码完全解耦**；只通过 `gameId` + 选项调用游戏注册表/对局服务。不修改 `bgx_seasons/**`。

## 1. 需求（用户 m00351 + 两轮问答）

- 「比赛」是活动：包含比赛信息、比赛类型、参赛玩家、对局记录和结果；同一活动可以包含不同游戏或同一游戏的不同模式。
- 比赛不特化任何游戏。
- 每场比赛有独立页面（`/t/:id`，API 为 `/api/tournaments/:id`）展示全部内容；阶段依次为 **报名 → 比赛 → 赛后**，切换由管理员手动完成；赛后为静态展示。
- 可个人赛或团队赛；报名时可选队伍或**接受调剂**（不选队伍，待管理员分配）。
- 比赛设置决定对局由系统自动建房还是选手手动建房：
  - 自动：每轮/每场双方确定后系统自动建好对局房间（waiting，双方已入座并准备）。
  - 手动：必须在比赛页点对应场次"去大厅创建"；大厅新增**默认不需要的「比赛代码」**输入，从比赛页跳转时自动带入；带代码创建的对局归入该比赛、绑定对应场次。
  - 自由模式：不排赛程，选手手动建局（带比赛代码），最终名次由管理员填写。
- 对局备注：创建对局时生成并显示；管理员可设比赛级预设备注（`matchNote`），也可在赛前改单场备注。
- 赛制可扩展：
  1. 个人淘汰赛（随机抽签、轮空、可选季军赛）。
  2. 个人瑞士轮（轮数默认 `ceil(log2 N)` 可配；同分未交手优先配对；名次按 胜场 → 小分(对手胜场和 Buchholz) → 直接交手）。
  3. 个人双败（标准胜者组/败者组；总决赛败者组冠军赢首场则加赛一场重置）。
  4. 两团队擂台赛（KOF：胜者留台，负者淘汰；一队无人可上即负）。
  5. 自由模式（个人/团队；不排赛程；管理员填最终名次，可备注）。
- 比赛场次若在赛程内（有赛程的场次）：固定 **1v1 / 2 座**；2v2 及更多人数组队只出现在自由模式手动建房。
- 组织者只设默认游戏+模式；手动建房时选手可在合法范围内自选游戏/模式（赛程场次仍须 2 人）。系统自动建房使用比赛/场次默认值。
- 权限：只有 BGX 账号 `id = ugtbkV8Ab3IS`（名称「鱿鱼」、ID「Want_You」，用户本人）可创建比赛、开始/结束比赛、编排/改判场次、填最终结果。**服务端校验，前端隐藏按钮不是权限。** 其他玩家只能查看、报名/退赛（报名阶段）、建房/对局。
- 自动结束/改判：玩家报名必须为注册账号；对局结束后自动判定该场胜者并推进赛程；管理员可在比赛页终止（废弃）对局、手动判胜/改判任意已结束场次，并自动回滚/重排其下游赛程。
- 平局、中止、房间被解散：该场停在**待判定**，等管理员手动定胜者。
- 比赛对局照常计入 Elo 与个人战绩（沿用对局结算）；组队局按现有规则不结算。
- 比赛对局**豁免**现有 24h 无活动死房清理和大厅闲置隐藏（直到比赛结束/管理员终止；赛后阶段可按普通房清理）。
- 管理员手动改判只改变比赛名次/推进，不重写已结束对局的 Elo 与历史战绩（对局历史以实际对局为准；比赛页另行标注"管理员改判"）。

## 2. 数据模型（`apps/server/src/db.ts` 追加）

- `tournaments`: `id, code(UNIQUE, 6 位大写), name, description, format, participant_type('solo'|'team'), stage('registration'|'running'|'finished'), auto_create(0|1), default_game_id, default_options(JSON), match_note, config(JSON), final_ranks(JSON), created_by, created_at, started_at, finished_at`。
- `tournament_teams`: `id, tournament_id, name, created_at`。
- `tournament_entries`: `id, tournament_id, user_id, team_id(NULL=接受调剂), created_at, UNIQUE(tournament_id,user_id)`。
- `tournament_fixtures`: `id, tournament_id, seq, round, stage('main'|'lower'|'grand_final'|'third'|'arena'), label, home_id, away_id, home_src, away_src, winner_id, auto_winner_id, override_winner_id, status('pending'|'ready'|'active'|'finished'|'awaiting'), match_id, game_id, options(JSON), note, created_at, updated_at`。
  - `home_src/away_src`: `W:<fixtureId>`（上轮胜者）或 `L:<fixtureId>`（上轮负者）；`home_id/away_id` 保存解析后的 entry id。
  - 轮空：一方为空且解析完成 → 另一方直接胜出（status finished）。
  - 改判：`override_winner_id` 优先于 `auto_winner_id`；`winner_id` 为当前生效值。
- `matches` 追加列：`tournament_id TEXT, tournament_fixture_id TEXT, note TEXT`。
- 迁移保持 `PRAGMA table_info` + `ALTER TABLE` 可重复执行；新表 `CREATE TABLE IF NOT EXISTS`。

## 3. 服务端结构与流程

- `apps/server/src/tournaments/formats.ts`：纯逻辑 + 断言（赛制元数据、初始 fixture 生成、瑞士轮配对、擂台下一场、名次计算）。
- `apps/server/src/tournaments/service.ts`：DB CRUD、权限、报名/队伍、开始/结束、fixture 解析/推进/回滚、对局挂钩、查看视图。
- `apps/server/src/tournaments/http.ts`：REST 路由，注册于 `apps/server/src/http.ts`。
- 对局挂钩：
  - `matches.ts` 导出的 `bus` 已广播 `update`（含终局 winner）。比赛服务订阅并幂等处理：对局 finished 且有胜者 → 场次生效胜者、推进；对局 finished 无胜者/中止 → 场次 `awaiting`（等待管理员判胜）。
  - `matches.bus` 事件在进程内同步；用"处理中"集合与幂等检查防重入。
  - 新 `matches.ts` 内部函数：`createScheduledMatch`（按指定两名玩家直接建房并准备）、`seatTournamentPlayer`、`forceAbortMatch`、`detachTournamentMatch`、`setFixtureLink`（比赛服务调用；均为框架内部 API）。
- 对局豁免：
  - `deleteStaleMatches` 跳过 `tournament_id` 指向未 finished 比赛的房（已 finished 比赛的房可正常清理）。
  - `listMatches` 对比赛房不应用闲置隐藏（比赛未结束前），并保留在公开大厅。
- 自动推进时机：
  - 开始比赛 → 生成赛程/fixture；自动模式对已就绪场次建房。
  - 每场对局结束/改判/手动判胜 → 重新解析下游场次并建房；瑞士轮全部完成后生成下一轮；双败决赛按需生成重置场；擂台赛生成下一场。
  - 结束比赛只切 stage=finished（静态展示），不再改动对局。
- 权限实现：`isTournamentAdmin(user) = user.id === 'ugtbkV8Ab3IS'`；注册账号校验 `user.username != null`（游客不可报名）。

## 4. REST API（前缀 `/api/tournaments`）

- 公开读取：
  - `GET /api/tournaments` → `{ tournaments: TournamentSummary[], isAdmin }`（所有 stage；含报名人数/队伍数/赛制/阶段/入口）。
  - `GET /api/tournaments/:id` → `TournamentView`（信息、队伍、报名、赛程、对局、名次、`isAdmin`、`isParticipant`、当前用户报名情况）。
  - 可选 `GET /api/tournaments/:id/fixtures` 等可并入 view，保持单次轮询。
- 管理员（403 `not_tournament_admin`）：
  - `POST /api/tournaments`（name/description/format/participantType/autoCreate/defaultGameId/defaultOptions/matchNote/config/teams）
  - `POST /api/tournaments/:id/teams`、`PATCH /api/tournaments/:id/teams/:teamId`、`DELETE .../teams/:teamId`
  - `POST /api/tournaments/:id/start`、`POST /api/tournaments/:id/finish`
  - `PATCH /api/tournaments/:id/entries/:entryId`（分配队伍）、`DELETE /api/tournaments/:id/entries/:entryId`
  - `PATCH /api/tournaments/:id/fixtures/:fixtureId`（gameId/options/note；赛前）
  - `POST /api/tournaments/:id/fixtures/:fixtureId/result`（手动判胜/改判，body `{ winnerEntryId, clear?: boolean }`）
  - `PUT /api/tournaments/:id/final-ranks`（自由模式最终名次 `{ranks:[{key,rank,note?}]}`）
- 玩家：
  - `POST /api/tournaments/:id/register`（body `{teamId?: string|null}`；需注册账号；报名阶段）
  - `DELETE /api/tournaments/:id/register`（或 entries/:entryId，退赛，报名阶段）
- 大厅建房扩展：
  - `POST /api/matches` 的 body 增加可选 `tournamentCode`、`tournamentFixtureId`。
  - 校验：代码存在、比赛 running、auto_create=0、创建者是参赛者/管理员；有 fixture 时须是该场两名选手之一且场次 ready/awaiting 且无活跃关联；赛程场次要求创建出的 options 为 2 人；自由模式不允许带 fixtureId。成功则对局 forced public、写入 `tournament_id/fixture_id/note`、场次绑定；fixture 创建对局时自动为另一名选手入座并准备。
  - 自动模式（auto_create=1）拒绝大厅带代码创建。
- 权限错误码：`not_tournament_admin`(403)、`account_required`(403)、`wrong_stage`(409)、`already_registered`(409)、`not_registered`(403)、`invalid_tournament_code`(404)、`fixture_taken`(409) 等。

## 5. 赛制细节

- **个人淘汰赛**：N→M=2^ceil(log2N)；首轮随机抽签并把 M-N 个轮空放到不同首轮对局；后续按 `W:` 来源链接；可选季军赛用两场半决赛 `L:` 来源；决赛胜者冠军。名次：冠军/亚军、季军赛胜者/负者或半决赛负者并列 3；其余按被淘汰轮次排名。
- **个人瑞士轮**：轮数默认 `ceil(log2 N)`（可配）；首轮随机配对，之后按胜场分组、同分优先未交手、避免重复交手（贪心+回溯，带兜底）；奇数人数最低分且未轮空者轮空（轮空记 1 胜）；全部轮次结束后按 胜场→Buchholz→直胜排序。后续轮次在前一轮全部结束后生成。
- **个人双败**：标准 WB/LB 结构（按 M 生成，轮空按 LB 来源处理）；LB 轮次 = 2k-2；GF 由 WB 冠军 vs LB 冠军；LB 冠军赢 GF 首场则加赛 GF2（重置），GF2 胜者冠军；2 人时 WB 胜者 vs 负者直接 GF（可重置）。
- **两团队擂台赛**：必须恰好 2 队，每队至少 1 名已分队选手；按报名/入队顺序排阵；首场两队第 1 人；胜者留台，负者淘汰，负方下一人上场；一方无可用选手则该队负。管理员改判会从该场删掉/重排后续场次。
- **自由模式**：不生成 fixture；选手手动建房（带比赛代码）；管理员填最终名次（个人按 entry，团队按 team）。
- **改判与回滚**：管理员改判/清除改判后，重置或删除依赖该场的下游场次（淘汰/双败清空并重算；瑞士删除后续轮次；擂台删除后续场次），未结束的相关对局中止并解绑，已结束对局仅解绑不删除历史与 Elo。然后重新解析/推进。

## 6. 前端

- 路由：`/tournaments`（列表 + 管理员创建表单）、`/t/:id`（详情）。
- 列表：比赛卡片（名称、赛制、阶段、报名/队伍数、默认游戏）；管理员可创建（名称、描述、赛制、个人/团队、自动/手动、默认游戏+选项、预设备注、瑞士轮数、季军赛、队伍名单）；非管理员不显示创建。
- 详情：
  - 头部：名称、代码、赛制/阶段标签、自动/手动、默认游戏、预设备注、描述；管理员：开始比赛/结束比赛。
  - 阶段一：报名/退赛/选队伍或接受调剂；队伍列表（管理员可增删/分配）；参赛者列表。
  - 阶段二：赛程卡片（轮次/场次、双方、游戏/模式、备注、状态、结果、对局链接）；管理员可改判/恢复、编辑赛前游戏/选项/备注；自动模式显示"系统自动建房"，手动模式每场有"去大厅创建对局"（带代码+fixtureId 跳转 `/`）；自由模式有"创建对局"与全部比赛对局列表、最终名次编辑。
  - 阶段三：静态结果/名次；不再显示编辑。
  - 未登录/游客显示提示；使用现有 `AuthDialog` 登录/注册。
- 大厅 `Preview.tsx` / `useLobby.ts`：新增「比赛代码（选填）」输入；读取 URL query `tournament` / `fixture`，自动带入并锁定/提示；创建成功后 `api.createMatch` 带 `tournamentCode`/`tournamentFixtureId`。`/` 与 `/preview` 导航/页脚加「比赛」入口。
- 对局页：`MatchView`/`MatchSummary` 增加比赛信息（名称/代码/场次/备注），等待与对局页显示备注、比赛链接。
- 样式：`apps/web/src/styles/tournaments.css`，与现有主题变量一致；`main.tsx` 引入。

## 7. 验收

- 服务端单测覆盖：权限、报名/调剂、各赛制生成与推进、自动建房、手动绑定、改判回滚、对局豁免清理/大厅隐藏、自由模式名次。
- `pnpm --filter @bgx/game-kit build && pnpm --filter @bgx/seasons build && pnpm --filter @bgx/server test` 必过；前端改动加 web build + smoke；线上部署后 Playwright 走通：管理员创建比赛 → 玩家报名 → 开始 → 建房/对局 → 结果/名次，且普通玩家无管理入口、服务端拒绝越权。
- 更新 `docs/bgx-worklog.md`（每步追加）、`docs/bgx-framework-plan.md` §1 B40、`docs/architecture/FILE-MAP.md`、`TO_GPT.md`、`docs/bgx-tournaments.md`。

## 8. 扩展点与遗留

- 新赛制：在 `formats.ts` 注册元数据 + 生成/推进函数即可，其余（表、API、页面）通用。
- 未来可加：报名审核/人数上限、队伍容量、擂台出场顺序调整、比赛聊天/通知、跨游戏多阶段赛、种子排位、积分赛。
