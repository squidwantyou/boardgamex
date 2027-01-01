import { z } from 'zod';
import type { ViewPatchOp } from './view-patch.js';

export * from './view-patch.js';

/* ------------------------------------------------------------------ */
/* 核心协议：这里只放与具体游戏无关的传输/对局结构                        */
/* 具体游戏（视图、动作、校验）放在 ./games/<id>.ts，由游戏模块自带       */
/* ------------------------------------------------------------------ */

/** 游戏 id 是开放字符串；框架不维护白名单，注册表负责发现。 */
export type GameId = string;

export interface GameMeta {
  id: GameId;
  name: string;
  tagline: string;
  minPlayers: number;
  maxPlayers: number;
  /**
   * 大厅展示顺序：数字小的排前面，缺省 100；同序再按 id 字母序。
   * 由游戏自己的目录元信息声明，框架只负责排序——加新游戏不用改框架代码。
   */
  order?: number;
  /**
   * 组队人数声明，例如 `[2, 2]` 表示 4 人分成两队、每队 2 人。
   *
   * 只有声明了该字段的游戏才允许房主在等待页分队；框架只负责校验、保存、
   * 下发队伍，以及在 `setup(..., ctx.teams)` 里把分队结果交给引擎。
   * 队伍对规则意味着什么（队友是否共享视野、胜负怎么算）由游戏自己决定。
   */
  teamSizes?: number[];
}

/**
 * 一局的分队结果。队伍下标与 `GameMeta.teamSizes` 一一对应。
 *
 * 框架不知道“队伍”在游戏规则里的含义：它只保证等待页分好的队会原样
 * 出现在 `MatchView.teams` 与引擎 `setup()` 的 `ctx.teams` 里。
 */
export interface TeamInfo {
  /** 队伍下标，从 0 开始 */
  id: number;
  /** 展示名；缺省为「队伍 N」 */
  name: string;
  /** 该队占用的座位号，按升序 */
  seats: number[];
}

/**
 * 一局结束后的 Elo 变化。
 *
 * 组队局不结算 Elo（队伍名次不等于个人名次），此时整局没有变化记录。
 */
export interface RatingChangeView {
  userId: string;
  seat: number;
  before: number;
  after: number;
  delta: number;
}

/**
 * 单人游戏：一个房间只有房主一个座位。
 *
 * 以人数元信息为唯一事实来源，避免游戏作者还要额外声明一次 solo。
 */
export function isSoloGame(meta: Pick<GameMeta, 'minPlayers' | 'maxPlayers'>): boolean {
  return meta.minPlayers === 1 && meta.maxPlayers === 1;
}

/** 一个“开局选项”的候选值。 */
export interface GameOptionChoice {
  value: string;
  label: string;
  description?: string;
  /** 该候选值暂时不可选；用于尚未完成规则实现的实验选项。 */
  disabled?: boolean;
}

/**
 * 游戏开局选项定义。
 *
 * 第一版只有 N 选一（下拉框）；以后要加开关/数字，可以在这里扩展 type。
 * 框架只负责展示、校验、保存和下发，不解释某个选项对规则意味着什么。
 */
export interface GameOptionDefinition {
  id: string;
  label: string;
  description?: string;
  /** select = N 选一；multi = N 选多（checkbox）。缺省按 select 处理。 */
  type?: 'select' | 'multi';
  choices: GameOptionChoice[];
  /** 默认值必须是 choices 里的 value；multi 时是 value 数组 */
  default: string | string[];
}

/** 一局当前选中的选项值：optionId -> choice.value（multi 时为数组） */
export type GameOptionValue = string | string[];
export type GameOptionValues = Record<string, GameOptionValue>;

/** 大厅展示用的目录信息；游戏协议模块导出这个对象。 */
export interface GameCatalog extends GameMeta {
  description: string;
  rules: string[];
  /** 开局选项；没有选项的游戏给空数组。 */
  options: GameOptionDefinition[];
}

/* ------------------------------------------------------------------ */
/* 对局视图（前端只读；服务端按玩家裁剪后下发）                          */
/* ------------------------------------------------------------------ */

export type MatchStatus = 'waiting' | 'active' | 'finished';
export type Visibility = 'public' | 'private';

