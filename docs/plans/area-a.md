# Plan: area A, foundation and account

Worktree `/home/user/wt/a`, branch `area-a`, base `claude/project-thread-40dvv4` (d9ece0a). Pieces: `area-a.pieces.md` (11).
`J/` below means `/home/user/soapbox-race-core/src/main/java/com/soapboxrace/`.

## What others call
The exact exports, signatures, all document types and their indexes are in **`/root/orch/plans/contracts-a.md`** (written first). It is part of this plan: builders of A implement it word for word; a change to it after "FOUNDATION DONE" goes through the orchestrator.

## 1. Authorities
Acceptance criteria, word for word from `docs/design.md`:
1. "Fresh clone, `.env` with `MONGO_URI`, `npm i`, `npm start`: the server starts, fills an empty database by itself, and starts again on a filled one without changing data." -> P1, P3, P4, P5, P11.
2. "No other service is needed: HTTP, XMPP chat, freeroam UDP and race UDP run in the one Node process. No Redis, MySQL, Openfire or native build step." -> presence in memory (P6), wiring (P11).
3. "Every HTTP endpoint of the Java server exists under `/Engine.svc` (also with doubled slashes) with the same method, path, auth, XML/JSON output, status codes and effects." -> P5 to P10 for the endpoints in contracts section 11.
4. "A simulated client can register, log in, create a driver, buy a car, ..." -> register, log in, create a driver: P7, P8. The rest is B, C, D.
5. "The old Express code is kept untouched in `legacy/`." -> nobody touches it.

Binding clauses of the same file: contracts 1 to 9; rulings "Passwords", "Launcher checks", "Admin endpoints", "Parameters", "`.env`", "Modding", "Money and items", "Not ported", "User-facing text", "Credit".

