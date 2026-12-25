# Pieces: area A, foundation and account

Plan: `/root/orch/plans/area-a.md`. Contract: `/root/orch/plans/contracts-a.md` (exact names, signatures, fields, indexes: part of every piece). Rulings: `docs/design.md`.
Worktree `/home/user/wt/a`, branch `area-a`, base `claude/project-thread-40dvv4`. Paths are relative to the worktree. `J/` = `/home/user/soapbox-race-core/src/main/java/com/soapboxrace/`.

UNIT(x) = `cd /home/user/wt/a && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/x.test.js'`
E2E(x) = `cd /home/user/wt/a && TEST_MONGO_URI=mongodb://127.0.0.1:27117 /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test --test-concurrency=1 dist/test/e2e/x.test.js'`

Files of behaviour ported from Java carry the header line: `// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core`.
P1 to P6 end at **FOUNDATION DONE**: areas B, C and D start there. P2 and P3 can be built side by side after P1; the rest in order.

### P1 Common helpers, configuration, clock, lock
files (exclusive): `package.json` (only `start`, `start:prod`), `src/config/config.ts`, `src/common/{ref,clock,user-lock,engine-error,java-number,time,safe-equal,startup-error,common.module}.ts`, `test/support/fake-clock.ts`, `test/unit/a-config.test.ts`, `test/unit/a-common.test.ts`
depends on: none
parallel: no
test first:
- a-config: `loadConfig({})` throws `StartupError` whose message names `MONGO_URI`; with only `MONGO_URI` the defaults are 8680, `127.0.0.1`, 5222, 9999, 9998, nulls; `PORT=abc` and `PORT=70000` throw and name `PORT`; `PORT=0` is accepted; empty text counts as unset; no message contains the value of `MONGO_URI`.
- a-common, numbers: `toInt(3.99)`=3, `toInt(-3.99)`=-3, `toInt(3e9)`=2147483647, `toInt(NaN)`=0; `wrapInt(3e9)`=-1294967296; `floatToString`: 0.64->`0.64`, 1->`1.0`, 12345678->`1.2345678E7`, 9999999->`9999999.0`, 0.0001->`1.0E-4`, 0.001->`0.001`, -0->`-0.0`, NaN->`NaN`, Infinity->`INF`, -Infinity->`-INF`; `doubleToString(100000000)`=`1.0E8`, `doubleToString(0.1)`=`0.1`.
- time: `toTicks(new Date(0))`=621355968000000000n; `toTicks(2021-01-01T00:00:00.999Z)`=637450560000000000n (whole seconds, as Java).
- lock: two tasks of user 1 never overlap and keep their order; user 2 is not held up; a task that rejects passes its error on and frees the lock; after the last task the map holds no entry for the user.
- clock: `FakeClock.advance(1000)` runs timers at 300 and 700 in order, with `now()` showing 300 and 700; an interval of 400 runs twice; `clear` stops one; a task that throws does not stop the others. Real `Clock`: `onModuleDestroy` clears a pending timer.
- engine-error: `EngineErrorCode.DisplayNameDuplicate` = -762, `UnspecifiedError` = -500; the number of members equals the number of constants in `J/core/engine/EngineExceptionCode.java`, counted by hand and written into the test.
do: as in contracts section 1. `loadConfig(env: NodeJS.ProcessEnv): AppConfig`. `StartupError extends Error`. `UserLock` = `Map<number, Promise<void>>` of tails. `Clock` starts nothing by itself; its timers go through overridable methods so `FakeClock` needs no Nest. `CommonModule.register(config, clock?)` is global and provides `AppConfig`, `Clock`, `UserLock`. `package.json`: `node dist/src/main.js`, because `rootDir` is `.`.
check: UNIT(a-config), UNIT(a-common)
done when: both pass and `tsc` has no error.