export interface PlayerInfo {
  seat: number;
  userId: string;
  name: string;
  isYou: boolean;
  /** 服务端 AI 座位（没有真实账号，不能聊天/入座） */
  bot?: boolean;
  /** 所属队伍下标；未分队/不支持组队时为 null（AI 座位不分队） */
  team: number | null;
  /** 这个玩家在当前游戏的 Elo（等待页/对局中实时显示）；AI 与未结算账号也显示 1500 */
  rating: number;
  /** 本局结算后这个玩家的 Elo 变化；未结束/组队局（不结算）/AI 为 null */
  ratingDelta: number | null;
  /**
   * 玩家在房间里点了「暂离」（反馈 #87）：他人可见，任意一次操作/聊天自动解除。
   * 省略等于在线；AI 与旁观者不会带这个字段。
   */
  away?: boolean;
  /**
   * 等待页点了「准备」（反馈 #135）：所有非房主玩家都准备好后房主才能开始。
   * 省略表示未准备；开局后不再有意义。
   */
  ready?: boolean;
  /**
   * 这个玩家当前有没有连接连在本房间（B50）：false 表示没在房间页（离开页面/断线）。
   * AI 座位不带；仅用于界面提示，不参与任何规则或权限判断。
   */
  online?: boolean;
}

/**
 * 框架注入的随机源。
 *
 * 对局创建时会生成随机种子并持久化；引擎在 setup() 里用同一个种子得到
 * 可复现的随机序列（洗牌、发牌、随机先手等）。种子不会下发给客户端。
 */
export interface RandomSource {
  /** [0, 1) 的浮点数 */
  next(): number;
  /** [0, maxExclusive) 的整数 */
  int(maxExclusive: number): number;
  pick<T>(items: readonly T[]): T;
  /** 返回新数组，不修改入参 */
  shuffle<T>(items: readonly T[]): T[];
}

/** 游戏视图由各游戏自行定义；框架只透传，不在核心层解释。 */
export type GameView = unknown;

export interface MatchView<V = GameView> {
  matchId: string;
  gameId: GameId;
  gameName: string;
  status: MatchStatus;
  visibility: Visibility;
  seq: number;
  version: number;
  players: PlayerInfo[];
  hostId: string;
  minPlayers: number;
  maxPlayers: number;
  /**
   * 房主为「本局」设定的人数（#134）：开局要求实际入座达到这个数；
   * 老房间/未设置时等于 minPlayers。
   */
  expectedPlayers: number;
  /** 单人游戏：创建时默认只有房主一个座位（房间仍可公开/私密、可旁观） */
  solo: boolean;
  /** 组队玩法每队人数；个人赛为 null */
  teamSizes: number[] | null;
  /** 本局选中的开局选项值 */
  options: GameOptionValues;
  /**
   * 本局分队结果；未分队或游戏不支持组队时为 null。
   * 引擎在 `setup(..., ctx.teams)` 里拿到同一份数据。
   */
  teams: TeamInfo[] | null;
  /**
   * 本局结束后的 Elo 变化（含每人的 before/after/delta）。
   * 供所有游戏的 UI 直接读取；未结束、中止、单人/人机局、组队局为 null。
   */
  ratingChanges: RatingChangeView[] | null;
  you: { userId: string; seat: number | null; spectator: boolean; team: number | null };
  /** 当前该谁行动（seat 下标）；无先后手/等待中为 null */
  currentSeat: number | null;
  winner: number | null;
  /** 房主中止；与平局区分 */
  aborted: boolean;
  /** 当前查看者现在是否可以认输 */
  canResign: boolean;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  /** 比赛对局信息；普通对局为 null */
  tournament?: MatchTournamentInfo | null;
  /** 创建对局时带上的备注（比赛预设/创建人填写）；无则空串 */
  note?: string;
  /** waiting 阶段不创建引擎状态，因此为 null */
  game: V | null;
}

