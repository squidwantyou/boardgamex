/**
 * 在线状态：按用户统计当前打开的 socket 数。
 *
 * 一个玩家可能同时开多个标签页/设备，所以用计数而不是布尔；最后一个连接断开才离线。
 * 这里只维护内存表，进程重启后自然清空——好友列表的「在线」本来就只表示此刻连着。
 */
const socketsByUser = new Map<string, number>();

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

/** 仅供测试：清空所有在线计数。 */
export function resetPresence(): void {
  socketsByUser.clear();
}
