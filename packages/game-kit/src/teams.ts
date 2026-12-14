import type { TeamInfo } from '@bgx/protocol';

/**
 * 按队伍人数把座位分成队伍，策略是「隔座轮流」而不是连续切块：
 * `[0,1,2,3]` + `[2,2]` → 队 0 `[0,2]`、队 1 `[1,3]`。
 *
 * `seatOrder` 决定分配的先后顺序：按座位分队传升序座位，随机分队先打乱再传。
 * 返回值里每队的 `seats` 仍按升序排列。座位总数必须与队伍人数之和一致。
 */
export function assignTeamSeats(
  seatOrder: readonly number[],
  sizes: readonly number[],
): TeamInfo[] {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (sizes.length === 0 || sizes.some((size) => size <= 0)) {
    throw new Error('分队需要正数的队伍人数');
  }
  if (seatOrder.length !== total) {
    throw new Error(`分座位数不匹配：需要 ${total} 个座位，实际 ${seatOrder.length}`);
  }
  const teams: TeamInfo[] = sizes.map((_, index) => ({
    id: index,
    name: `队伍 ${index + 1}`,
    seats: [],
  }));
  let teamIndex = 0;
  for (const seat of seatOrder) {
    let guard = 0;
    while (teams[teamIndex]!.seats.length >= sizes[teamIndex]! && guard < teams.length) {
      teamIndex = (teamIndex + 1) % teams.length;
      guard += 1;
    }
    teams[teamIndex]!.seats.push(seat);
    teamIndex = (teamIndex + 1) % teams.length;
  }
  return teams.map((team) => ({ ...team, seats: [...team.seats].sort((a, b) => a - b) }));
}
