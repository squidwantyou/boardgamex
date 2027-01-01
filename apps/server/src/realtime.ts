import type { Server, Socket } from 'socket.io';
import {
  clientMessageSchema,
  diffView,
  type FriendNotice,
  type GameEvent,
  type MatchInvite,
  type MatchView,
} from '@bgx/protocol';
import { userFromCookieHeader } from './auth.js';
import * as matches from './matches.js';
import { AppError } from './errors.js';
import { addRoomSocket, addUserSocket, removeRoomSocket, removeUserSocket } from './presence.js';
import { inviteBus } from './invites.js';
import { friendBus } from './friends.js';

const roomOf = (matchId: string) => `match:${matchId}`;
/** 每个连接都订阅自己的用户房间；好友邀请等点对点事件靠它投递（B45）。 */
const userRoomOf = (userId: string) => `user:${userId}`;
/** 所有打开大厅页的登录用户都坐在这里；大厅列表有变化时统一推送轻信号。 */
const LOBBY_ROOM = 'lobby';

const CHAT_MIN_INTERVAL_MS = 400;

export function attachRealtime(io: Server): void {
  io.use((socket, next) => {
    const user = userFromCookieHeader(socket.handshake.headers.cookie);
    if (!user) return next(new Error('unauthorized'));
    socket.data.userId = user.id;
    socket.data.userName = user.name;
    next();
  });

  io.on('connection', (socket: Socket) => {
    socket.data.joinedMatch = null as string | null;
    socket.data.lastChatAt = 0;
    // B42 增量推送：只有握手时声明 viewPatch 能力的客户端才收 patch；其余继续收完整 update。
    socket.data.viewPatch = socket.handshake.auth?.viewPatch === 1;
    socket.data.lastView = null;
    socket.data.lastViewMatchId = null;
    // 好友列表的在线状态按连接计数；这里只登记，不对外广播（刷新列表时再查）。
    const userId = socket.data.userId as string;
    addUserSocket(userId);
    void socket.join(userRoomOf(userId));

    // 大厅实时刷新：只订阅“房间列表变了”信号，具体列表仍走 HTTP（响应里带 mine/可见性规则）。
    socket.on('lobby:subscribe', () => {
      socket.join(LOBBY_ROOM);
      // 订阅后立刻补一条信号，避免“拉完列表到加入房间”之间错过变化。
      socket.emit('lobby', { t: 'lobby', at: Date.now() });
    });

    socket.on('join', (raw: unknown) => {
      const msg = clientMessageSchema.safeParse(raw);
      if (!msg.success || msg.data.t !== 'join') {
        return emitError(socket, new AppError('bad_message', '消息格式不正确', 400));
      }
      try {
        const view = matches.buildView(msg.data.matchId, socket.data.userId as string);
        const previous = socket.data.joinedMatch as string | null;
        if (previous && previous !== msg.data.matchId) {
          socket.leave(roomOf(previous));
          // 大厅按「有没有人连着」过滤死房，切房时要把旧房的在线数还回去。
          matches.removeLiveSocket(previous);
          removeRoomSocket(previous, socket.data.userId as string);
        }
        // 同一个 socket 重复 join 同一房不重复计数。
        if (previous !== msg.data.matchId) {
          matches.addLiveSocket(msg.data.matchId);
          addRoomSocket(msg.data.matchId, socket.data.userId as string);
        }
        socket.join(roomOf(msg.data.matchId));
        socket.data.joinedMatch = msg.data.matchId;
        socket.emit('snapshot', { t: 'snapshot', view });
        socket.data.lastView = view;
        socket.data.lastViewMatchId = msg.data.matchId;
        // B50：先给自己 snapshot，再告诉同桌/旁观者「谁在房间里」的变化。
        if (previous !== msg.data.matchId) {
          if (previous) matches.notifyPresenceChanged(previous);
          matches.notifyPresenceChanged(msg.data.matchId);
        }
      } catch (err) {
        emitError(socket, err);
      }
    });

    socket.on('action', (raw: unknown) => {
      const msg = clientMessageSchema.safeParse(raw);
      if (!msg.success || msg.data.t !== 'action') {
        return emitError(socket, new AppError('bad_message', '消息格式不正确', 400));
      }
      // 动作不做时间限流：回合制本身保证一回合只有一个动作生效，
      // 重复的 actionId 会被幂等表拦截，滥用由后续网关限流处理。
      if (socket.data.joinedMatch !== msg.data.matchId) {
        return emitError(socket, new AppError('not_in_match', '还没有进入这个房间', 409), msg.data.actionId);
      }
      try {
        matches.applyAction(
          msg.data.matchId,
          {
            id: socket.data.userId as string,
            name: socket.data.userName as string,
            username: null,
            bio: null,
          },
          msg.data.action,
          msg.data.actionId,
        );
      } catch (err) {
        emitError(socket, err, msg.data.actionId);
      }
    });

    socket.on('chat', (raw: unknown) => {
      const msg = clientMessageSchema.safeParse(raw);
      if (!msg.success || msg.data.t !== 'chat') {
        return emitError(socket, new AppError('bad_message', '消息格式不正确', 400));
      }
      const now = Date.now();
      if (now - (socket.data.lastChatAt as number) < CHAT_MIN_INTERVAL_MS) {
        return emitError(socket, new AppError('too_fast', '发得太快了', 429));
      }
      if (socket.data.joinedMatch !== msg.data.matchId) {
        return emitError(socket, new AppError('not_in_match', '还没有进入这个房间', 409));
      }
      socket.data.lastChatAt = now;
      try {
        const message = matches.addChat(
          msg.data.matchId,
          {
            id: socket.data.userId as string,
            name: socket.data.userName as string,
            username: null,
            bio: null,
          },
          msg.data.text,
        );
        io.to(roomOf(msg.data.matchId)).emit('chat', { t: 'chat', message });
      } catch (err) {
        emitError(socket, err);
      }
    });

    socket.on('leave', (raw: unknown) => {
      const msg = clientMessageSchema.safeParse(raw);
      if (msg.success && msg.data.t === 'leave') {
        socket.leave(roomOf(msg.data.matchId));
        if (socket.data.joinedMatch === msg.data.matchId) {
          socket.data.joinedMatch = null;
          matches.removeLiveSocket(msg.data.matchId);
          removeRoomSocket(msg.data.matchId, userId);
          matches.notifyPresenceChanged(msg.data.matchId);
        }
        socket.data.lastView = null;
        socket.data.lastViewMatchId = null;
      }
    });

    socket.on('disconnect', () => {
      removeUserSocket(userId);
      const joined = socket.data.joinedMatch as string | null;
      if (joined) {
        socket.data.joinedMatch = null;
        matches.removeLiveSocket(joined);
        removeRoomSocket(joined, userId);
        matches.notifyPresenceChanged(joined);
      }
      socket.data.lastView = null;
      socket.data.lastViewMatchId = null;
    });
  });

  matches.bus.on('update', (payload: { matchId: string; events: GameEvent[]; seq?: number }) => {
    void broadcastUpdate(io, payload.matchId, payload.events);
  });

  matches.bus.on('rematch', (payload: { oldMatchId: string; newMatchId: string }) => {
    io.to(roomOf(payload.oldMatchId)).emit('rematch', {
      t: 'rematch',
      matchId: payload.newMatchId,
    });
  });

  matches.bus.on('lobby', () => {
    io.to(LOBBY_ROOM).emit('lobby', { t: 'lobby', at: Date.now() });
  });

  inviteBus.on('invite', (payload: { toUserId: string; invite: MatchInvite }) => {
    io.to(userRoomOf(payload.toUserId)).emit('invite', { t: 'invite', invite: payload.invite });
  });

  // B46：好友申请/通过/拒绝/解除，同样走用户房间点对点投递。
  friendBus.on('friend', (payload: { toUserId: string; notice: FriendNotice }) => {
    io.to(userRoomOf(payload.toUserId)).emit('friend', { t: 'friend', notice: payload.notice });
  });

  // B51：「轮到你」点对点提醒。只推给行动权刚转到的真人玩家（AI/自己连走不推），
  // 不落库；玩家不在线也没关系，大厅与对局页都按当前状态兜底。
  matches.bus.on(
    'turn',
    (payload: {
      matchId: string;
      userId: string;
      seat: number;
      gameId: string;
      gameName: string;
    }) => {
      io.to(userRoomOf(payload.userId)).emit('turn', {
        t: 'turn',
        notice: {
          matchId: payload.matchId,
          gameId: payload.gameId,
          gameName: payload.gameName,
          seat: payload.seat,
          createdAt: Date.now(),
        },
      });
    },
  );
}

