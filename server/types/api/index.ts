// server/types/api/index.ts
/**
 * API Types Index
 *
 * Re-exports all API request/response types for easy importing.
 * Types from shared/ are dependency-free contracts; types from ./local files
 * have server-internal dependencies (Express, Prisma, GraphQL).
 *
 * Usage:
 *   import type { FindScenesRequest, FindScenesResponse } from "../types/api/index.js";
 */

// ---------------------------------------------------------------------------
// Shared API types (canonical definitions in shared/types/api/)
// ---------------------------------------------------------------------------

// Common types
export type {
  PaginationFilter,
  MinimalCountFilter,
  ApiErrorIssue,
  ApiErrorResponse,
  ApiSuccessResponse,
  CacheNotReadyResponse,
  LibraryReadyResponse,
  AmbiguousLookupResponse,
} from "@peek/shared-types/api/common.js";

// User settings & preferences types
export type {
  CarouselPreference,
  TableColumnsConfig,
  FilterPreset,
  SavedView,
  OverwriteViewBody,
  RenameViewBody,
  GetFilterPinsResponse,
  FilterPinsParams,
  FilterPinsListResponse,
  PutFilterPinsBody,
  FilterPresets,
  DefaultFilterPresets,
  UserRestriction,
  NavPreference,
  LandingPagePreference,
  CardDisplaySettings,
  GetUserSettingsResponse,
  UpdateUserSettingsParams,
  UpdateUserSettingsBody,
  UpdateUserSettingsResponse,
  ChangePasswordBody,
  ChangePasswordResponse,
  GetRecoveryKeyResponse,
  RegenerateRecoveryKeyBody,
  RegenerateRecoveryKeyResponse,
  GetAllUsersResponse,
  CreateUserBody,
  CreateUserResponse,
  DeleteUserParams,
  DeleteUserResponse,
  UpdateUserRoleParams,
  UpdateUserRoleBody,
  UpdateUserRoleResponse,
  GetFilterPresetsResponse,
  SaveFilterPresetBody,
  SaveFilterPresetResponse,
  DeleteFilterPresetParams,
  DeleteFilterPresetResponse,
  GetDefaultFilterPresetsResponse,
  SetDefaultFilterPresetBody,
  SetDefaultFilterPresetResponse,
  SyncFromStashParams,
  SyncFromStashBody,
  SyncFromStashResponse,
  SyncFromStashOptions,
  SyncStats,
  SyncTypeStats,
  GetUserRestrictionsParams,
  UpdateUserRestrictionsBody,
  UpdateUserRestrictionsResponse,
  DeleteUserRestrictionsParams,
  DeleteUserRestrictionsResponse,
  HideEntityBody,
  HideEntityResponse,
  UnhideEntityParams,
  UnhideEntityQuery,
  UnhideEntityResponse,
  UnhideAllEntitiesQuery,
  UnhideAllEntitiesResponse,
  GetHiddenEntitiesQuery,
  GetHiddenEntitiesResponse,
  HiddenEntityItem,
  HiddenEntitySummary,
  HiddenEntityType,
  HideEntitiesBody,
  HideEntitiesResponse,
  UpdateHideConfirmationBody,
  UpdateHideConfirmationResponse,
  GetUserPermissionsParams,
  UpdatePermissionOverridesBody,
  GetUserGroupMembershipsParams,
  AdminResetPasswordParams,
  AdminResetPasswordBody,
  AdminResetPasswordResponse,
  AdminRegenerateRecoveryKeyParams,
  AdminRegenerateRecoveryKeyResponse,
  UserInstanceAccessParams,
  UserInstanceAccess,
  GetUserInstanceAccessResponse,
  UpdateUserInstanceAccessBody,
  UpdateUserInstanceAccessResponse,
  UpdateUserStashInstancesBody,
  CompleteSetupBody,
  CompleteSetupResponse,
} from "@peek/shared-types/api/user.js";

// Ratings endpoint types
export type {
  UpdateRatingRequest,
  UpdateRatingResponse,
  UpdateSceneRatingParams,
  UpdatePerformerRatingParams,
  UpdateStudioRatingParams,
  UpdateTagRatingParams,
  UpdateGalleryRatingParams,
  UpdateGroupRatingParams,
  UpdateImageRatingParams,
} from "@peek/shared-types/api/ratings.js";

// Watch History endpoint types
export type {
  WatchHistoryData,
  SaveActivityRequest,
  SaveActivityResponse,
  IncrementPlayCountRequest,
  IncrementPlayCountResponse,
  IncrementOCounterRequest,
  IncrementOCounterResponse,
  DecrementOCounterRequest,
  DecrementOCounterResponse,
  GetWatchedScenesQuery,
  GetWatchedScenesResponse,
  WatchedScenesSort,
  WatchedScenesView,
  GetWatchHistoryParams,
  GetWatchHistoryResponse,
  ClearAllWatchHistoryResponse,
} from "@peek/shared-types/api/watchHistory.js";

