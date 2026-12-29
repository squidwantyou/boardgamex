import type {
  ChatMessage,
  GameMeta,
  GameOptionValues,
  MatchSummary,
  MatchView,
  MatchReplay,
  PlayerProfile,
  FriendLists,
  FriendRelation,
  EloLeaderboard,
  TournamentConfig,
  TournamentFinalRank,
  TournamentFormat,
  TournamentListView,
  TournamentParticipantType,
  TournamentSummary,
  TournamentView,
} from '@bgx/protocol';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

const API_ROOT = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/api`;

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(`${API_ROOT}${path}`, {
      credentials: 'same-origin',
      ...init,
      headers,
    });
  } catch {
    throw new ApiError('network_error', '网络连接失败，请稍后重试', 0);
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const body = data as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(
      body?.error?.code ?? 'http_error',
      body?.error?.message ?? `请求失败（HTTP ${res.status}）`,
      res.status,
    );
  }
  return data as T;
}

export const api = {
  me: () => request<{ user: Me }>('/me'),
  debugSession: () => request<{
    user: { id: string } | null;
    cookieCount: number;
    cookieFingerprints: string[];
    headerFingerprint: string;
  }>('/debug/session'),
  rename: (name: string) =>
    request<{ user: Me }>('/me/name', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  register: (username: string, password: string) =>
    request<{ user: Me }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  login: (username: string, password: string) =>
    request<{ user: Me }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<{ user: Me }>('/auth/logout', { method: 'POST' }),
  games: () => request<{ games: GameMeta[] }>('/games'),
  profile: (userId: string, page: { limit?: number; offset?: number } = {}) => {
    const params = new URLSearchParams();
    if (page.limit !== undefined) params.set('limit', String(page.limit));
    if (page.offset !== undefined) params.set('offset', String(page.offset));
    const query = params.toString();
    return request<PlayerProfile>(
      `/users/${encodeURIComponent(userId)}${query ? `?${query}` : ''}`,
    );
  },
  leaderboards: (limit?: number) =>
    request<{ boards: EloLeaderboard[] }>(
      `/leaderboards${limit === undefined ? '' : `?limit=${encodeURIComponent(String(limit))}`}`,
    ),
  friends: () => request<FriendLists>('/friends'),
  requestFriend: (userId: string) =>
    request<{ relation: FriendRelation }>('/friends/request', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  acceptFriend: (userId: string) =>
    request<{ relation: FriendRelation }>('/friends/accept', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  declineFriend: (userId: string) =>
    request<{ ok: true }>('/friends/decline', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  removeFriend: (userId: string) =>
    request<{ ok: true }>(`/friends/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
  inviteToMatch: (matchId: string, userId: string) =>
    request<{ ok: true }>(`/matches/${encodeURIComponent(matchId)}/invite`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  matches: () => request<{ matches: MatchSummary[]; mine: MatchSummary[] }>('/matches'),
  match: (id: string) => request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}`),
  replay: <V,>(id: string, step: number, seat: number) =>
    request<MatchReplay<V>>(`/matches/${encodeURIComponent(id)}/replay?step=${step}&seat=${seat}`),
  createMatch: (
    gameId: string,
    visibility: 'public' | 'private',
    options: GameOptionValues = {},
    tournament?: { code?: string; fixtureId?: string },
  ) =>
    request<{ match: MatchSummary }>('/matches', {
      method: 'POST',
      body: JSON.stringify({
        gameId,
        visibility,
        options,
        tournamentCode: tournament?.code || undefined,
        tournamentFixtureId: tournament?.fixtureId || undefined,
      }),
    }),
  updateOptions: (id: string, options: GameOptionValues) =>
    request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}/options`, {
      method: 'PATCH',
      body: JSON.stringify({ options }),
    }),
  setExpectedPlayers: (id: string, count: number) =>
    request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}/expected`, {
      method: 'POST',
      body: JSON.stringify({ count }),
    }),
  /** 房间内「暂离」（反馈 #87）：他人可见，任意操作/聊天后服务端自动清除。 */
  setAway: (id: string, away: boolean) =>
    request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}/away`, {
      method: 'POST',
      body: JSON.stringify({ away }),
    }),
  /** 等待页「准备」（反馈 #135）：房主开局前，其他玩家都需要点准备。 */
  setReady: (id: string, ready: boolean) =>
    request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}/ready`, {
      method: 'POST',
      body: JSON.stringify({ ready }),
    }),
  /** 房主在等待页移出某位玩家（反馈 #135）；被移出者不能再入座这个房间。 */
  kickPlayer: (id: string, userId: string) =>
    request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}/kick`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  setBio: (bio: string | null) =>
    request<{ user: Me }>('/me/bio', {
      method: 'POST',
      body: JSON.stringify({ bio }),
    }),
  reorderSeats: (id: string, order: string[]) =>
    request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}/seats`, {
      method: 'PUT',
      body: JSON.stringify({ order }),
    }),
  setTeams: (
    id: string,
    teams: Array<{ name?: string; seats: number[] }> | null,
  ) =>
    request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}/teams`, {
      method: 'PUT',
      body: JSON.stringify({ teams }),
    }),
  joinMatch: (id: string) =>
    request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}/join`, { method: 'POST' }),
  leaveMatch: (id: string) =>
    request<{ ok: boolean; dissolved: boolean }>(`/matches/${encodeURIComponent(id)}/leave`, {
      method: 'POST',
    }),
  startMatch: (id: string) =>
    request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}/start`, { method: 'POST' }),
  abortMatch: (id: string) =>
    request<{ match: MatchSummary }>(`/matches/${encodeURIComponent(id)}/abort`, { method: 'POST' }),
  rematch: (id: string) =>
    request<{ matchId: string }>(`/matches/${encodeURIComponent(id)}/rematch`, { method: 'POST' }),
  chat: (id: string) =>
    request<{ messages: ChatMessage[] }>(`/matches/${encodeURIComponent(id)}/chat`),
  feedback: (payload: {
    gameId?: string;
    category: string;
    message: string;
    contact?: string;
    matchId?: string;
  }) =>
    request<{ ok: boolean; id: number }>('/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  feedbackCount: (gameId?: string) =>
    request<{ count: number }>(
      `/feedback/count${gameId ? `?gameId=${encodeURIComponent(gameId)}` : ''}`,
    ),
  tournaments: () => request<TournamentListView>('/tournaments'),
  tournament: (id: string) => request<TournamentView>(`/tournaments/${encodeURIComponent(id)}`),
  createTournament: (payload: {
    name: string;
    description?: string;
    format: TournamentFormat;
    participantType?: TournamentParticipantType;
    autoCreate?: boolean;
    defaultGameId: string;
    defaultOptions?: GameOptionValues;
    matchNote?: string;
    config?: TournamentConfig;
    teams?: string[];
  }) =>
    request<{ tournament: TournamentSummary }>('/tournaments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTournament: (
    id: string,
    payload: {
      name?: string;
      description?: string;
      autoCreate?: boolean;
      defaultGameId?: string;
      defaultOptions?: GameOptionValues;
      matchNote?: string;
      config?: TournamentConfig;
    },
  ) =>
    request<{ tournament: TournamentSummary }>(`/tournaments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTournament: (id: string) =>
    request<{ ok: boolean }>(`/tournaments/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  startTournament: (id: string) =>
    request<{ tournament: TournamentView }>(`/tournaments/${encodeURIComponent(id)}/start`, {
      method: 'POST',
    }),
  finishTournament: (id: string) =>
    request<{ tournament: TournamentView }>(`/tournaments/${encodeURIComponent(id)}/finish`, {
      method: 'POST',
    }),
  addTournamentTeam: (id: string, name: string) =>
    request<{ tournament: TournamentView }>(`/tournaments/${encodeURIComponent(id)}/teams`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  renameTournamentTeam: (id: string, teamId: string, name: string) =>
    request<{ tournament: TournamentView }>(
      `/tournaments/${encodeURIComponent(id)}/teams/${encodeURIComponent(teamId)}`,
      { method: 'PATCH', body: JSON.stringify({ name }) },
    ),
  deleteTournamentTeam: (id: string, teamId: string) =>
    request<{ tournament: TournamentView }>(
      `/tournaments/${encodeURIComponent(id)}/teams/${encodeURIComponent(teamId)}`,
      { method: 'DELETE' },
    ),
  registerTournament: (id: string, teamId?: string | null) =>
    request<{ tournament: TournamentView }>(`/tournaments/${encodeURIComponent(id)}/register`, {
      method: 'POST',
      body: JSON.stringify({ teamId: teamId ?? null }),
    }),
  withdrawTournament: (id: string) =>
    request<{ tournament: TournamentView }>(`/tournaments/${encodeURIComponent(id)}/register`, {
      method: 'DELETE',
    }),
  assignTournamentEntry: (id: string, entryId: string, teamId: string | null) =>
    request<{ tournament: TournamentView }>(
      `/tournaments/${encodeURIComponent(id)}/entries/${encodeURIComponent(entryId)}`,
      { method: 'PATCH', body: JSON.stringify({ teamId }) },
    ),
  removeTournamentEntry: (id: string, entryId: string) =>
    request<{ tournament: TournamentView }>(
      `/tournaments/${encodeURIComponent(id)}/entries/${encodeURIComponent(entryId)}`,
      { method: 'DELETE' },
    ),
  updateTournamentFixture: (
    id: string,
    fixtureId: string,
    payload: { gameId?: string; options?: GameOptionValues; note?: string },
  ) =>
    request<{ tournament: TournamentView }>(
      `/tournaments/${encodeURIComponent(id)}/fixtures/${encodeURIComponent(fixtureId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),
  setTournamentFixtureResult: (id: string, fixtureId: string, winnerEntryId: string | null) =>
    request<{ tournament: TournamentView }>(
      `/tournaments/${encodeURIComponent(id)}/fixtures/${encodeURIComponent(fixtureId)}/result`,
      { method: 'POST', body: JSON.stringify({ winnerEntryId }) },
    ),
  abortTournamentFixture: (id: string, fixtureId: string) =>
    request<{ tournament: TournamentView }>(
      `/tournaments/${encodeURIComponent(id)}/fixtures/${encodeURIComponent(fixtureId)}/abort`,
      { method: 'POST' },
    ),
  setTournamentFinalRanks: (
    id: string,
    ranks: { key: string; rank: number; note?: string }[],
  ) =>
    request<{ tournament: TournamentView }>(`/tournaments/${encodeURIComponent(id)}/final-ranks`, {
      method: 'PUT',
      body: JSON.stringify({ ranks }),
    }),
};

export type Me = { id: string; name: string; username: string | null; bio: string | null };

let meCache: Me | null = null;
let mePromise: Promise<Me> | null = null;

export function cachedMe(): Me | null {
  return meCache;
}

export function setCachedMe(me: Me): void {
  meCache = me;
  mePromise = Promise.resolve(me);
}

export function loadMe(options: { refresh?: boolean } = {}): Promise<Me> {
  if (meCache && !options.refresh) return Promise.resolve(meCache);
  if (options.refresh) {
    meCache = null;
    mePromise = null;
  }
  if (!mePromise) {
    mePromise = api
      .me()
      .then((res) => {
        meCache = res.user;
        return res.user;
      })
      .catch((err: unknown) => {
        mePromise = null;
        throw err;
      });
  }
  return mePromise;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return '出了点问题，请稍后再试';
}

/** 兼容非安全上下文（http 局域网调试）的随机 id */
export function uid(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export type {
  TournamentConfig,
  TournamentFinalRank,
  TournamentFormat,
  TournamentListView,
  TournamentParticipantType,
  TournamentSummary,
  TournamentView,
  ChatMessage,
  FriendLists,
  FriendRelation,
  GameMeta,
  GameOptionValues,
  MatchSummary,
  MatchView,
  PlayerProfile,
};