async function broadcastUpdate(io: Server, matchId: string, events: GameEvent[]): Promise<void> {
  try {
    const sockets = await io.in(roomOf(matchId)).fetchSockets();
    if (!sockets.length) return;
    // 一次读库 + 解析 state，再按 viewer seat 复用投影；不再为每个连接重复 buildView。
    const views = matches.buildViews(
      matchId,
      sockets.map((socket) => socket.data.userId as string),
    );
    for (const socket of sockets) {
      const view = views.get(socket.data.userId as string);
      if (!view) continue;
      const previous =
        socket.data.lastViewMatchId === matchId
          ? (socket.data.lastView as MatchView | null)
          : null;
      if (socket.data.viewPatch === true && previous) {
        socket.emit('patch', {
          t: 'patch',
          baseSeq: previous.seq,
          baseVersion: previous.version,
          seq: view.seq,
          version: view.version,
          ops: diffView(previous, view),
          events,
        });
      } else {
        socket.emit('update', { t: 'update', view, events });
      }
      socket.data.lastView = view;
      socket.data.lastViewMatchId = matchId;
    }
  } catch (err) {
    console.error('broadcast failed', err);
  }
}

function emitError(socket: Socket, err: unknown, actionId?: string): void {
  if (err instanceof AppError) {
    socket.emit('error', { t: 'error', code: err.code, message: err.message, actionId });
    return;
  }
  console.error('socket error', err);
  socket.emit('error', {
    t: 'error',
    code: 'internal',
    message: '服务器开小差了',
    actionId,
  });
}
