# Area A: what others call

Written first so that areas B, C and D can plan against it. Exact exports and signatures. All paths are under `/home/user/wt/a`; imports end in `.js`. If a name here differs from the Java name, the "Contract changes" section says why.

## 0. The four rules that shape everything below
1. **Dependencies point one way: B, C and D call A; A never imports B, C or D.** Where the Java account code calls garage, achievements, matchmaking or XMPP, A offers a hook (`AccountHooks`, section 9) and the owning area registers its function in `onModuleInit`. So nobody needs `forwardRef` towards A, and A compiles alone.
2. **Database rows are plain objects.** Every read uses `.lean()`. A Java method that takes an entity takes the plain row here. Changing a field of a row object changes nothing in the database: write with an explicit `updateOne` / `findOneAndUpdate`.
3. **`AccountModule`, `CommonModule` and `DatabaseModule` are `@Global()`**: inject their services anywhere without importing the module.
4. A type used only in a constructor parameter that Nest must inject is a normal import, not `import type` (decorator metadata needs the value).

## 1. `src/common/`

```ts
// src/config/config.ts
export class AppConfig {            // injectable by class token
  readonly mongoUri: string;
  readonly port: number;            // 8680. 0 = any free port (tests)
  readonly publicHost: string;      // '127.0.0.1'
  readonly xmppPort: number;        // 5222. 0 = any free port
  readonly freeroamPort: number;    // 9999. 0 = any free port
  readonly racePort: number;        // 9998. 0 = any free port
  readonly adminToken: string | null;
  readonly smtpUrl: string | null;
  readonly mailFrom: string | null;
  readonly dataDir: string;         // absolute path of ./data (created by whoever writes in it)
}

// src/common/ref.ts
export type Ref<T> = T;

// src/common/clock.ts
export interface TimerHandle { readonly id: number }
@Injectable() export class Clock {
  now(): Date;
  setTimeout(task: () => void | Promise<void>, ms: number): TimerHandle;
  setInterval(task: () => void | Promise<void>, ms: number): TimerHandle;   // never overlaps itself
  clear(handle: TimerHandle | null | undefined): void;
}
// A task that throws or rejects is logged and never kills the process. All timers are cleared at shutdown.

// src/common/user-lock.ts
@Injectable() export class UserLock {
  run<T>(userId: number, task: () => Promise<T>): Promise<T>;   // first come, first served, per user
}
// NOT re-entrant. A @Secured() handler already runs inside its own user's lock: calling run() there,
// for the same user or for another one, can deadlock. Use it only from timers, UDP and XMPP code.

// src/common/engine-error.ts
export enum EngineErrorCode { /* all names and numbers of EngineExceptionCode.java */ }
export class EngineError extends Error {
  constructor(code: EngineErrorCode, fatal: boolean, message?: string);
  readonly code: EngineErrorCode; readonly fatal: boolean;
}

// src/common/secured.ts
export function Secured(): MethodDecorator & ClassDecorator;   // checks userId + securityToken, 401 if wrong, holds UserLock
export const Session: () => ParameterDecorator;                // injects TokenSession; only with @Secured()

// src/common/http.ts   (every handler carries exactly one of Xml, Html, Json; they also force status 200 for POST)
export function Xml(typeName?: XmlTypeName): MethodDecorator;
// With typeName: the returned value is marshalled. Without: the returned string is sent as it is ('' = empty body).
// Content-Type application/xml;charset=utf-8. Returning null or undefined with a typeName = 204, as JAX-RS does.
export function Html(): MethodDecorator;   // returned string as text/html
export function Json(): MethodDecorator;   // returned value as application/json
export function XmlBody(typeName: XmlTypeName): ParameterDecorator;   // request body, unmarshalled; bad XML -> 503 UnspecifiedError
export function TextBody(): ParameterDecorator;                       // request body as string ('' if none)
export function QueryInt(name: string): ParameterDecorator;           // Long/Integer @QueryParam: number, or null if absent; not a number -> 404 as JAX-RS
export function PathInt(name: string): ParameterDecorator;            // the same for a path parameter
export function QueryText(name: string): ParameterDecorator;          // string | null; a repeated parameter gives the first value
export function FormText(name: string): ParameterDecorator;           // @FormParam: string | null
export class StatusReply extends Error {      // throw it to answer with another status and body
  constructor(status: number, typeName?: XmlTypeName, value?: unknown);
}
// Do not use Nest's @Query('x') / @Body('x'): they can hand you an array where you expect a string.

// src/common/java-number.ts
export function toInt(value: number): number;          // Java (int) cast of a float/double: truncates, saturates, NaN -> 0
export function wrapInt(value: number): number;        // 32-bit wrap (value | 0)
export function floatToString(value: number): string;  // as Float.toString: '1.0', '1.2345678E7'
export function doubleToString(value: number): string;
export function randomInt32(): number;                 // new Random().nextInt()

// src/common/time.ts
export function toTicks(date: Date): bigint;           // TimeConverter.getTicks
export function localDate(date: Date): string;         // LocalDate of the server's time zone, 'YYYY-MM-DD'

// src/common/safe-equal.ts
export function safeEqual(a: string, b: string): boolean;   // constant time
```

