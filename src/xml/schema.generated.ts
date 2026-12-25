// Generated, do not edit: node tools/generate-xml-schema.mjs <java dir>
import type { XmlClass } from './xml-class.js';

export type AchievementState = 'Locked' | 'InProgress' | 'RewardWaiting' | 'Completed';

export type CommerceResultStatus = 'Success' | 'Fail_InvalidBasket' | 'Fail_InsufficientFunds' | 'Fail_InsufficientCarSlots' | 'Fail_MaxStackOrRentalLimit' | 'Fail_InvalidPerformanceUpgrade' | 'Fail_ItemNotAvailableStandalone' | 'Fail_PersonaNotRightLevel' | 'Fail_LockedProductNotAccessibleToThisUser' | 'Fail_BoostTransactionsAreDisabled' | 'Fail_InsufficientPerformancePartInventory' | 'Fail_MaxAllowedPurchasesForThisProduct';

export type EnumRewardCategory = 'Base' | 'Rank' | 'Bonus' | 'TeamBonus' | 'Amplifier' | 'Skill' | 'Pursuit' | 'Objective' | 'SkillMod';

export type EnumRewardType = 'None' | 'Busted' | 'Evaded' | 'RepAmplifier' | 'TokenAmplifier' | 'SkillMostWanted' | 'SkillSocialite' | 'SkillTycoon' | 'SkillTerminator' | 'HeatLevel' | 'PursuitLength' | 'Bounty' | 'CopCarsDeployed' | 'CopCarsRammed' | 'CopCarsDisabled' | 'RhinosDisabled' | 'CostToState' | 'RoadblocksDodged' | 'SpikeStripsDodged' | 'Infractions' | 'LevelCap' | 'EntitlementLevelCap' | 'TopenCap' | 'SafehouseReached' | 'Finished' | 'TimeBonus' | 'Player1' | 'Player2' | 'Player3' | 'Player4' | 'StrikeFree' | 'TeamStrikeBonus' | 'PowerupBonus' | 'SkillMod';

export type ExitPath = 'ExitToFreeroam' | 'ExitToLobby';

export type FriendResultStatus = 'Success' | 'CannotAddSelf' | 'AlreadyFriends' | 'CannotFindDriver' | 'OurFriendsListIsFull' | 'TargetFriendsListIsFull';

export type LobbyEntrantState = 'Unknown' | 'InFreeRoam' | 'InLobby' | 'InEvent' | 'InPostEvent';

export type LoginAnnouncementContext = 'NotApplicable' | 'CarPurchase' | 'CardsPack' | 'PaintShop' | 'PerformanceShop' | 'AftermarketShop' | 'VinylShop';

export type LoginAnnouncementType = 'ExternalLink' | 'SafehouseProduct' | 'ImageOnly' | 'SafehouseProductNoButton' | 'ExternalLinkNoButton';

export type StatConversion = 'None' | 'FromMillisecondsToMinutes' | 'FromSecondsToMinutes' | 'FromCentimetersPerSecondToSpeed' | 'FromMetersToDistance' | 'FromNumberToCurrency';

export interface Accolades {
  FinalRewards?: Reward;
  HasLeveledUp: boolean;
  LuckyDrawInfo?: LuckyDrawInfo;
  OriginalRewards?: Reward;
  RewardInfo?: ArrayOfRewardPart;
}

export interface AchievementAwarded {
  AchievedOn?: string;
  Clip?: string;
  Description?: string;
  Icon?: string;
  Name?: string;
  AchievementDefinitionId?: number;
  AchievementRankId?: number;
  ClipLengthInSeconds: number;
  IsRare: boolean;
  Points: number;
  Rarity: number;
}

export interface AchievementDefinitionPacket {
  AchievementDefinitionId: number;
  AchievementRanks?: ArrayOfAchievementRankPacket;
  BadgeDefinitionId: number;
  CanProgress: boolean;
  CurrentValue: number;
  IsVisible: boolean;
  ProgressText?: string;
  StatConversion?: StatConversion;
}

export interface AchievementProgress {
  AchievementDefinitionId?: number;
  CurrentValue: number;
}

export interface AchievementRankPacket {
  AchievedOn?: string;
  AchievementRankId: number;
  IsRare: boolean;
  Points: number;
  Rank: number;
  Rarity: number;
  RewardDescription?: string;
  RewardType?: string;
  RewardVisualStyle?: string;
  State?: AchievementState;
  ThresholdValue: number;
}

export interface AchievementRewards {
  CommerceItems?: ArrayOfCommerceItemTrans;
  InvalidBasket?: InvalidBasketTrans;
  InventoryItems?: ArrayOfInventoryItemTrans;
  PurchasedCars?: ArrayOfOwnedCarTrans;
  Status?: CommerceResultStatus;
  Wallets?: ArrayOfWalletTrans;
  AchievementRankId?: number;
  VisualStyle?: string;
}

export interface AchievementsAwarded {
  Achievements: AchievementAwarded[];
  Badges: BadgePacket[];
  PersonaId: number;
  Progressed: AchievementProgress[];
  Score: number;
}

export interface AchievementsPacket {
  Badges?: ArrayOfBadgeDefinitionPacket;
  Definitions?: ArrayOfAchievementDefinitionPacket;
  PersonaId: number;
}

export interface ArbitrationPacket {
  AlternateEventDurationInMilliseconds: number;
  CarId: number;
  EventDurationInMilliseconds: number;
  FinishReason: number;
  FraudDetectionInfo?: FraudDetection;
  HacksDetected: number;
  PhysicsMetrics?: ClientPhysicsMetrics;
  Rank: number;
  Response?: SecurityResponse;
}

export interface ArrayOfAchievementDefinitionPacket {
  AchievementDefinitionPacket: AchievementDefinitionPacket[];
}

export interface ArrayOfAchievementRankPacket {
  AchievementRankPacket: AchievementRankPacket[];
}

export interface ArrayOfBadgeDefinitionPacket {
  BadgeDefinitionPacket: BadgeDefinitionPacket[];
}

export interface ArrayOfBadgePacket {
  BadgePacket: BadgePacket[];
}

export interface ArrayOfBasicBlockPlayerInfo {
  BasicBlockPlayerInfo: BasicBlockPlayerInfo[];
}

export interface ArrayOfBasketItemTrans {
  BasketItemTrans: BasketItemTrans[];
}

export interface ArrayOfCarClass {
  CarClass: CarClass[];
}

export interface ArrayOfCategoryTrans {
  CategoryTrans: CategoryTrans[];
}

export interface ArrayOfChatRoom {
  chatRoom: ChatRoom[];
}

export interface ArrayOfClientConfig {
  ClientConfig: ClientConfig[];
}

export interface ArrayOfCommerceItemTrans {
  CommerceItemTrans: CommerceItemTrans[];
}

export interface ArrayOfCustomPaintTrans {
  CustomPaintTrans: CustomPaintTrans[];
}

export interface ArrayOfCustomVinylTrans {
  CustomVinylTrans: CustomVinylTrans[];
}

export interface ArrayOfDragEntrantResult {
  DragEntrantResult: DragEntrantResult[];
}

export interface ArrayOfEntitlementItemTrans {
  EntitlementItemTrans: EntitlementItemTrans[];
}

export interface ArrayOfEventDefinition {
  EventDefinition: EventDefinition[];
}

export interface ArrayOfFriendPersona {
  FriendPersona: FriendPersona[];
}

export interface ArrayOfInt {
  int: number[];
}

export interface ArrayOfInvalidBasketItemTrans {
  InvalidBasketItemTrans: InvalidBasketItemTrans[];
}

export interface ArrayOfInventoryItemTrans {
  InventoryItemTrans: InventoryItemTrans[];
}

export interface ArrayOfLevelGiftDefinition {
  LevelGiftDefinition: LevelGiftDefinition[];
}

export interface ArrayOfLobbyEntrantInfo {
  LobbyEntrantInfo: LobbyEntrantInfo[];
}

export interface ArrayOfLoginAnnouncementDefinition {
  LoginAnnouncementDefinition: LoginAnnouncementDefinition[];
}

export interface ArrayOfLong {
  long: number[];
}

export interface ArrayOfLuckyDrawBox {
  LuckyDrawBox: LuckyDrawBox[];
}

export interface ArrayOfLuckyDrawItem {
  LuckyDrawItem: LuckyDrawItem[];
}

export interface ArrayOfNewsArticleTrans {
  NewsArticleTrans: NewsArticleTrans[];
}

export interface ArrayOfOwnedCarTrans {
  OwnedCarTrans: OwnedCarTrans[];
}

export interface ArrayOfPerformancePartTrans {
  PerformancePartTrans: PerformancePartTrans[];
}

export interface ArrayOfPersonaBase {
  PersonaBase: PersonaBase[];
}

export interface ArrayOfPersonaCCar {
  PersonaCCar: PersonaCCar[];
}

export interface ArrayOfProductTrans {
  ProductTrans: ProductTrans[];
}

export interface ArrayOfProfileData {
  ProfileData: ProfileData[];
}

export interface ArrayOfRewardPart {
  RewardPart: RewardPart[];
}

export interface ArrayOfRouteEntrantResult {
  RouteEntrantResult: RouteEntrantResult[];
}

export interface ArrayOfSkillModPartTrans {
  SkillModPartTrans: SkillModPartTrans[];
}

export interface ArrayOfString {
  string: string[];
}

export interface ArrayOfTeamEscapeEntrantResult {
  TeamEscapeEntrantResult: TeamEscapeEntrantResult[];
}

export interface ArrayOfUdpRelayInfo {
  UdpRelayInfo: UdpRelayInfo[];
}

export interface ArrayOfVisualPartTrans {
  VisualPartTrans: VisualPartTrans[];
}

export interface ArrayOfWalletTrans {
  WalletTrans: WalletTrans[];
}

export interface BadgeBundle {
  Badges: BadgeInput[];
}

export interface BadgeDefinitionPacket {
  Background?: string;
  BadgeDefinitionId: number;
  Border?: string;
  Description?: string;
  Icon?: string;
  Name?: string;
}

export interface BadgeInput {
  BadgeDefinitionId: number;
  SlotId: number;
}

export interface BadgePacket {
  AchievementRankId: number;
  BadgeDefinitionId: number;
  IsRare: boolean;
  Rarity: number;
  SlotId: number;
}

export interface BasicBlockPlayerInfo {
  personaId: number;
  userId: number;
}

export interface BasketItemTrans {
  ProductId?: string;
  Quantity: number;
}

export interface BasketTrans {
  Items?: ArrayOfBasketItemTrans;
}

export interface BlockPlayerMsg {
  userId: number;
}

export interface CarClass {
  CarClassHash: number;
  MaxRating: number;
  MinRating: number;
}

export interface CarSlotInfoTrans {
  CarsOwnedByPersona?: ArrayOfOwnedCarTrans;
  DefaultOwnedCarIndex: number;
  ObtainableSlots?: ArrayOfProductTrans;
  OwnedCarSlotsCount: number;
}

export interface CategoryTrans {
  CatalogVersion: number;
  Categories?: ArrayOfCategoryTrans;
  DisplayName?: string;
  FilterType: number;
  Icon?: string;
  Id?: string;
  LongDescription?: string;
  Name?: string;
  Priority: number;
  Products?: ArrayOfProductTrans;
  ShortDescription?: string;
  ShowInNavigationPane: boolean;
  ShowPromoPage: boolean;
  WebIcon?: string;
}

export interface ChallengeType {
  ChallengeId?: string;
  LeftSize: number;
  Pattern?: string;
  RightSize: number;
}

export interface ChatRoom {
  channelCount: number;
  longName?: string;
  shortName?: string;
}

export interface ChatServer {
  Rooms?: ArrayOfChatRoom;
  ip?: string;
  port: number;
  prefix?: string;
}

export interface ClientConfig {
  group?: string;
  level: number;
}

export interface ClientConfigTrans {
  clientConfigs?: ArrayOfClientConfig;
}

export interface ClientLog {
  date?: string;
  message?: string;
}

export interface ClientPhysicsMetrics {
  AccelerationAverage: number;
  AccelerationMaximum: number;
  AccelerationMedian: number;
  SpeedAverage: number;
  SpeedMaximum: number;
  SpeedMedian: number;
}

export interface ClientServerCryptoTicket {
  CryptoTicket?: string;
  SessionKey?: string;
  TicketIv?: string;
}

export interface CommerceItemTrans {
  Hash: number;
  Title?: string;
}

export interface CommerceResultTrans {
  CommerceItems?: ArrayOfCommerceItemTrans;
  InvalidBasket?: InvalidBasketTrans;
  InventoryItems?: ArrayOfInventoryItemTrans;
  PurchasedCars?: ArrayOfOwnedCarTrans;
  Status?: CommerceResultStatus;
  Wallets?: ArrayOfWalletTrans;
}

export interface CommerceSessionResultTrans {
  InvalidBasket?: InvalidBasketTrans;
  InventoryItems?: ArrayOfInventoryItemTrans;
  Status?: CommerceResultStatus;
  UpdatedCar?: OwnedCarTrans;
  Wallets?: ArrayOfWalletTrans;
}

export interface CommerceSessionTrans {
  Basket?: BasketTrans;
  EntitlementsToSell?: EntitlementTrans;
  UpdatedCar?: OwnedCarTrans;
}

export interface CustomCarTrans {
  BaseCar: number;
  CarClassHash: number;
  Id: number;
  IsPreset: boolean;
  Level: number;
  Name?: string;
  Paints?: ArrayOfCustomPaintTrans;
  PerformanceParts?: ArrayOfPerformancePartTrans;
  PhysicsProfileHash: number;
  Rating: number;
  ResalePrice: number;
  RideHeightDrop: number;
  SkillModParts?: ArrayOfSkillModPartTrans;
  SkillModSlotCount: number;
  Version: number;
  Vinyls?: ArrayOfCustomVinylTrans;
  VisualParts?: ArrayOfVisualPartTrans;
}

export interface CustomPaintTrans {
  Group: number;
  Hue: number;
  Sat: number;
  Slot: number;
  Var: number;
}

export interface CustomVinylTrans {
  Hash: number;
  Hue1: number;
  Hue2: number;
  Hue3: number;
  Hue4: number;
  Layer: number;
  Mir: boolean;
  Rot: number;
  Sat1: number;
  Sat2: number;
  Sat3: number;
  Sat4: number;
  ScaleX: number;
  ScaleY: number;
  Shear: number;
  TranX: number;
  TranY: number;
  Var1: number;
  Var2: number;
  Var3: number;
  Var4: number;
}

export interface DragArbitrationPacket {
  AlternateEventDurationInMilliseconds: number;
  CarId: number;
  EventDurationInMilliseconds: number;
  FinishReason: number;
  FraudDetectionInfo?: FraudDetection;
  HacksDetected: number;
  PhysicsMetrics?: ClientPhysicsMetrics;
  Rank: number;
  Response?: SecurityResponse;
  FractionCompleted: number;
  LongestJumpDurationInMilliseconds: number;
  NumberOfCollisions: number;
  PerfectStart: number;
  SumOfJumpsDurationInMilliseconds: number;
  TopSpeed: number;
}

