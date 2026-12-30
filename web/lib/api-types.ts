export interface GuildDto {
  guildId: string;
  createdAt: string;
  name?: string;
  icon?: string | null;
}

export interface GuildsResponse {
  guilds: GuildDto[];
}

export interface RaidSummaryDto {
  id: number;
  guildId: string;
  raidName: string;
  startTime: string;
  endTime: string;
  notifyTime: string | null;
  channelId: string;
  ranking: number | null;
  percentage: number | null;
  finishedAt: string | null;
  createdAt: string;
  guildName?: string;
  guildIcon?: string | null;
}

export interface RaidsResponse {
  raids: RaidSummaryDto[];
}

export interface ParticipantDto {
  id: number;
  userId: string;
  username: string;
  score: number;
  joinedAt: string | null;
}

export interface RaidReportDto {
  id: number;
  userId: string;
  username: string;
  difficulty: "normal" | "hard";
  threeT: number;
  reportedAt: string | null;
}

export interface RaidDetailResponse {
  raid: RaidSummaryDto;
  participants: ParticipantDto[];
  reports: RaidReportDto[];
}

/** レイド詳細を見ているログインユーザー（BFF が付ける。画面の出し分け用で、権限の防御には使わない） */
export interface RaidViewer {
  userId: string;
  isPrivileged: boolean;
  /** 権限情報が古く、再ログインするまで特権ユーザーとして扱えない */
  isPermissionStale: boolean;
}

/** GET /api/raids/{raidId}（BFF）のレスポンス */
export interface RaidDetailView extends RaidDetailResponse {
  viewer: RaidViewer;
}

export interface ThreeTurnReportResponse {
  alreadyReported: boolean;
  participantRegistered: boolean;
}

export interface ThreeTurnCancelResponse {
  cancelledDifficulties: string[];
  participantRemoved: boolean;
}

export interface ParticipationCancelResponse {
  participantRemoved: boolean;
  removedReportCount: number;
}

export interface GuildMemberDto {
  userId: string;
  displayName: string;
  avatarUrl: string;
}

export interface GuildMembersResponse {
  members: GuildMemberDto[];
  /** 件数上限で一部だけ返したとき true */
  truncated: boolean;
}