## 2. Facts from the code
- `package.json` starts `node dist/main.js`, but `tsconfig.json` has `rootDir: "."` with `src` and `test` included, so the output is `dist/src/main.js`. **`npm start` cannot work as it is**: P1 corrects `start` and `start:prod`.
- Versions installed: NestJS 12.7.6, @nestjs/mongoose 12.0.3, mongoose 9.13.6, express 5.3.0, saxes 6.0.0, TypeScript 7.1.2, Node 22.24. Mongoose 9 refuses array updates without `updatePipeline: true` (`mongoose/lib/mongoose.js:256`).
- Nest answers an unmatched route with a `NotFoundException` thrown after all routes (`@nestjs/core/router/routes-resolver.js:83`), and it reaches the global exception filter. That is where the catch-all lives; no controller order to depend on.
- `J/core/engine/EngineExceptionHandler.java`: `EngineException` -> 503 with `ErrorCode` and `InnerException.ErrorCode`; `NotAuthorizedException` -> 401 without body; all else -> 503 with `UnspecifiedError` (-500).
- `J/core/api/util/MarshallerInterceptor.java`: strings are written by the string writer, objects by JAXB. `J/jaxb/util/JAXBUtility.java:48`: root = `@XmlRootElement`, else `@XmlType` name. `unMarshal(xr, classz)` accepts any root name and ignores namespaces.
- Generator input: the only inheritance is `GenericCommerceResult` (abstract), `ArbitrationPacket`, `EventResult`, `EntrantResult`, `LobbyEntrantInfo` with subclasses (some put `extends` on the next line). Three wrapped lists: `BadgeBundle.badgeInputs` (Badges/BadgeInput), `AchievementsAwarded.achievements` (Achievements/AchievementAwarded), `.badges` (Badges/**Badge**), `.progressed` (Progressed/AchievementProgress). Names that differ from the class: `ChatRoom`->`chatRoom`, `ChatServer`->`chatServer`, `UserSettings`->`User_Settings`, `XMPP_CryptoTicketsType`->`CryptoTicketsType`, `XMPP_FriendPersonaType`->`FriendPersona`, all `XMPP_ResponseType*`->`response`. Fields with no `@XmlElement` name use the Java name (`UserInfo.defaultPersonaIdx`, `FraudConfig.userID`). `@XmlElement(name = "int", type = Integer.class)` occurs. `@XmlTransient`: `LobbyEntrantInfo.udpRaceHostIp`, `LoginStatusVO.loginOk`. No `@XmlType(propOrder)` on `BadgeBundle`, `BadgeInput`, `AchievementAwarded`, `AchievementProgress`, `LoginStatusVO`: declaration order. `jaxb/http/ObjectFactory` and `FriendResultStatus` (no XML annotation) are skipped; C ports `FriendResultStatus`'s numbers.
- Seed `/home/user/setting-up-sbrw/Files/MySQL scripts/3. Data.sql`, counted with a tokenizer: achievement 67, achievement_rank 240, achievement_reward 143, amplifiers 5, badge_definition 98, basketdefinition 382, car_classes 169, card_pack 108, card_pack_item 405, category 54, chat_room 1, event 165, event_reward 165, level_rep 60, parameter 72, product 3712, reward_table 403, reward_table_item 1288, treasure_hunt_config 1, vinylproduct 3395. `login_announcement` is empty. INSERTs carry no column list: the order is that of `2. Schema.sql`. No orphan item, no duplicate of a unique key, no bundle product.
- `EngineExceptionTrans` and `EngineInnerExceptionTrans` live in `J/core/engine`, `LoginStatusVO` with nested `Ban` in `J/jaxb/login`.
- The Java server answers gzip for XML, JSON and HTML (`project-defaults.yml`, `gzipFilter`) and always `Connection: close` (`HttpHeaderFilter`).
- `ON DELETE CASCADE` from `persona` (`2. Schema.sql`): car, event_data, inventory (with items), news_article (both references), persona_achievement (with ranks), persona_badge, social_relationship by `remotePersonaId`, treasure_hunt, used_powerup, lobby_entrant, ban by `banned_by_id`.

## 3. Design
### 3.1 Start-up
`main.ts`: `process.loadEnvFile()` (a missing file is fine: the values may be in the environment), `loadConfig(process.env)`, `createApp(config)`, `listen(config.port)`. A `StartupError` (missing or invalid setting, database out of reach, port in use, hook without listener) prints one line and exits with 1; the line never contains `MONGO_URI`, which can hold a password. `createApp` first opens and pings its own connection with a 5 second limit, because the Nest module would retry and print stack traces.
`DatabaseModule` provides `Db` through an async factory: connect, create all indexes, seed, set the counters. Everything that injects `Db` is therefore constructed after the seed, and `ParameterService` can load in `onModuleInit`.
Shutdown: `enableShutdownHooks()`; `Clock` clears its timers in `onModuleDestroy`; open requests end; then the database connection closes.

### 3.2 HTTP pipeline, in order
1. Header `Connection: close`; `x-powered-by` and `etag` off.
2. `/` runs in the path become one (`//Engine.svc//User/x?a=//b` -> `/Engine.svc/User/x?a=//b`; the query is untouched).
3. Body: `application/x-www-form-urlencoded` up to 16 kB (`extended: false`); every other type as text up to 1 MB. Larger -> 413, empty.
4. Guard of `@Secured()`: both headers present, session valid, else 401 empty. This is before the lock, so a stranger cannot queue on someone's lock.
5. Interceptor of `@Secured()`: takes the user's lock, checks the session again (it may have been replaced while waiting), reads the user row again into `session.user` (gone -> 401), runs the handler.
6. Response interceptor: `Xml` / `Html` / `Json`, status 200, gzip when the client accepts it and the text is at least 1024 characters.
7. Exception filter, first match: `StatusReply`; `EngineError` -> 503; unmatched route: GET, HEAD, POST, PUT under `/Engine.svc` -> 200, empty, `application/xml`, anything else -> 404 empty; body-parser errors -> their 4xx, empty; everything else -> logged, 503 with -500. Log lines hold the method and the path without query, the error name and stack; for MongoDB error 11000 only the index name, since the message contains the value (an email).

`EngineError` body, worked by hand for `DisplayNameDuplicate`: `<EngineExceptionTrans><ErrorCode>-762</ErrorCode><InnerException><ErrorCode>-762</ErrorCode></InnerException></EngineExceptionTrans>`. The Java stack trace is left out (ruling "Errors").

### 3.3 XML
Metadata per class: `{ root, fields: XmlField[] }`, base class fields first; `XmlField = { name, type, primitive?, list?, item?, attribute?, default? }`; `item` is the child element inside a wrapper. `marshal` writes attributes, then fields in order. `undefined` -> the default, or 0/false for a primitive, or nothing. `null` -> 0/false for a primitive, else nothing. Empty object -> `<X/>`, empty string -> `<X></X>`. Text escapes `& < >`, `\r` as `&#13;`; attributes also `"`. Characters XML 1.0 forbids are dropped.
`unmarshal` with `saxes` (`xmlns: false`, prefix cut off). Unknown elements are skipped with their content. A number that does not parse leaves the default (JAXB does that too). `int` and `short` wrap to 32 and 16 bits. Limits: depth 32, DOCTYPE refused.
Floats: the shortest decimal that gives the same `float` / `double`; from 10^-3 up to 10^7 plain with at least one decimal, else `d.dddE±n`. Worked: 350000 -> `350000.0`; 100000000 -> `1.0E8`; 12345678 -> `1.2345678E7`; 0.0001 -> `1.0E-4`; 0.64 -> `0.64`.

### 3.4 Database
All schemas with `{ versionKey: false, id: false, minimize: false, strict: 'throw', strictQuery: 'throw', autoIndex: false }`; `Db` builds the models from the connection in one table, so no `forFeature`. Counters: collection `counters` `{ _id: name, value }`, `findOneAndUpdate($inc, upsert)`. At every start each counter is raised (`$max`) to the highest `_id` present, and `personas` to at least 99 (MySQL starts drivers at 100). Seed state: collection `meta`, row `seed` with `done: string[]`. For each file not in `done`: raw `insertMany` with `ordered: false`, duplicates ignored, then the name is added. A start interrupted in the middle resumes; a row the operator deleted later does not come back.
Money: `creditCash` is one update `cash = max(0, min(maxCash, cash + amount))`; `debitCash` the same with the filter `cash >= amount`. A lost answer cannot apply twice, because nobody retries it.

### 3.5 Sessions, parameters, presence
In memory, as in Java. `ParameterService` has three layers: defaults (modding) < database < `.env`. Defaults: `MODDING_ENABLED` true, `MODDING_SERVER_ID` `sbrw-server`, `MODDING_BASE_PATH` = `SERVER_ADDRESS`, `MODDING_FEATURES` empty. Seed parameters not taken over: `ADMIN_AUTH`, `ANNOUNCEMENT_AUTH`, `ENABLE_REDIS`, `OPENFIRE_ADDRESS`, `OPENFIRE_TOKEN`, `SERVER_ADDRESS`, `UDP_FREEROAM_IP`, `UDP_FREEROAM_PORT`, `UDP_RACE_IP`, `UDP_RACE_PORT`, `XMPP_IP`, `XMPP_PORT`: 72 - 12 = 60 rows.
`TICKET_TOKEN` in the database keeps its Java meaning "registration needs a ticket"; who may *create* tickets is decided by `ADMIN_TOKEN` (ruling "Admin endpoints").

### 3.6 Passwords
Stored `scrypt$16384$8$1$<salt base64>$<hash base64>`, 16 byte salt, 64 byte hash, async `crypto.scrypt`, `timingSafeEqual`. If the email is unknown, a dummy hash is computed all the same, so the time does not tell which emails exist. `resetPassword` hashes SHA-1 (hex, lower case) of the typed password, since that is what the launcher will send.

### 3.7 Endpoints of A
All under `/Engine.svc`. S = `@Secured()`. Errors: the filter's.
| Method, path | Auth | In -> out |
|---|---|---|
| POST User/GetPermanentSession | S | -> `UserInfo`; `MaximumUsersLoggedInHardCapReached` at `MAX_ONLINE_PLAYERS`; new token, `onPersonaPassword` for each driver with its first 16 characters |
| POST User/SecureLoginPersona, SecureLogoutPersona | S | `personaId` -> empty |
| POST User/SecureLogout | S | -> empty |
| GET User/authenticateUser | launcher check | `email`, `password` -> `LoginStatusVO`, 200 or 500 |
| GET User/createUser | launcher check | + `inviteTicket` -> the same |
| GET DriverPersona/GetExpLevelPointsMap, GetPersonaInfo, GetPersonaPresenceByName | S | -> `ArrayOfInt`, `ProfileData`, `PersonaPresence` |
| POST DriverPersona/ReserveName, UnreserveName, CreatePersona, DeletePersona, UpdatePersonaPresence, UpdateStatusMessage | S | as in Java; `DeletePersona` answers `<long>0</long>` |
| POST DriverPersona/GetPersonaBaseFromList | none | `PersonaIdArray` -> `ArrayOfPersonaBase` |
| GET Session/GetChatInfo; systeminfo; security/fraudConfig; crypto/relaycryptoticket/:personaId; getregioninfo; getrebroadcasters; getsocialsettings; getsocialnetworkinfo; getusersettings; logging/client; carclasses; NewsArticles; LoginAnnouncements | S | as in Java |
| GET crypto/cryptoticket; GetServerInformation (JSON); GetFreeroamJson (JSON, 404); Modding/GetModInfo (JSON, 404) | none | as in Java |
| POST security/generateWebToken; heartbeat; Gifts/GetAndTriggerAvailableLevelGifts; Reporting/SendHardwareInfo, SendUserSettings | S | as in Java |
| GET Reporting/SendMultiplayerConnect, SendClientPingTime, LoginAnnouncementClicked | S | empty |
| POST RecoveryPassword/resetPassword, forgotPassword (form, HTML) | none | Java's texts |
| POST CreateTicket, ReloadParameters, ReloadLoginAnnouncements (form, HTML) | `ADMIN_TOKEN` | Java's texts |
Outside the prefix: `GET /index.json` (ModNet: `{"built_at": <start time>, "entries": []}`), `GET /password?randomKey=`, `GET /forgotPasswd` (the two JSP forms). `PUT Reporting/*` falls to the catch-all.

## 4. Tasks
See the pieces file. Order: P1 common, P2 XML, P3 database, P4 seed, P5 HTTP and start-up, P6 parameters, sessions, guard -> **FOUNDATION DONE** -> P7 drivers and money, P8 users and login, P9 information endpoints, P10 mail, admin, news, modding, P11 wiring and README (after B, C and D are merged).

## 5. Repository-wide checks this trips
None exist (project sheet).

## 6. Open points
| # | Point | Built provisionally | Mark |
|---|---|---|---|
| 1 | Unmatched path below a known resource, for example `/User/foo`: JAX-RS probably answers 404 there, not the empty 200 | 200 empty for everything unmatched, as the brief says | can wait |
| 2 | **Security.** No limit on login and registration attempts; Java has none, the design does not ask for one | none, noted in the README | can wait; ask the owner before the server goes public |
| 3 | **Security.** `LaunchFilter` lets anyone set the stored `hwid` of any email without a password | `hwid` is stored only after a successful login or registration | can wait |
| 4 | **Privacy.** `forgotPassword` tells whether an email has an account (Java's texts, which the ruling asks to keep) | kept word for word | can wait |
| 5 | Java's cascade deletes the bans that a deleted driver had given | the bans stay, `bannedById` becomes null | can wait |
| 6 | The other five JSP pages (admin forms) | not ported; the endpoints work with any form client | can wait |
| 7 | Recovery keys and tickets are predictable in Java (`Math.random`, clock) | random bytes | settled by good practice, listed for the record |
None stops the build or the merge.

## 7. Order and dependencies
A needs nothing from B, C or D before P11 (dependencies point to A only; hooks). P11 needs their modules by the names `GarageModule` (`src/garage/garage.module.ts`), `AchievementsModule` (`src/achievements/achievements.module.ts`), `RaceModule` (`src/race/race.module.ts`), `SocialModule` (`src/social/social.module.ts`), `RealtimeModule` (`src/realtime/realtime.module.ts`), and that each registers the hooks of contracts section 9.
B needs `DriverPersonaService` (P7) for anything with cash: merge P7 right after the foundation.