export interface DragEntrantResult {
  EventDurationInMilliseconds: number;
  EventSessionId: number;
  FinishReason: number;
  PersonaId: number;
  Ranking: number;
  TopSpeed: number;
}

export interface DragEventResult {
  Accolades?: Accolades;
  Durability: number;
  EventId: number;
  EventSessionId: number;
  ExitPath?: ExitPath;
  InviteLifetimeInMilliseconds: number;
  LobbyInviteId: number;
  PersonaId: number;
  Entrants?: ArrayOfDragEntrantResult;
}

export interface EngineExceptionTrans {
  Description?: string;
  ErrorCode: number;
  InnerException?: EngineInnerExceptionTrans;
  Message?: string;
  StackTrace?: string;
}

export interface EngineInnerExceptionTrans {
  Description?: string;
  ErrorCode: number;
  Message?: string;
  StackTrace?: string;
}

export interface EntitlementItemTrans {
  EntitlementId?: string;
  Quantity: number;
}

export interface EntitlementTrans {
  Items?: ArrayOfEntitlementItemTrans;
}

export interface EntrantResult {
  EventDurationInMilliseconds: number;
  EventSessionId: number;
  FinishReason: number;
  PersonaId: number;
  Ranking: number;
}

export interface Entrants {
  LobbyEntrantInfo: LobbyEntrantInfo[];
}

export interface EventDefinition {
  CarClassHash: number;
  Coins: number;
  EngagePoint?: Vector3;
  EventId: number;
  EventLocalization: number;
  EventModeDescriptionLocalization: number;
  EventModeIcon?: string;
  EventModeId: number;
  EventModeLocalization: number;
  IsEnabled: boolean;
  IsLocked: boolean;
  Laps: number;
  Length: number;
  MaxClassRating: number;
  MaxEntrants: number;
  MaxLevel: number;
  MinClassRating: number;
  MinEntrants: number;
  MinLevel: number;
  RegionLocalization: number;
  RewardModes?: ArrayOfInt;
  TimeLimit: number;
  TrackLayoutMap?: string;
  TrackLocalization: number;
}

export interface EventResult {
  Accolades?: Accolades;
  Durability: number;
  EventId: number;
  EventSessionId: number;
  ExitPath?: ExitPath;
  InviteLifetimeInMilliseconds: number;
  LobbyInviteId: number;
  PersonaId: number;
}

export interface EventsPacket {
  Events?: ArrayOfEventDefinition;
}

export interface FraudConfig {
  enabledBitField: number;
  gameFileFreq: number;
  moduleFreq: number;
  startUpFreq: number;
  userID: number;
}

export interface FraudDetection {
  Checksum: number;
  IntValue1: number;
  IntValue2: number;
  IntValue3: number;
  IntValue4: number;
  IsEncrypted: boolean;
  ModuleName?: string;
  ModulePath?: string;
  ModuleValue?: string;
  StringValue1?: string;
  StringValue2?: string;
}

export interface FriendPersona {
  iconIndex: number;
  level: number;
  name?: string;
  originalName?: string;
  personaId: number;
  presence?: number;
  socialNetwork: number;
  userId: number;
}

export interface FriendResult {
  persona?: FriendPersona;
  result: number;
}

export interface GenericCommerceResult {
  CommerceItems?: ArrayOfCommerceItemTrans;
  InvalidBasket?: InvalidBasketTrans;
  InventoryItems?: ArrayOfInventoryItemTrans;
  PurchasedCars?: ArrayOfOwnedCarTrans;
  Status?: CommerceResultStatus;
  Wallets?: ArrayOfWalletTrans;
}

export interface HardwareInfo {
  availableMem: number;
  cpuBrand?: string;
  cpuid0?: string;
  cpuid1_0: number;
  cpuid1_1: number;
  cpuid1_2: number;
  cpuid1_3: number;
  deviceID: number;
  excpuid1_0: number;
  excpuid1_1: number;
  excpuid1_2: number;
  excpuid1_3: number;
  gpuDescription?: string;
  gpuDriverBuild: number;
  gpuDriverSubversion: number;
  gpuDriverVersion: number;
  gpuMemory: number;
  gpuProduct: number;
  osBuildNumber: number;
  osMajorVersion: number;
  osMinorVersion: number;
  physicalCores: number;
  platformID: number;
  processAffinityMask: number;
  servicePack?: string;
  systemAffinityMask: number;
  totalMemory: number;
  userID: number;
  vendorID: number;
}

export interface HeartBeat {
  MetagameFlags: number;
  enabledBitField: number;
}

export interface InvalidBasketItemTrans {
  Index: number;
  Reason: number;
}

export interface InvalidBasketTrans {
  Basket?: BasketTrans;
  InvalidItems?: ArrayOfInvalidBasketItemTrans;
}

export interface InventoryItemTrans {
  EntitlementTag?: string;
  ExpirationDate?: string;
  Hash: number;
  InventoryId: number;
  ProductId?: string;
  RemainingUseCount: number;
  ResellPrice: number;
  Status?: string;
  StringHash?: string;
  VirtualItemType?: string;
}

export interface InventoryTrans {
  InventoryItems?: ArrayOfInventoryItemTrans;
  PerformancePartsCapacity: number;
  PerformancePartsUsedSlotCount: number;
  SkillModPartsCapacity: number;
  SkillModPartsUsedSlotCount: number;
  VisualPartsCapacity: number;
  VisualPartsUsedSlotCount: number;
}

export interface LevelGiftDefinition {
  Boost: number;
  Level: number;
  LevelGiftId: number;
}

export interface LobbyCountdown {
  EventId: number;
  IsWaiting: boolean;
  LobbyCountdownInMilliseconds: number;
  LobbyId: number;
  LobbyStuckDurationInMilliseconds: number;
}

export interface LobbyEntrantAdded {
  GridIndex: number;
  Heat: number;
  Level: number;
  PersonaId: number;
  State?: LobbyEntrantState;
  LobbyId: number;
}

export interface LobbyEntrantInfo {
  GridIndex: number;
  Heat: number;
  Level: number;
  PersonaId: number;
  State?: LobbyEntrantState;
}

export interface LobbyEntrantRemoved {
  LobbyId: number;
  PersonaId: number;
}

export interface LobbyInfo {
  Countdown?: LobbyCountdown;
  Entrants?: ArrayOfLobbyEntrantInfo;
  EventId: number;
  IsInviteEnabled: boolean;
  LobbyId: number;
  LobbyInviteId: number;
}

export interface LoginAnnouncementDefinition {
  Context?: LoginAnnouncementContext;
  Id: number;
  ImageChecksum: number;
  ImageUrl?: string;
  Target?: string;
  Type?: LoginAnnouncementType;
}

export interface LoginAnnouncementsDefinition {
  Announcements?: ArrayOfLoginAnnouncementDefinition;
  ImagesPath?: string;
}

export interface LoginStatusVO {
  UserId?: number;
  LoginToken?: string;
  Description?: string;
  Ban?: LoginStatusVOBan;
}

export interface LoginStatusVOBan {
  Reason?: string;
  Expires?: string;
}

export interface LuckyDrawBox {
  IsValid: boolean;
  LocalizationString?: string;
  LuckyDrawSetCategoryId: number;
}

export interface LuckyDrawInfo {
  Boxes?: ArrayOfLuckyDrawBox;
  CardDeck?: string;
  CurrentStreak: number;
  IsStreakBroken: boolean;
  Items?: ArrayOfLuckyDrawItem;
  NumBoxAnimations: number;
  NumCards: number;
}

export interface LuckyDrawItem {
  Description?: string;
  Hash: number;
  Icon?: string;
  RemainingUseCount: number;
  ResellPrice: number;
  VirtualItem?: string;
  VirtualItemType?: string;
  WasSold: boolean;
}

export interface NewsArticleTrans {
  ExpiryTime?: Date;
  Filters: number;
  IconType: number;
  LongText_HALId?: string;
  NewsId: number;
  Parameters?: string;
  PersonaId: number;
  ShortText_HALId?: string;
  Sticky: number;
  Timestamp: bigint;
  Type: number;
}

export interface OwnedCarTrans {
  CustomCar?: CustomCarTrans;
  Durability: number;
  ExpirationDate?: Date;
  Heat: number;
  Id: number;
  OwnershipType?: string;
}

export interface PerformancePartTrans {
  PerformancePartAttribHash: number;
}

export interface PersonaBase {
  Badges?: ArrayOfBadgePacket;
  IconIndex: number;
  Level: number;
  Motto?: string;
  Name?: string;
  PersonaId: number;
  Presence?: number;
  Score: number;
  UserId: number;
}

export interface PersonaCCar {
  CCID: number;
  Durability: number;
  Heat: number;
  IsDefault: boolean;
  PersonaId: number;
}

export interface PersonaFriendsList {
  friendPersona?: ArrayOfFriendPersona;
}

export interface PersonaIdArray {
  PersonaIds?: ArrayOfLong;
}

export interface PersonaMotto {
  message?: string;
  personaId: number;
}

export interface PersonaPresence {
  personaId: number;
  presence?: number;
  userId: number;
}

export interface ProductTrans {
  BundleItems?: ArrayOfProductTrans;
  CategoryId?: string;
  Currency?: string;
  Description?: string;
  DurationMinute: number;
  Hash: number;
  Icon?: string;
  Level: number;
  LongDescription?: string;
  Price: number;
  Priority: number;
  ProductId?: string;
  ProductTitle?: string;
  ProductType?: string;
  SecondaryIcon?: string;
  UseCount: number;
  VisualStyle?: string;
  WebIcon?: string;
  WebLocation?: string;
}

export interface ProfileData {
  Badges?: ArrayOfBadgePacket;
  Boost: number;
  Cash: number;
  IconIndex: number;
  Level: number;
  Motto?: string;
  Name?: string;
  PercentToLevel: number;
  PersonaId: number;
  Rating: number;
  Rep: number;
  RepAtCurrentLevel: number;
  Score: number;
  ccar?: ArrayOfPersonaCCar;
}

export interface PursuitArbitrationPacket {
  AlternateEventDurationInMilliseconds: number;
  CarId: number;
  EventDurationInMilliseconds: number;
  FinishReason: number;
  FraudDetectionInfo?: FraudDetection;
  HacksDetected: number;
  PhysicsMetrics?: ClientPhysicsMetrics;
  Rank: number;
  Response?: SecurityResponse;
  CopsDeployed: number;
  CopsDisabled: number;
  CopsRammed: number;
  CostToState: number;
  Heat: number;
  Infractions: number;
  LongestJumpDurationInMilliseconds: number;
  RoadBlocksDodged: number;
  SpikeStripsDodged: number;
  SumOfJumpsDurationInMilliseconds: number;
  TopSpeed: number;
}

export interface PursuitEventResult {
  Accolades?: Accolades;
  Durability: number;
  EventId: number;
  EventSessionId: number;
  ExitPath?: ExitPath;
  InviteLifetimeInMilliseconds: number;
  LobbyInviteId: number;
  PersonaId: number;
  Heat: number;
}

export interface RegionInfo {
  CountdownProposalInMilliseconds: number;
  DirectConnectTimeoutInMilliseconds: number;
  DropOutTimeInMilliseconds: number;
  EventLoadTimeoutInMilliseconds: number;
  HeartbeatIntervalInMilliseconds: number;
  UdpRelayBandwidthInBps: number;
  UdpRelayTimeoutInMilliseconds: number;
}

export interface Reward {
  Rep: number;
  Tokens: number;
}

export interface RewardPart {
  RepPart: number;
  RewardCategory?: EnumRewardCategory;
  RewardType?: EnumRewardType;
  TokenPart: number;
}

export interface RouteArbitrationPacket {
  AlternateEventDurationInMilliseconds: number;
  CarId: number;
  EventDurationInMilliseconds: number;
  FinishReason: number;
  FraudDetectionInfo?: FraudDetection;
  HacksDetected: number;
  PhysicsMetrics?: ClientPhysicsMetrics;
  Rank: number;
  Response?: SecurityResponse;
  BestLapDurationInMilliseconds: number;
  FractionCompleted: number;
  LongestJumpDurationInMilliseconds: number;
  NumberOfCollisions: number;
  PerfectStart: number;
  SumOfJumpsDurationInMilliseconds: number;
  TopSpeed: number;
}

export interface RouteEntrantResult {
  EventDurationInMilliseconds: number;
  EventSessionId: number;
  FinishReason: number;
  PersonaId: number;
  Ranking: number;
  BestLapDurationInMilliseconds: number;
  TopSpeed: number;
}

export interface RouteEventResult {
  Accolades?: Accolades;
  Durability: number;
  EventId: number;
  EventSessionId: number;
  ExitPath?: ExitPath;
  InviteLifetimeInMilliseconds: number;
  LobbyInviteId: number;
  PersonaId: number;
  Entrants?: ArrayOfRouteEntrantResult;
}

export interface SecurityChallenge {
  ChallengeId?: string;
  LeftSize: number;
  Pattern?: string;
  RightSize: number;
}

export interface SecurityResponse {
  ChallengeId?: string;
  Result: number;
}

export interface SessionInfo {
  Challenge?: SecurityChallenge;
  EventId: number;
  SessionId: number;
}

export interface SkillModPartTrans {
  IsFixed: boolean;
  SkillModPartAttribHash: number;
}

export interface SocialNetworkInfo {
  facebookName?: string;
}

export interface SocialSettings {
  AppearOffline: boolean;
  DeclineGroupInvite: number;
  DeclineIncommingFriendRequests: boolean;
  DeclinePrivateInvite: number;
  HideOfflineFriends: boolean;
  ShowNewsOnSignIn: boolean;
  ShowOnlyPlayersInSameChatChannel: boolean;
}

export interface SystemInfo {
  Branch?: string;
  ChangeList?: string;
  ClientVersion?: string;
  ClientVersionCheck: boolean;
  Deployed?: string;
  EntitlementsToDownload: boolean;
  ForcePermanentSession: boolean;
  JidPrepender?: string;
  LauncherServiceUrl?: string;
  NucleusNamespace?: string;
  NucleusNamespaceWeb?: string;
  PersonaCacheTimeout: number;
  PortalDomain?: string;
  PortalSecureDomain?: string;
  PortalStoreFailurePage?: string;
  PortalTimeOut?: string;
  ShardName?: string;
  Time?: Date;
  Version?: string;
}