`@Controller('personas')`: the prefix `Engine.svc` is global, do not repeat it.

## 2. `src/xml/`

```ts
// src/xml/schema.generated.ts
export interface CustomCarTrans { BaseCar: number; Paints?: ArrayOfCustomPaintTrans; /* ... */ }
export interface XmlTypes { CustomCarTrans: CustomCarTrans; /* one entry per class */ }
export type XmlTypeName = keyof XmlTypes;

// src/xml/xml.ts
export type XmlInput<N extends XmlTypeName> = DeepPartial<XmlTypes[N]>;   // what builders return
export function marshal<N extends XmlTypeName>(typeName: N, value: XmlInput<N> | null | undefined): string;   // null -> ''
export function unmarshal<N extends XmlTypeName>(typeName: N, xml: string): XmlTypes[N];   // throws XmlError
export class XmlError extends Error {}
```

- The interface and the type name are the Java class name: `ProfileData`, `XMPP_ResponseTypeLobbyInvite`, `EngineExceptionTrans`, `LoginStatusVO`; the nested class is `LoginStatusVOBan`. Properties are the XML names.
- Primitives and lists are always present after `unmarshal`; objects are `?:`.
- `long`, `int`, `short`, `float`, `double` are `number`; the only `bigint` is `NewsArticleTrans.Timestamp`. `dateTime` is `Date`.
- Enums are string unions of the XML values: `type CommerceResultStatus = 'Success' | ...`.
- A list with `@XmlElementWrapper` is one property under the wrapper's name: `BadgeBundle.Badges: BadgeInput[]`, `AchievementsAwarded.Achievements`, `.Badges`, `.Progressed`.
- Attributes are properties like the others (`status`, `ticket` of `XMPP_ResponseType*`); their Java defaults are written if you leave them out.
- A field typed as a base class writes the fields of that base class only.

## 3. `Db` (`src/database/db.service.ts`)

```ts
@Injectable() export class Db {
  readonly personas: Model<Persona>;   // and one per row of the table below
  nextId(name: string): Promise<number>;     // name = property name on Db, or 'lobbies'
  insert<T extends { _id: number }>(model: Model<T>, values: Partial<Omit<T, '_id'>>): Promise<T>;   // nextId + create, returns the plain row
}
export function isDuplicateKey(error: unknown): boolean;   // MongoDB error 11000
```

Import interfaces from `src/database/schemas/<file>.ts` or all from `src/database/index.ts`. Unknown field names in writes and in filters throw (`strict: 'throw'`, `strictQuery: 'throw'`). `created`-style dates are `Date`. `X | null` below is stored as `null` if not given; every other field has the Java default (0, false, '') unless marked "required".
Rule for references: `personaEntity` -> `personaId`, `event` -> `eventId`, `bannedBy` -> `bannedById`.

