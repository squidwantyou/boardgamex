import type {
  TournamentFixtureStatus,
  TournamentFormat,
  TournamentParticipantType,
  TournamentStage,
} from '@bgx/protocol';

export const FORMAT_LABEL: Record<TournamentFormat, string> = {
  single_elimination: '个人淘汰赛',
  swiss: '个人瑞士轮',
  double_elimination: '个人双败淘汰',
  team_arena: '两团队擂台赛',
  free: '自由模式',
};

export const STAGE_LABEL: Record<TournamentStage, string> = {
  registration: '报名中',
  running: '比赛进行中',
  finished: '已结束',
};

export const PARTICIPANT_LABEL: Record<TournamentParticipantType, string> = {
  solo: '个人赛',
  team: '团队赛',
};

export const FIXTURE_STATUS_LABEL: Record<TournamentFixtureStatus, string> = {
  pending: '待定',
  ready: '待建房',
  active: '对局中',
  finished: '已结束',
  awaiting: '待判定',
  void: '轮空',
};
