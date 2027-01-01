import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { isSoloGame } from '@bgx/protocol';
import type { GameMeta, GameOptionValues, MatchSummary } from '@bgx/protocol';
import { api, errorMessage } from '../../lib/api';
import { useMe } from '../../hooks/useMe';
import { useToast } from '../../hooks/useToast';
import { getGameUiMeta, listGameUis } from '../../games';
import { defaultOptionValues } from '../../components/GameOptions';
import { connectSocket } from '../../lib/socket';
import type { Socket } from 'socket.io-client';

/** 未连上推送时的轮询间隔；访客一直走这条。 */
const POLL_MS = 3000;
/** 推送在线时的兜底轮询：只补漏掉的事件（如网络瞬断），不再每 3 秒拉一次。 */
const LIVE_POLL_MS = 30000;

/**
 * 大厅的全部状态与动作，与具体布局无关。
 * 大厅页面（src/pages/Preview.tsx）只负责展示，这里集中数据与动作。
 */
export function useLobby() {
  const navigate = useNavigate();
  const { me } = useMe();
  const { toast, show } = useToast();

  const gameUis = listGameUis();
  const [games, setGames] = useState<GameMeta[]>([]);
  const [selectedGame, setSelectedGame] = useState(gameUis[0]?.meta.id ?? '');
  const [createOptions, setCreateOptions] = useState<GameOptionValues>(() =>
    defaultOptionValues(gameUis[0]?.meta.options ?? []),
  );
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [mine, setMine] = useState<MatchSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [pollError, setPollError] = useState('');
  const [creating, setCreating] = useState<'public' | 'private' | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [searchParams] = useSearchParams();
  const [tournamentCode, setTournamentCode] = useState(searchParams.get('tournamentCode') ?? '');
  const [tournamentFixtureId] = useState(searchParams.get('fixtureId') ?? '');

  const refresh = useCallback(async () => {
    try {
      const res = await api.matches();
      setMatches(res.matches);
      // 旧缓存/旧服务端可能没有 mine 字段，防御性兜底，避免大厅整块崩掉。
      setMine(res.mine ?? []);
      setPollError('');
    } catch (err) {
      setPollError(errorMessage(err));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    setCreateOptions(defaultOptionValues(getGameUiMeta(selectedGame)?.meta.options ?? []));
  }, [selectedGame]);


  useEffect(() => {
    api
      .games()
      .then((res) => setGames(res.games))
      .catch(() => setGames([]));
  }, []);

  const meId = me?.id ?? null;
  useEffect(() => {
    void refresh();
    let pollMs = POLL_MS;
    const tick = () => {
      if (!document.hidden) void refresh();
    };
    let timer = window.setInterval(tick, pollMs);
    const startPolling = (nextMs: number) => {
      if (nextMs === pollMs) return;
      pollMs = nextMs;
      window.clearInterval(timer);
      timer = window.setInterval(tick, pollMs);
    };
    const refreshIfVisible = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);

    // 登录用户额外接一路 socket：服务端只发「列表有变化」的轻信号，这里再拉一次 HTTP。
    // 未登录访客保持纯轮询，不碰 socket 鉴权（MatchPage 的会话恢复逻辑按原样保留）。
    let socket: Socket | null = null;
    let refreshTimer: number | null = null;
    const onLobby = () => {
      if (document.hidden || refreshTimer !== null) return;
      // 一 burst 事件合并成一次拉取（建房/入座/开局往往连续触发多条）。
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void refresh();
      }, 250);
    };
    if (meId) {
      socket = connectSocket();
      const onConnect = () => {
        startPolling(LIVE_POLL_MS);
        socket!.emit('lobby:subscribe');
      };
      const onDisconnect = () => startPolling(POLL_MS);
      const onConnectError = (err: Error) => {
        startPolling(POLL_MS);
        // 会话失效时不要让 socket.io 无限重连；退回轮询即可。
        if (err.message === 'unauthorized') socket?.disconnect();
      };
      socket.on('connect', onConnect);
      socket.on('disconnect', onDisconnect);
      socket.on('connect_error', onConnectError);
      socket.on('lobby', onLobby);
      // B51：对手走完一步、行动权转到我时立刻刷新「你的对局」，让「轮到你」不用等轮询。
      socket.on('turn', onLobby);
      socket.connect();
    }

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      if (socket) {
        socket.removeAllListeners();
        socket.disconnect();
      }
    };
  }, [refresh, meId]);


  // 登录/改名后 me 会换人，立刻再拉一次，免得「你的对局」等下一轮轮询才更新。
  useEffect(() => {
    if (me) void refresh();
  }, [me, refresh]);

  async function create(visibility: 'public' | 'private') {
    if (creating) return;
    // 单人游戏也可以公开围观；公开/私密完全由玩家选择。
    setCreating(visibility);
    try {
      const defs = getGameUiMeta(selectedGame)?.meta.options ?? [];
      const options = Object.fromEntries(
        defs.map((def) => [def.id, createOptions[def.id] ?? def.default]),
      );
      const res = await api.createMatch(selectedGame, visibility, options, {
        code: tournamentCode.trim() || undefined,
        fixtureId: tournamentFixtureId || undefined,
      });
      navigate(`/m/${res.match.id}`);
    } catch (err) {
      show(errorMessage(err), 'error');
      setCreating(null);
    }
  }

  async function joinByCode(e: FormEvent) {
    e.preventDefault();
    const id = code.trim();
    if (!id || joining) return;
    setJoining(true);
    try {
      await api.joinMatch(id);
      navigate(`/m/${id}`);
    } catch (err) {
      show(errorMessage(err), 'error');
      setJoining(false);
    }
  }

  async function enter(match: MatchSummary) {
    if (!me) return;
    const joined = match.players.some((p) => p.userId === me.id);
    const full = match.playerCount >= match.maxPlayers;
    if (joined || match.status !== 'waiting' || full) {
      navigate(`/m/${match.id}`);
      return;
    }
    setBusyId(match.id);
    try {
      await api.joinMatch(match.id);
      navigate(`/m/${match.id}`);
    } catch (err) {
      show(errorMessage(err), 'error');
      setBusyId(null);
    }
  }

  const sorted = [...matches].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'waiting' ? -1 : 1;
    return b.createdAt - a.createdAt;
  });

  const selectedUi = getGameUiMeta(selectedGame) ?? gameUis[0] ?? null;
  const liveGame = games.find((g) => g.id === selectedGame) ?? null;
  const selectedSolo = selectedUi ? isSoloGame(selectedUi.meta) : false;
  const pickerGames = gameUis.map((ui) => {
    const live = games.find((g) => g.id === ui.meta.id);
    return {
      id: ui.meta.id,
      name: live?.name ?? ui.meta.title,
      tagline: live?.tagline ?? ui.meta.tagline,
      icon: ui.meta.icon,
    };
  });

  return {
    me,
    gameUis,
    games,
    sorted,
    mine,
    loaded,
    pollError,
    refresh,
    selectedGame,
    setSelectedGame,
    createOptions,
    setCreateOptions,
    creating,
    create,
    code,
    setCode,
    joinByCode,
    tournamentCode,
    setTournamentCode,
    tournamentFixtureId,
    joining,
    enter,
    busyId,
    selectedUi,
    liveGame,
    selectedSolo,
    pickerGames,
    toast,
    show,
  };
}

export type LobbyState = ReturnType<typeof useLobby>;