export interface MatchSummary {
  id: string;
  gameId: GameId;
  gameName: string;
  status: MatchStatus;
  visibility: Visibility;
  hostId: string;
  hostName: string;
  playerCount: number;
  minPlayers: number;
  maxPlayers: number;
  /** 房主设定的本局人数；老房间回落为 minPlayers */
  expectedPlayers: number;
  solo: boolean;
  /** 组队玩法每队人数；个人赛为 null */
  teamSizes: number[] | null;
  /** 分队结果；未分队/不支持组队为 null */
  teams: TeamInfo[] | null;
  /**
   * 大厅房间行展示的「本局规则」摘要（反馈 #144）：只列与默认值不同的选项，
   * 按 meta.options 顺序、已去掉括号补充说明的短标签。默认规则为空数组。
   * 仅供公开房间列表；不在 meta.options 里的隐藏项（如 customDeck）不会出现。
   */
  optionSummary: string[];
  players: { seat: number; userId: string; name: string; bot?: boolean }[];
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  /** 比赛对局信息；普通对局为 null */
  tournament?: MatchTournamentInfo | null;
  /** 创建对局时带上的备注；无则空串 */
  note?: string;
  /**
   * 仅 `GET /api/matches` 的 `mine`（我坐着的等待/进行中房间）会带：
   * 进行中且现在轮到「我」行动时为 true（B51）。公开房间列表、等待房不带。
   */
  yourTurn?: boolean;
}

export interface ReplayRound {
  round: number;
  year: number;
  month: number;
  step: number;
}

/** Only available after completion; view is already trimmed to the chosen seat. */
export interface MatchReplay<V = GameView> {
  view: MatchView<V> & { game: V };
  step: number;
  totalSteps: number;
  rounds: ReplayRound[];
  currentRound: number | null;
}

export interface ChatMessage {
  id: number;
  matchId: string;
  userId: string;
  name: string;
  body: string;
  createdAt: number;
}

/**
 * 好友邀请（B45）：房主或已入座的玩家把等待中的房间推给在线好友。
 * 只推一次、不落库；对方打开链接后仍需自己点「加入」。
 */
export interface MatchInvite {
  matchId: string;
  gameName: string;
  fromId: string;
  fromName: string;
  /** 发出邀请的毫秒时间戳 */
  createdAt: number;
}

/**
 * 好友动态通知（B46）：申请、通过、拒绝、解除各推一次实时提醒，不落库、不排队。
 * `from*` 指触发这条通知的玩家；对方不在线就收不到，下次打开好友页即是最新状态。
 */
export interface FriendNotice {
  kind: 'request' | 'accepted' | 'declined' | 'removed';
  fromId: string;
  fromName: string;
  createdAt: number;
}

/**
 * 「轮到你」提醒（B51）：对局里行动权转到某位真人玩家时，点对点推给该玩家。
 * 不落库、不排队；对方不在线就收不到（大厅/对局页有各自的当前状态兜底）。
 */
export interface TurnNotice {
  matchId: string;
  gameId: string;
  gameName: string;
  /** 轮到行动的座位下标（0 起） */
  seat: number;
  /** 发出提醒的毫秒时间戳 */
  createdAt: number;
}

export interface PublicUser {
  id: string;
  name: string;
  /** 已注册账号的用户名；游客为 null */
  username: string | null;
  /** 自我介绍（≤100 字，纯文本）；未填写为 null */
  bio: string | null;
}

export interface MeResponse {
  user: PublicUser;
}

/* ------------------------------------------------------------------ */
/* 玩家主页                                                             */
/* ------------------------------------------------------------------ */

/** aborted = 中止对局 / 解散房间等非正常结束，不计入胜负平。 */
export type ProfileResult = 'win' | 'loss' | 'draw' | 'solo' | 'playing' | 'waiting' | 'aborted';

export interface ProfileMatch {
  matchId: string;
  gameId: GameId;
  gameName: string;
  status: MatchStatus;
  visibility: Visibility;
  /** 中止对局 / 解散房间等非正常结束；只有 finished 局可能为 true */
  aborted: boolean;
  /** 单人挑战；不参与胜负统计 */
  solo: boolean;
  /** 该玩家在这局里的座位 */
  mySeat: number;
  result: ProfileResult;
  winner: number | null;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  /** 已执行的动作数（含布阵/落子/开炮） */
  moveCount: number;
  /** 本局结束后的 Elo 变化；未结算/单人/中止/与 AI 对局为 null */
  ratingDelta: number | null;
  /** 本局结束后的 Elo；未结算为 null */
  ratingAfter: number | null;
  /** 本局结束前的 Elo；未结算为 null */
  ratingBefore: number | null;
  /** 是否可观看回放：只对「已完整结束且游戏支持回放」的对局为 true */
  replay: boolean;
  players: { seat: number; userId: string; name: string; bot?: boolean }[];
  opponentName: string | null;
}