export interface TeamEscapeArbitrationPacket {
  AlternateEventDurationInMilliseconds: number;
  CarId: number;
  EventDurationInMilliseconds: number;
  FinishReason: number;
  FraudDetectionInfo?: FraudDetection;
  HacksDetected: number;
  PhysicsMetrics?: ClientPhysicsMetrics;
  Rank: number;
  Response?: SecurityResponse;
  BustedCount: number;
  CopsDeployed: number;
  CopsDisabled: number;
  CopsRammed: number;
  CostToState: number;
  DistanceToFinish: number;
  FractionCompleted: number;
  Infractions: number;
  LongestJumpDurationInMilliseconds: number;
  NumberOfCollisions: number;
  PerfectStart: number;
  RoadBlocksDodged: number;
  SpikeStripsDodged: number;
  SumOfJumpsDurationInMilliseconds: number;
  TopSpeed: number;
}

export interface TeamEscapeEntrantResult {
  EventDurationInMilliseconds: number;
  EventSessionId: number;
  FinishReason: number;
  PersonaId: number;
  Ranking: number;
  DistanceToFinish: number;
  FractionCompleted: number;
}

export interface TeamEscapeEventResult {
  Accolades?: Accolades;
  Durability: number;
  EventId: number;
  EventSessionId: number;
  ExitPath?: ExitPath;
  InviteLifetimeInMilliseconds: number;
  LobbyInviteId: number;
  PersonaId: number;
  Entrants?: ArrayOfTeamEscapeEntrantResult;
}

export interface TreasureHuntEventSession {
  CoinsCollected: number;
  IsStreakBroken: boolean;
  NumCoins: number;
  Seed: number;
  Streak: number;
}

export interface UdpRelayCryptoTicket {
  CryptoTicket?: string;
  SessionKey?: string;
  TicketIv?: string;
}

export interface UdpRelayInfo {
  Host?: string;
  Port: number;
}

export interface User {
  address1?: string;
  address2?: string;
  country?: string;
  dateCreated?: string;
  dob?: string;
  email?: string;
  emailStatus?: string;
  firstName?: string;
  fullGameAccess: boolean;
  gender?: string;
  idDigits?: string;
  isComplete: boolean;
  landlinePhone?: string;
  language?: string;
  lastAuthDate?: string;
  lastName?: string;
  mobile?: string;
  nickname?: string;
  postalCode?: string;
  realName?: string;
  reasonCode?: string;
  remoteUserId: number;
  securityToken?: string;
  starterPackEntitlementTag?: string;
  status?: string;
  subscribeMsg: boolean;
  tosVersion?: string;
  userId: number;
  username?: string;
}

export interface UserInfo {
  defaultPersonaIdx: number;
  personas?: ArrayOfProfileData;
  user?: User;
}

export interface UserSettings {
  CarCacheAgeLimit: number;
  IsRaceNowEnabled: boolean;
  MaxCarCacheSize: number;
  MinRaceNowLevel: number;
  VoipAvailable: boolean;
  activatedHolidaySceneryGroups?: ArrayOfString;
  activeHolidayIds?: ArrayOfLong;
  disactivatedHolidaySceneryGroups?: ArrayOfString;
  firstTimeLogin: boolean;
  maxLevel: number;
  starterPackApplied: boolean;
  userId: number;
}

export interface Vector3 {
  X: number;
  Y: number;
  Z: number;
}

export interface VisualPartTrans {
  PartHash: number;
  SlotHash: number;
}

export interface WalletTrans {
  Balance: number;
  Currency?: string;
}

export interface XMPP_CryptoTicketsType {
  P2PCryptoTicket: XMPP_P2PCryptoTicketType[];
}

export interface XMPP_DragEntrantResultType {
  EventDurationInMilliseconds?: number;
  EventSessionId?: number;
  FinishReason?: number;
  PersonaId?: number;
  Ranking?: number;
  TopSpeed?: number;
}

export interface XMPP_EventSessionType {
  Challenge?: ChallengeType;
  EventId: number;
  SessionId: number;
}

export interface XMPP_EventTimedOutType {
  EventSessionId?: number;
}

export interface XMPP_EventTimingOutType {
  EventSessionId?: number;
  TimeInMilliseconds?: number;
}

export interface XMPP_FriendPersonaType {
  iconIndex: number;
  level: number;
  name?: string;
  originalName?: string;
  personaId: number;
  presence?: number;
  socialNetwork: number;
  userId: number;
}

export interface XMPP_LobbyInviteType {
  EventId: number;
  InviteLifetimeInMilliseconds: number;
  InvitedByPersonaId: number;
  IsPrivate: boolean;
  LobbyInviteId: number;
}

export interface XMPP_LobbyLaunchedType {
  CryptoTickets?: XMPP_CryptoTicketsType;
  Entrants?: Entrants;
  EventSession?: XMPP_EventSessionType;
  IsNewRelayServer: boolean;
  LobbyId: number;
  UdpRelayHost?: string;
  UdpRelayPort: number;
}

export interface XMPP_P2PCryptoTicketType {
  PersonaId: number;
  SessionKey?: string;
}

export interface XMPP_PowerupActivatedType {
  Count?: number;
  Id?: number;
  PersonaId?: number;
  TargetPersonaId?: number;
}

export interface XMPP_ResponseTypeAchievementsAwarded {
  status: number;
  ticket: number;
  AchievementsAwarded?: AchievementsAwarded;
}

export interface XMPP_ResponseTypeDragEntrantResult {
  status?: number;
  ticket?: number;
  DragEntrantResult?: XMPP_DragEntrantResultType;
}

export interface XMPP_ResponseTypeEntrantAdded {
  status: number;
  ticket: number;
  LobbyEntrantAdded?: LobbyEntrantAdded;
}

export interface XMPP_ResponseTypeEntrantRemoved {
  status: number;
  ticket: number;
  LobbyEntrantRemoved?: LobbyEntrantRemoved;
}

export interface XMPP_ResponseTypeEventTimedOut {
  status: number;
  ticket: number;
  EventTimedOut?: XMPP_EventTimedOutType;
}

export interface XMPP_ResponseTypeEventTimingOut {
  status: number;
  ticket: number;
  EventTimingOut?: XMPP_EventTimingOutType;
}

export interface XMPP_ResponseTypeLobbyInvite {
  status: number;
  ticket: number;
  LobbyInvite?: XMPP_LobbyInviteType;
}

export interface XMPP_ResponseTypeLobbyLaunched {
  status: number;
  ticket: number;
  LobbyLaunched?: XMPP_LobbyLaunchedType;
}

export interface XMPP_ResponseTypePersonaBase {
  status: number;
  ticket: number;
  PersonaBase?: PersonaBase;
}

export interface XMPP_ResponseTypePowerupActivated {
  status: number;
  ticket: number;
  PowerupActivated?: XMPP_PowerupActivatedType;
}

export interface XMPP_ResponseTypeRouteEntrantResult {
  status?: number;
  ticket?: number;
  RouteEntrantResult?: XMPP_RouteEntrantResultType;
}

export interface XMPP_ResponseTypeTeamEscapeEntrantResult {
  status?: number;
  ticket?: number;
  TeamEscapeEntrantResult?: XMPP_TeamEscapeEntrantResultType;
}

export interface XMPP_RouteEntrantResultType {
  EventDurationInMilliseconds?: number;
  EventSessionId?: number;
  FinishReason?: number;
  PersonaId?: number;
  Ranking?: number;
  BestLapDurationInMilliseconds?: number;
  TopSpeed?: number;
}

export interface XMPP_TeamEscapeEntrantResultType {
  EventDurationInMilliseconds?: number;
  EventSessionId?: number;
  FinishReason?: number;
  PersonaId?: number;
  Ranking?: number;
  DistanceToFinish?: number;
  FractionCompleted?: number;
}

export interface XmlTypes {
  Accolades: Accolades;
  AchievementAwarded: AchievementAwarded;
  AchievementDefinitionPacket: AchievementDefinitionPacket;
  AchievementProgress: AchievementProgress;
  AchievementRankPacket: AchievementRankPacket;
  AchievementRewards: AchievementRewards;
  AchievementsAwarded: AchievementsAwarded;
  AchievementsPacket: AchievementsPacket;
  ArbitrationPacket: ArbitrationPacket;
  ArrayOfAchievementDefinitionPacket: ArrayOfAchievementDefinitionPacket;
  ArrayOfAchievementRankPacket: ArrayOfAchievementRankPacket;
  ArrayOfBadgeDefinitionPacket: ArrayOfBadgeDefinitionPacket;
  ArrayOfBadgePacket: ArrayOfBadgePacket;
  ArrayOfBasicBlockPlayerInfo: ArrayOfBasicBlockPlayerInfo;
  ArrayOfBasketItemTrans: ArrayOfBasketItemTrans;
  ArrayOfCarClass: ArrayOfCarClass;
  ArrayOfCategoryTrans: ArrayOfCategoryTrans;
  ArrayOfChatRoom: ArrayOfChatRoom;
  ArrayOfClientConfig: ArrayOfClientConfig;
  ArrayOfCommerceItemTrans: ArrayOfCommerceItemTrans;
  ArrayOfCustomPaintTrans: ArrayOfCustomPaintTrans;
  ArrayOfCustomVinylTrans: ArrayOfCustomVinylTrans;
  ArrayOfDragEntrantResult: ArrayOfDragEntrantResult;
  ArrayOfEntitlementItemTrans: ArrayOfEntitlementItemTrans;
  ArrayOfEventDefinition: ArrayOfEventDefinition;
  ArrayOfFriendPersona: ArrayOfFriendPersona;
  ArrayOfInt: ArrayOfInt;
  ArrayOfInvalidBasketItemTrans: ArrayOfInvalidBasketItemTrans;
  ArrayOfInventoryItemTrans: ArrayOfInventoryItemTrans;
  ArrayOfLevelGiftDefinition: ArrayOfLevelGiftDefinition;
  ArrayOfLobbyEntrantInfo: ArrayOfLobbyEntrantInfo;
  ArrayOfLoginAnnouncementDefinition: ArrayOfLoginAnnouncementDefinition;
  ArrayOfLong: ArrayOfLong;
  ArrayOfLuckyDrawBox: ArrayOfLuckyDrawBox;
  ArrayOfLuckyDrawItem: ArrayOfLuckyDrawItem;
  ArrayOfNewsArticleTrans: ArrayOfNewsArticleTrans;
  ArrayOfOwnedCarTrans: ArrayOfOwnedCarTrans;
  ArrayOfPerformancePartTrans: ArrayOfPerformancePartTrans;
  ArrayOfPersonaBase: ArrayOfPersonaBase;
  ArrayOfPersonaCCar: ArrayOfPersonaCCar;
  ArrayOfProductTrans: ArrayOfProductTrans;
  ArrayOfProfileData: ArrayOfProfileData;
  ArrayOfRewardPart: ArrayOfRewardPart;
  ArrayOfRouteEntrantResult: ArrayOfRouteEntrantResult;
  ArrayOfSkillModPartTrans: ArrayOfSkillModPartTrans;
  ArrayOfString: ArrayOfString;
  ArrayOfTeamEscapeEntrantResult: ArrayOfTeamEscapeEntrantResult;
  ArrayOfUdpRelayInfo: ArrayOfUdpRelayInfo;
  ArrayOfVisualPartTrans: ArrayOfVisualPartTrans;
  ArrayOfWalletTrans: ArrayOfWalletTrans;
  BadgeBundle: BadgeBundle;
  BadgeDefinitionPacket: BadgeDefinitionPacket;
  BadgeInput: BadgeInput;
  BadgePacket: BadgePacket;
  BasicBlockPlayerInfo: BasicBlockPlayerInfo;
  BasketItemTrans: BasketItemTrans;
  BasketTrans: BasketTrans;
  BlockPlayerMsg: BlockPlayerMsg;
  CarClass: CarClass;
  CarSlotInfoTrans: CarSlotInfoTrans;
  CategoryTrans: CategoryTrans;
  ChallengeType: ChallengeType;
  ChatRoom: ChatRoom;
  ChatServer: ChatServer;
  ClientConfig: ClientConfig;
  ClientConfigTrans: ClientConfigTrans;
  ClientLog: ClientLog;
  ClientPhysicsMetrics: ClientPhysicsMetrics;
  ClientServerCryptoTicket: ClientServerCryptoTicket;
  CommerceItemTrans: CommerceItemTrans;
  CommerceResultTrans: CommerceResultTrans;
  CommerceSessionResultTrans: CommerceSessionResultTrans;
  CommerceSessionTrans: CommerceSessionTrans;
  CustomCarTrans: CustomCarTrans;
  CustomPaintTrans: CustomPaintTrans;
  CustomVinylTrans: CustomVinylTrans;
  DragArbitrationPacket: DragArbitrationPacket;
  DragEntrantResult: DragEntrantResult;
  DragEventResult: DragEventResult;
  EngineExceptionTrans: EngineExceptionTrans;
  EngineInnerExceptionTrans: EngineInnerExceptionTrans;
  EntitlementItemTrans: EntitlementItemTrans;
  EntitlementTrans: EntitlementTrans;
  EntrantResult: EntrantResult;
  Entrants: Entrants;
  EventDefinition: EventDefinition;
  EventResult: EventResult;
  EventsPacket: EventsPacket;
  FraudConfig: FraudConfig;
  FraudDetection: FraudDetection;
  FriendPersona: FriendPersona;
  FriendResult: FriendResult;
  GenericCommerceResult: GenericCommerceResult;
  HardwareInfo: HardwareInfo;
  HeartBeat: HeartBeat;
  InvalidBasketItemTrans: InvalidBasketItemTrans;
  InvalidBasketTrans: InvalidBasketTrans;
  InventoryItemTrans: InventoryItemTrans;
  InventoryTrans: InventoryTrans;
  LevelGiftDefinition: LevelGiftDefinition;
  LobbyCountdown: LobbyCountdown;
  LobbyEntrantAdded: LobbyEntrantAdded;
  LobbyEntrantInfo: LobbyEntrantInfo;
  LobbyEntrantRemoved: LobbyEntrantRemoved;
  LobbyInfo: LobbyInfo;
  LoginAnnouncementDefinition: LoginAnnouncementDefinition;
  LoginAnnouncementsDefinition: LoginAnnouncementsDefinition;
  LoginStatusVO: LoginStatusVO;
  LoginStatusVOBan: LoginStatusVOBan;
  LuckyDrawBox: LuckyDrawBox;
  LuckyDrawInfo: LuckyDrawInfo;
  LuckyDrawItem: LuckyDrawItem;
  NewsArticleTrans: NewsArticleTrans;
  OwnedCarTrans: OwnedCarTrans;
  PerformancePartTrans: PerformancePartTrans;
  PersonaBase: PersonaBase;
  PersonaCCar: PersonaCCar;
  PersonaFriendsList: PersonaFriendsList;
  PersonaIdArray: PersonaIdArray;
  PersonaMotto: PersonaMotto;
  PersonaPresence: PersonaPresence;
  ProductTrans: ProductTrans;
  ProfileData: ProfileData;
  PursuitArbitrationPacket: PursuitArbitrationPacket;
  PursuitEventResult: PursuitEventResult;
  RegionInfo: RegionInfo;
  Reward: Reward;
  RewardPart: RewardPart;
  RouteArbitrationPacket: RouteArbitrationPacket;
  RouteEntrantResult: RouteEntrantResult;
  RouteEventResult: RouteEventResult;
  SecurityChallenge: SecurityChallenge;
  SecurityResponse: SecurityResponse;
  SessionInfo: SessionInfo;
  SkillModPartTrans: SkillModPartTrans;
  SocialNetworkInfo: SocialNetworkInfo;
  SocialSettings: SocialSettings;
  SystemInfo: SystemInfo;
  TeamEscapeArbitrationPacket: TeamEscapeArbitrationPacket;
  TeamEscapeEntrantResult: TeamEscapeEntrantResult;
  TeamEscapeEventResult: TeamEscapeEventResult;
  TreasureHuntEventSession: TreasureHuntEventSession;
  UdpRelayCryptoTicket: UdpRelayCryptoTicket;
  UdpRelayInfo: UdpRelayInfo;
  User: User;
  UserInfo: UserInfo;
  UserSettings: UserSettings;
  Vector3: Vector3;
  VisualPartTrans: VisualPartTrans;
  WalletTrans: WalletTrans;
  XMPP_CryptoTicketsType: XMPP_CryptoTicketsType;
  XMPP_DragEntrantResultType: XMPP_DragEntrantResultType;
  XMPP_EventSessionType: XMPP_EventSessionType;
  XMPP_EventTimedOutType: XMPP_EventTimedOutType;
  XMPP_EventTimingOutType: XMPP_EventTimingOutType;
  XMPP_FriendPersonaType: XMPP_FriendPersonaType;
  XMPP_LobbyInviteType: XMPP_LobbyInviteType;
  XMPP_LobbyLaunchedType: XMPP_LobbyLaunchedType;
  XMPP_P2PCryptoTicketType: XMPP_P2PCryptoTicketType;
  XMPP_PowerupActivatedType: XMPP_PowerupActivatedType;
  XMPP_ResponseTypeAchievementsAwarded: XMPP_ResponseTypeAchievementsAwarded;
  XMPP_ResponseTypeDragEntrantResult: XMPP_ResponseTypeDragEntrantResult;
  XMPP_ResponseTypeEntrantAdded: XMPP_ResponseTypeEntrantAdded;
  XMPP_ResponseTypeEntrantRemoved: XMPP_ResponseTypeEntrantRemoved;
  XMPP_ResponseTypeEventTimedOut: XMPP_ResponseTypeEventTimedOut;
  XMPP_ResponseTypeEventTimingOut: XMPP_ResponseTypeEventTimingOut;
  XMPP_ResponseTypeLobbyInvite: XMPP_ResponseTypeLobbyInvite;
  XMPP_ResponseTypeLobbyLaunched: XMPP_ResponseTypeLobbyLaunched;
  XMPP_ResponseTypePersonaBase: XMPP_ResponseTypePersonaBase;
  XMPP_ResponseTypePowerupActivated: XMPP_ResponseTypePowerupActivated;
  XMPP_ResponseTypeRouteEntrantResult: XMPP_ResponseTypeRouteEntrantResult;
  XMPP_ResponseTypeTeamEscapeEntrantResult: XMPP_ResponseTypeTeamEscapeEntrantResult;
  XMPP_RouteEntrantResultType: XMPP_RouteEntrantResultType;
  XMPP_TeamEscapeEntrantResultType: XMPP_TeamEscapeEntrantResultType;
}