| `db.` | interface | `_id` | fields (all but `_id`) | indexes |
|---|---|---|---|---|
| `users` | `User` | id | `email` required, `password` required (scrypt text), `hwid: string\|null`, `gameHardwareHash: string\|null`, `ipAddress: string\|null`, `premium`, `isAdmin`, `isLocked`: boolean, `created`, `lastLogin: Date\|null`, `selectedPersonaIndex: number` | unique email; ipAddress |
| `personas` | `Persona` | personaId | `userId` required, `name` required, `boost`, `cash`, `iconIndex`, `level`, `percentToLevel`, `rating`, `rep`, `repAtCurrentLevel`, `score`, `curCarIndex`: number, `motto: string\|null`, `created`, `firstLogin`, `lastLogin: Date\|null` | unique name; userId |
| `cars` | `Car` | id | `personaId` required, `durability`, `heat`, `baseCar`, `carClassHash`, `level`, `physicsProfileHash`, `rating`, `resalePrice`, `rideHeightDrop`, `skillModSlotCount`, `version`: number, `isPreset`: boolean, `name: string\|null`, `ownershipType: string` ('CustomizedCar'), `expirationDate: Date\|null`, `paints: Paint[]`, `performanceParts: PerformancePart[]`, `skillModParts: SkillModPart[]`, `vinyls: Vinyl[]`, `visualParts: VisualPart[]` | personaId+_id; expirationDate (sparse) |
| | `Paint` | none | `group`, `hue`, `sat`, `slot`, `var`: number | |
| | `PerformancePart` | none | `performancePartAttribHash` | |
| | `SkillModPart` | none | `isFixed: boolean`, `skillModPartAttribHash` | |
| | `VisualPart` | none | `partHash`, `slotHash` | |
| | `Vinyl` | none | `hash`, `hue1`..`hue4`, `layer`, `mir: boolean`, `rot`, `sat1`..`sat4`, `scalex`, `scaley`, `shear`, `tranx`, `trany`, `var1`..`var4` | |
| `products` | `Product` | id | `productId`, `productType`, `currency`, `icon`, `entitlementTag`: string required; `parentProductId: number\|null`, `categoryId`, `categoryName`, `description`, `longDescription`, `productTitle`, `secondaryIcon`, `visualStyle`, `webIcon`, `webLocation`, `subType`, `brand`: `string\|null`; `durationMinute`, `level`, `minLevel`, `price`, `resalePrice`, `priority`, `useCount`: number; `hash`, `topSpeed`, `accel`, `handling`, `skillValue`, `rarity`, `dropWeight`: `number\|null`; `enabled`, `premium`, `isDropable`: boolean. Bundle items = `find({ parentProductId: product._id })` | unique productId; entitlementTag; hash; parentProductId; categoryName+productType+enabled+minLevel; productType+enabled; subType+rarity |
| `vinylProducts` | `VinylProduct` | id | `bundleItems`, `categoryId` (text), `categoryName`, `currency`, `description`, `icon`, `longDescription`, `productId`, `productTitle`, `productType`, `secondaryIcon`, `visualStyle`, `webIcon`, `webLocation`, `entitlementTag`: `string\|null`; `parentCategoryId: number\|null` (the Java `category`); `hash: number\|null`; `durationMinute`, `level`, `minLevel`, `price`, `priority`, `useCount`: number; `enabled`, `premium`: boolean | productId; hash; parentCategoryId+enabled+minLevel |
| `categories` | `Category` | idcategory | `id: number\|null`, `catalogVersion`, `categories`, `displayName`, `icon`, `longDescription`, `name`, `shortDescription`, `webIcon`: `string\|null`; `filterType`, `priority`: `number\|null`; `showInNavigationPane`, `showPromoPage`: `boolean\|null` | |
| `basketDefinitions` | `BasketDefinition` | productId (string) | `ownedCarTrans: string` | |
| `carClasses` | `CarClasses` | storeName (string) | `productId: string\|null`, `hash: number\|null`, `fullName`, `manufactor`, `model`: string, `tsStock`, `tsVar1`..`tsVar3`, `acStock`, `acVar1`..`acVar3`, `haStock`, `haVar1`..`haVar3`: number | hash; productId |
| `amplifiers` | `Amplifier` | id | `productId: string` (Java `productEntity`), `ampType: string\|null`, `cashMultiplier`, `repMultiplier: number\|null` | unique productId |
| `cardPacks` | `CardPack` | id | `entitlementTag: string`, `items: { id: number; script: string }[]` | entitlementTag |
| `rewardTables` | `RewardTable` | id | `name: string`, `items: { id: number; script: string; dropWeight: number\|null }[]` | unique name |
| `inventories` | `Inventory` | id | `personaId` required, `performancePartsCapacity`, `performancePartsUsedSlotCount`, `skillModPartsCapacity`, `skillModPartsUsedSlotCount`, `visualPartsCapacity`, `visualPartsUsedSlotCount`: number | unique personaId |
| `inventoryItems` | `InventoryItem` | id | `inventoryId`, `personaId`, `productId: string`, `status: string` required; copied from the product at insert because Java joins on them: `entitlementTag: string`, `hash: number\|null`, `productType: string`; `expirationDate: Date\|null`, `remainingUseCount`, `resellPrice`: number | personaId+entitlementTag; personaId+hash; personaId+productType; inventoryId+entitlementTag; expirationDate (sparse) |
| `achievements` | `Achievement` | id | `badgeDefinitionId` required, `name`, `category`, `progressText`, `updateTrigger`, `updateValue`: `string\|null`, `statConversion: 'None' \| 'FromMetersToDistance' \| 'FromMillisecondsToMinutes' \| null`, `visible`, `autoUpdate`, `shouldOverwriteProgress`: `boolean\|null` | name; category; unique badgeDefinitionId |
| `achievementRanks` | `AchievementRank` | id | `achievementId` required, `points`, `rank`, `rarity`, `thresholdValue`: `number\|null`, `rewardDescription`, `rewardType`, `rewardVisualStyle`: `string\|null`. Helper `isRare(rank): boolean` in the same file | achievementId+rank |
| `achievementRewards` | `AchievementReward` | id | `rewardScript: string`, `rewardDescription`, `internalRewardDescription`: `string\|null` | internalRewardDescription |
| `badgeDefinitions` | `BadgeDefinition` | id | `background`, `border`, `description`, `icon`, `name`: `string\|null` | |
| `personaAchievements` | `PersonaAchievement` | id | `personaId`, `achievementId` required, `canProgress: boolean`, `currentValue: number\|null`, `ranks: { achievementRankId: number; state: AchievementRankState; achievedOn: Date\|null }[]`, `AchievementRankState = 'Locked' \| 'InProgress' \| 'Completed' \| 'RewardWaiting'` | unique personaId+achievementId; ranks.achievementRankId |
| `personaBadges` | `PersonaBadge` | id | `personaId`, `badgeDefinitionId`, `slot` required | unique personaId+slot |
| `events` | `Event` | id | `eventModeId`, `minLevel`, `maxLevel`, `carClassHash`, `minCarClassRating`, `maxCarClassRating`, `maxPlayers`, `rewardsTimeLimit`, `legitTime`, `trackLength`, `lobbyCountdownTime` (60000), `dnfTimerTime` (60000): number; `isEnabled`, `isLocked`, `isRotationEnabled`, `isRaceAgainEnabled`, `isDnfEnabled`: boolean; `name: string\|null`; `singleplayerRewardConfigId`, `multiplayerRewardConfigId`, `privateRewardConfigId`: string | isEnabled+minLevel+maxLevel; isRotationEnabled |
| `eventRewards` | `EventReward` | id (string) | every numeric field of `EventRewardEntity` under its Java name; `rewardTableRank1Id`..`rewardTableRank8Id: number\|null` | |
| `eventSessions` | `EventSession` | id | `eventId` required, `lobbyId`, `nextLobbyId`, `started`, `ended`: `number\|null` (lobbies are in memory; take their id from `db.nextId('lobbies')`) | |
| `eventData` | `EventData` | id | every field of `EventDataEntity` under its Java name; `eventId`, `personaId`, `eventSessionId`, `carClassHash`, `carRating`: `number\|null`; `isLegit: boolean`; the rest number | unique eventSessionId+personaId; personaId+eventModeId |
| `usedPowerups` | `UsedPowerup` | id | `personaId` required, `eventSessionId`, `powerupHash: number\|null` | eventSessionId+personaId; personaId; powerupHash |
| `treasureHunts` | `TreasureHunt` | personaId (never use nextId) | `coinsCollected`, `numCoins`, `seed`, `streak`: number, `isStreakBroken`, `isCompleted`: boolean, `thDate: string\|null` ('YYYY-MM-DD') | |
| `treasureHuntConfigs` | `TreasureHuntConfig` | id | `streak: number`, `rewardTableId`, `baseRep`, `baseCash`, `repMultiplier`, `cashMultiplier`: `number\|null` | streak desc |
| `levelReps` | `LevelRep` | level | `expPoint: number` | |
| `socialRelationships` | `SocialRelationship` | id | `userId`, `remoteUserId`, `remotePersonaId`, `status` required: number | userId+status; remoteUserId+status; userId+remoteUserId; remotePersonaId |
| `reports` | `Report` | id | `personaId`, `abuserPersonaId`, `petitionType`, `customCarID`, `chatMinutes`, `hacksdetected`: `number\|null`, `description: string\|null` | |
| `chatRooms` | `ChatRoom` | id | `longName`, `shortName: string\|null`, `amount: number\|null` | |
| `newsArticles` | `NewsArticle` | id | `personaId`, `referencedPersonaId: number\|null`, `type`, `filters` (Java enum names), `parameters`, `shortHALId`, `longHALId`: `string\|null`, `iconType`, `sticky`: number, `timestamp: Date` | personaId; referencedPersonaId |
| `loginAnnouncements` | `LoginAnnouncement` | id | `imageUrl`, `type`, `target`, `context`, `language`: `string\|null` | language |
| `parameters` | `Parameter` | name (string) | `value: string\|null` | |
| `bans` | `Ban` | id | `userId` required, `bannedById: number\|null`, `reason: string\|null`, `started`, `endsAt: Date\|null`, `active: boolean` | userId+active; active+endsAt |
| `hardwareInfo` | `HardwareInfo` | id | `hardwareInfo`, `hardwareHash: string`, `userId: number\|null`, `banned: boolean` | unique hardwareHash; userId |
| `inviteTickets` | `InviteTicket` | id | `ticket`, `discordName: string\|null`, `userId: number\|null` | ticket; discordName |
| `recoveryPasswords` | `RecoveryPassword` | id | `userId`, `randomKey`, `expirationDate: Date`, `isClose: boolean` | userId; unique randomKey |
| `onlineUsers` | `OnlineUsers` | unix seconds (never use nextId) | `numberOfOnline`, `numberOfRegistered`: number | |

