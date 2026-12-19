import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { isSoloGame } from '@bgx/protocol';
import type { EloLeaderboard, GameMeta, GameOptionValues, MatchSummary } from '@bgx/protocol';
import { api, errorMessage } from '../../lib/api';
import { useMe } from '../../hooks/useMe';
import { useToast } from '../../hooks/useToast';
import { getGameUi, listGameUis } from '../../games';
import { defaultOptionValues } from '../../components/GameOptions';

const POLL_MS = 3000;
const LEADERBOARD_POLL_MS = 30000;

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
  const [leaderboards, setLeaderboards] = useState<EloLeaderboard[]>([]);
  const [mine, setMine] = useState<MatchSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [pollError, setPollError] = useState('');
  const [creating, setCreating] = useState<'public' | 'private' | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);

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
    setCreateOptions(defaultOptionValues(getGameUi(selectedGame)?.meta.options ?? []));
  }, [selectedGame]);

  const refreshLeaderboards = useCallback(async () => {
    try {
      const res = await api.leaderboards();
      setLeaderboards(res.boards);
    } catch {
      // 榜单不是开桌的必要数据；旧服务端或临时失败时保留上一次结果。
    }
  }, []);

  useEffect(() => {
    api
      .games()
      .then((res) => setGames(res.games))
      .catch(() => setGames([]));
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, POLL_MS);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  useEffect(() => {
    void refreshLeaderboards();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshLeaderboards();
    }, LEADERBOARD_POLL_MS);
    const onFocus = () => void refreshLeaderboards();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshLeaderboards]);

  // 登录/改名后 me 会换人，立刻再拉一次，免得「你的对局」等下一轮轮询才更新。
  useEffect(() => {
    if (me) void refresh();
  }, [me, refresh]);

  async function create(visibility: 'public' | 'private') {
    if (creating) return;
    // 单人游戏也可以公开围观；公开/私密完全由玩家选择。
    setCreating(visibility);
    try {
      const defs = getGameUi(selectedGame)?.meta.options ?? [];
      const options = Object.fromEntries(
        defs.map((def) => [def.id, createOptions[def.id] ?? def.default]),
      );
      const res = await api.createMatch(selectedGame, visibility, options);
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

  const selectedUi = getGameUi(selectedGame) ?? gameUis[0] ?? null;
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
    leaderboards,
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