/** 单个玩家在某个游戏里的 Elo 档案；未对局过的游戏没有记录（初始分见服务端）。 */
export interface GameRating {
  gameId: GameId;
  gameName: string;
  rating: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  updatedAt: number;
}

/** Elo 走势上的一个点：某局结算后的分数（不暴露对局 id，避免泄露私密房信息）。 */
export interface RatingHistoryPoint {
  /** 结算时间（毫秒时间戳） */
  at: number;
  /** 结算后的 Elo */
  rating: number;
  /** 本局变化量 */
  delta: number;
}

/** 玩家在某个游戏的近期 Elo 走势；points 按结算时间升序，服务端只保留最近 N 个点。 */
export interface GameRatingHistory {
  gameId: GameId;
  gameName: string;
  points: RatingHistoryPoint[];
}

/** 排行榜上的玩家条目：只有公开昵称与 Elo 汇总，不含账号或对局明细。 */
export interface EloLeaderboardEntry {
  userId: string;
  name: string;
  rating: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
}

/**
 * 单个游戏的 Elo 排行榜。
 * total 是参与统计的玩家数；entries 为按 rating/games 排序的前若干名。
 */
export interface EloLeaderboard {
  gameId: GameId;
  gameName: string;
  total: number;
  entries: EloLeaderboardEntry[];
}

export interface PlayerProfile {
  user: PublicUser & { createdAt: number };
  stats: {
    total: number;
    wins: number;
    losses: number;
    draws: number;
    /** 已完成的单人挑战数；不计入胜负平 */
    solo: number;
    /** 中止 / 解散等非正常结束的对局数；不计入胜负平 */
    aborted: number;
    /** 正在进行中的对局数 */
    active: number;
  };
  /** 每个玩过的游戏的 Elo；按最近结算时间倒序 */
  ratings: GameRating[];
  /** 每个游戏最近的 Elo 走势（按结算时间升序）；没有结算记录的玩家为空数组 */
  ratingHistory: GameRatingHistory[];
  /** 对局历史按最近对局倒序；接口默认分页返回最近 50 局（上限 200），总数见 stats.total */
  matches: ProfileMatch[];
  /** 当前登录者与被查看玩家的好友关系；未登录恒为 none */
  relation: FriendRelation;
  /** 此刻是否有任一 socket 连着；只有自己或好友可见，其他人恒为 false */
  online: boolean;
}

/* ------------------------------------------------------------------ */
/* 好友                                                                 */
/* ------------------------------------------------------------------ */

/** 当前登录者与目标玩家的关系。incoming = 对方申请了我，outgoing = 我已申请对方。 */
export type FriendRelation = 'self' | 'friends' | 'incoming' | 'outgoing' | 'none';

export interface FriendEntry {
  id: string;
  name: string;
  bio: string | null;
  /** 已注册账号；游客也能加好友，这里只用于展示 */
  registered: boolean;
  online: boolean;
  /** 成为好友的时间（毫秒时间戳） */
  since: number;
}

export interface FriendRequestEntry {
  id: string;
  name: string;
  createdAt: number;
}

/** `GET /api/friends`：好友 + 收到/发出的申请，只返回当前登录者自己的数据。 */
export interface FriendLists {
  friends: FriendEntry[];
  incoming: FriendRequestEntry[];
  outgoing: FriendRequestEntry[];
}

export interface GameEvent {
  type: string;
  /** info 为常规事件，major 为开局/结束等需要高亮或归档的事件 */
  level?: 'info' | 'major';
  [key: string]: unknown;
}

/* ------------------------------------------------------------------ */
/* 比赛（Tournament）：框架级活动，与具体游戏解耦                        */
/* ------------------------------------------------------------------ */

export type TournamentFormat =
  | 'single_elimination'
  | 'swiss'
  | 'double_elimination'
  | 'team_arena'
  | 'free';

export type TournamentStage = 'registration' | 'running' | 'finished';
export type TournamentParticipantType = 'solo' | 'team';

export interface TournamentConfig {
  /** 瑞士轮轮数；缺省 ceil(log2 参赛人数) */
  swissRounds?: number;
  /** 淘汰赛是否进行季军赛 */
  thirdPlace?: boolean;
}