### P2 XML: generator, marshal, unmarshal
files (exclusive): `tools/generate-xml-schema.mjs`, `src/xml/{xml-class,schema.generated,xml}.ts`, `test/unit/a-xml.test.ts`
depends on: P1 (`java-number`)
parallel: yes, beside P3
test first (`a-xml`), exact strings:
- `ArrayOfInt {int:[150,668]}` -> `<ArrayOfInt><int>150</int><int>668</int></ArrayOfInt>`; `ArrayOfString {string:[]}` -> `<ArrayOfString/>`.
- `ProfileData {PersonaId:100, Name:'ABC', Cash:350000, Level:60}` -> `<ProfileData><Boost>0.0</Boost><Cash>350000.0</Cash><IconIndex>0</IconIndex><Level>60</Level><Name>ABC</Name><PercentToLevel>0.0</PercentToLevel><PersonaId>100</PersonaId><Rating>0.0</Rating><Rep>0.0</Rep><RepAtCurrentLevel>0</RepAtCurrentLevel><Score>0</Score></ProfileData>`.
- `XMPP_ResponseTypeLobbyInvite {LobbyInvite:{EventId:5,InvitedByPersonaId:100,LobbyInviteId:9}}` -> `<response status="1" ticket="0"><LobbyInvite><EventId>5</EventId><InviteLifetimeInMilliseconds>10000</InviteLifetimeInMilliseconds><InvitedByPersonaId>100</InvitedByPersonaId><IsPrivate>false</IsPrivate><LobbyInviteId>9</LobbyInviteId></LobbyInvite></response>`.
- base class first: `LobbyEntrantAdded {LobbyId:7,PersonaId:100,State:'InLobby'}` has GridIndex, Heat (`0.0`), Level, PersonaId, State, LobbyId in that order (take the enum value from the generated union).
- wrapper: `AchievementsAwarded {Badges:[{SlotId:1}]}` has `<Badges><Badge>...</Badge></Badges>` and no `Achievements`; `BadgeBundle` with two `BadgeInput` reads back as `Badges` of length 2.
- `marshal('ChatServer', {})` starts with `<chatServer>`, `UserSettings` with `<User_Settings>`; `marshal('UserInfo', null)` = `''`.
- escape: name `a<b>&"c` -> `a&lt;b&gt;&amp;"c`; U+0001 is dropped.
- `NewsArticleTrans.Timestamp` 637450560000000000n is written in full; a `Date` as `2021-01-01T00:00:00.000Z`.
- unmarshal: namespace and prefix ignored (`<a:PersonaIdArray xmlns:a="x"><a:PersonaIds><b:long xmlns:b="y">100</b:long></a:PersonaIds></a:PersonaIdArray>` -> `{PersonaIds:{long:[100]}}`); an unknown element with children is skipped; missing primitive 0, missing list `[]`, missing object `undefined`; `<Level>x</Level>` -> 0; `true` and `1` are true; an unknown enum value -> `undefined`; DOCTYPE, broken XML, empty text and depth 33 throw `XmlError`.
- one `CustomCarTrans` text from the seed (the first row of `basketdefinition`, inside `OwnedCarTrans`) survives unmarshal -> marshal -> unmarshal unchanged.
do: the generator is a small Java **tokenizer** (comments, strings, identifiers, punctuation) plus a reader of class headers, annotations and fields; no regular expression over raw source. Input: `jaxb/http`, `jaxb/xmpp`, `jaxb/login/LoginStatusVO.java`, `core/engine/Engine{,Inner}ExceptionTrans.java` under the directory given as argument. It fails loudly on an annotation or type it does not know. Special cases as in plan section 2; literal initialisers become `default`; `NewsArticleTrans.Timestamp` is `bigint`. Output is sorted by class name and starts with a "generated, do not edit" line with the command. Interfaces and rules: contracts section 2, plan 3.3.
check: `cd /home/user/wt/a && node tools/generate-xml-schema.mjs /home/user/soapbox-race-core/src/main/java/com/soapboxrace` (twice: no difference), then UNIT(a-xml)
done when: the check passes and the file has an interface for every class of the input except `ObjectFactory`.

