import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import type {
  ChatMessage,
  FriendEntry,
  GameEvent,
  GameOptionValues,
  MatchSummary,
  MatchView,
  ServerMessage,
} from '@bgx/protocol';
import { connectSocket } from '../lib/socket';
import { applyViewPatch } from '@bgx/protocol';
import { api, ApiError, cachedMe, errorMessage, loadMe, uid } from '../lib/api';
import { useMe } from '../hooks/useMe';
import { usePageMeta, DEFAULT_PAGE_DESCRIPTION } from '../hooks/usePageMeta';
import { useToast } from '../hooks/useToast';
import { getGameUi, getGameUiMeta, loadGameUi } from '../games';
import type { GameUiPlugin, StartedMatchView } from '../games/types';
import { assignTeamSeats } from '@bgx/game-kit/teams';
import { Chat } from '../components/Chat';
import { FeedbackDialog } from '../components/FeedbackDialog';
import '../styles/tournaments.css';
import { GameOptions } from '../components/GameOptions';
import { Toast } from '../components/Toast';
import { hueOf, timeAgo } from '../lib/format';

type ConnState = 'connecting' | 'online' | 'offline' | 'error';

export function MatchPage() {
  const { matchId = '' } = useParams();
  const navigate = useNavigate();
  const { me } = useMe();
  const { toast, show } = useToast();

  const [view, setView] = useState<MatchView | null>(null);
  const viewRef = useRef<MatchView | null>(null);
  const [summary, setSummary] = useState<MatchSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [events, setEvents] = useState<GameEvent[]>([]);
  const lastEventSeqRef = useRef(-1);
  /** 满屏对局里的聊天抽屉：局内聊天沿用框架的 Chat，只换一个宿主。 */
  const [chatMode, setChatMode] = useState<'closed' | 'half' | 'full'>('closed');
  const chatOpen = chatMode !== 'closed';
  const [chatPos, setChatPos] = useState<{ x: number; y: number } | null>(null);
  const chatDragRef = useRef<{ dx: number; dy: number } | null>(null);
  const chatDrawerRef = useRef<HTMLElement | null>(null);

  const onChatBarPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (chatMode !== 'half') return;
    if ((event.target as HTMLElement).closest('button')) return;
    const rect = chatDrawerRef.current?.getBoundingClientRect();
    if (!rect) return;
    chatDragRef.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onChatBarPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = chatDragRef.current;
    if (!drag) return;
    const width = 340;
    const height = 300;
    const x = Math.min(Math.max(8, event.clientX - drag.dx), window.innerWidth - width - 8);
    const y = Math.min(Math.max(8, event.clientY - drag.dy), window.innerHeight - height - 8);
    setChatPos({ x, y });
  };
  const onChatBarPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    chatDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };
  const [chatUnread, setChatUnread] = useState(0);
  const chatSeenRef = useRef(0);
  const [conn, setConn] = useState<ConnState>('connecting');
  const [connMessage, setConnMessage] = useState('');
  const [joinAttempt, setJoinAttempt] = useState(0);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState<
    | 'resign'
    | 'rematch'
    | 'join'
    | 'start'
    | 'abort'
    | 'leave'
    | 'seats'
    | 'teams'
    | 'ready'
    | 'kick'
    | null
  >(null);
  const [optionBusy, setOptionBusy] = useState(false);
  const [expectedBusy, setExpectedBusy] = useState(false);
  const [awayBusy, setAwayBusy] = useState(false);
  /** B50：连续离线超过 4 秒才提示，刷新/瞬断时不闪。 */
  const [offlineIds, setOfflineIds] = useState<string[]>([]);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  /** B45：等待页的好友邀请面板（在线且未入座的好友）。 */
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteFriends, setInviteFriends] = useState<FriendEntry[] | null>(null);
  const [inviteBusy, setInviteBusy] = useState<string | null>(null);
  /** 完整游戏插件；四季面板体积大，进入对局后按需加载。 */
  const [gameUi, setGameUi] = useState<GameUiPlugin | null>(null);
  const [gameUiFailed, setGameUiFailed] = useState(false);

  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    let alive = true;
    setNotFound(false);
    setSummary(null);
    const sessionReady = loadMe();
    sessionReady
      .then(() => api.match(matchId))
      .then((res) => {
        if (alive) setSummary(res.match);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 404) setNotFound(true);
        else show(errorMessage(err), 'error');
      });
    sessionReady
      .then(() => api.chat(matchId))
      .then((res) => {
        if (alive) setMessages(res.messages);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [matchId, show]);

  useEffect(() => {
    viewRef.current = null;
    setView(null);
    setMessages([]);
    setConn('connecting');
    setConnMessage('');

    const sessionReady = loadMe();
    let socket: Socket | null = null;
    const connectWhenReady = () => {
      if (!sessionReady || socket) return;
      socket = connectSocket();
      socketRef.current = socket;
      attachSocket(socket);
    };
    const attachSocket = (activeSocket: Socket) => {
      activeSocket.on('connect', () => {
        setConn('connecting');
        setConnMessage('正在进入房间…');
        activeSocket.emit('join', { t: 'join', matchId });
      });
      activeSocket.on('disconnect', () => {
        setConn('offline');
        setConnMessage(activeSocket.active ? '连接中断，正在恢复…' : '连接已关闭');
      });
      let recoveringSession = false;
      activeSocket.on('connect_error', (error) => {
        const unauthorized = error.message === 'unauthorized' || error.message === 'unauthorized_local_session_expired';
        void api.debugSession().then((info) => {
          console.warn('BGX session diagnostic', {
            socketError: error.message,
            httpUser: info.user?.id,
            cookieCount: info.cookieCount,
            cookieFingerprints: info.cookieFingerprints,
            headerFingerprint: info.headerFingerprint,
          });
          if (info.cookieCount > 1) {
            document.cookie = 'bgx_sid=; Path=/bgx; Max-Age=0';
            document.cookie = 'bgx_sid=; Path=/; Max-Age=0';
            void loadMe({ refresh: true }).then(() => activeSocket.connect());
          }
        }).catch(() => undefined);
        if (unauthorized && !recoveringSession) {
          recoveringSession = true;
          setConn('connecting');
          setConnMessage('正在恢复本地会话…');
          void loadMe({ refresh: true })
            .then(() => activeSocket.connect())
            .catch(() => {
              setConn('error');
              setConnMessage('本地会话恢复失败');
            });
          return;
        }
        setConn('error');
        setConnMessage(
          unauthorized
            ? '本地会话仍无效，请重新启动本地服务'
            : '无法连接本地服务',
        );
      });

      const pushEvents = (seq: number, incoming: GameEvent[], gameId: string) => {
        if (seq <= lastEventSeqRef.current) return;
        lastEventSeqRef.current = seq;
        setEvents((prev) => [...prev, ...incoming].slice(-40));
        const gameUi = getGameUi(gameId);
        for (const event of incoming) {
          const notice = gameUi?.eventMessage?.(event);
          if (notice) show(notice.text, notice.tone ?? 'info');
        }
      };

      activeSocket.on('snapshot', (msg: ServerMessage) => {
        if (msg.t === 'snapshot') {
          const expectedUserId = cachedMe()?.id;
          if (expectedUserId && msg.view.you.userId !== expectedUserId) {
            activeSocket.disconnect();
            setConn('connecting');
            setConnMessage('会话不一致，正在重新进入…');
            window.location.reload();
            return;
          }
          viewRef.current = msg.view;
          setView(msg.view);
          setEvents([]);
          lastEventSeqRef.current = msg.view.seq;
          setNotFound(false);
          setConn('online');
          setConnMessage('');
        }
      });

      activeSocket.on('update', (msg: ServerMessage) => {
        if (msg.t !== 'update') return;
        const prev = viewRef.current;
        if (prev && msg.view.seq < prev.seq) return;
        viewRef.current = msg.view;
        setView(msg.view);
        pushEvents(msg.view.seq, msg.events, msg.view.gameId);
      });

      activeSocket.on('patch', (msg: ServerMessage) => {
        if (msg.t !== 'patch') return;
        const prev = viewRef.current;
        if (!prev || prev.seq !== msg.baseSeq || prev.version !== msg.baseVersion) {
          // 本地视图不是服务端的基准（重连/丢帧竞态）：重新 join 换全量 snapshot。
          activeSocket.emit('join', { t: 'join', matchId });
          return;
        }
        let next: MatchView;
        try {
          next = applyViewPatch(prev, msg.ops);
        } catch {
          activeSocket.emit('join', { t: 'join', matchId });
          return;
        }
        viewRef.current = next;
        setView(next);
        pushEvents(msg.seq, msg.events, next.gameId);
      });

      activeSocket.on('chat', (msg: ServerMessage) => {
        if (msg.t !== 'chat') return;
        setMessages((prev) =>
          prev.some((m) => m.id === msg.message.id) ? prev : [...prev, msg.message],
        );
      });

      activeSocket.on('rematch', (msg: ServerMessage) => {
        if (msg.t !== 'rematch') return;
        show('新对局已开，正在进入…', 'success');
        navigate(`/m/${msg.matchId}`);
      });

      activeSocket.on('error', (msg: ServerMessage) => {
        if (msg.t !== 'error') return;
        if (msg.code === 'match_not_found') {
          setNotFound(true);
          activeSocket.disconnect();
          setConn('error');
          setConnMessage('房间不存在');
          return;
        }
        show(msg.message, 'error');
      });
      activeSocket.connect();
    };

    void sessionReady.then(connectWhenReady);

    return () => {
      socket?.emit('leave', { t: 'leave', matchId });
      socket?.disconnect();
      socketRef.current = null;
    };
  }, [matchId, navigate, show, joinAttempt]);

  const sendChat = useCallback(
    (text: string): boolean => {
      const socket = socketRef.current;
      if (!socket || conn !== 'online') return false;
      socket.emit('chat', { t: 'chat', matchId, text });
      return true;
    },
    [conn, matchId],
  );

  /** 框架只透传动作；形状与合法性由当前游戏插件/引擎负责。 */
  function sendGameAction(action: unknown) {
    const socket = socketRef.current;
    if (!socket || !view || conn !== 'online') return;
    socket.emit('action', {
      t: 'action',
      matchId,
      actionId: uid(),
      action,
    });
  }

  function resign() {
    const socket = socketRef.current;
    if (!socket || !view || view.you.seat === null || !view.canResign) return;
    if (!window.confirm('确定要认输吗？')) return;
    socket.emit('action', {
      t: 'action',
      matchId,
      actionId: uid(),
      action: { type: 'resign' },
    });
  }

  async function joinSeat() {
    if (busy) return;
    setBusy('join');
    try {
      await api.joinMatch(matchId);
      socketRef.current?.emit('join', { t: 'join', matchId });
      show('已加入对局', 'success');
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function startGame() {
    if (busy) return;
    setBusy('start');
    try {
      await api.startMatch(matchId);
      socketRef.current?.emit('join', { t: 'join', matchId });
      show('对局开始', 'success');
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function abortGame() {
    const asking = solo
      ? waiting
        ? '确定要取消这个单人房间吗？'
        : '确定要中止这局单人挑战吗？中止后不能继续。'
      : waiting
        ? '确定要解散这个房间吗？其他玩家会被请出，房间不会保留。'
        : '确定要中止这局吗？中止后不能继续。';
    if (busy || !window.confirm(asking)) return;
    setBusy('abort');
    try {
      await api.abortMatch(matchId);
      show(waiting ? '房间已解散' : '对局已中止', 'success');
      if (waiting) navigate('/');
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  /**
   * 离席（反馈 #44 续）：让出座位、留在房间变旁观，不弹确认。
   * 若是最后一人，房间会解散（服务端 dissolved=true），此时回大厅。
   */
  async function leaveSeat() {
    if (busy) return;
    setBusy('leave');
    try {
      const result = await api.leaveMatch(matchId);
      if (result.dissolved) {
        show('房间已解散', 'success');
        navigate('/');
        return;
      }
      show('已离席，现在旁观', 'success');
      socketRef.current?.emit('join', { t: 'join', matchId });
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function rematch() {
    if (busy) return;
    setBusy('rematch');
    try {
      const res = await api.rematch(matchId);
      // 页面组件不会因 /m/:id 变化而卸载；若不清掉 busy，新房等待页的
      // 「开始游戏」会被 startGame 的 busy 守卫吃掉，必须刷新才能开始。
      setBusy(null);
      navigate(`/m/${res.matchId}`);
    } catch (err) {
      show(errorMessage(err), 'error');
      setBusy(null);
    }
  }

  async function changeExpected(count: number) {
    if (expectedBusy || !view || view.hostId !== me?.id) return;
    if (count === expectedPlayers) return;
    setExpectedBusy(true);
    try {
      await api.setExpectedPlayers(matchId, count);
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setExpectedBusy(false);
    }
  }

  async function changeOptions(patch: GameOptionValues) {
    if (optionBusy || !view || view.hostId !== me?.id) return;
    setOptionBusy(true);
    try {
      await api.updateOptions(matchId, patch);
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setOptionBusy(false);
    }
  }

  /** 房主在等待页调整座位顺序：上移/下移，服务端按 userId 重排。 */
  async function moveSeat(userId: string, delta: -1 | 1) {
    if (!view || !isHost || !waiting || busy) return;
    const ids = view.players.map((player) => player.userId);
    const index = ids.indexOf(userId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    setBusy('seats');
    try {
      await api.reorderSeats(matchId, ids);
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  /** 分队（框架接口）：当前只有测试游戏声明 teamSizes，界面按 teamSizes 自动出现。 */
  async function assignTeams(mode: 'contiguous' | 'random' | 'clear') {
    if (!view || !isHost || !waiting || busy) return;
    if (mode === 'clear') {
      setBusy('teams');
      try {
        await api.setTeams(matchId, null);
      } catch (err) {
        show(errorMessage(err), 'error');
      } finally {
        setBusy(null);
      }
      return;
    }
    const sizes = view.teamSizes ?? [];
    const seats = view.players.map((player) => player.seat);
    if (!sizes.length || seats.length !== sizes.reduce((sum, size) => sum + size, 0)) {
      show(`需要 ${sizes.reduce((sum, size) => sum + size, 0)} 名玩家才能分队`, 'error');
      return;
    }
    const pool = mode === 'random' ? [...seats].sort(() => Math.random() - 0.5) : [...seats];
    const teams = assignTeamSeats(pool, sizes);
    setBusy('teams');
    try {
      await api.setTeams(matchId, teams);
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function copyInvite() {
    const link = `${window.location.origin}${import.meta.env.BASE_URL}m/${matchId}`;
    try {
      await navigator.clipboard.writeText(link);
      show('邀请链接已复制', 'success');
    } catch {
      window.prompt('复制这个链接发给朋友：', link);
    }
  }

  /** B45：打开/关闭好友邀请面板，打开时拉一次好友列表。 */
  async function toggleInvitePanel() {
    if (inviteOpen) {
      setInviteOpen(false);
      return;
    }
    setInviteOpen(true);
    setInviteFriends(null);
    try {
      const lists = await api.friends();
      setInviteFriends(lists.friends);
    } catch (err) {
      setInviteFriends([]);
      show(errorMessage(err), 'error');
    }
  }

  async function inviteFriend(friend: FriendEntry) {
    if (inviteBusy) return;
    setInviteBusy(friend.id);
    try {
      await api.inviteToMatch(matchId, friend.id);
      show(`已邀请 ${friend.name}`, 'success');
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setInviteBusy(null);
    }
  }

  /** 房间内「暂离」（反馈 #87）：自己是否已标记 + 其他正在暂离的人。 */
  async function toggleAway() {
    if (awayBusy || !view || conn !== 'online') return;
    const currentlyAway = view.players.find((player) => player.isYou)?.away === true;
    setAwayBusy(true);
    try {
      await api.setAway(matchId, !currentlyAway);
      show(
        currentlyAway ? '已回来' : '已标记暂离，做任意操作或发言后自动解除',
        'success',
      );
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setAwayBusy(false);
    }
  }

  /** 等待页「准备」（反馈 #135）：除房主外都准备好，房主才能开局。 */
  async function toggleReady() {
    if (!view || conn !== 'online' || busy === 'ready') return;
    const mine = view.players.find((player) => player.isYou);
    setBusy('ready');
    try {
      await api.setReady(matchId, !(mine?.ready === true));
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function kickPlayer(userId: string, name: string) {
    if (!view || conn !== 'online' || busy === 'kick') return;
    if (!window.confirm(`确定把 ${name} 移出这个房间吗？`)) return;
    setBusy('kick');
    try {
      await api.kickPlayer(matchId, userId);
      show(`已把 ${name} 移出房间`, 'success');
    } catch (err) {
      show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  const metaGameId = view?.gameId ?? summary?.gameId ?? null;
  const metaGameName = view?.gameName ?? summary?.gameName;
  // 大厅 / 等待页 / 对局页共用的元信息：四季用协议目录的轻量 meta，不加载 Panel。
  const gameInfo = getGameUiMeta(metaGameId);
  // B51：轮到自己行动时给标签页标题加「轮到你」，切到别的标签也能看到提醒。
  const myTurn =
    view?.status === 'active' && view.you.seat !== null && view.currentSeat === view.you.seat;
  usePageMeta(
    notFound
      ? '房间不存在 · BGX'
      : metaGameId
        ? `${myTurn ? '轮到你 · ' : ''}${metaGameName ?? '对局'} · 房间 #${matchId} · BGX`
        : `房间 #${matchId} · BGX`,
    notFound
      ? '这个房间不存在或已经结束。'
      : (gameInfo?.meta.description ?? DEFAULT_PAGE_DESCRIPTION),
  );

  const isPlayer = !!view && view.you.seat !== null;
  const isHost = !!view && me?.id === view.hostId;
  const waiting = view?.status === 'waiting';
  const finished = view?.status === 'finished';
  const meAway = view?.players.find((player) => player.isYou)?.away === true;
  const awayNames = (view?.players ?? [])
    .filter((player) => player.away && !player.isYou)
    .map((player) => player.name);
  // B50：房间内在场状态。只提示别人（自己和 AI 不算），终局后不提示。
  const offlineNow = finished
    ? []
    : (view?.players ?? [])
        .filter((player) => !player.isYou && !player.bot && player.online === false)
        .map((player) => player.userId);
  const offlineKey = offlineNow.join('\u0001');
  useEffect(() => {
    if (!offlineKey) {
      setOfflineIds([]);
      return;
    }
    const ids = offlineKey.split('\u0001');
    const timer = window.setTimeout(() => setOfflineIds(ids), 4000);
    return () => window.clearTimeout(timer);
  }, [offlineKey]);
  const offlineNames = (view?.players ?? [])
    .filter((player) => offlineIds.includes(player.userId))
    .map((player) => player.name);
  const maxPlayers = view?.maxPlayers ?? summary?.maxPlayers ?? 2;
  const minPlayers = view?.minPlayers ?? summary?.minPlayers ?? 2;
  // 本局人数（#134）：房主可在等待阶段把开局门槛从 minPlayers 提高。
  const expectedPlayers = view?.expectedPlayers ?? summary?.expectedPlayers ?? minPlayers;
  const expectedChoices = Array.from(
    { length: Math.max(0, maxPlayers - minPlayers + 1) },
    (_, index) => minPlayers + index,
  );
  const solo = view?.solo ?? summary?.solo ?? false;
  const teamSizes = view?.teamSizes ?? summary?.teamSizes ?? null;
  const isTeamGame = Boolean(teamSizes && teamSizes.length > 0);
  const playerCount = view?.players.length ?? summary?.playerCount ?? 0;
  const full = playerCount >= maxPlayers;
  // 等待页「准备」（反馈 #135）：房主之外的玩家都点过准备才能开始。
  const guestPlayers = (view?.players ?? []).filter(
    (player) => player.userId !== view?.hostId && !player.bot,
  );
  const guestReadyCount = guestPlayers.filter((player) => player.ready === true).length;
  const allGuestsReady = guestPlayers.every((player) => player.ready === true);
  const myReady = view?.players.find((player) => player.isYou)?.ready === true;
  const startedView =
    view && view.game ? (view as StartedMatchView<unknown>) : null;
  const gameStarted = Boolean(startedView);
  // 只有真正开局后才按需加载完整插件（四季 Panel + 卡表）：
  // 等待页只需要协议目录里的轻量 meta，不能把 400KB 的赛季面板拉下来。
  useEffect(() => {
    if (!metaGameId || !gameStarted) {
      setGameUi(null);
      setGameUiFailed(false);
      return;
    }
    let alive = true;
    setGameUiFailed(false);
    const cached = getGameUi(metaGameId);
    if (cached) {
      setGameUi(cached);
      return;
    }
    setGameUi(null);
    loadGameUi(metaGameId)
      .then((ui) => {
        if (!alive) return;
        if (ui) setGameUi(ui);
        else setGameUiFailed(true);
      })
      .catch(() => {
        if (alive) setGameUiFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [metaGameId, gameStarted]);
  const fullBleed = Boolean(!notFound && startedView && gameInfo?.meta.fullBleed);

  useEffect(() => {
    if (!fullBleed) return;
    document.body.classList.add('bgx-fullbleed');
    return () => document.body.classList.remove('bgx-fullbleed');
  }, [fullBleed]);

  const chatAvailable = Boolean(
    fullBleed && (!solo || (view?.visibility ?? summary?.visibility) === 'public'),
  );

  // 反馈 #129：满屏对局在桌面端默认打开半展开聊天；只自动开一次，
  // 玩家自己收起后不再弹出；窄屏没有半展开（会升级成全屏，盖住牌桌）所以不自动开。
  const chatAutoOpenedRef = useRef(false);
  useEffect(() => {
    if (!chatAvailable || finished || chatAutoOpenedRef.current) return;
    if (!window.matchMedia('(min-width: 960px)').matches) return;
    chatAutoOpenedRef.current = true;
    setChatMode((mode) => (mode === 'closed' ? 'half' : mode));
  }, [chatAvailable, finished]);

  // 抽屉收起时来了新消息 → 在按钮上记数；半展开/全展开可见即清零。
  // 反馈 #104：桌面端提供「半展开」，常驻右下角，同时看最新记录与最新发言。
  useEffect(() => {
    const seen = chatSeenRef.current;
    chatSeenRef.current = messages.length;
    if (!fullBleed || chatOpen) return;
    if (messages.length > seen) setChatUnread((n) => n + (messages.length - seen));
  }, [messages.length, fullBleed, chatOpen]);

  useEffect(() => {
    if (chatOpen) setChatUnread(0);
  }, [chatOpen]);

  // 窄屏没有半展开：一旦窗口变窄就把半展开升级为全展开。
  useEffect(() => {
    if (chatMode !== 'half') return;
    const mq = window.matchMedia('(min-width: 960px)');
    const sync = () => {
      if (!mq.matches) setChatMode('full');
    };
    mq.addEventListener('change', sync);
    sync();
    return () => mq.removeEventListener('change', sync);
  }, [chatMode]);

  useEffect(() => {
    if (!chatOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChatMode('closed');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chatOpen]);

  // 等待房间用「和纸」主题（header 也一起换），与大厅一致；开局后由 fullBleed 接管。
  const paperTheme = !fullBleed && !notFound;
  useEffect(() => {
    if (!paperTheme) return;
    document.body.classList.add('bgx-paper');
    return () => document.body.classList.remove('bgx-paper');
  }, [paperTheme]);

  if (notFound) {
    return (
      <div className="page">
        <div className="notice-card">
          <p className="eyebrow">404</p>
          <h1>房间不存在</h1>
          <p className="muted">可能是房间号不对，或者这局已经被清理了。</p>
          <Link to="/" className="btn btn-primary">
            回到大厅
          </Link>
        </div>
        <Toast toast={toast} />
      </div>
    );
  }

  function headline(): string {
    if (!view) return '正在进入房间…';
    if (waiting) {
      if (solo) return isHost ? '准备好了吗？' : '旁观 · 等待开局';
      if (playerCount < expectedPlayers) {
        return `等待玩家加入（${playerCount}/${expectedPlayers}）`;
      }
      if (!allGuestsReady) {
        return `等待玩家准备（${guestReadyCount}/${guestPlayers.length}）`;
      }
      return isHost ? '可以开始了' : isPlayer ? '等待房主开始' : '旁观 · 等待开局';
    }
    if (view.aborted) return view.startedAt ? '房主中止了对局' : '房间已解散';
    if (!startedView) return '对局进行中';
    return gameUi?.headline(startedView, view.you.seat) ?? '对局进行中';
  }

  function statusLine(): string {
    if (!view) return '正在同步房间状态';
    if (waiting) {
      if (solo) {
        return isHost
          ? '一个人也能开局 · 点击「开始游戏」进入挑战'
          : '等待房主开始这局单人挑战';
      }
      const need = expectedPlayers - playerCount;
      if (need > 0) {
        return `还差 ${need} 人（本局 ${expectedPlayers} 人）· 房主开始后进入对局`;
      }
      if (!allGuestsReady) {
        return `还差 ${guestPlayers.length - guestReadyCount} 人准备 · 其他玩家点「准备」后房主才能开始`;
      }
      return `人齐了（${playerCount} 人）· 等待房主点击「开始对局」`;
    }
    if (view.aborted) {
      return view.startedAt ? '本局由房主中止，不计胜负' : '这个房间还没开局就解散了。';
    }
    if (!startedView) return '';
    return gameUi?.statusLine(startedView) ?? '';
  }

  const optionDefs = gameInfo?.meta.options ?? [];
  const selectedDisabledChoices = optionDefs.flatMap((def) => {
    const value = view?.options[def.id] ?? def.default;
    const selected = Array.isArray(value) ? value : value ? [value] : [];
    return def.choices.filter(
      (choice) => choice.disabled && selected.includes(choice.value),
    );
  });
  const hasUnsupportedOptions = selectedDisabledChoices.length > 0;

  function optionLabels(value: string | string[] | undefined, def: (typeof optionDefs)[number]) {
    const selected = Array.isArray(value) ? value : value ? [value] : [];
    return def.choices
      .filter((choice) => selected.includes(choice.value))
      .map((choice) => choice.label)
      .join('、');
  }
  const optionSummary = view
    ? optionDefs
        .map((def) => {
          const label = optionLabels(view.options[def.id], def);
          return `${def.label}：${label || (Array.isArray(def.default) ? def.default.join('、') : def.default)}`;
        })
        .join(' · ')
    : '';

  return (
    <div className="page match-page">
      <div className={`match-topbar${fullBleed ? ' match-topbar-fullbleed' : ''}`}>
        <Link to="/" className="back-link">
          ← 大厅
        </Link>
        <div className="topbar-mid">
          <span className="room-code">{solo ? '单人挑战' : `房间 #${matchId}`}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyInvite()}>
            复制邀请链接
          </button>
          {view && isPlayer && !finished && (
            <button
              type="button"
              className={`btn btn-ghost btn-sm away-toggle${meAway ? ' away-on' : ''}`}
              disabled={awayBusy || conn !== 'online'}
              title="让同桌知道你先离开一下；做任意操作或发言会自动回来"
              onClick={() => void toggleAway()}
            >
              {awayBusy ? '处理中…' : meAway ? '我回来了' : '暂离'}
            </button>
          )}
        </div>
        <span className={`conn conn-${conn}`}>
          <span className="conn-dot" aria-hidden />
          {conn === 'online'
            ? '已连接'
            : conn === 'offline'
              ? '重连中…'
              : conn === 'error'
                ? '连接失败'
                : '连接中…'}
        </span>
        {conn === 'error' && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setJoinAttempt((attempt) => attempt + 1)}
          >
            重试
          </button>
        )}
        {connMessage && <span className="conn-detail">{connMessage}</span>}
      </div>
      {awayNames.length > 0 && (
        <p className="away-banner" role="status">
          <span className="away-dot" aria-hidden />
          {awayNames.join('、')} 暂离中 · 做任意操作或发言后自动解除
        </p>
      )}
      {offlineNames.length > 0 && (
        <p className="offline-banner" role="status">
          <span className="offline-dot" aria-hidden />
          {offlineNames.join('、')} 离线中 · 可能已离开页面或网络断开
        </p>
      )}

      {(() => {
        const info = view?.tournament ?? summary?.tournament ?? null;
        const note = view?.note ?? summary?.note ?? '';
        if (!info && !note) return null;
        return (
          <p className="tournament-banner" role="status">
            {info && (
              <Link to={`/t/${info.id}`} className="tournament-banner-link">
                比赛 · {info.name}
                {info.fixtureLabel ? ` · ${info.fixtureLabel}` : ''} →
              </Link>
            )}
            {note && <span className="tournament-banner-note">备注：{note}</span>}
          </p>
        );
      })()}

      <div className={`match-layout${fullBleed ? ' match-layout-full' : ''}`}>
        <main className="match-main">
          <section className={`panel game-panel${fullBleed ? ' game-panel-full' : ''}`}>
            {!fullBleed && (
              <div className="game-head">
                <div>
                  <p className="eyebrow">{view?.gameName ?? summary?.gameName ?? '对局'}</p>
                  <h1 className="game-headline">{headline()}</h1>
                  <p className="muted small">{statusLine()}</p>
                  {!waiting && optionSummary && (
                    <p className="option-summary muted small">{optionSummary}</p>
                  )}
                </div>
              </div>
            )}

            {waiting && (
              <div className={`invite-box${solo ? ' invite-box-solo' : ''}`}>
                <div>
                  <p className="invite-label">{solo ? '单人挑战' : '房间号'}</p>
                  <p className="invite-code">{matchId}</p>
                  {!solo && maxPlayers > minPlayers && (
                    <div className="invite-expected">
                      <span className="invite-label">本局人数</span>
                      {isHost ? (
                        <div className="expected-picker" role="group" aria-label="本局人数">
                          {expectedChoices.map((count) => (
                            <button
                              key={count}
                              type="button"
                              className={`btn btn-sm${count === expectedPlayers ? ' btn-primary' : ' btn-ghost'}`}
                              aria-pressed={count === expectedPlayers}
                              disabled={expectedBusy || conn !== 'online'}
                              onClick={() => void changeExpected(count)}
                            >
                              {count} 人
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="expected-readonly">{expectedPlayers} 人</span>
                      )}
                    </div>
                  )}
                  {solo && (
                    <p className="muted small invite-solo-note">
                      {(view?.visibility ?? summary?.visibility) === 'private'
                        ? '私密局不会出现在大厅，拿到邀请链接的人可以围观。'
                        : '公开局会出现在大厅，任何人都能围观。'}{' '}
                      准备好后开始，十五回合后结算。
                    </p>
                  )}
                </div>
                <div className="invite-actions">
                  {waiting && view && isHost && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void startGame()}
                      disabled={
                        busy === 'start' ||
                        playerCount < expectedPlayers ||
                        !allGuestsReady ||
                        conn !== 'online' ||
                        hasUnsupportedOptions
                      }
                      title={
                        playerCount < expectedPlayers
                          ? `本局设置为 ${expectedPlayers} 人，还差 ${expectedPlayers - playerCount} 人`
                          : !allGuestsReady
                            ? `还有 ${guestPlayers.length - guestReadyCount} 名玩家未准备`
                            : undefined
                      }
                    >
                      {busy === 'start'
                        ? '开始中…'
                        : hasUnsupportedOptions
                          ? '请先调整扩展设置'
                        : playerCount < expectedPlayers
                          ? `还差 ${expectedPlayers - playerCount} 人`
                          : solo
                            ? '开始游戏'
                            : '开始对局'}
                    </button>
                  )}
                  {view && !isPlayer && !solo && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void joinSeat()}
                      disabled={busy === 'join' || !waiting || full}
                      title={full ? '房间已满，只能观战' : undefined}
                    >
                      {busy === 'join' ? '加入中…' : full ? '房间已满' : '加入对局'}
                    </button>
                  )}
                  {waiting && view && isHost && (
                    <button
                      type="button"
                      className="btn btn-danger-ghost"
                      onClick={() => void abortGame()}
                      disabled={busy === 'abort' || conn !== 'online'}
                    >
                      {busy === 'abort' ? '处理中…' : solo ? '取消房间' : '解散房间'}
                    </button>
                  )}
                  {waiting && view && isPlayer && !isHost && (
                    <button
                      type="button"
                      className={`btn ${myReady ? 'btn-ghost' : 'btn-primary'}`}
                      onClick={() => void toggleReady()}
                      disabled={busy === 'ready' || conn !== 'online'}
                    >
                      {busy === 'ready' ? '处理中…' : myReady ? '取消准备' : '准备'}
                    </button>
                  )}
                  {waiting && view && isPlayer && !isHost && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => void leaveSeat()}
                      disabled={busy === 'leave' || conn !== 'online'}
                    >
                      {busy === 'leave' ? '离席中…' : '离席'}
                    </button>
                  )}
                  {waiting && view && isPlayer && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => void toggleInvitePanel()}
                      disabled={conn !== 'online'}
                    >
                      邀请好友
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost" onClick={() => void copyInvite()}>
                    复制邀请链接
                  </button>
                </div>
              </div>
            )}

            {inviteOpen && waiting && view && isPlayer && (
              <div className="invite-box">
                <div className="options-head">
                  <span className="options-title">邀请在线好友</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setInviteOpen(false)}
                  >
                    关闭
                  </button>
                </div>
                {inviteFriends === null ? (
                  <p className="muted small">正在读取好友…</p>
                ) : (
                  (() => {
                    const seated = new Set(view.players.map((player) => player.userId));
                    const candidates = inviteFriends.filter(
                      (friend) => friend.online && !seated.has(friend.id),
                    );
                    if (candidates.length === 0) {
                      return (
                        <p className="muted small">
                          没有在线且未入座的好友。让对方先打开 BGX，再回来邀请。
                        </p>
                      );
                    }
                    return (
                      <ul className="invite-list">
                        {candidates.map((friend) => (
                          <li key={friend.id} className="invite-row">
                            <span className="invite-who">
                              <span className="invite-name">{friend.name}</span>
                              {friend.bio && <span className="muted small">{friend.bio}</span>}
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={inviteBusy !== null}
                              onClick={() => void inviteFriend(friend)}
                            >
                              {inviteBusy === friend.id ? '邀请中…' : '邀请'}
                            </button>
                          </li>
                        ))}
                      </ul>
                    );
                  })()
                )}
              </div>
            )}

            {waiting && view && isTeamGame && (
              <div className="teams-box">
                <div className="options-head">
                  <span className="options-title">分队</span>
                  <span className="muted small">
                    {isHost ? `这个游戏按队伍进行（${teamSizes!.join(' v ')}）` : '由房主分队'}
                  </span>
                </div>
                <ul className="teams-list">
                  {view.teams ? (
                    view.teams.map((team) => (
                      <li key={team.id}>
                        <span className="team-name">{team.name}</span>
                        <span className="team-seats">
                          {team.seats
                            .map(
                              (seat) =>
                                view.players.find((player) => player.seat === seat)?.name ??
                                `座位 ${seat + 1}`,
                            )
                            .join('、')}
                        </span>
                      </li>
                    ))
                  ) : (
                    <li className="muted small">还没有分队；分好队才能开始。</li>
                  )}
                </ul>
                {isHost && (
                  <div className="expected-picker">
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      disabled={busy === 'teams' || conn !== 'online'}
                      onClick={() => void assignTeams('contiguous')}
                    >
                      按座位分队
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      disabled={busy === 'teams' || conn !== 'online'}
                      onClick={() => void assignTeams('random')}
                    >
                      随机分队
                    </button>
                    {view.teams && (
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        disabled={busy === 'teams' || conn !== 'online'}
                        onClick={() => void assignTeams('clear')}
                      >
                        清除分队
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {waiting && view && optionDefs.length > 0 && (
              <div className="options-box">
                <div className="options-head">
                  <span className="options-title">开局设置</span>
                  <span className="muted small">
                    {isHost ? '开始前可修改，开局后锁定' : '由房主设置'}
                  </span>
                </div>
                <GameOptions
                  definitions={optionDefs}
                  values={view.options}
                  disabled={!isHost || optionBusy || conn !== 'online'}
                  onChange={(patch) => void changeOptions(patch)}
                />
                {hasUnsupportedOptions && (
                  <p className="option-warning" role="status">
                    扩展牌面和数据已加入，但部分扩展牌效果仍在开发。
                    请取消勾选这些扩展包，只保留“基础卡组”后开始对局。
                  </p>
                )}
              </div>
            )}

            {startedView && gameUi ? (
              <gameUi.Panel
                view={startedView}
                mySeat={view?.you.seat ?? null}
                disabled={conn !== 'online'}
                events={events}
                onAction={sendGameAction}
              />
            ) : !view ? (
              <div className="board-frame board-loading">
                <span className="muted">正在同步棋盘…</span>
              </div>
            ) : waiting ? null : gameUiFailed ? (
              <div className="board-frame board-loading">
                <span className="muted">这个房间的游戏暂时无法显示</span>
              </div>
            ) : (
              <div className="board-frame board-loading">
                <span className="muted">正在加载棋盘…</span>
              </div>
            )}

            {startedView && view?.you.spectator && (
              <p className="spectator-note">
                {gameUi?.spectatorNote?.(startedView) ?? '你正在观战，棋盘会实时同步。'}
              </p>
            )}

            {finished && view?.ratingChanges && view.ratingChanges.length > 0 && (
              <div className="elo-summary">
                <div className="elo-summary-head">
                  <span>Elo 变化</span>
                  <span className="muted small">K=40 · 初始 1500</span>
                </div>
                <ul className="elo-summary-list">
                  {view.ratingChanges.map((change) => {
                    const player = view.players.find((entry) => entry.seat === change.seat);
                    return (
                      <li key={change.userId}>
                        <span className="elo-summary-name">
                          {player?.name ?? `座位 ${change.seat + 1}`}
                        </span>
                        <span className="elo-summary-score">
                          {change.before} → {change.after}
                        </span>
                        <b className={change.delta >= 0 ? 'elo-up' : 'elo-down'}>
                          {change.delta >= 0 ? '+' : ''}
                          {change.delta}
                        </b>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {finished && view && view.teams && !view.ratingChanges && (
              <p className="elo-summary-note">组队局不结算 Elo。</p>
            )}

            <div className="game-actions">
              {view && isPlayer && !solo && view.status === 'active' && (
                <button
                  type="button"
                  className="btn btn-danger-ghost"
                  onClick={resign}
                  disabled={!view.canResign}
                  title={view.canResign ? undefined : '当前不能认输'}
                >
                  认输
                </button>
              )}
              {view && isHost && view.status === 'active' && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void abortGame()}
                  disabled={busy === 'abort'}
                >
                  {busy === 'abort' ? '中止中…' : '中止对局'}
                </button>
              )}
              {finished && isPlayer && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void rematch()}
                  disabled={busy === 'rematch'}
                >
                  {busy === 'rematch' ? '创建中…' : '再来一局'}
                </button>
              )}
              {finished && (
                <Link to="/" className="btn btn-ghost">
                  回到大厅
                </Link>
              )}
              {view && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setFeedbackOpen(true)}
                  title="这个入口由框架提供，所有游戏都有"
                >
                  反馈
                </button>
              )}
            </div>
          </section>

          {!fullBleed &&
            (!solo || (view?.visibility ?? summary?.visibility) === 'public') && (
            <Chat
              messages={messages}
              meId={me?.id ?? null}
              onSend={sendChat}
              disabled={conn !== 'online'}
            />
          )}
        </main>

        {!fullBleed && <aside className="match-side">
          <section className="panel players-panel">
            <div className="panel-head">
              <h2>{solo ? '单人挑战' : '玩家'}</h2>
              <span className="muted small">
                {solo
                  ? view?.status === 'active'
                    ? '进行中'
                    : view?.status === 'finished'
                      ? '已完成'
                      : '等待开始'
                  : `${playerCount}/${maxPlayers} · 本局 ${expectedPlayers} 人`}
              </span>
            </div>
            <ul className="player-list">
              {Array.from({ length: maxPlayers }, (_, seat) => {
                const player = view?.players.find((p) => p.seat === seat) ?? null;
                const activeSeat =
                  view?.status === 'active' && view.currentSeat === seat;
                const won = finished && view?.winner === seat;
                const badge =
                  startedView && gameUi?.playerBadge
                    ? gameUi.playerBadge(startedView, seat)
                    : null;
                return (
                  <li key={seat} className={`player-row${activeSeat ? ' active-seat' : ''}`}>
                    <span className={`seat-disc ${seat === 0 ? 'black' : 'white'}`} aria-hidden />
                    {player ? (
                      <>
                        {player.bot ? (
                          <span
                            className="avatar avatar-sm"
                            aria-hidden
                            style={{ background: 'hsl(210 18% 34%)' }}
                          >
                            AI
                          </span>
                        ) : (
                          <Link
                            to={`/p/${player.userId}`}
                            className="avatar-link"
                            title={`查看 ${player.name} 的主页`}
                            aria-label={`查看 ${player.name} 的主页`}
                          >
                            <span
                              className="avatar avatar-sm"
                              style={{ background: `hsl(${hueOf(player.userId)} 52% 40%)` }}
                            >
                              {player.name.slice(0, 1)}
                            </span>
                          </Link>
                        )}
                        <span className="player-name">
                          {player.name}
                          {player.bot && <span className="ai-tag">AI</span>}
                          {player.isYou && <span className="you-tag">你</span>}
                          {player.away && <span className="away-tag">暂离</span>}
                          {waiting && !player.bot && player.userId !== view?.hostId && (
                            <span className={`ready-tag${player.ready ? '' : ' muted'}`}>
                              {player.ready ? '已准备' : '未准备'}
                            </span>
                          )}
                          {isTeamGame && player.team !== null && (
                            <span className="team-tag">
                              {view?.teams?.find((team) => team.id === player.team)?.name ??
                                `队伍 ${player.team + 1}`}
                            </span>
                          )}
                        </span>
                        {!player.isYou && offlineIds.includes(player.userId) && (
                          <span
                            className="offline-tag"
                            title="当前没有连着这个房间（可能已离开页面或掉线）"
                          >
                            离线
                          </span>
                        )}
                        {!player.bot && (
                          <span className="elo-tag" title={`${view?.gameName ?? '当前游戏'} Elo`}>
                            {player.rating}
                            {player.ratingDelta !== null && (
                              <b className={player.ratingDelta >= 0 ? 'elo-up' : 'elo-down'}>
                                {player.ratingDelta >= 0 ? '+' : ''}
                                {player.ratingDelta}
                              </b>
                            )}
                          </span>
                        )}
                        {waiting && isHost && !player.bot && (
                          <span className="seat-movers">
                            <button
                              type="button"
                              className="seat-move"
                              disabled={busy === 'seats' || seat === 0}
                              title="上移座位"
                              aria-label={`把 ${player.name} 上移`}
                              onClick={() => void moveSeat(player.userId, -1)}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="seat-move"
                              disabled={busy === 'seats' || seat === playerCount - 1}
                              title="下移座位"
                              aria-label={`把 ${player.name} 下移`}
                              onClick={() => void moveSeat(player.userId, 1)}
                            >
                              ↓
                            </button>
                            {player.userId !== view?.hostId && (
                              <button
                                type="button"
                                className="seat-move kick"
                                disabled={busy === 'kick' || conn !== 'online'}
                                title="移出房间（不能再入座）"
                                aria-label={`把 ${player.name} 移出房间`}
                                onClick={() => void kickPlayer(player.userId, player.name)}
                              >
                                ×
                              </button>
                            )}
                          </span>
                        )}
                        {won && <span className="win-tag">胜</span>}
                        {badge && <span className="turn-tag">{badge}</span>}
                      </>
                    ) : (
                      <>
                        <span className="avatar avatar-sm avatar-empty">?</span>
                        <span className="player-name muted">等待玩家加入</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="muted small panel-foot">
              房间创建于 {view ? timeAgo(view.createdAt) : '—'}
              {view?.startedAt ? ` · 开局于 ${timeAgo(view.startedAt)}` : ''}
            </p>
          </section>

          <section className="panel tips-panel">
            <div className="panel-head">
              <h2>提示</h2>
            </div>
            <ul className="rule-list compact">
              {(
                gameInfo?.rulesFor?.(view?.options ?? {}) ??
                gameInfo?.meta.rules ?? ['刷新页面不会丢局，重新进入房间即可继续。']
              ).map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </section>
        </aside>}
      </div>

      {feedbackOpen && (
        <FeedbackDialog
          gameId={view?.gameId ?? summary?.gameId ?? 'bgx'}
          gameName={view?.gameName ?? summary?.gameName}
          matchId={matchId}
          onClose={() => setFeedbackOpen(false)}
        />
      )}

      {chatAvailable && (
        <>
          <button
            type="button"
            className={`chat-fab${chatOpen ? ' is-open' : ''}${chatUnread > 0 ? ' has-unread' : ''}`}
            aria-expanded={chatOpen}
            aria-controls="match-chat-drawer"
            onClick={() => setChatMode((mode) => {
              if (mode !== 'closed') return 'closed';
              const wide = window.matchMedia('(min-width: 960px)').matches;
              return wide ? 'half' : 'full';
            })}
          >
            <span className="chat-fab-icon" aria-hidden>
              ✉
            </span>
            {chatOpen ? '收起聊天' : '聊天'}
            {chatUnread > 0 && !chatOpen && (
              <span className="chat-fab-count" aria-label={`${chatUnread} 条未读`}>
                {chatUnread > 9 ? '9+' : chatUnread}
              </span>
            )}
          </button>

          <aside
            id="match-chat-drawer"
            className={`chat-drawer${chatMode !== 'closed' ? ' is-open' : ''}${chatMode === 'half' ? ' is-half' : ''}`}
            aria-hidden={!chatOpen}
            aria-label="对局聊天"
            ref={chatDrawerRef}
            style={chatMode === 'half' && chatPos
              ? { left: chatPos.x, top: chatPos.y, right: 'auto', bottom: 'auto' }
              : undefined}
          >
            <div
              className={`chat-drawer-bar${chatMode === 'half' ? ' is-draggable' : ''}`}
              onPointerDown={onChatBarPointerDown}
              onPointerMove={onChatBarPointerMove}
              onPointerUp={onChatBarPointerUp}
              onPointerCancel={onChatBarPointerUp}
            >
              {chatMode === 'half' && startedView && (
                <span className="chat-bar-log" aria-label="最新对局记录">
                  {gameUi?.recentLog?.(startedView, 1)[0]?.text ?? '对局开始'}
                </span>
              )}
              {chatMode === 'half' ? (
                <button
                  type="button"
                  className="chat-drawer-expand"
                  onClick={() => setChatMode('full')}
                >
                  展开
                </button>
              ) : (
                <button
                  type="button"
                  className="chat-drawer-expand"
                  onClick={() => setChatMode('half')}
                >
                  半展开
                </button>
              )}
              <button
                type="button"
                className="chat-drawer-close"
                aria-label="收起聊天"
                onClick={() => setChatMode('closed')}
              >
                ×
              </button>
            </div>
            <Chat
              messages={messages}
              meId={me?.id ?? null}
              onSend={sendChat}
              disabled={conn !== 'online'}
              compact={chatMode === 'half'}
            />
          </aside>
        </>
      )}

      <Toast toast={toast} />
    </div>
  );
}