**Upper and lower case.** MySQL compared text without case, MongoDB does not. So: `users.email` is stored in lower case (look up with `email.toLowerCase()`); `personas.name` is always upper case (look up with `name.toUpperCase()`, for example the display name of a friend request). In the seed, the reward scripts write the product types in lower case (`skillmodpart`, `visualpart`, `performancepart`) while the products carry them in upper case: B compares `productType` with `toUpperCase()`. All other names in the scripts match exactly, except `Collector`, which exists nowhere.
**Array updates** (pipelines) need `{ updatePipeline: true }` in mongoose 9.

Floats are stored as given (`0.64`, not `0.6399999856948853`): apply `Math.fround` where the Java `float` matters.
Enum tables of the news articles: `NewsArticleType`, `NewsArticleFilters` (name -> number) in `src/database/schemas/news-article.ts`.

## 4. `TokenSession` and `TokenSessionService` (`src/account/token-session.service.ts`)

```ts
export interface TokenSession {
  readonly securityToken: string;
  readonly userId: number;
  user: User;                       // read again from the database at the start of every @Secured() request
  readonly premium: boolean;
  readonly clientHostIp: string;
  expirationDate: Date;
  activePersonaId: number;          // 0 = none
  activeLobbyId: number | null;
  eventSessionId: number | null;
  relayCryptoTicket: string | null;
  readonly allowedPersonaIds: Set<number>;
}
@Injectable() export class TokenSessionService {
  createToken(user: User, clientHostName: string): Promise<string>;
  validateToken(userId: number, securityToken: string): TokenSession;      // throws StatusReply(401)
  findByUserId(userId: number): TokenSession | null;
  deleteByUserId(userId: number): void;
  verifyPersonaOwnership(session: TokenSession, personaId: number): void;  // EngineError RemotePersonaDoesNotBelongToUser, fatal
  setActivePersonaId(session: TokenSession, personaId: number): void;
  setActiveLobbyId(session: TokenSession, lobbyId: number | null): void;
  setEventSessionId(session: TokenSession, eventSessionId: number | null): void;
  setRelayCryptoTicket(session: TokenSession, ticket: string | null): void;
}
```
`RequestSessionInfo` is not ported: use `session.user`, `session.user.isAdmin`, `session.activePersonaId`, and so on.