### P3 Database: schemas and `Db`
files (exclusive): `src/database/schemas/*.ts` (one per root document of contracts section 3), `src/database/{schema-options,db.service,database.module,check-database,index}.ts`, `test/support/test-db.ts`, `test/e2e/a-database.test.ts`
depends on: P1
parallel: yes, beside P2
test first (`a-database`, on a random database):
- `nextId('personas')` called 50 times at once gives 100..149; `nextId('lobbies')` starts at 1.
- `insert(db.personas, {userId:1,name:'ABC'})` returns a plain object with every field and the defaults of the contract; the same name again -> `isDuplicateKey` true; an unknown field in a write and in a filter throws.
- `insert(db.cars, ...)` stores paints with a field called `group` and no `_id` in the sub-rows; `ownershipType` is `CustomizedCar`.
- for every row of the contract's table: the model exists, and its indexes in the database (`listIndexes`) are the ones listed, unique where listed.
- `isRare({rarity:0.05})` true, `0.06` false.
- `checkDatabase('mongodb://user:secret@127.0.0.1:1/x')` rejects in under 7 seconds with a `StartupError` of one line without `secret`.
do: contracts section 3, plan 3.4. `schemaOptions` in one place; `Db` creates the models from `connection.model(name, schema, collection)`. Interfaces are the contract's, `_id` included. `Db.prepare()`: create the indexes, then raise the counters (only number-keyed collections that use `nextId`). `DatabaseModule.register(config, { seed })` is global; async factory for `Db`; it takes the seed function as a parameter until P4 plugs it in. Read each entity in `J/core/jpa` while writing its schema: the Java initialisers are the defaults. `test-db.ts`: `openTestDb(): Promise<{ db: Db; uri: string; close(): Promise<void> }>`; without `TEST_MONGO_URI` it fails with a clear message.
check: E2E(a-database)
done when: it passes, and no test database is left behind.

### P4 Seed
files (exclusive): `tools/convert-seed.mjs`, `seed/*.json`, `src/database/seed.ts`, `src/database/database.module.ts` (only to plug the seed in), `test/unit/a-seed.test.ts`, `test/e2e/a-seed.test.ts`
depends on: P3
parallel: no
test first:
- unit, rows per file: achievements 67, achievementRanks 240, achievementRewards 143, amplifiers 5, badgeDefinitions 98, basketDefinitions 382, carClasses 169, cardPacks 108 (405 items in all), categories 54, chatRooms 1, events 165, eventRewards 165, levelReps 60, parameters 60, products 3712, rewardTables 403 (1288 items in all), treasureHuntConfigs 1, vinylProducts 3395.
- unit, values: event 3 = Sprint "Bristol & Diamond (Sprint) " (keep the space exactly as in the file), `isEnabled` false, `isRaceAgainEnabled` true, `carClassHash` -405837480, `trackLength` 5, rewards `3_generic`; amplifier 4 = `SRV-AMP-CASH`, 2, 0; achievementReward 3 script is `generator.findRandomRatedItem('skillmod_race', 3)`; achievementReward 8 description is `19" Work Wheels`; levelRep 1 = 150; none of the 12 parameters of plan 3.5; `achievements` 1 `badgeDefinitionId` 30 and `autoUpdate` true.
- unit, every row: `new Model(row)` validates without error and `toObject()` equals the row (so no field is missing or unknown); every reference exists (rank -> achievement, achievement -> badge, event -> reward -> table, basket -> product).
- e2e: an empty database is filled; a second start changes nothing (compare counts, and a parameter edited and a product deleted in between stay as they are); with `done` missing `products` and half of its rows present, the start completes it; `nextId('products')` = 7377 afterwards.
do: a character tokenizer for the mysqldump text: strings with `\'`, `\"`, `\\`, `\n`, `\r`, `\0`, `NULL`, numbers, `_binary '<byte>'` -> boolean (`\0` false, 0x01 true). Column names come from `2. Schema.sql`, whose path is the second argument. A mapping per table: SQL column -> contract field, `drop` for `bundleItems`, `rewardTitle`, `isGift` of product. The converter fails on a column that is neither mapped nor dropped. Card pack items and reward table items go into their parents, ordered by id. Output: one row per line, so differences stay readable. `seed.ts`: plan 3.4; the folder is found from `import.meta.url` (`dist/src/database` -> `../../../seed`).
check: `cd /home/user/wt/a && node tools/convert-seed.mjs "/home/user/setting-up-sbrw/Files/MySQL scripts/3. Data.sql" "/home/user/setting-up-sbrw/Files/MySQL scripts/2. Schema.sql"`, then UNIT(a-seed), E2E(a-seed)
done when: all pass and a second run of the converter changes nothing.