// Image View History endpoint types
export type {
  IncrementImageOCounterRequest,
  IncrementImageOCounterResponse,
  DecrementImageOCounterRequest,
  DecrementImageOCounterResponse,
  RecordImageViewRequest,
  RecordImageViewResponse,
  GetImageViewHistoryParams,
  GetImageViewHistoryResponse,
} from "@peek/shared-types/api/imageViewHistory.js";

// Setup endpoint types
export type {
  GetSetupStatusResponse,
  CreateFirstAdminRequest,
  CreateFirstAdminResponse,
  TestStashConnectionRequest,
  TestStashConnectionResponse,
  CreateFirstStashInstanceRequest,
  CreateFirstStashInstanceResponse,
  GetStashInstanceResponse,
  // Multi-instance management (admin)
  StashInstanceData,
  GetAllStashInstancesResponse,
  CreateStashInstanceRequest,
  CreateStashInstanceResponse,
  UpdateStashInstanceParams,
  UpdateStashInstanceRequest,
  UpdateStashInstanceResponse,
  DeleteStashInstanceParams,
  DeleteStashInstanceResponse,
  TestSavedStashInstanceParams,
  TestSavedStashInstanceRequest,
  // User instance selection
  GetUserStashInstancesResponse,
  UpdateUserStashInstancesRequest,
  UpdateUserStashInstancesResponse,
} from "@peek/shared-types/api/setup.js";

// User Stats endpoint types
export type {
  LibraryStats,
  EngagementStats,
  TopScene,
  TopPerformer,
  TopStudio,
  TopTag,
  HighlightScene,
  HighlightImage,
  HighlightPerformer,
  UserStatsResponse,
} from "@peek/shared-types/api/userStats.js";

// Download endpoint types
export type {
  SerializedDownload,
  StartSceneDownloadParams,
  StartSceneDownloadResponse,
  StartImageDownloadParams,
  StartImageDownloadResponse,
  StartPlaylistDownloadParams,
  StartPlaylistDownloadResponse,
  PlaylistTooLargeResponse,
  GetUserDownloadsResponse,
  GetDownloadStatusParams,
  GetDownloadStatusResponse,
  GetDownloadFileParams,
  DeleteDownloadParams,
  DeleteDownloadResponse,
  RetryDownloadParams,
  RetryDownloadResponse,
} from "@peek/shared-types/api/download.js";

// User Groups endpoint types (user groups, not Stash groups)
export type {
  GroupData,
  GroupMember,
  GroupWithMembers,
  GetAllUserGroupsResponse,
  GetUserGroupParams,
  GetUserGroupResponse,
  CreateUserGroupBody,
  CreateUserGroupResponse,
  UpdateUserGroupParams,
  UpdateUserGroupBody,
  UpdateUserGroupResponse,
  DeleteUserGroupParams,
  DeleteUserGroupResponse,
  AddMemberParams,
  AddMemberBody,
  AddMemberResponse,
  RemoveMemberParams,
  RemoveMemberResponse,
  GetCurrentUserGroupsResponse,
  GetUserGroupMembershipsResponse,
  UserGroupSummary,
} from "@peek/shared-types/api/groups.js";

// Clips endpoint types
export type {
  FindClipsRequest,
  FindClipsResponse,
  GetClipsQuery,
  GetClipsResponse,
  GetClipByIdParams,
  GetClipsForSceneParams,
  GetClipsForSceneQuery,
  GetClipsForSceneResponse,
} from "@peek/shared-types/api/clips.js";

// Timeline endpoint types
export type {
  GetDateDistributionParams,
  GetDateDistributionQuery,
  DateDistributionEntry,
  GetDateDistributionResponse,
} from "@peek/shared-types/api/timeline.js";

// Server Stats endpoint types
export type {
  StatsSystemInfo,
  StatsProcessInfo,
  StatsCacheInfo,
  StatsDatabaseInfo,
  GetStatsResponse,
  RefreshCacheResponse,
} from "@peek/shared-types/api/stats.js";

// Database backup endpoint types
export type {
  DatabaseBackupKind,
  DatabaseBackup,
  ListDatabaseBackupsResponse,
  CreateDatabaseBackupResponse,
  DeleteDatabaseBackupResponse,
} from "@peek/shared-types/api/databaseBackup.js";

// Sync endpoint types
export type {
  SyncJob,
  SyncEntityState,
  SyncInstanceStatus,
  SyncStatusResponse,
} from "@peek/shared-types/api/sync.js";

