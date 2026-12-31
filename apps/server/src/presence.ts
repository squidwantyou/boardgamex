/**
 * 在线状态：按用户统计当前打开的 socket 数。
 *
 * 一个玩家可能同时开多个标签页/设备，所以用计数而不是布尔；最后一个连接断开才离线。
 * 这里只维护内存表，进程重启后自然清空——好友列表的「在线」本来就只表示此刻连着。
 */
const socketsByUser = new Map<string, number>();
/**
 * 房间在场状态（B50）：按「房间 → 用户」统计真正连在这个房间里的 socket 数。
 *
 * 和上面的全站在线分开：玩家可能还开着小程序/大厅（全站在线），但已经离开了对局页。
 * 只统计收到该房间 `join` 的连接，所以「在线」在房间里就等于「人正看着这桌」。
 */
const roomSocketsByUser = new Map<string, Map<string, number>>();

export function addUserSocket(userId: string): void {
  socketsByUser.set(userId, (socketsByUser.get(userId) ?? 0) + 1);
}

export function removeUserSocket(userId: string): void {
  const next = (socketsByUser.get(userId) ?? 0) - 1;
  if (next > 0) socketsByUser.set(userId, next);
  else socketsByUser.delete(userId);
}

export function isUserOnline(userId: string): boolean {
  return (socketsByUser.get(userId) ?? 0) > 0;
}

export function addRoomSocket(matchId: string, userId: string): void {
  const room = roomSocketsByUser.get(matchId) ?? new Map<string, number>();
  room.set(userId, (room.get(userId) ?? 0) + 1);
  roomSocketsByUser.set(matchId, room);
}

export function removeRoomSocket(matchId: string, userId: string): void {
  const room = roomSocketsByUser.get(matchId);
  if (!room) return;
  const next = (room.get(userId) ?? 0) - 1;
  if (next > 0) room.set(userId, next);
  else room.delete(userId);
  if (room.size === 0) roomSocketsByUser.delete(matchId);
}

export function isUserInRoom(matchId: string, userId: string): boolean {
  return (roomSocketsByUser.get(matchId)?.get(userId) ?? 0) > 0;
}

/** 仅供测试：清空所有在线计数。 */
export function resetPresence(): void {
  socketsByUser.clear();
  roomSocketsByUser.clear();
}