### P5 HTTP pipeline and start-up
files (exclusive): `src/main.ts`, `src/bootstrap.ts`, `src/app.module.ts`, `src/common/{http,response.interceptor,error.filter,request.middleware,compress}.ts`, `test/support/test-app.ts`, `test/e2e/a-http.test.ts`
depends on: P2, P4
parallel: no
test first (`a-http`, with a small test controller passed in `extra`, `seed: false`):
- `Xml('ArrayOfInt')` on a POST -> 200, `application/xml`, exact body; `Xml()` returning `''` -> 200, length 0; `Xml('ArrayOfInt')` returning null -> 204.
- `XmlBody` gives the object; broken XML -> 503 with -500; `QueryInt('x')`: `5` -> 5, absent -> null, `abc` -> 404; `QueryText` with `?a=1&a=2` -> `1`; `FormText` from a form post.
- `EngineError(DisplayNameDuplicate)` -> 503 and exactly the text of plan 3.2; a plain `Error('secret text')` -> 503 with -500 and no `secret text` in the body; `StatusReply(500, 'LoginStatusVO', ...)` -> 500 with XML; `StatusReply(401)` -> 401, empty.
- unmatched `GET`, `POST`, `PUT /Engine.svc/nothing/here` -> 200, empty; `DELETE` there and `GET /elsewhere` -> 404, empty.
- `//Engine.svc//test/echo?v=a//b` reaches the handler with `a//b`.
- every answer has `connection: close`, none has `x-powered-by` or `etag`.
- a text of 2000 characters with `accept-encoding: gzip` arrives with `content-encoding: gzip` and reads the same; without the header plain; a short one plain. A request body sent gzipped is understood.
- a text body of 1 MB + 1 byte -> 413; a form of 16 kB + 1 -> 413.
- logs of a failing request do not contain its query string.
- start-up, as child processes of `dist/src/main.js` in an empty directory: no `MONGO_URI` -> exit code 1 and one line naming it; unreachable database -> 1, one line; port in use -> 1, one line; a normal start then `SIGTERM` -> exit within 5 seconds.
do: plan 3.1 and 3.2, contracts sections 1 and 10. `app.setGlobalPrefix('Engine.svc', { exclude: ['index.json', 'password', 'forgotPasswd'] })`, `bodyParser: false`, `abortOnError: false`. `compress(request, text)` is used by the interceptor and by the filter. `AppModule.register` imports `CommonModule`, `DatabaseModule` and `extra`; P6 adds `AccountModule`. `TestApp.request` uses `fetch`.
check: E2E(a-http)
done when: it passes and `npm start` with a `.env` (`MONGO_URI` only) prints that the server listens.