export type XmlTypeName = keyof XmlTypes;

export const xmlEnums: Record<string, readonly string[]> = {
  AchievementState: ['Locked', 'InProgress', 'RewardWaiting', 'Completed'],
  CommerceResultStatus: ['Success', 'Fail_InvalidBasket', 'Fail_InsufficientFunds', 'Fail_InsufficientCarSlots', 'Fail_MaxStackOrRentalLimit', 'Fail_InvalidPerformanceUpgrade', 'Fail_ItemNotAvailableStandalone', 'Fail_PersonaNotRightLevel', 'Fail_LockedProductNotAccessibleToThisUser', 'Fail_BoostTransactionsAreDisabled', 'Fail_InsufficientPerformancePartInventory', 'Fail_MaxAllowedPurchasesForThisProduct'],
  EnumRewardCategory: ['Base', 'Rank', 'Bonus', 'TeamBonus', 'Amplifier', 'Skill', 'Pursuit', 'Objective', 'SkillMod'],
  EnumRewardType: ['None', 'Busted', 'Evaded', 'RepAmplifier', 'TokenAmplifier', 'SkillMostWanted', 'SkillSocialite', 'SkillTycoon', 'SkillTerminator', 'HeatLevel', 'PursuitLength', 'Bounty', 'CopCarsDeployed', 'CopCarsRammed', 'CopCarsDisabled', 'RhinosDisabled', 'CostToState', 'RoadblocksDodged', 'SpikeStripsDodged', 'Infractions', 'LevelCap', 'EntitlementLevelCap', 'TopenCap', 'SafehouseReached', 'Finished', 'TimeBonus', 'Player1', 'Player2', 'Player3', 'Player4', 'StrikeFree', 'TeamStrikeBonus', 'PowerupBonus', 'SkillMod'],
  ExitPath: ['ExitToFreeroam', 'ExitToLobby'],
  FriendResultStatus: ['Success', 'CannotAddSelf', 'AlreadyFriends', 'CannotFindDriver', 'OurFriendsListIsFull', 'TargetFriendsListIsFull'],
  LobbyEntrantState: ['Unknown', 'InFreeRoam', 'InLobby', 'InEvent', 'InPostEvent'],
  LoginAnnouncementContext: ['NotApplicable', 'CarPurchase', 'CardsPack', 'PaintShop', 'PerformanceShop', 'AftermarketShop', 'VinylShop'],
  LoginAnnouncementType: ['ExternalLink', 'SafehouseProduct', 'ImageOnly', 'SafehouseProductNoButton', 'ExternalLinkNoButton'],
  StatConversion: ['None', 'FromMillisecondsToMinutes', 'FromSecondsToMinutes', 'FromCentimetersPerSecondToSpeed', 'FromMetersToDistance', 'FromNumberToCurrency'],
};

