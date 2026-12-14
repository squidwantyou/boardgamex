import { describe, expect, it } from 'vitest';
import { assignTeamSeats } from '@bgx/game-kit/teams';

describe('assignTeamSeats（等待页分队，#166）', () => {
  it('2v2 按座位隔座成队：1/3 号位一队、2/4 号位一队', () => {
    expect(assignTeamSeats([0, 1, 2, 3], [2, 2])).toEqual([
      { id: 0, name: '队伍 1', seats: [0, 2] },
      { id: 1, name: '队伍 2', seats: [1, 3] },
    ]);
  });

  it('传入打乱后的座位顺序时按该顺序轮流，队内座位仍升序', () => {
    expect(assignTeamSeats([3, 0, 2, 1], [2, 2])).toEqual([
      { id: 0, name: '队伍 1', seats: [2, 3] },
      { id: 1, name: '队伍 2', seats: [0, 1] },
    ]);
  });

  it('队伍人数不等时跳过满员的队', () => {
    expect(assignTeamSeats([0, 1, 2], [2, 1])).toEqual([
      { id: 0, name: '队伍 1', seats: [0, 2] },
      { id: 1, name: '队伍 2', seats: [1] },
    ]);
    expect(assignTeamSeats([0, 1, 2, 3, 4], [2, 2, 1])).toEqual([
      { id: 0, name: '队伍 1', seats: [0, 3] },
      { id: 1, name: '队伍 2', seats: [1, 4] },
      { id: 2, name: '队伍 3', seats: [2] },
    ]);
  });

  it('人数与座位数不匹配时报错', () => {
    expect(() => assignTeamSeats([0, 1, 2], [2, 2])).toThrow('分座位数不匹配');
  });
});