### P6 Parameters, sessions, guard, presence, hooks
files (exclusive): `src/account/{account.module,account-hooks,parameter.service,token-session,token-session.service,presence.service}.ts`, `src/common/secured.ts`, `src/app.module.ts` (one import), `test/support/test-app.ts` (`signUp`), `test/unit/a-session.test.ts`, `test/e2e/a-secured.test.ts`
depends on: P5
parallel: no
test first:
- unit, parameters (over a fake `Db` with rows): `getIntParam` missing throws and names the parameter, `'12x'` throws; default used for missing and for empty text; `getBoolParam` `TRUE` true, missing false; `getStrListParam` `a;b` -> 2, empty -> `[]`; `getFloatParam('0.1')` = `Math.fround(0.1)`; `getMaxCash` premium and free; `XMPP_IP` in the database is overruled by `PUBLIC_HOST`; `ADMIN_AUTH` in the database is ignored: null without `ADMIN_TOKEN`; `MODDING_ENABLED` missing -> true, `false` in the database -> false; `SERVER_ADDRESS` = `http://127.0.0.1:8680`.
- unit, sessions with `FakeClock`: token of another user -> 401; valid until exactly the end (`SESSION_LENGTH_MINUTES` 130), 401 one ms later and then forgotten; a second `createToken` for the user leaves only the new one after `deleteByUserId`; `verifyPersonaOwnership` of a foreign driver -> `RemotePersonaDoesNotBelongToUser`, fatal; `setActivePersonaId(session, 0)` always allowed.
- unit, presence: listener called once for a change, not for the same value, not for persona 0; `removePresence` reports 0; a listener that rejects is logged and does not reach the caller.
- unit, hooks: awaited in order, the first failure stops the rest and reaches the caller; `countOnlineUsers` without source = 0; `missing()` lists the hooks without listener.
- e2e, guard: no header, one header, empty header, wrong token, `userId=abc` -> 401, empty; right -> 200; `session.user.isAdmin` changed in the database is seen by the next request; two parallel requests of one user do not overlap, of two users they do; a session deleted while its second request waits -> 401.
do: contracts sections 4, 5, 8, 9; plan 3.2 (4, 5), 3.5. `createToken` reads the drivers of the user for `allowedPersonaIds` before it stores the session. `Secured()` = `applyDecorators(UseGuards(SessionGuard), UseInterceptors(UserLockInterceptor))`. `AccountModule` is global and exports every service it has. `PresenceService` and `TokenSessionService` keep maps only.
check: UNIT(a-session), E2E(a-secured), E2E(a-http)
done when: all pass.

## >>> FOUNDATION DONE: merge; areas B, C and D start here. Merge P7 as soon as it is ready, B needs its cash methods. <<<

### P7 Drivers and money
files (exclusive): `src/account/{persona.service,driver-persona.service,driver-persona.controller}.ts`, `src/account/account.module.ts`, `test/e2e/a-driver.test.ts`
depends on: P6
parallel: no
test first (`a-driver`, seeded):
- `CreatePersona?name=TESTER&iconIndex=3` -> `ProfileData` with Cash `350000.0`, Level 60, IconIndex 3; the hooks `onPersonaCreated` and `onPersonaPassword(id, first 16 characters of the token)` ran; a `treasureHunts` row has 15 coins, streak 1, today's local date; the session may use the new driver at once.
- name `ab`, `abc`, 16 characters, missing -> `DisplayNameNotAllowed` (-765); taken name -> -762; icon 27 and -1 -> `InvalidOperation` (8); a fourth driver -> `MaximumNumberOfPersonasForUserReached`; two users creating one name at the same time: one succeeds, the other gets -762.
- a hook that fails: 503, and neither driver nor treasure hunt row remains.
- `ReserveName`: free -> `<ArrayOfString/>`, taken -> `<ArrayOfString><string>NONE</string></ArrayOfString>`.
- `GetExpLevelPointsMap` begins 150, 668, 1800, 3817 (150; +518; +1132; +2017) and has 60 numbers.
- `GetPersonaInfo` with a badge whose achievement has rank 1 `Completed`, rank 2 `RewardWaiting`, rank 3 `InProgress` shows the rank row of rank 2; a badge without finished rank is left out.
- `UpdateStatusMessage` on a foreign driver -> error; own -> the same `PersonaMotto` back and stored. `GetPersonaPresenceByName?displayName=tester` finds `TESTER`; unknown -> `PersonaNotFound`. `GetPersonaBaseFromList` without headers works and stops at the first unknown id, as Java does.
- `DeletePersona` -> `<long>0</long>`; rows of the driver in `cars`, `eventData`, `inventories`, `inventoryItems`, `newsArticles` (both references), `personaAchievements`, `personaBadges`, `socialRelationships` (by `remotePersonaId`), `treasureHunts`, `usedPowerups` are gone, another driver's stay; a ban it gave stays with `bannedById` null; `selectedPersonaIndex` drops by one, never below 0; the session may no longer use it.
- cash, start 100: `creditCash(50)` = 150; `debitCash(200)` = null and still 150; `debitCash(150)` = 0; `creditCash(1e9)` = 100000000; `creditCash(-2e9)` = 0; 20 parallel `debitCash(10)` on 100: 10 succeed, the end is 0; `debitCash(-1)` and `NaN` throw.
- `getDefaultCarEntity`: none -> null; `curCarIndex` 5 with 2 cars gives the second and stores 1; `changeDefaultCar` to the second car stores 1; `repairAllCars` sets 100 on all. `updateBadges`: slot 4 and an unknown badge throw; the same slot twice keeps one row.
do: port `PersonaBO`, `DriverPersonaBO`, `api/DriverPersona` with the changes in contracts. Create: insert the driver (unique name decides), then the treasure hunt row, then the hooks; on failure remove what was made and rethrow. Delete: hook first, then the dependent rows, the driver last, so that a broken run can be repeated. `debitCash` and `creditCash` as in plan 3.4 with `updatePipeline: true`.
check: E2E(a-driver)
done when: it passes.