// Library endpoint types
export type {
  WithStashUrl,
  // A list's total, null when the request asked for none
  ListCount,
  ListCountResponse,
  // Entity pickers
  MinimalRequest,
  MinimalScope,
  MinimalEntity,
  // Scenes
  FindScenesRequest,
  FindRecommendedScenesRequest,
  FindScenesResponse,
  FindScenesMinimalRequest,
  FindScenesMinimalResponse,
  FindSimilarScenesParams,
  FindSimilarScenesQuery,
  FindSimilarScenesResponse,
  GetRecommendedScenesQuery,
  GetRecommendedScenesResponse,
  // Performers
  FindPerformersRequest,
  FindPerformersResponse,
  FindPerformersMinimalRequest,
  FindPerformersMinimalResponse,
  // Studios
  FindStudiosRequest,
  FindStudiosResponse,
  FindStudiosMinimalRequest,
  FindStudiosMinimalResponse,
  // Tags
  FindTagsRequest,
  FindTagsResponse,
  FindTagsMinimalRequest,
  FindTagsMinimalResponse,
  TagTreeScope,
  FindTagTreeRequest,
  TagTreeRow,
  UntaggedKind,
  FindTagTreeResponse,
  // Galleries
  FindGalleriesRequest,
  FindGalleriesResponse,
  FindGalleriesMinimalRequest,
  FindGalleriesMinimalResponse,
  // Groups
  FindGroupsRequest,
  FindGroupsResponse,
  FindGroupsMinimalRequest,
  FindGroupsMinimalResponse,
  // Images
  FindImagesRequest,
  FindImagesResponse,
  // Detail page counts
  RelationCountsByType,
  RelationCountsType,
  RelationCountsParams,
  RelationCountsQuery,
  RelationCountsResponse,
} from "@peek/shared-types/api/library.js";

// ---------------------------------------------------------------------------
// Server-local API types (dependencies on Express, Prisma, GraphQL)
// ---------------------------------------------------------------------------

// Express typed helpers
export type {
  TypedRequest,
  TypedAuthRequest,
  TypedLibraryRequest,
  TypedResponse,
} from "./express.js";

// Proxy controller types
export type { ProxyOptions } from "./proxy.js";

// Playlist endpoint types
export type {
  PlaylistItemWithScene,
  PlaylistPreviewItem,
  PlaylistPreviewScene,
  PlaylistData,
  PlaylistSummary,
  GetUserPlaylistsResponse,
  GetPlaylistParams,
  GetPlaylistQuery,
  GetPlaylistResponse,
  CreatePlaylistRequest,
  CreatePlaylistResponse,
  UpdatePlaylistParams,
  UpdatePlaylistRequest,
  UpdatePlaylistResponse,
  DeletePlaylistParams,
  DeletePlaylistResponse,
  AddSceneToPlaylistParams,
  AddSceneToPlaylistRequest,
  AddSceneToPlaylistResponse,
  RemoveSceneFromPlaylistParams,
  RemoveSceneFromPlaylistQuery,
  RemoveSceneFromPlaylistResponse,
  SharedPlaylistData,
  GetSharedPlaylistsResponse,
  PlaylistShareInfo,
  GetPlaylistSharesResponse,
  UpdatePlaylistSharesRequest,
  UpdatePlaylistSharesResponse,
  DuplicatePlaylistResponse,
  GetUserPlaylistsQuery,
  PlaylistQueueEntry,
  GetPlaylistQueueQuery,
  GetPlaylistQueueResponse,
  FindPlaylistSuggestionsRequest,
  FindPlaylistSuggestionsResponse,
  GetPlaylistSuggestionsQuery,
  GetPlaylistSuggestionsResponse,
  AddScenesToPlaylistRequest,
  AddScenesToPlaylistResponse,
  MovePlaylistItemParams,
  MovePlaylistItemRequest,
  MovePlaylistItemResponse,
  RemovePlaylistItemsRequest,
  RemovePlaylistItemsResponse,
  SortPlaylistRequest,
  SortPlaylistResponse,
  RemoveUnavailableItemsResponse,
  BulkPlaylistIdsRequest,
  CleanPlaylistsResponse,
  DeletePlaylistsResponse,
} from "@peek/shared-types/api/playlist.js";

// Carousel endpoint types
export type {
  CarouselData,
  GetUserCarouselsResponse,
  GetCarouselParams,
  GetCarouselResponse,
  CreateCarouselRequest,
  CreateCarouselResponse,
  UpdateCarouselParams,
  UpdateCarouselRequest,
  UpdateCarouselResponse,
  DeleteCarouselParams,
  DeleteCarouselResponse,
  PreviewCarouselRequest,
  PreviewCarouselResponse,
  ExecuteCarouselByIdParams,
  ExecuteCarouselByIdResponse,
} from "@peek/shared-types/api/carousel.js";

// Custom Theme endpoint types
export type {
  ThemeConfig,
  CustomThemeData,
  GetUserCustomThemesResponse,
  GetCustomThemeParams,
  GetCustomThemeResponse,
  CreateCustomThemeRequest,
  CreateCustomThemeResponse,
  UpdateCustomThemeParams,
  UpdateCustomThemeRequest,
  UpdateCustomThemeResponse,
  DeleteCustomThemeParams,
  DeleteCustomThemeResponse,
  DuplicateCustomThemeParams,
  DuplicateCustomThemeResponse,
  UpdateServerDefaultThemeRequest,
  UpdateServerDefaultThemeResponse,
} from "./customTheme.js";