## 5. `ParameterService` (`src/account/parameter.service.ts`), all synchronous
```ts
getCarLimit(user: User): number;  getMaxCash(user: User): number;  getMaxLevel(user: User): number;
getIntParam(name: string): number;                       // throws if missing
getIntParam(name: string, defaultValue: number): number;
getFloatParam(name: string): number;                     // Math.fround applied; throws if missing
getFloatParam(name: string, defaultValue: number): number;
getBoolParam(name: string): boolean;                     // missing = false
getStrParam(name: string): string | null;
getStrParam(name: string, defaultValue: string): string;
getStrListParam(name: string): string[];
loadParameters(): Promise<void>;
```
From `.env`, always winning over the database: `XMPP_IP`, `UDP_FREEROAM_IP`, `UDP_RACE_IP` = `PUBLIC_HOST`; `XMPP_PORT`, `UDP_FREEROAM_PORT`, `UDP_RACE_PORT`; `SERVER_ADDRESS` = `http://PUBLIC_HOST:PORT`; `ADMIN_AUTH` and `ANNOUNCEMENT_AUTH` = `ADMIN_TOKEN` (null if unset, which the Java code already refuses). Compare tokens with `safeEqual`.
`ENABLE_REDIS` is always true (presence always works).

## 6. `PersonaService` (`src/account/persona.service.ts`)
```ts
getPersonaById(personaId: number): Promise<Persona | null>;
changeDefaultCar(personaId: number, defaultCarId: number): Promise<void>;
getDefaultCarEntity(personaId: number): Promise<Car | null>;     // also corrects curCarIndex as Java does
getCarByOwnedCarId(ownedCarId: number): Promise<Car | null>;
repairAllCars(personaId: number): Promise<void>;                 // durability 100
updateBadges(personaId: number, badgeBundle: BadgeBundle): Promise<void>;
```