### P8 Users: registration, login, bans, hardware
files (exclusive): `src/account/{password,user.service,login.service,ban.service,hardware-info.service,launcher-check,online-users.service,user.controller,reporting.controller}.ts`, `src/account/account.module.ts`, `test/unit/a-password.test.ts`, `test/unit/a-launcher.test.ts`, `test/e2e/a-user.test.ts`
depends on: P7
parallel: no
test first:
- a-password: right and wrong password; two hashes of one password differ; broken stored text -> false, no exception.
- a-launcher: `compareVersions('1.2','1.2.1')` = -1, `('2.0','1.9')` = 1, equal 0; off by default lets everything pass; on: `X-UserAgent: GameLauncherReborn 2.1.0` against `sbrw: 2.1.1` refused, `2.1.1` passes; `LegacyLauncher`, another name, Electron `user-agent: x/1.0`, no header at all, as in `J/core/api/util/LaunchFilter.java`; refused = 401 with `LoginStatusVO` and Java's text; a malformed header or setting refuses instead of throwing.
- a-user: `createUser` -> 200 with `UserId` and token; the same email in other letters -> 500 `Registration Error: Registration limit reached for email!`; `abc` -> `Registration Error: Invalid Email Format!`; two registrations of one email at once: one succeeds.
- `authenticateUser` wrong password and unknown email -> 500 and exactly `<LoginStatusVO><UserId>0</UserId><LoginToken></LoginToken><Description>LOGIN ERROR</Description></LoginStatusVO>`; locked -> `Account locked. Contact an administrator.`; banned hardware -> `<Ban><Reason>Your computer is banned from this server.</Reason></Ban>`; banned user with an end -> reason and `Expires`; ban ended -> login works; a new login makes the old token invalid; the password column does not hold the sent text.
- with `TICKET_TOKEN` set: wrong ticket, used ticket, good ticket (then marked with the user); two registrations with one ticket at once: one succeeds; if the email is taken the ticket stays free.
- `GetPermanentSession` -> new token, the old one dead, `UserInfo` with the drivers in order, `onPersonaPassword` per driver; `MAX_ONLINE_PLAYERS` = 0 -> `MaximumUsersLoggedInHardCapReached`. `SecureLoginPersona`: hook called, `selectedPersonaIndex` = place of the driver, foreign driver refused. `SecureLogoutPersona`, `SecureLogout`: presence gone, session closed.
- `SendHardwareInfo` with `GenuineIntel` stores the hash on the user, the same machine twice keeps one row; another vendor closes the session.
- `BanService.checkExpiredBans` with `FakeClock`: an ended ban becomes inactive and its hardware free. `banUser` marks the hardware.
do: port `UserBO`, `TokenSessionBO.login`, `BanBO`, `HardwareInfoBO`, `OnlineUsersBO`, `api/User`, `api/Reporting`, `LaunchFilter`; plan 3.5, 3.6, open point 3. Registration order: `nextId('users')`, claim the ticket with one conditional update (`userId: null`), insert the user, on a duplicate email free the ticket. `Expires` = `Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'full' })`. Java's `empty-ticket` rows are not written. Bans are checked every minute and online users counted every minute through `Clock`. Never log email, password, IP, hardware data.
check: UNIT(a-password), UNIT(a-launcher), E2E(a-user)
done when: all pass.

