import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { GameMeta, GameOptionValues, MatchSummary } from '@bgx/protocol';
import { api, errorMessage } from '../../lib/api';
import { useMe } from '../../hooks/useMe';
import { useToast } from '../../hooks/useToast';
import { getGameUi, listGameUis } from '../../games';
import { defaultOptionValues } from '../../components/GameOptions';

const POLL_MS = 3000;

/**
 * 大厅的全部状态与动作，与具体布局无关。
 * 这样同一个大厅可以换皮（src/pages/Lobby.tsx 的旧版与 src/pages/Preview.tsx 的新版共用同一份逻辑）。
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

  async function create(visibility: 'public' | 'private') {
    if (creating) return;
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

  /** 房间里的人在自己已经入座、还没开局时退出（反馈 #44）。 */
  async function leave(match: MatchSummary) {
    setBusyId(match.id);
    try {
      const result = await api.leaveMatch(match.id);
      await refresh();
      show(result.dissolved ? '房间已解散' : '已退出房间', 'success');
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  const sorted = [...matches].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'waiting' ? -1 : 1;
    return b.createdAt - a.createdAt;
  });

  const selectedUi = getGameUi(selectedGame) ?? gameUis[0] ?? null;
  const liveGame = games.find((g) => g.id === selectedGame) ?? null;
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
    leave,
    busyId,
    selectedUi,
    liveGame,
    pickerGames,
    toast,
    show,
  };
}

export type LobbyState = ReturnType<typeof useLobby>;