export const xmlClasses: Record<XmlTypeName, XmlClass> = {
  Accolades: {
    root: 'Accolades',
    fields: [
      { name: 'FinalRewards', type: 'Reward' },
      { name: 'HasLeveledUp', type: 'boolean', primitive: true },
      { name: 'LuckyDrawInfo', type: 'LuckyDrawInfo' },
      { name: 'OriginalRewards', type: 'Reward' },
      { name: 'RewardInfo', type: 'ArrayOfRewardPart' },
    ],
  },
  AchievementAwarded: {
    root: 'AchievementAwarded',
    fields: [
      { name: 'AchievedOn', type: 'string' },
      { name: 'Clip', type: 'string', default: 'AchievementFlasherBase' },
      { name: 'Description', type: 'string', default: '' },
      { name: 'Icon', type: 'string', default: '' },
      { name: 'Name', type: 'string', default: '' },
      { name: 'AchievementDefinitionId', type: 'long' },
      { name: 'AchievementRankId', type: 'long' },
      { name: 'ClipLengthInSeconds', type: 'float', primitive: true, default: 5 },
      { name: 'IsRare', type: 'boolean', primitive: true },
      { name: 'Points', type: 'int', primitive: true },
      { name: 'Rarity', type: 'float', primitive: true },
    ],
  },
  AchievementDefinitionPacket: {
    root: 'AchievementDefinitionPacket',
    fields: [
      { name: 'AchievementDefinitionId', type: 'int', primitive: true },
      { name: 'AchievementRanks', type: 'ArrayOfAchievementRankPacket' },
      { name: 'BadgeDefinitionId', type: 'int', primitive: true },
      { name: 'CanProgress', type: 'boolean', primitive: true },
      { name: 'CurrentValue', type: 'long', primitive: true },
      { name: 'IsVisible', type: 'boolean', primitive: true },
      { name: 'ProgressText', type: 'string' },
      { name: 'StatConversion', type: 'StatConversion' },
    ],
  },
  AchievementProgress: {
    root: 'AchievementProgress',
    fields: [
      { name: 'AchievementDefinitionId', type: 'long' },
      { name: 'CurrentValue', type: 'long', primitive: true },
    ],
  },
  AchievementRankPacket: {
    root: 'AchievementRankPacket',
    fields: [
      { name: 'AchievedOn', type: 'string' },
      { name: 'AchievementRankId', type: 'int', primitive: true },
      { name: 'IsRare', type: 'boolean', primitive: true },
      { name: 'Points', type: 'short', primitive: true },
      { name: 'Rank', type: 'short', primitive: true },
      { name: 'Rarity', type: 'float', primitive: true },
      { name: 'RewardDescription', type: 'string' },
      { name: 'RewardType', type: 'string' },
      { name: 'RewardVisualStyle', type: 'string' },
      { name: 'State', type: 'AchievementState' },
      { name: 'ThresholdValue', type: 'long', primitive: true },
    ],
  },
  AchievementRewards: {
    root: 'AchievementRewards',
    fields: [
      { name: 'CommerceItems', type: 'ArrayOfCommerceItemTrans' },
      { name: 'InvalidBasket', type: 'InvalidBasketTrans' },
      { name: 'InventoryItems', type: 'ArrayOfInventoryItemTrans' },
      { name: 'PurchasedCars', type: 'ArrayOfOwnedCarTrans' },
      { name: 'Status', type: 'CommerceResultStatus' },
      { name: 'Wallets', type: 'ArrayOfWalletTrans' },
      { name: 'AchievementRankId', type: 'long' },
      { name: 'VisualStyle', type: 'string' },
    ],
  },
  AchievementsAwarded: {
    root: 'AchievementsAwarded',
    fields: [
      { name: 'Achievements', type: 'AchievementAwarded', list: true, item: 'AchievementAwarded' },
      { name: 'Badges', type: 'BadgePacket', list: true, item: 'Badge' },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Progressed', type: 'AchievementProgress', list: true, item: 'AchievementProgress' },
      { name: 'Score', type: 'int', primitive: true },
    ],
  },
  AchievementsPacket: {
    root: 'AchievementsPacket',
    fields: [
      { name: 'Badges', type: 'ArrayOfBadgeDefinitionPacket' },
      { name: 'Definitions', type: 'ArrayOfAchievementDefinitionPacket' },
      { name: 'PersonaId', type: 'long', primitive: true },
    ],
  },
  ArbitrationPacket: {
    root: 'ArbitrationPacket',
    fields: [
      { name: 'AlternateEventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'CarId', type: 'long', primitive: true },
      { name: 'EventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'FinishReason', type: 'int', primitive: true },
      { name: 'FraudDetectionInfo', type: 'FraudDetection' },
      { name: 'HacksDetected', type: 'long', primitive: true },
      { name: 'PhysicsMetrics', type: 'ClientPhysicsMetrics' },
      { name: 'Rank', type: 'int', primitive: true },
      { name: 'Response', type: 'SecurityResponse' },
    ],
  },
  ArrayOfAchievementDefinitionPacket: {
    root: 'ArrayOfAchievementDefinitionPacket',
    fields: [
      { name: 'AchievementDefinitionPacket', type: 'AchievementDefinitionPacket', list: true },
    ],
  },
  ArrayOfAchievementRankPacket: {
    root: 'ArrayOfAchievementRankPacket',
    fields: [
      { name: 'AchievementRankPacket', type: 'AchievementRankPacket', list: true },
    ],
  },
  ArrayOfBadgeDefinitionPacket: {
    root: 'ArrayOfBadgeDefinitionPacket',
    fields: [
      { name: 'BadgeDefinitionPacket', type: 'BadgeDefinitionPacket', list: true },
    ],
  },
  ArrayOfBadgePacket: {
    root: 'ArrayOfBadgePacket',
    fields: [
      { name: 'BadgePacket', type: 'BadgePacket', list: true },
    ],
  },
  ArrayOfBasicBlockPlayerInfo: {
    root: 'ArrayOfBasicBlockPlayerInfo',
    fields: [
      { name: 'BasicBlockPlayerInfo', type: 'BasicBlockPlayerInfo', list: true },
    ],
  },
  ArrayOfBasketItemTrans: {
    root: 'ArrayOfBasketItemTrans',
    fields: [
      { name: 'BasketItemTrans', type: 'BasketItemTrans', list: true },
    ],
  },
  ArrayOfCarClass: {
    root: 'ArrayOfCarClass',
    fields: [
      { name: 'CarClass', type: 'CarClass', list: true },
    ],
  },
  ArrayOfCategoryTrans: {
    root: 'ArrayOfCategoryTrans',
    fields: [
      { name: 'CategoryTrans', type: 'CategoryTrans', list: true },
    ],
  },
  ArrayOfChatRoom: {
    root: 'ArrayOfChatRoom',
    fields: [
      { name: 'chatRoom', type: 'ChatRoom', list: true },
    ],
  },
  ArrayOfClientConfig: {
    root: 'ArrayOfClientConfig',
    fields: [
      { name: 'ClientConfig', type: 'ClientConfig', list: true },
    ],
  },
  ArrayOfCommerceItemTrans: {
    root: 'ArrayOfCommerceItemTrans',
    fields: [
      { name: 'CommerceItemTrans', type: 'CommerceItemTrans', list: true },
    ],
  },
  ArrayOfCustomPaintTrans: {
    root: 'ArrayOfCustomPaintTrans',
    fields: [
      { name: 'CustomPaintTrans', type: 'CustomPaintTrans', list: true },
    ],
  },
  ArrayOfCustomVinylTrans: {
    root: 'ArrayOfCustomVinylTrans',
    fields: [
      { name: 'CustomVinylTrans', type: 'CustomVinylTrans', list: true },
    ],
  },
  ArrayOfDragEntrantResult: {
    root: 'ArrayOfDragEntrantResult',
    fields: [
      { name: 'DragEntrantResult', type: 'DragEntrantResult', list: true },
    ],
  },
  ArrayOfEntitlementItemTrans: {
    root: 'ArrayOfEntitlementItemTrans',
    fields: [
      { name: 'EntitlementItemTrans', type: 'EntitlementItemTrans', list: true },
    ],
  },
  ArrayOfEventDefinition: {
    root: 'ArrayOfEventDefinition',
    fields: [
      { name: 'EventDefinition', type: 'EventDefinition', list: true },
    ],
  },
  ArrayOfFriendPersona: {
    root: 'ArrayOfFriendPersona',
    fields: [
      { name: 'FriendPersona', type: 'FriendPersona', list: true },
    ],
  },
  ArrayOfInt: {
    root: 'ArrayOfInt',
    fields: [
      { name: 'int', type: 'int', list: true },
    ],
  },
  ArrayOfInvalidBasketItemTrans: {
    root: 'ArrayOfInvalidBasketItemTrans',
    fields: [
      { name: 'InvalidBasketItemTrans', type: 'InvalidBasketItemTrans', list: true },
    ],
  },
  ArrayOfInventoryItemTrans: {
    root: 'ArrayOfInventoryItemTrans',
    fields: [
      { name: 'InventoryItemTrans', type: 'InventoryItemTrans', list: true },
    ],
  },
  ArrayOfLevelGiftDefinition: {
    root: 'ArrayOfLevelGiftDefinition',
    fields: [
      { name: 'LevelGiftDefinition', type: 'LevelGiftDefinition', list: true },
    ],
  },
  ArrayOfLobbyEntrantInfo: {
    root: 'ArrayOfLobbyEntrantInfo',
    fields: [
      { name: 'LobbyEntrantInfo', type: 'LobbyEntrantInfo', list: true },
    ],
  },
  ArrayOfLoginAnnouncementDefinition: {
    root: 'ArrayOfLoginAnnouncementDefinition',
    fields: [
      { name: 'LoginAnnouncementDefinition', type: 'LoginAnnouncementDefinition', list: true },
    ],
  },
  ArrayOfLong: {
    root: 'ArrayOfLong',
    fields: [
      { name: 'long', type: 'long', list: true },
    ],
  },
  ArrayOfLuckyDrawBox: {
    root: 'ArrayOfLuckyDrawBox',
    fields: [
      { name: 'LuckyDrawBox', type: 'LuckyDrawBox', list: true },
    ],
  },
  ArrayOfLuckyDrawItem: {
    root: 'ArrayOfLuckyDrawItem',
    fields: [
      { name: 'LuckyDrawItem', type: 'LuckyDrawItem', list: true },
    ],
  },
  ArrayOfNewsArticleTrans: {
    root: 'ArrayOfNewsArticleTrans',
    fields: [
      { name: 'NewsArticleTrans', type: 'NewsArticleTrans', list: true },
    ],
  },
  ArrayOfOwnedCarTrans: {
    root: 'ArrayOfOwnedCarTrans',
    fields: [
      { name: 'OwnedCarTrans', type: 'OwnedCarTrans', list: true },
    ],
  },
  ArrayOfPerformancePartTrans: {
    root: 'ArrayOfPerformancePartTrans',
    fields: [
      { name: 'PerformancePartTrans', type: 'PerformancePartTrans', list: true },
    ],
  },
  ArrayOfPersonaBase: {
    root: 'ArrayOfPersonaBase',
    fields: [
      { name: 'PersonaBase', type: 'PersonaBase', list: true },
    ],
  },
  ArrayOfPersonaCCar: {
    root: 'ArrayOfPersonaCCar',
    fields: [
      { name: 'PersonaCCar', type: 'PersonaCCar', list: true },
    ],
  },
  ArrayOfProductTrans: {
    root: 'ArrayOfProductTrans',
    fields: [
      { name: 'ProductTrans', type: 'ProductTrans', list: true },
    ],
  },
  ArrayOfProfileData: {
    root: 'ArrayOfProfileData',
    fields: [
      { name: 'ProfileData', type: 'ProfileData', list: true },
    ],
  },
  ArrayOfRewardPart: {
    root: 'ArrayOfRewardPart',
    fields: [
      { name: 'RewardPart', type: 'RewardPart', list: true },
    ],
  },
  ArrayOfRouteEntrantResult: {
    root: 'ArrayOfRouteEntrantResult',
    fields: [
      { name: 'RouteEntrantResult', type: 'RouteEntrantResult', list: true },
    ],
  },
  ArrayOfSkillModPartTrans: {
    root: 'ArrayOfSkillModPartTrans',
    fields: [
      { name: 'SkillModPartTrans', type: 'SkillModPartTrans', list: true },
    ],
  },
  ArrayOfString: {
    root: 'ArrayOfString',
    fields: [
      { name: 'string', type: 'string', list: true },
    ],
  },
  ArrayOfTeamEscapeEntrantResult: {
    root: 'ArrayOfTeamEscapeEntrantResult',
    fields: [
      { name: 'TeamEscapeEntrantResult', type: 'TeamEscapeEntrantResult', list: true },
    ],
  },
  ArrayOfUdpRelayInfo: {
    root: 'ArrayOfUdpRelayInfo',
    fields: [
      { name: 'UdpRelayInfo', type: 'UdpRelayInfo', list: true },
    ],
  },
  ArrayOfVisualPartTrans: {
    root: 'ArrayOfVisualPartTrans',
    fields: [
      { name: 'VisualPartTrans', type: 'VisualPartTrans', list: true },
    ],
  },
  ArrayOfWalletTrans: {
    root: 'ArrayOfWalletTrans',
    fields: [
      { name: 'WalletTrans', type: 'WalletTrans', list: true },
    ],
  },
  BadgeBundle: {
    root: 'BadgeBundle',
    fields: [
      { name: 'Badges', type: 'BadgeInput', list: true, item: 'BadgeInput' },
    ],
  },
  BadgeDefinitionPacket: {
    root: 'BadgeDefinitionPacket',
    fields: [
      { name: 'Background', type: 'string' },
      { name: 'BadgeDefinitionId', type: 'int', primitive: true },
      { name: 'Border', type: 'string' },
      { name: 'Description', type: 'string' },
      { name: 'Icon', type: 'string' },
      { name: 'Name', type: 'string' },
    ],
  },
  BadgeInput: {
    root: 'BadgeInput',
    fields: [
      { name: 'BadgeDefinitionId', type: 'int', primitive: true },
      { name: 'SlotId', type: 'short', primitive: true },
    ],
  },
  BadgePacket: {
    root: 'BadgePacket',
    fields: [
      { name: 'AchievementRankId', type: 'int', primitive: true },
      { name: 'BadgeDefinitionId', type: 'int', primitive: true },
      { name: 'IsRare', type: 'boolean', primitive: true },
      { name: 'Rarity', type: 'float', primitive: true },
      { name: 'SlotId', type: 'short', primitive: true },
    ],
  },
  BasicBlockPlayerInfo: {
    root: 'BasicBlockPlayerInfo',
    fields: [
      { name: 'personaId', type: 'long', primitive: true },
      { name: 'userId', type: 'long', primitive: true },
    ],
  },
  BasketItemTrans: {
    root: 'BasketItemTrans',
    fields: [
      { name: 'ProductId', type: 'string' },
      { name: 'Quantity', type: 'int', primitive: true },
    ],
  },
  BasketTrans: {
    root: 'BasketTrans',
    fields: [
      { name: 'Items', type: 'ArrayOfBasketItemTrans' },
    ],
  },
  BlockPlayerMsg: {
    root: 'BlockPlayerMsg',
    fields: [
      { name: 'userId', type: 'long', primitive: true },
    ],
  },
  CarClass: {
    root: 'CarClass',
    fields: [
      { name: 'CarClassHash', type: 'int', primitive: true },
      { name: 'MaxRating', type: 'short', primitive: true },
      { name: 'MinRating', type: 'short', primitive: true },
    ],
  },
  CarSlotInfoTrans: {
    root: 'CarSlotInfoTrans',
    fields: [
      { name: 'CarsOwnedByPersona', type: 'ArrayOfOwnedCarTrans' },
      { name: 'DefaultOwnedCarIndex', type: 'int', primitive: true },
      { name: 'ObtainableSlots', type: 'ArrayOfProductTrans' },
      { name: 'OwnedCarSlotsCount', type: 'int', primitive: true },
    ],
  },
  CategoryTrans: {
    root: 'CategoryTrans',
    fields: [
      { name: 'CatalogVersion', type: 'int', primitive: true },
      { name: 'Categories', type: 'ArrayOfCategoryTrans' },
      { name: 'DisplayName', type: 'string' },
      { name: 'FilterType', type: 'int', primitive: true },
      { name: 'Icon', type: 'string' },
      { name: 'Id', type: 'string' },
      { name: 'LongDescription', type: 'string' },
      { name: 'Name', type: 'string' },
      { name: 'Priority', type: 'int', primitive: true },
      { name: 'Products', type: 'ArrayOfProductTrans' },
      { name: 'ShortDescription', type: 'string' },
      { name: 'ShowInNavigationPane', type: 'boolean', primitive: true },
      { name: 'ShowPromoPage', type: 'boolean', primitive: true },
      { name: 'WebIcon', type: 'string' },
    ],
  },
  ChallengeType: {
    root: 'ChallengeType',
    fields: [
      { name: 'ChallengeId', type: 'string' },
      { name: 'LeftSize', type: 'int', primitive: true },
      { name: 'Pattern', type: 'string' },
      { name: 'RightSize', type: 'int', primitive: true },
    ],
  },
  ChatRoom: {
    root: 'chatRoom',
    fields: [
      { name: 'channelCount', type: 'int', primitive: true },
      { name: 'longName', type: 'string' },
      { name: 'shortName', type: 'string' },
    ],
  },
  ChatServer: {
    root: 'chatServer',
    fields: [
      { name: 'Rooms', type: 'ArrayOfChatRoom' },
      { name: 'ip', type: 'string' },
      { name: 'port', type: 'int', primitive: true },
      { name: 'prefix', type: 'string' },
    ],
  },
  ClientConfig: {
    root: 'ClientConfig',
    fields: [
      { name: 'group', type: 'string' },
      { name: 'level', type: 'long', primitive: true },
    ],
  },
  ClientConfigTrans: {
    root: 'ClientConfigTrans',
    fields: [
      { name: 'clientConfigs', type: 'ArrayOfClientConfig' },
    ],
  },
  ClientLog: {
    root: 'ClientLog',
    fields: [
      { name: 'date', type: 'string' },
      { name: 'message', type: 'string' },
    ],
  },
  ClientPhysicsMetrics: {
    root: 'ClientPhysicsMetrics',
    fields: [
      { name: 'AccelerationAverage', type: 'float', primitive: true },
      { name: 'AccelerationMaximum', type: 'float', primitive: true },
      { name: 'AccelerationMedian', type: 'float', primitive: true },
      { name: 'SpeedAverage', type: 'float', primitive: true },
      { name: 'SpeedMaximum', type: 'float', primitive: true },
      { name: 'SpeedMedian', type: 'float', primitive: true },
    ],
  },
  ClientServerCryptoTicket: {
    root: 'ClientServerCryptoTicket',
    fields: [
      { name: 'CryptoTicket', type: 'string' },
      { name: 'SessionKey', type: 'string' },
      { name: 'TicketIv', type: 'string' },
    ],
  },
  CommerceItemTrans: {
    root: 'CommerceItemTrans',
    fields: [
      { name: 'Hash', type: 'int', primitive: true },
      { name: 'Title', type: 'string' },
    ],
  },
  CommerceResultTrans: {
    root: 'CommerceResultTrans',
    fields: [
      { name: 'CommerceItems', type: 'ArrayOfCommerceItemTrans' },
      { name: 'InvalidBasket', type: 'InvalidBasketTrans' },
      { name: 'InventoryItems', type: 'ArrayOfInventoryItemTrans' },
      { name: 'PurchasedCars', type: 'ArrayOfOwnedCarTrans' },
      { name: 'Status', type: 'CommerceResultStatus' },
      { name: 'Wallets', type: 'ArrayOfWalletTrans' },
    ],
  },
  CommerceSessionResultTrans: {
    root: 'CommerceSessionResultTrans',
    fields: [
      { name: 'InvalidBasket', type: 'InvalidBasketTrans' },
      { name: 'InventoryItems', type: 'ArrayOfInventoryItemTrans' },
      { name: 'Status', type: 'CommerceResultStatus' },
      { name: 'UpdatedCar', type: 'OwnedCarTrans' },
      { name: 'Wallets', type: 'ArrayOfWalletTrans' },
    ],
  },
  CommerceSessionTrans: {
    root: 'CommerceSessionTrans',
    fields: [
      { name: 'Basket', type: 'BasketTrans' },
      { name: 'EntitlementsToSell', type: 'EntitlementTrans' },
      { name: 'UpdatedCar', type: 'OwnedCarTrans' },
    ],
  },
  CustomCarTrans: {
    root: 'CustomCarTrans',
    fields: [
      { name: 'BaseCar', type: 'int', primitive: true },
      { name: 'CarClassHash', type: 'int', primitive: true },
      { name: 'Id', type: 'int', primitive: true },
      { name: 'IsPreset', type: 'boolean', primitive: true },
      { name: 'Level', type: 'int', primitive: true },
      { name: 'Name', type: 'string' },
      { name: 'Paints', type: 'ArrayOfCustomPaintTrans' },
      { name: 'PerformanceParts', type: 'ArrayOfPerformancePartTrans' },
      { name: 'PhysicsProfileHash', type: 'int', primitive: true },
      { name: 'Rating', type: 'int', primitive: true },
      { name: 'ResalePrice', type: 'float', primitive: true },
      { name: 'RideHeightDrop', type: 'float', primitive: true },
      { name: 'SkillModParts', type: 'ArrayOfSkillModPartTrans' },
      { name: 'SkillModSlotCount', type: 'int', primitive: true },
      { name: 'Version', type: 'int', primitive: true },
      { name: 'Vinyls', type: 'ArrayOfCustomVinylTrans' },
      { name: 'VisualParts', type: 'ArrayOfVisualPartTrans' },
    ],
  },
  CustomPaintTrans: {
    root: 'CustomPaintTrans',
    fields: [
      { name: 'Group', type: 'int', primitive: true },
      { name: 'Hue', type: 'int', primitive: true },
      { name: 'Sat', type: 'int', primitive: true },
      { name: 'Slot', type: 'int', primitive: true },
      { name: 'Var', type: 'int', primitive: true },
    ],
  },
  CustomVinylTrans: {
    root: 'CustomVinylTrans',
    fields: [
      { name: 'Hash', type: 'int', primitive: true },
      { name: 'Hue1', type: 'int', primitive: true },
      { name: 'Hue2', type: 'int', primitive: true },
      { name: 'Hue3', type: 'int', primitive: true },
      { name: 'Hue4', type: 'int', primitive: true },
      { name: 'Layer', type: 'int', primitive: true },
      { name: 'Mir', type: 'boolean', primitive: true },
      { name: 'Rot', type: 'int', primitive: true },
      { name: 'Sat1', type: 'int', primitive: true },
      { name: 'Sat2', type: 'int', primitive: true },
      { name: 'Sat3', type: 'int', primitive: true },
      { name: 'Sat4', type: 'int', primitive: true },
      { name: 'ScaleX', type: 'int', primitive: true },
      { name: 'ScaleY', type: 'int', primitive: true },
      { name: 'Shear', type: 'int', primitive: true },
      { name: 'TranX', type: 'int', primitive: true },
      { name: 'TranY', type: 'int', primitive: true },
      { name: 'Var1', type: 'int', primitive: true },
      { name: 'Var2', type: 'int', primitive: true },
      { name: 'Var3', type: 'int', primitive: true },
      { name: 'Var4', type: 'int', primitive: true },
    ],
  },
  DragArbitrationPacket: {
    root: 'DragArbitrationPacket',
    fields: [
      { name: 'AlternateEventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'CarId', type: 'long', primitive: true },
      { name: 'EventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'FinishReason', type: 'int', primitive: true },
      { name: 'FraudDetectionInfo', type: 'FraudDetection' },
      { name: 'HacksDetected', type: 'long', primitive: true },
      { name: 'PhysicsMetrics', type: 'ClientPhysicsMetrics' },
      { name: 'Rank', type: 'int', primitive: true },
      { name: 'Response', type: 'SecurityResponse' },
      { name: 'FractionCompleted', type: 'float', primitive: true },
      { name: 'LongestJumpDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'NumberOfCollisions', type: 'int', primitive: true },
      { name: 'PerfectStart', type: 'int', primitive: true },
      { name: 'SumOfJumpsDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'TopSpeed', type: 'float', primitive: true },
    ],
  },
  DragEntrantResult: {
    root: 'DragEntrantResult',
    fields: [
      { name: 'EventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'EventSessionId', type: 'long', primitive: true },
      { name: 'FinishReason', type: 'int', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Ranking', type: 'int', primitive: true },
      { name: 'TopSpeed', type: 'float', primitive: true },
    ],
  },
  DragEventResult: {
    root: 'DragEventResult',
    fields: [
      { name: 'Accolades', type: 'Accolades' },
      { name: 'Durability', type: 'int', primitive: true },
      { name: 'EventId', type: 'int', primitive: true },
      { name: 'EventSessionId', type: 'long', primitive: true },
      { name: 'ExitPath', type: 'ExitPath' },
      { name: 'InviteLifetimeInMilliseconds', type: 'int', primitive: true },
      { name: 'LobbyInviteId', type: 'long', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Entrants', type: 'ArrayOfDragEntrantResult' },
    ],
  },
  EngineExceptionTrans: {
    root: 'EngineExceptionTrans',
    fields: [
      { name: 'Description', type: 'string' },
      { name: 'ErrorCode', type: 'int', primitive: true },
      { name: 'InnerException', type: 'EngineInnerExceptionTrans' },
      { name: 'Message', type: 'string' },
      { name: 'StackTrace', type: 'string' },
    ],
  },
  EngineInnerExceptionTrans: {
    root: 'EngineInnerExceptionTrans',
    fields: [
      { name: 'Description', type: 'string' },
      { name: 'ErrorCode', type: 'int', primitive: true },
      { name: 'Message', type: 'string' },
      { name: 'StackTrace', type: 'string' },
    ],
  },
  EntitlementItemTrans: {
    root: 'EntitlementItemTrans',
    fields: [
      { name: 'EntitlementId', type: 'string' },
      { name: 'Quantity', type: 'int', primitive: true },
    ],
  },
  EntitlementTrans: {
    root: 'EntitlementTrans',
    fields: [
      { name: 'Items', type: 'ArrayOfEntitlementItemTrans' },
    ],
  },
  EntrantResult: {
    root: 'EntrantResult',
    fields: [
      { name: 'EventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'EventSessionId', type: 'long', primitive: true },
      { name: 'FinishReason', type: 'int', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Ranking', type: 'int', primitive: true },
    ],
  },
  Entrants: {
    root: 'Entrants',
    fields: [
      { name: 'LobbyEntrantInfo', type: 'LobbyEntrantInfo', list: true },
    ],
  },
  EventDefinition: {
    root: 'EventDefinition',
    fields: [
      { name: 'CarClassHash', type: 'int', primitive: true },
      { name: 'Coins', type: 'int', primitive: true },
      { name: 'EngagePoint', type: 'Vector3' },
      { name: 'EventId', type: 'int', primitive: true },
      { name: 'EventLocalization', type: 'int', primitive: true },
      { name: 'EventModeDescriptionLocalization', type: 'int', primitive: true },
      { name: 'EventModeIcon', type: 'string' },
      { name: 'EventModeId', type: 'int', primitive: true },
      { name: 'EventModeLocalization', type: 'int', primitive: true },
      { name: 'IsEnabled', type: 'boolean', primitive: true },
      { name: 'IsLocked', type: 'boolean', primitive: true },
      { name: 'Laps', type: 'int', primitive: true },
      { name: 'Length', type: 'float', primitive: true },
      { name: 'MaxClassRating', type: 'int', primitive: true },
      { name: 'MaxEntrants', type: 'int', primitive: true },
      { name: 'MaxLevel', type: 'int', primitive: true },
      { name: 'MinClassRating', type: 'int', primitive: true },
      { name: 'MinEntrants', type: 'int', primitive: true },
      { name: 'MinLevel', type: 'int', primitive: true },
      { name: 'RegionLocalization', type: 'int', primitive: true },
      { name: 'RewardModes', type: 'ArrayOfInt' },
      { name: 'TimeLimit', type: 'float', primitive: true },
      { name: 'TrackLayoutMap', type: 'string' },
      { name: 'TrackLocalization', type: 'int', primitive: true },
    ],
  },
  EventResult: {
    root: 'EventResult',
    fields: [
      { name: 'Accolades', type: 'Accolades' },
      { name: 'Durability', type: 'int', primitive: true },
      { name: 'EventId', type: 'int', primitive: true },
      { name: 'EventSessionId', type: 'long', primitive: true },
      { name: 'ExitPath', type: 'ExitPath' },
      { name: 'InviteLifetimeInMilliseconds', type: 'int', primitive: true },
      { name: 'LobbyInviteId', type: 'long', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
    ],
  },
  EventsPacket: {
    root: 'EventsPacket',
    fields: [
      { name: 'Events', type: 'ArrayOfEventDefinition' },
    ],
  },
  FraudConfig: {
    root: 'FraudConfig',
    fields: [
      { name: 'enabledBitField', type: 'int', primitive: true },
      { name: 'gameFileFreq', type: 'int', primitive: true },
      { name: 'moduleFreq', type: 'int', primitive: true },
      { name: 'startUpFreq', type: 'int', primitive: true },
      { name: 'userID', type: 'long', primitive: true },
    ],
  },
  FraudDetection: {
    root: 'FraudDetection',
    fields: [
      { name: 'Checksum', type: 'int', primitive: true },
      { name: 'IntValue1', type: 'int', primitive: true },
      { name: 'IntValue2', type: 'int', primitive: true },
      { name: 'IntValue3', type: 'int', primitive: true },
      { name: 'IntValue4', type: 'int', primitive: true },
      { name: 'IsEncrypted', type: 'boolean', primitive: true },
      { name: 'ModuleName', type: 'string' },
      { name: 'ModulePath', type: 'string' },
      { name: 'ModuleValue', type: 'string' },
      { name: 'StringValue1', type: 'string' },
      { name: 'StringValue2', type: 'string' },
    ],
  },
  FriendPersona: {
    root: 'FriendPersona',
    fields: [
      { name: 'iconIndex', type: 'int', primitive: true },
      { name: 'level', type: 'int', primitive: true },
      { name: 'name', type: 'string' },
      { name: 'originalName', type: 'string' },
      { name: 'personaId', type: 'long', primitive: true },
      { name: 'presence', type: 'long' },
      { name: 'socialNetwork', type: 'int', primitive: true },
      { name: 'userId', type: 'long', primitive: true },
    ],
  },
  FriendResult: {
    root: 'FriendResult',
    fields: [
      { name: 'persona', type: 'FriendPersona' },
      { name: 'result', type: 'int', primitive: true },
    ],
  },
  GenericCommerceResult: {
    root: 'GenericCommerceResult',
    fields: [
      { name: 'CommerceItems', type: 'ArrayOfCommerceItemTrans' },
      { name: 'InvalidBasket', type: 'InvalidBasketTrans' },
      { name: 'InventoryItems', type: 'ArrayOfInventoryItemTrans' },
      { name: 'PurchasedCars', type: 'ArrayOfOwnedCarTrans' },
      { name: 'Status', type: 'CommerceResultStatus' },
      { name: 'Wallets', type: 'ArrayOfWalletTrans' },
    ],
  },
  HardwareInfo: {
    root: 'HardwareInfo',
    fields: [
      { name: 'availableMem', type: 'long', primitive: true },
      { name: 'cpuBrand', type: 'string' },
      { name: 'cpuid0', type: 'string' },
      { name: 'cpuid1_0', type: 'long', primitive: true },
      { name: 'cpuid1_1', type: 'long', primitive: true },
      { name: 'cpuid1_2', type: 'long', primitive: true },
      { name: 'cpuid1_3', type: 'long', primitive: true },
      { name: 'deviceID', type: 'long', primitive: true },
      { name: 'excpuid1_0', type: 'long', primitive: true },
      { name: 'excpuid1_1', type: 'long', primitive: true },
      { name: 'excpuid1_2', type: 'long', primitive: true },
      { name: 'excpuid1_3', type: 'long', primitive: true },
      { name: 'gpuDescription', type: 'string' },
      { name: 'gpuDriverBuild', type: 'long', primitive: true },
      { name: 'gpuDriverSubversion', type: 'long', primitive: true },
      { name: 'gpuDriverVersion', type: 'long', primitive: true },
      { name: 'gpuMemory', type: 'long', primitive: true },
      { name: 'gpuProduct', type: 'long', primitive: true },
      { name: 'osBuildNumber', type: 'long', primitive: true },
      { name: 'osMajorVersion', type: 'long', primitive: true },
      { name: 'osMinorVersion', type: 'long', primitive: true },
      { name: 'physicalCores', type: 'long', primitive: true },
      { name: 'platformID', type: 'long', primitive: true },
      { name: 'processAffinityMask', type: 'long', primitive: true },
      { name: 'servicePack', type: 'string' },
      { name: 'systemAffinityMask', type: 'long', primitive: true },
      { name: 'totalMemory', type: 'long', primitive: true },
      { name: 'userID', type: 'long', primitive: true },
      { name: 'vendorID', type: 'long', primitive: true },
    ],
  },
  HeartBeat: {
    root: 'HeartBeat',
    fields: [
      { name: 'MetagameFlags', type: 'int', primitive: true },
      { name: 'enabledBitField', type: 'int', primitive: true },
    ],
  },
  InvalidBasketItemTrans: {
    root: 'InvalidBasketItemTrans',
    fields: [
      { name: 'Index', type: 'int', primitive: true },
      { name: 'Reason', type: 'int', primitive: true },
    ],
  },
  InvalidBasketTrans: {
    root: 'InvalidBasketTrans',
    fields: [
      { name: 'Basket', type: 'BasketTrans' },
      { name: 'InvalidItems', type: 'ArrayOfInvalidBasketItemTrans' },
    ],
  },
  InventoryItemTrans: {
    root: 'InventoryItemTrans',
    fields: [
      { name: 'EntitlementTag', type: 'string' },
      { name: 'ExpirationDate', type: 'string' },
      { name: 'Hash', type: 'int', primitive: true },
      { name: 'InventoryId', type: 'long', primitive: true },
      { name: 'ProductId', type: 'string' },
      { name: 'RemainingUseCount', type: 'long', primitive: true },
      { name: 'ResellPrice', type: 'double', primitive: true },
      { name: 'Status', type: 'string' },
      { name: 'StringHash', type: 'string' },
      { name: 'VirtualItemType', type: 'string' },
    ],
  },
  InventoryTrans: {
    root: 'InventoryTrans',
    fields: [
      { name: 'InventoryItems', type: 'ArrayOfInventoryItemTrans' },
      { name: 'PerformancePartsCapacity', type: 'long', primitive: true },
      { name: 'PerformancePartsUsedSlotCount', type: 'long', primitive: true },
      { name: 'SkillModPartsCapacity', type: 'long', primitive: true },
      { name: 'SkillModPartsUsedSlotCount', type: 'long', primitive: true },
      { name: 'VisualPartsCapacity', type: 'long', primitive: true },
      { name: 'VisualPartsUsedSlotCount', type: 'long', primitive: true },
    ],
  },
  LevelGiftDefinition: {
    root: 'LevelGiftDefinition',
    fields: [
      { name: 'Boost', type: 'int', primitive: true },
      { name: 'Level', type: 'int', primitive: true },
      { name: 'LevelGiftId', type: 'int', primitive: true },
    ],
  },
  LobbyCountdown: {
    root: 'LobbyCountdown',
    fields: [
      { name: 'EventId', type: 'int', primitive: true },
      { name: 'IsWaiting', type: 'boolean', primitive: true },
      { name: 'LobbyCountdownInMilliseconds', type: 'int', primitive: true },
      { name: 'LobbyId', type: 'long', primitive: true },
      { name: 'LobbyStuckDurationInMilliseconds', type: 'int', primitive: true },
    ],
  },
  LobbyEntrantAdded: {
    root: 'LobbyEntrantAdded',
    fields: [
      { name: 'GridIndex', type: 'int', primitive: true },
      { name: 'Heat', type: 'float', primitive: true },
      { name: 'Level', type: 'int', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'State', type: 'LobbyEntrantState' },
      { name: 'LobbyId', type: 'long', primitive: true },
    ],
  },
  LobbyEntrantInfo: {
    root: 'LobbyEntrantInfo',
    fields: [
      { name: 'GridIndex', type: 'int', primitive: true },
      { name: 'Heat', type: 'float', primitive: true },
      { name: 'Level', type: 'int', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'State', type: 'LobbyEntrantState' },
    ],
  },
  LobbyEntrantRemoved: {
    root: 'LobbyEntrantRemoved',
    fields: [
      { name: 'LobbyId', type: 'long', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
    ],
  },
  LobbyInfo: {
    root: 'LobbyInfo',
    fields: [
      { name: 'Countdown', type: 'LobbyCountdown' },
      { name: 'Entrants', type: 'ArrayOfLobbyEntrantInfo' },
      { name: 'EventId', type: 'int', primitive: true },
      { name: 'IsInviteEnabled', type: 'boolean', primitive: true },
      { name: 'LobbyId', type: 'long', primitive: true },
      { name: 'LobbyInviteId', type: 'long', primitive: true },
    ],
  },
  LoginAnnouncementDefinition: {
    root: 'LoginAnnouncementDefinition',
    fields: [
      { name: 'Context', type: 'LoginAnnouncementContext' },
      { name: 'Id', type: 'int', primitive: true },
      { name: 'ImageChecksum', type: 'int', primitive: true },
      { name: 'ImageUrl', type: 'string' },
      { name: 'Target', type: 'string' },
      { name: 'Type', type: 'LoginAnnouncementType' },
    ],
  },
  LoginAnnouncementsDefinition: {
    root: 'LoginAnnouncementsDefinition',
    fields: [
      { name: 'Announcements', type: 'ArrayOfLoginAnnouncementDefinition' },
      { name: 'ImagesPath', type: 'string' },
    ],
  },
  LoginStatusVO: {
    root: 'LoginStatusVO',
    fields: [
      { name: 'UserId', type: 'long' },
      { name: 'LoginToken', type: 'string' },
      { name: 'Description', type: 'string' },
      { name: 'Ban', type: 'LoginStatusVOBan' },
    ],
  },
  LoginStatusVOBan: {
    root: 'ban',
    fields: [
      { name: 'Reason', type: 'string' },
      { name: 'Expires', type: 'string' },
    ],
  },
  LuckyDrawBox: {
    root: 'LuckyDrawBox',
    fields: [
      { name: 'IsValid', type: 'boolean', primitive: true },
      { name: 'LocalizationString', type: 'string' },
      { name: 'LuckyDrawSetCategoryId', type: 'int', primitive: true },
    ],
  },
  LuckyDrawInfo: {
    root: 'LuckyDrawInfo',
    fields: [
      { name: 'Boxes', type: 'ArrayOfLuckyDrawBox' },
      { name: 'CardDeck', type: 'string' },
      { name: 'CurrentStreak', type: 'int', primitive: true },
      { name: 'IsStreakBroken', type: 'boolean', primitive: true },
      { name: 'Items', type: 'ArrayOfLuckyDrawItem' },
      { name: 'NumBoxAnimations', type: 'int', primitive: true },
      { name: 'NumCards', type: 'int', primitive: true },
    ],
  },
  LuckyDrawItem: {
    root: 'LuckyDrawItem',
    fields: [
      { name: 'Description', type: 'string' },
      { name: 'Hash', type: 'int', primitive: true },
      { name: 'Icon', type: 'string' },
      { name: 'RemainingUseCount', type: 'int', primitive: true },
      { name: 'ResellPrice', type: 'float', primitive: true },
      { name: 'VirtualItem', type: 'string' },
      { name: 'VirtualItemType', type: 'string' },
      { name: 'WasSold', type: 'boolean', primitive: true },
    ],
  },
  NewsArticleTrans: {
    root: 'NewsArticleTrans',
    fields: [
      { name: 'ExpiryTime', type: 'dateTime' },
      { name: 'Filters', type: 'int', primitive: true },
      { name: 'IconType', type: 'int', primitive: true },
      { name: 'LongText_HALId', type: 'string' },
      { name: 'NewsId', type: 'long', primitive: true },
      { name: 'Parameters', type: 'string' },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'ShortText_HALId', type: 'string' },
      { name: 'Sticky', type: 'int', primitive: true },
      { name: 'Timestamp', type: 'bigint', primitive: true },
      { name: 'Type', type: 'int', primitive: true },
    ],
  },
  OwnedCarTrans: {
    root: 'OwnedCarTrans',
    fields: [
      { name: 'CustomCar', type: 'CustomCarTrans' },
      { name: 'Durability', type: 'int', primitive: true },
      { name: 'ExpirationDate', type: 'dateTime' },
      { name: 'Heat', type: 'float', primitive: true },
      { name: 'Id', type: 'long', primitive: true },
      { name: 'OwnershipType', type: 'string' },
    ],
  },
  PerformancePartTrans: {
    root: 'PerformancePartTrans',
    fields: [
      { name: 'PerformancePartAttribHash', type: 'int', primitive: true },
    ],
  },
  PersonaBase: {
    root: 'PersonaBase',
    fields: [
      { name: 'Badges', type: 'ArrayOfBadgePacket' },
      { name: 'IconIndex', type: 'int', primitive: true },
      { name: 'Level', type: 'int', primitive: true },
      { name: 'Motto', type: 'string' },
      { name: 'Name', type: 'string' },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Presence', type: 'long' },
      { name: 'Score', type: 'int', primitive: true },
      { name: 'UserId', type: 'long', primitive: true },
    ],
  },
  PersonaCCar: {
    root: 'PersonaCCar',
    fields: [
      { name: 'CCID', type: 'int', primitive: true },
      { name: 'Durability', type: 'int', primitive: true },
      { name: 'Heat', type: 'float', primitive: true },
      { name: 'IsDefault', type: 'boolean', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
    ],
  },
  PersonaFriendsList: {
    root: 'PersonaFriendsList',
    fields: [
      { name: 'friendPersona', type: 'ArrayOfFriendPersona' },
    ],
  },
  PersonaIdArray: {
    root: 'PersonaIdArray',
    fields: [
      { name: 'PersonaIds', type: 'ArrayOfLong' },
    ],
  },
  PersonaMotto: {
    root: 'PersonaMotto',
    fields: [
      { name: 'message', type: 'string' },
      { name: 'personaId', type: 'long', primitive: true },
    ],
  },
  PersonaPresence: {
    root: 'PersonaPresence',
    fields: [
      { name: 'personaId', type: 'long', primitive: true },
      { name: 'presence', type: 'long' },
      { name: 'userId', type: 'long', primitive: true },
    ],
  },
  ProductTrans: {
    root: 'ProductTrans',
    fields: [
      { name: 'BundleItems', type: 'ArrayOfProductTrans' },
      { name: 'CategoryId', type: 'string' },
      { name: 'Currency', type: 'string' },
      { name: 'Description', type: 'string' },
      { name: 'DurationMinute', type: 'int', primitive: true },
      { name: 'Hash', type: 'int', primitive: true },
      { name: 'Icon', type: 'string' },
      { name: 'Level', type: 'int', primitive: true },
      { name: 'LongDescription', type: 'string' },
      { name: 'Price', type: 'double', primitive: true },
      { name: 'Priority', type: 'int', primitive: true },
      { name: 'ProductId', type: 'string' },
      { name: 'ProductTitle', type: 'string' },
      { name: 'ProductType', type: 'string' },
      { name: 'SecondaryIcon', type: 'string' },
      { name: 'UseCount', type: 'int', primitive: true },
      { name: 'VisualStyle', type: 'string' },
      { name: 'WebIcon', type: 'string' },
      { name: 'WebLocation', type: 'string' },
    ],
  },
  ProfileData: {
    root: 'ProfileData',
    fields: [
      { name: 'Badges', type: 'ArrayOfBadgePacket' },
      { name: 'Boost', type: 'double', primitive: true },
      { name: 'Cash', type: 'double', primitive: true },
      { name: 'IconIndex', type: 'int', primitive: true },
      { name: 'Level', type: 'int', primitive: true },
      { name: 'Motto', type: 'string' },
      { name: 'Name', type: 'string' },
      { name: 'PercentToLevel', type: 'float', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Rating', type: 'double', primitive: true },
      { name: 'Rep', type: 'double', primitive: true },
      { name: 'RepAtCurrentLevel', type: 'int', primitive: true },
      { name: 'Score', type: 'int', primitive: true },
      { name: 'ccar', type: 'ArrayOfPersonaCCar' },
    ],
  },
  PursuitArbitrationPacket: {
    root: 'PursuitArbitrationPacket',
    fields: [
      { name: 'AlternateEventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'CarId', type: 'long', primitive: true },
      { name: 'EventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'FinishReason', type: 'int', primitive: true },
      { name: 'FraudDetectionInfo', type: 'FraudDetection' },
      { name: 'HacksDetected', type: 'long', primitive: true },
      { name: 'PhysicsMetrics', type: 'ClientPhysicsMetrics' },
      { name: 'Rank', type: 'int', primitive: true },
      { name: 'Response', type: 'SecurityResponse' },
      { name: 'CopsDeployed', type: 'int', primitive: true },
      { name: 'CopsDisabled', type: 'int', primitive: true },
      { name: 'CopsRammed', type: 'int', primitive: true },
      { name: 'CostToState', type: 'int', primitive: true },
      { name: 'Heat', type: 'float', primitive: true },
      { name: 'Infractions', type: 'int', primitive: true },
      { name: 'LongestJumpDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'RoadBlocksDodged', type: 'int', primitive: true },
      { name: 'SpikeStripsDodged', type: 'int', primitive: true },
      { name: 'SumOfJumpsDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'TopSpeed', type: 'float', primitive: true },
    ],
  },
  PursuitEventResult: {
    root: 'PursuitEventResult',
    fields: [
      { name: 'Accolades', type: 'Accolades' },
      { name: 'Durability', type: 'int', primitive: true },
      { name: 'EventId', type: 'int', primitive: true },
      { name: 'EventSessionId', type: 'long', primitive: true },
      { name: 'ExitPath', type: 'ExitPath' },
      { name: 'InviteLifetimeInMilliseconds', type: 'int', primitive: true },
      { name: 'LobbyInviteId', type: 'long', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Heat', type: 'float', primitive: true },
    ],
  },
  RegionInfo: {
    root: 'RegionInfo',
    fields: [
      { name: 'CountdownProposalInMilliseconds', type: 'int', primitive: true },
      { name: 'DirectConnectTimeoutInMilliseconds', type: 'int', primitive: true },
      { name: 'DropOutTimeInMilliseconds', type: 'int', primitive: true },
      { name: 'EventLoadTimeoutInMilliseconds', type: 'int', primitive: true },
      { name: 'HeartbeatIntervalInMilliseconds', type: 'int', primitive: true },
      { name: 'UdpRelayBandwidthInBps', type: 'int', primitive: true },
      { name: 'UdpRelayTimeoutInMilliseconds', type: 'int', primitive: true },
    ],
  },
  Reward: {
    root: 'Reward',
    fields: [
      { name: 'Rep', type: 'int', primitive: true },
      { name: 'Tokens', type: 'int', primitive: true },
    ],
  },
  RewardPart: {
    root: 'RewardPart',
    fields: [
      { name: 'RepPart', type: 'int', primitive: true },
      { name: 'RewardCategory', type: 'EnumRewardCategory' },
      { name: 'RewardType', type: 'EnumRewardType' },
      { name: 'TokenPart', type: 'int', primitive: true },
    ],
  },
  RouteArbitrationPacket: {
    root: 'RouteArbitrationPacket',
    fields: [
      { name: 'AlternateEventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'CarId', type: 'long', primitive: true },
      { name: 'EventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'FinishReason', type: 'int', primitive: true },
      { name: 'FraudDetectionInfo', type: 'FraudDetection' },
      { name: 'HacksDetected', type: 'long', primitive: true },
      { name: 'PhysicsMetrics', type: 'ClientPhysicsMetrics' },
      { name: 'Rank', type: 'int', primitive: true },
      { name: 'Response', type: 'SecurityResponse' },
      { name: 'BestLapDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'FractionCompleted', type: 'float', primitive: true },
      { name: 'LongestJumpDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'NumberOfCollisions', type: 'int', primitive: true },
      { name: 'PerfectStart', type: 'int', primitive: true },
      { name: 'SumOfJumpsDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'TopSpeed', type: 'float', primitive: true },
    ],
  },
  RouteEntrantResult: {
    root: 'RouteEntrantResult',
    fields: [
      { name: 'EventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'EventSessionId', type: 'long', primitive: true },
      { name: 'FinishReason', type: 'int', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Ranking', type: 'int', primitive: true },
      { name: 'BestLapDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'TopSpeed', type: 'float', primitive: true },
    ],
  },
  RouteEventResult: {
    root: 'RouteEventResult',
    fields: [
      { name: 'Accolades', type: 'Accolades' },
      { name: 'Durability', type: 'int', primitive: true },
      { name: 'EventId', type: 'int', primitive: true },
      { name: 'EventSessionId', type: 'long', primitive: true },
      { name: 'ExitPath', type: 'ExitPath' },
      { name: 'InviteLifetimeInMilliseconds', type: 'int', primitive: true },
      { name: 'LobbyInviteId', type: 'long', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Entrants', type: 'ArrayOfRouteEntrantResult' },
    ],
  },
  SecurityChallenge: {
    root: 'SecurityChallenge',
    fields: [
      { name: 'ChallengeId', type: 'string' },
      { name: 'LeftSize', type: 'int', primitive: true },
      { name: 'Pattern', type: 'string' },
      { name: 'RightSize', type: 'int', primitive: true },
    ],
  },
  SecurityResponse: {
    root: 'SecurityResponse',
    fields: [
      { name: 'ChallengeId', type: 'string' },
      { name: 'Result', type: 'long', primitive: true },
    ],
  },
  SessionInfo: {
    root: 'SessionInfo',
    fields: [
      { name: 'Challenge', type: 'SecurityChallenge' },
      { name: 'EventId', type: 'int', primitive: true },
      { name: 'SessionId', type: 'long', primitive: true },
    ],
  },
  SkillModPartTrans: {
    root: 'SkillModPartTrans',
    fields: [
      { name: 'IsFixed', type: 'boolean', primitive: true },
      { name: 'SkillModPartAttribHash', type: 'int', primitive: true },
    ],
  },
  SocialNetworkInfo: {
    root: 'SocialNetworkInfo',
    fields: [
      { name: 'facebookName', type: 'string' },
    ],
  },
  SocialSettings: {
    root: 'SocialSettings',
    fields: [
      { name: 'AppearOffline', type: 'boolean', primitive: true },
      { name: 'DeclineGroupInvite', type: 'int', primitive: true },
      { name: 'DeclineIncommingFriendRequests', type: 'boolean', primitive: true },
      { name: 'DeclinePrivateInvite', type: 'int', primitive: true },
      { name: 'HideOfflineFriends', type: 'boolean', primitive: true },
      { name: 'ShowNewsOnSignIn', type: 'boolean', primitive: true },
      { name: 'ShowOnlyPlayersInSameChatChannel', type: 'boolean', primitive: true },
    ],
  },
  SystemInfo: {
    root: 'SystemInfo',
    fields: [
      { name: 'Branch', type: 'string' },
      { name: 'ChangeList', type: 'string' },
      { name: 'ClientVersion', type: 'string' },
      { name: 'ClientVersionCheck', type: 'boolean', primitive: true },
      { name: 'Deployed', type: 'string' },
      { name: 'EntitlementsToDownload', type: 'boolean', primitive: true },
      { name: 'ForcePermanentSession', type: 'boolean', primitive: true },
      { name: 'JidPrepender', type: 'string' },
      { name: 'LauncherServiceUrl', type: 'string' },
      { name: 'NucleusNamespace', type: 'string' },
      { name: 'NucleusNamespaceWeb', type: 'string' },
      { name: 'PersonaCacheTimeout', type: 'int', primitive: true },
      { name: 'PortalDomain', type: 'string' },
      { name: 'PortalSecureDomain', type: 'string' },
      { name: 'PortalStoreFailurePage', type: 'string' },
      { name: 'PortalTimeOut', type: 'string' },
      { name: 'ShardName', type: 'string' },
      { name: 'Time', type: 'dateTime' },
      { name: 'Version', type: 'string' },
    ],
  },
  TeamEscapeArbitrationPacket: {
    root: 'TeamEscapeArbitrationPacket',
    fields: [
      { name: 'AlternateEventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'CarId', type: 'long', primitive: true },
      { name: 'EventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'FinishReason', type: 'int', primitive: true },
      { name: 'FraudDetectionInfo', type: 'FraudDetection' },
      { name: 'HacksDetected', type: 'long', primitive: true },
      { name: 'PhysicsMetrics', type: 'ClientPhysicsMetrics' },
      { name: 'Rank', type: 'int', primitive: true },
      { name: 'Response', type: 'SecurityResponse' },
      { name: 'BustedCount', type: 'int', primitive: true },
      { name: 'CopsDeployed', type: 'int', primitive: true },
      { name: 'CopsDisabled', type: 'int', primitive: true },
      { name: 'CopsRammed', type: 'int', primitive: true },
      { name: 'CostToState', type: 'int', primitive: true },
      { name: 'DistanceToFinish', type: 'float', primitive: true },
      { name: 'FractionCompleted', type: 'float', primitive: true },
      { name: 'Infractions', type: 'int', primitive: true },
      { name: 'LongestJumpDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'NumberOfCollisions', type: 'int', primitive: true },
      { name: 'PerfectStart', type: 'int', primitive: true },
      { name: 'RoadBlocksDodged', type: 'int', primitive: true },
      { name: 'SpikeStripsDodged', type: 'int', primitive: true },
      { name: 'SumOfJumpsDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'TopSpeed', type: 'float', primitive: true },
    ],
  },
  TeamEscapeEntrantResult: {
    root: 'TeamEscapeEntrantResult',
    fields: [
      { name: 'EventDurationInMilliseconds', type: 'long', primitive: true },
      { name: 'EventSessionId', type: 'long', primitive: true },
      { name: 'FinishReason', type: 'int', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Ranking', type: 'int', primitive: true },
      { name: 'DistanceToFinish', type: 'float', primitive: true },
      { name: 'FractionCompleted', type: 'float', primitive: true },
    ],
  },
  TeamEscapeEventResult: {
    root: 'TeamEscapeEventResult',
    fields: [
      { name: 'Accolades', type: 'Accolades' },
      { name: 'Durability', type: 'int', primitive: true },
      { name: 'EventId', type: 'int', primitive: true },
      { name: 'EventSessionId', type: 'long', primitive: true },
      { name: 'ExitPath', type: 'ExitPath' },
      { name: 'InviteLifetimeInMilliseconds', type: 'int', primitive: true },
      { name: 'LobbyInviteId', type: 'long', primitive: true },
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'Entrants', type: 'ArrayOfTeamEscapeEntrantResult' },
    ],
  },
  TreasureHuntEventSession: {
    root: 'TreasureHuntEventSession',
    fields: [
      { name: 'CoinsCollected', type: 'int', primitive: true },
      { name: 'IsStreakBroken', type: 'boolean', primitive: true },
      { name: 'NumCoins', type: 'int', primitive: true },
      { name: 'Seed', type: 'int', primitive: true },
      { name: 'Streak', type: 'int', primitive: true },
    ],
  },
  UdpRelayCryptoTicket: {
    root: 'UdpRelayCryptoTicket',
    fields: [
      { name: 'CryptoTicket', type: 'string' },
      { name: 'SessionKey', type: 'string' },
      { name: 'TicketIv', type: 'string' },
    ],
  },
  UdpRelayInfo: {
    root: 'UdpRelayInfo',
    fields: [
      { name: 'Host', type: 'string' },
      { name: 'Port', type: 'int', primitive: true },
    ],
  },
  User: {
    root: 'User',
    fields: [
      { name: 'address1', type: 'string' },
      { name: 'address2', type: 'string' },
      { name: 'country', type: 'string' },
      { name: 'dateCreated', type: 'string' },
      { name: 'dob', type: 'string' },
      { name: 'email', type: 'string' },
      { name: 'emailStatus', type: 'string' },
      { name: 'firstName', type: 'string' },
      { name: 'fullGameAccess', type: 'boolean', primitive: true },
      { name: 'gender', type: 'string' },
      { name: 'idDigits', type: 'string' },
      { name: 'isComplete', type: 'boolean', primitive: true },
      { name: 'landlinePhone', type: 'string' },
      { name: 'language', type: 'string' },
      { name: 'lastAuthDate', type: 'string' },
      { name: 'lastName', type: 'string' },
      { name: 'mobile', type: 'string' },
      { name: 'nickname', type: 'string' },
      { name: 'postalCode', type: 'string' },
      { name: 'realName', type: 'string' },
      { name: 'reasonCode', type: 'string' },
      { name: 'remoteUserId', type: 'long', primitive: true },
      { name: 'securityToken', type: 'string' },
      { name: 'starterPackEntitlementTag', type: 'string' },
      { name: 'status', type: 'string' },
      { name: 'subscribeMsg', type: 'boolean', primitive: true },
      { name: 'tosVersion', type: 'string' },
      { name: 'userId', type: 'long', primitive: true },
      { name: 'username', type: 'string' },
    ],
  },
  UserInfo: {
    root: 'UserInfo',
    fields: [
      { name: 'defaultPersonaIdx', type: 'int', primitive: true },
      { name: 'personas', type: 'ArrayOfProfileData' },
      { name: 'user', type: 'User' },
    ],
  },
  UserSettings: {
    root: 'User_Settings',
    fields: [
      { name: 'CarCacheAgeLimit', type: 'int', primitive: true },
      { name: 'IsRaceNowEnabled', type: 'boolean', primitive: true },
      { name: 'MaxCarCacheSize', type: 'int', primitive: true },
      { name: 'MinRaceNowLevel', type: 'int', primitive: true },
      { name: 'VoipAvailable', type: 'boolean', primitive: true },
      { name: 'activatedHolidaySceneryGroups', type: 'ArrayOfString' },
      { name: 'activeHolidayIds', type: 'ArrayOfLong' },
      { name: 'disactivatedHolidaySceneryGroups', type: 'ArrayOfString' },
      { name: 'firstTimeLogin', type: 'boolean', primitive: true },
      { name: 'maxLevel', type: 'int', primitive: true },
      { name: 'starterPackApplied', type: 'boolean', primitive: true },
      { name: 'userId', type: 'long', primitive: true },
    ],
  },
  Vector3: {
    root: 'Vector3',
    fields: [
      { name: 'X', type: 'float', primitive: true },
      { name: 'Y', type: 'float', primitive: true },
      { name: 'Z', type: 'float', primitive: true },
    ],
  },
  VisualPartTrans: {
    root: 'VisualPartTrans',
    fields: [
      { name: 'PartHash', type: 'int', primitive: true },
      { name: 'SlotHash', type: 'int', primitive: true },
    ],
  },
  WalletTrans: {
    root: 'WalletTrans',
    fields: [
      { name: 'Balance', type: 'double', primitive: true },
      { name: 'Currency', type: 'string' },
    ],
  },
  XMPP_CryptoTicketsType: {
    root: 'CryptoTicketsType',
    fields: [
      { name: 'P2PCryptoTicket', type: 'XMPP_P2PCryptoTicketType', list: true },
    ],
  },
  XMPP_DragEntrantResultType: {
    root: 'DragEntrantResult',
    fields: [
      { name: 'EventDurationInMilliseconds', type: 'long' },
      { name: 'EventSessionId', type: 'long' },
      { name: 'FinishReason', type: 'int' },
      { name: 'PersonaId', type: 'long' },
      { name: 'Ranking', type: 'int' },
      { name: 'TopSpeed', type: 'float' },
    ],
  },
  XMPP_EventSessionType: {
    root: 'XMPP_EventSessionType',
    fields: [
      { name: 'Challenge', type: 'ChallengeType' },
      { name: 'EventId', type: 'long', primitive: true },
      { name: 'SessionId', type: 'long', primitive: true },
    ],
  },
  XMPP_EventTimedOutType: {
    root: 'XMPP_EventTimedOutType',
    fields: [
      { name: 'EventSessionId', type: 'long' },
    ],
  },
  XMPP_EventTimingOutType: {
    root: 'XMPP_EventTimingOutType',
    fields: [
      { name: 'EventSessionId', type: 'long' },
      { name: 'TimeInMilliseconds', type: 'int', default: 60000 },
    ],
  },
  XMPP_FriendPersonaType: {
    root: 'FriendPersona',
    fields: [
      { name: 'iconIndex', type: 'int', primitive: true },
      { name: 'level', type: 'int', primitive: true },
      { name: 'name', type: 'string' },
      { name: 'originalName', type: 'string' },
      { name: 'personaId', type: 'long', primitive: true },
      { name: 'presence', type: 'long' },
      { name: 'socialNetwork', type: 'int', primitive: true },
      { name: 'userId', type: 'long', primitive: true },
    ],
  },
  XMPP_LobbyInviteType: {
    root: 'LobbyInvite',
    fields: [
      { name: 'EventId', type: 'long', primitive: true },
      { name: 'InviteLifetimeInMilliseconds', type: 'long', primitive: true, default: 10000 },
      { name: 'InvitedByPersonaId', type: 'long', primitive: true, default: 0 },
      { name: 'IsPrivate', type: 'boolean', primitive: true, default: false },
      { name: 'LobbyInviteId', type: 'long', primitive: true },
    ],
  },
  XMPP_LobbyLaunchedType: {
    root: 'XMPP_LobbyLaunchedType',
    fields: [
      { name: 'CryptoTickets', type: 'XMPP_CryptoTicketsType' },
      { name: 'Entrants', type: 'Entrants' },
      { name: 'EventSession', type: 'XMPP_EventSessionType' },
      { name: 'IsNewRelayServer', type: 'boolean', primitive: true },
      { name: 'LobbyId', type: 'long', primitive: true },
      { name: 'UdpRelayHost', type: 'string' },
      { name: 'UdpRelayPort', type: 'int', primitive: true },
    ],
  },
  XMPP_P2PCryptoTicketType: {
    root: 'XMPP_P2PCryptoTicketType',
    fields: [
      { name: 'PersonaId', type: 'long', primitive: true },
      { name: 'SessionKey', type: 'string' },
    ],
  },
  XMPP_PowerupActivatedType: {
    root: 'XMPP_PowerupActivatedType',
    fields: [
      { name: 'Count', type: 'int', default: 1 },
      { name: 'Id', type: 'long' },
      { name: 'PersonaId', type: 'long' },
      { name: 'TargetPersonaId', type: 'long' },
    ],
  },
  XMPP_ResponseTypeAchievementsAwarded: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', primitive: true, attribute: true, default: 1 },
      { name: 'ticket', type: 'int', primitive: true, attribute: true, default: 0 },
      { name: 'AchievementsAwarded', type: 'AchievementsAwarded' },
    ],
  },
  XMPP_ResponseTypeDragEntrantResult: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', attribute: true, default: 1 },
      { name: 'ticket', type: 'int', attribute: true, default: 0 },
      { name: 'DragEntrantResult', type: 'XMPP_DragEntrantResultType' },
    ],
  },
  XMPP_ResponseTypeEntrantAdded: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', primitive: true, attribute: true, default: 1 },
      { name: 'ticket', type: 'int', primitive: true, attribute: true, default: 0 },
      { name: 'LobbyEntrantAdded', type: 'LobbyEntrantAdded' },
    ],
  },
  XMPP_ResponseTypeEntrantRemoved: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', primitive: true, attribute: true, default: 1 },
      { name: 'ticket', type: 'int', primitive: true, attribute: true, default: 0 },
      { name: 'LobbyEntrantRemoved', type: 'LobbyEntrantRemoved' },
    ],
  },
  XMPP_ResponseTypeEventTimedOut: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', primitive: true, attribute: true, default: 1 },
      { name: 'ticket', type: 'int', primitive: true, attribute: true, default: 0 },
      { name: 'EventTimedOut', type: 'XMPP_EventTimedOutType' },
    ],
  },
  XMPP_ResponseTypeEventTimingOut: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', primitive: true, attribute: true, default: 1 },
      { name: 'ticket', type: 'int', primitive: true, attribute: true, default: 0 },
      { name: 'EventTimingOut', type: 'XMPP_EventTimingOutType' },
    ],
  },
  XMPP_ResponseTypeLobbyInvite: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', primitive: true, attribute: true, default: 1 },
      { name: 'ticket', type: 'int', primitive: true, attribute: true, default: 0 },
      { name: 'LobbyInvite', type: 'XMPP_LobbyInviteType' },
    ],
  },
  XMPP_ResponseTypeLobbyLaunched: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', primitive: true, attribute: true, default: 1 },
      { name: 'ticket', type: 'int', primitive: true, attribute: true, default: 0 },
      { name: 'LobbyLaunched', type: 'XMPP_LobbyLaunchedType' },
    ],
  },
  XMPP_ResponseTypePersonaBase: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', primitive: true, attribute: true, default: 1 },
      { name: 'ticket', type: 'int', primitive: true, attribute: true, default: 0 },
      { name: 'PersonaBase', type: 'PersonaBase' },
    ],
  },
  XMPP_ResponseTypePowerupActivated: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', primitive: true, attribute: true, default: 1 },
      { name: 'ticket', type: 'int', primitive: true, attribute: true, default: 0 },
      { name: 'PowerupActivated', type: 'XMPP_PowerupActivatedType' },
    ],
  },
  XMPP_ResponseTypeRouteEntrantResult: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', attribute: true, default: 1 },
      { name: 'ticket', type: 'int', attribute: true, default: 0 },
      { name: 'RouteEntrantResult', type: 'XMPP_RouteEntrantResultType' },
    ],
  },
  XMPP_ResponseTypeTeamEscapeEntrantResult: {
    root: 'response',
    fields: [
      { name: 'status', type: 'int', attribute: true, default: 1 },
      { name: 'ticket', type: 'int', attribute: true, default: 0 },
      { name: 'TeamEscapeEntrantResult', type: 'XMPP_TeamEscapeEntrantResultType' },
    ],
  },
  XMPP_RouteEntrantResultType: {
    root: 'RouteEntrantResult',
    fields: [
      { name: 'EventDurationInMilliseconds', type: 'long' },
      { name: 'EventSessionId', type: 'long' },
      { name: 'FinishReason', type: 'int' },
      { name: 'PersonaId', type: 'long' },
      { name: 'Ranking', type: 'int' },
      { name: 'BestLapDurationInMilliseconds', type: 'long' },
      { name: 'TopSpeed', type: 'float' },
    ],
  },
  XMPP_TeamEscapeEntrantResultType: {
    root: 'TeamEscapeEntrantResult',
    fields: [
      { name: 'EventDurationInMilliseconds', type: 'long' },
      { name: 'EventSessionId', type: 'long' },
      { name: 'FinishReason', type: 'int' },
      { name: 'PersonaId', type: 'long' },
      { name: 'Ranking', type: 'short' },
      { name: 'DistanceToFinish', type: 'float' },
      { name: 'FractionCompleted', type: 'float' },
    ],
  },
};