### P9 Information endpoints
files (exclusive): `src/account/{system.controller,session.controller,session.service,server-information.service,server-information.controller,scenery,build-info}.ts`, `src/account/account.module.ts`, `test/e2e/a-system.test.ts`
depends on: P8
parallel: no
test first (`a-system`): one case per endpoint with the body worked out from the Java method:
- `getregioninfo` exactly `<RegionInfo><CountdownProposalInMilliseconds>3000</...>` with 1000, 15000, 30000, 1000, 9600, 60000 in schema order; `heartbeat` -> `<HeartBeat><MetagameFlags>2</MetagameFlags><enabledBitField>0</enabledBitField></HeartBeat>`; `security/fraudConfig` -> 12, 1000000, 360000, 1000000 and the user id; `logging/client` -> `<ClientConfigTrans/>`; `getrebroadcasters` -> `PUBLIC_HOST` and `FREEROAM_PORT`; `Session/GetChatInfo` -> room `TXT_CHAT_LANG_ENGLISH`, `EN`, 2, prefix `sbrw`, address from `.env`.
- `crypto/cryptoticket` without headers: ticket is 32 bytes starting 10, 11, 12, 13, `TicketIv` 16 bytes and different each time; `relaycryptoticket/100` gives the session's ticket.
- `getusersettings`: scenery `SCENERY_GROUP_NORMAL`, holiday id 0, the disabled group with `_DISABLE`, `maxLevel` 60; `carclasses` six classes in Java's order; `systeminfo` with `ClientVersion` `1614b`; `Gifts/...` and `getsocialsettings`, `getsocialnetworkinfo`.
- `GetServerInformation` without headers: JSON with every property of `ServerInformationVO` (null where the parameter is null), `serverName` `Dev Server`, `requireTicket` false, `numberOfRegistered` after one minute of `FakeClock` counts the test user.
- `GetFreeroamJson`: file named in the parameter -> its content; no parameter or no file -> 404.
- each secured one without headers -> 401 (loop over the list).
do: port `api/{SystemInfo,Security,Crypto,GetRegionInfo,GetRebroadcasters,GetSocialSettings,GetSocialNetworkInfo,GetUserSettings,HeartBeat,Logging,CarClasses,Gifts,Session,GetServerInformation,GetFreeroamJson}.java`, `SessionBO`, `GetServerInformationBO`, `SceneryUtil`. `BuildInfo`: version from `package.json`, no git.
check: E2E(a-system)
done when: it passes.