## 7. `DriverPersonaService` (`src/account/driver-persona.service.ts`)
```ts
debitCash(personaId: number, amount: number): Promise<number | null>;   // new balance, or null if cash < amount (nothing changed)
creditCash(personaId: number, amount: number): Promise<number>;         // new balance, clamped to 0..getMaxCash(user); amount may be negative
getBadges(personaId: number): Promise<XmlInput<'ArrayOfBadgePacket'>>;
getPersonaBase(persona: Persona): Promise<XmlInput<'PersonaBase'>>;
getPersonaBaseFromList(personaIds: number[]): Promise<XmlInput<'ArrayOfPersonaBase'>>;
getPersonaInfo(personaId: number): Promise<XmlInput<'ProfileData'>>;
```
Buying: `debitCash`, then grant; if the grant fails, `creditCash(personaId, amount)` and rethrow.

## 8. `PresenceService` (`src/account/presence.service.ts`), in memory
```ts
updatePresence(personaId: number, presence: number): void;
removePresence(personaId: number): void;
getPresence(personaId: number): number;                          // 0 = offline
onUpdated(listener: (event: { personaId: number; presence: number }) => void | Promise<void>): void;   // was PersonaPresenceUpdated
```
Also exported: `BanService` (`getUserBan(user)`, `isBanned(user)`, `banUser(user, adminPersona, reason, endsAt)`, `expireBan(ban)`, `unbanUser(user)`), `UserService.createXmppUser(personaId, password)`, `OnlineUsersService.getOnlineUsersStats()`.

## 9. `AccountHooks` (`src/account/account-hooks.ts`): what B, C and D must register in `onModuleInit`
```ts
@Injectable() export class AccountHooks {
  onPersonaCreated(task: (persona: Persona) => Promise<void>): void;
  onPersonaLogin(task: (persona: Persona) => Promise<void>): void;
  onPersonaLogout(task: (personaId: number) => Promise<void>): void;
  onPersonaDeleted(task: (personaId: number) => Promise<void>): void;
  onPersonaPassword(task: (personaId: number, password: string) => Promise<void>): void;
  countOnlineUsers(source: () => number): void;
}
```
| Hook | Who registers | What Java does there |
|---|---|---|
| `onPersonaCreated` | B | `InventoryBO.createInventory(persona)`; if it throws, the new driver is removed again and the request fails |
| `onPersonaLogin` | B, then C | B: achievement transaction `LOGIN` with `{ persona }`; C: `MatchmakingBO.removePlayerFromQueue` |
| `onPersonaLogout` | C | `removePlayerFromQueue` (`SecureLogoutPersona` of the active persona) |
| `onPersonaDeleted` | C, D | C: out of queue and lobby; D: forget the chat account. The database rows are removed by A |
| `onPersonaPassword` | D | `XmppService.registerPersona(personaId, password)` at `GetPermanentSession` and `CreatePersona` |
| `countOnlineUsers` | D | `XmppService.getTotalOnlineUsers()` |