export interface TournamentSummary {
  id: string;
  code: string;
  name: string;
  description: string;
  format: TournamentFormat;
  participantType: TournamentParticipantType;
  stage: TournamentStage;
  autoCreate: boolean;
  defaultGameId: GameId;
  defaultGameName: string;
  defaultOptions: GameOptionValues;
  matchNote: string;
  config: TournamentConfig;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  entryCount: number;
  teamCount: number;
}

export interface TournamentTeam {
  id: string;
  name: string;
  members: { userId: string; name: string }[];
}

export interface TournamentEntry {
  id: string;
  userId: string;
  name: string;
  teamId: string | null;
  /** 是否接受调剂（报名时未选队伍） */
  flexible: boolean;
  createdAt: number;
}

export type TournamentFixtureStatus =
  | 'pending'
  | 'ready'
  | 'active'
  | 'finished'
  | 'awaiting'
  | 'void';

export interface TournamentParticipantRef {
  key: string;
  name: string;
  /** 仅展示用：所属队伍名（个人赛为 null） */
  teamName: string | null;
}

export interface TournamentFixtureView {
  id: string;
  seq: number;
  round: number;
  stage: string;
  label: string;
  home: TournamentParticipantRef | null;
  away: TournamentParticipantRef | null;
  status: TournamentFixtureStatus;
  winnerKey: string | null;
  autoWinnerKey: string | null;
  overrideWinnerKey: string | null;
  matchId: string | null;
  gameId: GameId;
  gameName: string;
  options: GameOptionValues;
  note: string;
  /** 管理员可改赛前游戏/选项/备注 */
  canEditSettings: boolean;
  /** 手动建房：当前用户可以从比赛页创建/继续这场的对局 */
  canCreateMatch: boolean;
}

export interface TournamentFinalRank {
  key: string;
  name: string;
  rank: number;
  note: string;
}

export interface TournamentView extends TournamentSummary {
  isAdmin: boolean;
  isParticipant: boolean;
  myEntryId: string | null;
  myTeamId: string | null;
  teams: TournamentTeam[];
  entries: TournamentEntry[];
  fixtures: TournamentFixtureView[];
  matches: MatchSummary[];
  finalRanks: TournamentFinalRank[];
}

export interface TournamentListView {
  tournaments: TournamentSummary[];
  isAdmin: boolean;
}

/** 对局上挂的比赛信息（等待页/对局页/大厅展示）。 */
export interface MatchTournamentInfo {
  id: string;
  code: string;
  name: string;
  fixtureId: string | null;
  fixtureLabel: string | null;
  note: string;
}

/* ------------------------------------------------------------------ */
/* 动作与实时消息                                                       */
/* ------------------------------------------------------------------ */

/**
 * 动作在传输层是 unknown：具体形状由各游戏的 actionSchema 校验。
 * 框架（matches/realtime）不感知 move/place/fire 等具体动作。
 */
export type GameAction = unknown;

export const clientMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('join'), matchId: z.string().min(1).max(64) }),
  z.object({
    t: z.literal('action'),
    matchId: z.string().min(1).max(64),
    actionId: z.string().min(1).max(64),
    action: z.unknown(),
  }),
  z.object({
    t: z.literal('chat'),
    matchId: z.string().min(1).max(64),
    text: z.string().min(1).max(200),
  }),
  z.object({ t: z.literal('leave'), matchId: z.string().min(1).max(64) }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;

export type ServerMessage =
  | { t: 'snapshot'; view: MatchView }
  | { t: 'update'; view: MatchView; events: GameEvent[] }
  /**
   * 增量更新（B42）：客户端仅在本地 view 的 seq/version 等于 base* 时应用 ops；
   * 不一致时重新 join 要 snapshot。未声明能力的旧客户端只会收到完整 update。
   */
  | {
      t: 'patch';
      baseSeq: number;
      baseVersion: number;
      seq: number;
      version: number;
      ops: ViewPatchOp[];
      events: GameEvent[];
    }
  | { t: 'chat'; message: ChatMessage }
  | { t: 'invite'; invite: MatchInvite }
  | { t: 'friend'; notice: FriendNotice }
  | { t: 'turn'; notice: TurnNotice }
  | { t: 'rematch'; matchId: string }
  | { t: 'error'; code: string; message: string; actionId?: string };