### P10 Mail, tickets, reload, announcements, news, modding
files (exclusive): `src/account/{recovery-password.service,mailer,invite-ticket.service,login-announcement.service,news-article.service,modding.service,recovery-password.controller,admin.controller,content.controller,pages.controller,html}.ts`, `src/account/account.module.ts`, `test/unit/a-html.test.ts`, `test/e2e/a-content.test.ts`
depends on: P9
parallel: no
test first:
- a-html: `escapeHtml('<a href="x">\'&')` = `&lt;a href=&quot;x&quot;&gt;&#39;&amp;`.
- recovery, with a fake mailer: unknown email `ERROR: Invalid email!`; first request sends a mail whose link is `http://127.0.0.1:8680/password?randomKey=<64 hex characters>` and answers `Link to reset password sent to: [..]`; a second within the hour -> Java's "already sent" text; a mailer that fails -> `ERROR: Can't send email!` and no row; no `SMTP_URL` -> the same; reset: empty values, different passwords, wrong key, key after 1 hour, key used twice (also at the same moment: one wins), success -> login with SHA-1 of the new password works, the old one fails.
- `GET /password?randomKey="><script>` shows the key escaped; `/forgotPasswd` shows the form; both post to `Engine.svc/RecoveryPassword/...`.
- admin: without `ADMIN_TOKEN`: `ReloadParameters` and `ReloadLoginAnnouncements` -> `ERROR! no admin token set in DB`, `CreateTicket` -> `ERROR! invalid admin token!`; wrong token -> Java's texts; right token: a parameter changed in the database takes effect, the announcement cache is emptied, a ticket is made and the same Discord name gets the same ticket; a Discord name with `<b>` comes back escaped.
- `LoginAnnouncements?language=EN` gives rows with language null and `EN`, `ImagesPath` `http://i.imgur.com/`, checksum -1; without `language` only the null rows; asking 1000 different languages keeps the cache at 100 entries or fewer.
- `NewsArticles`: rows of the active driver and rows without driver; type and filter as Java's numbers (`FriendLeveledUp` 2, `Friends` 2), ticks as in P1.
- `Modding/GetModInfo` without any parameter: `{"basePath":"http://127.0.0.1:8680","serverID":"sbrw-server","features":[]}`; `MODDING_ENABLED` false -> 404; `GET /index.json` -> `built_at` an ISO time, `entries` `[]`.
do: port `RecoveryPasswordBO`, `InviteTicketBO`, `LoginAnnouncementBO`, `NewsArticleBO`, `ModdingBO` and their endpoints; plan 3.5 to 3.7, open points 4 and 7. Mail text word for word from Java; sender `MAIL_FROM`, else the parameter `EMAIL_FROM`. The mail is sent before the row is written, as in Java. Reset claims the key with one conditional update (`isClose: false`, not expired) before it changes the password. Tokens are compared with `safeEqual`.
check: UNIT(a-html), E2E(a-content)
done when: all pass.

### P11 Wiring of all areas, README, `.env.example`
files (exclusive): `src/app.module.ts`, `src/account/account-hooks.ts` (start-up check), `.env.example`, `README.md`, `CHANGELOG.md`, `test/e2e/a-start.test.ts`
depends on: P10, and areas B, C and D merged (module names in plan section 7: compare when built)
parallel: no
test first (`a-start`):
- the whole server starts with only `MONGO_URI` and free ports, every route of contracts section 11 is known to the router (compare the registered routes with the list of `@Path` in `J/core/api`, written into the test as a table of method and path; secured ones answer 401 without headers), stops on `SIGTERM` within 5 seconds with no timer or socket left.
- a second start on the filled database changes no document (compare counts and a hash of each seeded collection).
- a hook without listener: `AccountHooks.assertComplete()` throws a `StartupError` naming it. `createApp` calls it only when all area modules are present, never for a test's `extra` alone.
do: add the five area modules. README: what it is, requirements (Node 22.12, MongoDB), the three steps (`.env`, `npm i`, `npm start`), table of settings, ports to open (TCP 8680, 5222; UDP 9998, 9999), playing over a network (`PUBLIC_HOST`), adding the server to the launcher (`http://<PUBLIC_HOST>:8680/Engine.svc`), making an admin (`isAdmin` on the user row), parameters and `ReloadParameters`, invite tickets, mail, own mods, tests, regenerating the XML schema and the seed, a note that there is no limit on login attempts (open point 2), the old code in `legacy/`, credits as the ruling "Credit" asks, licence GPL-3.0. Every sentence of the old README that is no longer true goes. `.env.example` has every setting with its default, only `MONGO_URI` uncommented.
check: E2E(a-start), then `cd /home/user/wt/a && TEST_MONGO_URI=mongodb://127.0.0.1:27117 /root/orch/bin/heavy.sh bash -c 'npm run build && node --test "dist/test/unit/a-*.test.js" && node --test --test-concurrency=1 "dist/test/e2e/a-*.test.js"'`
done when: all pass, and the README's steps, followed word for word in a fresh clone, give a running server.