Hooks are awaited, in registration order. The server refuses to start if one has no listener once all areas are merged (last piece).

## 10. Modules, start-up, tests
```ts
// src/app.module.ts
export class AppModule { static register(config: AppConfig, extra?: Type[]): DynamicModule }
// src/bootstrap.ts
export function createApp(config: AppConfig, options?: { extra?: Type[]; seed?: boolean; clock?: Clock }): Promise<NestExpressApplication>;

// test/support/fake-clock.ts
export class FakeClock extends Clock { constructor(start?: Date); advance(ms: number): Promise<void>; }  // runs due timers in order, awaiting each
// test/support/test-app.ts   (needs TEST_MONGO_URI)
export function startTestApp(options?: { extra?: Type[]; seed?: boolean; clock?: Clock }): Promise<TestApp>;
export interface TestApp {
  app: NestExpressApplication; db: Db; url: string;                      // url ends in /Engine.svc
  request(method: string, path: string, options?: { headers?: Record<string, string>; body?: string; form?: Record<string, string> }): Promise<{ status: number; body: string; headers: Headers }>;
  signUp(email?: string): Promise<{ userId: number; headers: { userId: string; securityToken: string } }>;   // user row + session made directly, no HTTP; from piece P6 on
  close(): Promise<void>;                                                // stops the server, drops the database
}
```
Servers (XMPP, UDP) start in `onApplicationBootstrap` and stop in `onApplicationShutdown`. Until the last piece of A adds your module to `src/app.module.ts`, start it in your tests with `extra: [YourModule]`. Do not edit `src/app.module.ts`.

With port 0 the parameters (`XMPP_PORT`, ...) also say 0: a test that follows the address from `GetChatInfo` picks a port itself.

## 11. Which area has which small endpoint
A: `systeminfo`, `security/*`, `crypto/*`, `getregioninfo`, `getrebroadcasters`, `getsocialsettings`, `getsocialnetworkinfo`, `getusersettings`, `heartbeat`, `logging/client`, `carclasses`, `Gifts/*`, `Session/GetChatInfo`, `GetServerInformation`, `GetFreeroamJson`, `LoginAnnouncements`, `NewsArticles`, `Modding/*`, `RecoveryPassword/*`, `Reporting/*`, `CreateTicket`, `ReloadParameters`, `ReloadLoginAnnouncements`, `User/*`, `DriverPersona/*`.
B: `badges/set` (calls `PersonaService.updateBadges`), `achievements/*`, `ReloadAchievements`, `catalog/*`, `personas/*`. C: the rest, with `SendAnnouncement`. B owns `PerformanceBO`'s and `OwnedCarConverter`'s ports.

## Contract changes against the Java names (design contract 1)
1. `DriverPersonaBO.updateCash(persona, newCash)` -> `debitCash` / `creditCash`: Java's read, compute, write would lose money when two changes meet; the ruling on money asks for one conditional atomic update.
2. `PersonaBO.getDefaultCar(personaId)` is not in A, because it needs B's `OwnedCarConverter`. B offers it as `CarSlotService.getDefaultCar(personaId): Promise<XmlInput<'OwnedCarTrans'>>` = converter applied to `personaService.getDefaultCarEntity(personaId)`, an empty `OwnedCarTrans` if null. C calls it there.
3. `repairAllCars` takes the persona id.
4. Calls out of account became `AccountHooks` (rule 1 above).
5. `CarSlotBO.getPersonasCar` recalculates a car whose `carClassHash` is 0; `repairAllCars` here skips that, and the recalculation happens at the next `getPersonasCar`.
