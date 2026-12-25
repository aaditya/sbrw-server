# Area C pieces: race and social

Item: area C of `docs/design.md`. Plan: `/root/orch/plans/area-c.md` (section numbers below point there). Rulings: `/root/orch/plans/area-c.rulings.md` if it exists; a ruling wins over this file. Worktree: `/home/user/wt/c`. Branch: `area-c`. Base: `claude/project-thread-40dvv4` **with area A merged, and with B and D merged or present as signature files** (plan, open point 1). P6 needs only A.

For every piece:
- Java source: `bash /tmp/s.sh core/bo/<Name>.java`. Names, texts and constants come from there; the plan says where to differ.
- Names from A are in `/root/orch/plans/contracts-a.md`. Names from B and D are in plan section 7, all **compare when built**.
- Tests: `test/unit/c-*.test.ts` build the service with `new` and small fakes written in the test file (a fake `XmppService` is an object that pushes `{ personaId, typeName, value }` into an array). `test/e2e/c-*.test.ts` need MongoDB and use `startTestApp()`; until P3 and P12 they build the services with `new` around `testApp.db`.
- Import classes that Nest injects as values, not with `import type`.
- UNIT(`x`) = `cd /home/user/wt/c && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/x.test.js'`
- E2E(`x`) = `cd /home/user/wt/c && TEST_MONGO_URI=mongodb://127.0.0.1:27117 /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/e2e/x.test.js'`
- Each file starts with a one-line credit to soapbox-race-core (GPL-3.0).

Waves: P1, P2, P4, P6 -> P3, P5, P7 -> P8, P9 -> P10 -> P11 -> P12.

### P1 Player reports and admin commands
files (exclusive): src/social/social.service.ts, src/social/admin.service.ts, src/social/admin-command.ts, test/unit/c-admin.test.ts, test/e2e/c-social-report.test.ts
depends on: none
parallel: yes
test first:
- c-admin, `parseCommand(text, now)` with now = 2026-01-01T00:00:00Z: `/ban 1d cheating a lot` -> `BAN`, ends 2026-01-02T00:00:00Z, reason `cheating a lot`; `/ban 1h30m` -> ends 01:30, reason null; `/ban cheating` -> no end, reason `cheating`; `/ban` -> `BAN`, both null; `/KICK` -> `KICK`; `/unban` -> `UNBAN`; `/hello` -> `UNKNOWN`; `/ban ` (space at the end) -> as `/ban`.
- c-admin, `AdminService` with fakes: unknown persona: nothing sent; ban of a banned user: only `User is already banned!`; ban: `banUser` called with the admin's persona row, then the kick string to the target, then `deleteByUserId`, then `Banned user!` to the admin; kick: `Kicked user!`; unban of a free user: `User is not banned!`; unban: `expireBan`, `Unbanned user!`.
- c-social-report: `sendReport(1, 2, 3, 'text', 4, 5, 6)` stores one row in `reports` with `hacksdetected: 6`; null arguments are stored as null.
do:
- `SocialService.sendReport(personaId, abuserPersonaId, petitionType, description, customCarID, chatMinutes, hacksDetected): Promise<void>` (numbers `number | null`): `db.insert(db.reports, ...)`; note the field name `hacksdetected`.
- `admin-command.ts`: `interface AdminCommand { action: 'BAN' | 'KICK' | 'UNBAN' | 'UNKNOWN'; reason: string | null; timeEnd: Date | null }`, `parseCommand(command: string, now: Date): AdminCommand`, `lengthToSeconds(text: string): number` (`d h m s`; '' and '0' give 0). Remove only the first `/`; split on one space; drop empty strings at the end, as Java's `split` does.
- `AdminService.sendCommand(personaId, abuserPersonaId, command): Promise<void>`. Injects `Db`, `Clock`, `TokenSessionService`, `BanService`, `XmppService`. User = `db.users.findById(persona.userId).lean()`. Kick = `xmpp.send('<NewsArticleTrans><ExpiryTime><', personaId)`, then `deleteByUserId`. Texts through `createSystemMessage` and `xmpp.send`.
check: UNIT(`c-admin`), then E2E(`c-social-report`)
done when: both pass.

### P2 Friends and blocks
files (exclusive): src/social/social-relationship.service.ts, test/e2e/c-social-relationship.test.ts
depends on: none (needs A's index `userId + remoteUserId` to be unique; if it is not, stop and report)
parallel: yes
test first (three users with one driver each: Ann, Bob, Cid):
- add: rows (Bob, Ann, 0) and (Ann, Bob, 3); result 0 with Bob's `FriendPersona` (`originalName` `test`, `socialNetwork` 0, no `presence`); Bob gets `XMPP_FriendPersonaType` with presence 3.
- add unknown name: result 3; own name: 1; another driver of the own account: 1; again: 2; the other way round: 2; target has blocked me: `SocialFriendRequestNotResolvable`, not fatal; persona 0: `FailedSessionSecurityPolicy`.
- Ann and Bob add each other with `Promise.all`: exactly two rows for the pair, one result 0 and one result 2.
- accept by Bob: both rows 1; Ann gets `XMPP_ResponseTypePersonaBase` with Bob's presence; answer is Ann's `PersonaBase`. Accept by Ann (the sender): `SocialFriendRequestNotResolvable`, rows unchanged. Resolution 2: the same error.
- reject by Bob: no rows, Ann gets presence 0, answer null.
- remove: both rows gone, answer is the **caller's** `PersonaBase`; with a block on either side: `SocialFriendRequestNotResolvable`, rows unchanged; no rows: the same.
- block a friend: my row 2, the other row gone, other gets presence 0. Block someone who blocked me: both rows 2, nothing sent. Unblock: my row gone, the other's block still there. Unblock without a block: `SocialFriendRequestNotResolvable`.
- lists: a pending request has presence 3 and is the `remotePersonaId` driver only; a friend appears once per driver with the live presence; a sent request (3) is not listed; blocked list and blockers list as in Java (`long` holds user ids).
- a presence update for Ann reaches the `remotePersonaId` of each of her rows; a failing send does not reject the listener's caller.
do: `SocialRelationshipService` with `getFriendsList(userId)`, `getBlockedUserList(userId)`, `getBlockersByUsers(personaId)`, `addFriend(activePersonaId, displayName: string | null)`, `resolveFriendsRequest(activePersonaId, friendPersonaId, resolution): Promise<XmlInput<'PersonaBase'> | null>`, `removeFriend(activePersonaId, friendPersonaId)`, `blockPlayer(userId, activePersonaId, otherPersonaId)`, `unblockPlayer(userId, otherPersonaId)`; ids are `number | null`, null is treated as "not found". Injects `Db`, `DriverPersonaService`, `PresenceService`, `XmppService`. Writes exactly as the table in plan 3.7: status in every filter, inserts in ascending `userId`, `isDuplicateKey` handled. `onModuleInit` registers `presence.onUpdated`; the listener catches and logs. Error codes and their order as in Java. `XMPP_FriendPersonaType`, `FriendPersona`, `FriendResult` and `BasicBlockPlayerInfo` have lower-case XML names (`iconIndex`, `persona`, `result`).
check: E2E(`c-social-relationship`)
done when: it passes.

### P3 Social endpoints
files (exclusive): src/social/friends.controller.ts, src/social/social.controller.ts, src/social/send-announcement.controller.ts, src/social/social.module.ts, test/e2e/c-social-http.test.ts
depends on: P1, P2
parallel: yes
test first (`startTestApp({ extra: [SocialModule] })`):
- every friend route without headers: 401. Add, list, accept, remove over HTTP: root elements `FriendResult`, `PersonaFriendsList`, `PersonaBase`.
- `resolvefriendsrequest?...&resolution=0`: status 200, empty body.
- `otherPersonaId=abc`: 404.
- petition by a player with `/kick`: stored as a report; by an admin: no report, target's session gone; without `description` by a player: a report with null.
- `SendAnnouncement` with no `ADMIN_TOKEN`: `ERROR! no announcement token set in DB`; wrong or missing token: `ERROR! invalid admin token`; right: `SUCCESS! sent announcement` and `sendChatAnnouncement` called once. Content type `text/html`.
do: routes of plan 3.2 for `src/social`. `resolvefriendsrequest` uses `@Xml()` and returns `marshal('PersonaBase', result)`; the others `@Xml('<Type>')`. Petition: `session.user.isAdmin && description?.startsWith('/')` -> `AdminService`, else `sendReport(..., 0)`. Token: `parameters.getStrParam('ANNOUNCEMENT_AUTH')`, compared with `safeEqual`. `SocialModule` imports `RealtimeModule`, exports its three services.
check: E2E(`c-social-http`)
done when: it passes.

### P4 Matchmaking queue, lobby messages, DNF timer
files (exclusive): src/race/matchmaking.service.ts, src/race/lobby-messaging.service.ts, src/race/dnf-timer.service.ts, test/unit/c-matchmaking.test.ts, test/unit/c-lobby-messaging.test.ts
depends on: none (its `Lobby` parameter is the structural type `{ id: number; event: Event; isPrivate: boolean; personaId: number }`, declared here as `LobbyHeader`)
parallel: yes
test first:
- matchmaking: queue 1 (class 5), 2 (class 6), 3 (class 5): `getPlayerFromQueue(5)` = 1, `(6)` = 2, `(9)` = -1, `(607077938)` = 1; `getPlayersFromQueue(5)` = [1, 3]; adding 1 again with class 6 replaces the class; remove; `ignoreEvent(1, 7)` then `isEventIgnored(1, 7)` true, `(1, 8)` false, false after `resetIgnoredEvents(1)`; a presence event for 1, a login of 1 and a logout of 1 each remove 1 from the queue.
- messages: invitation to the creator has only `EventId`, `LobbyInviteId`; to another persona also `InvitedByPersonaId`, `InviteLifetimeInMilliseconds`, `IsPrivate`; join message `Heat` 1, `Level`, `PersonaId`, `LobbyId` under `LobbyEntrantAdded`; leave message under `LobbyEntrantRemoved`; join to oneself throws; `sendRelay` for players 1, 2, 3: player 2 gets tickets of 1 and 3 only, and the three messages do not share one object.
- DNF with `FakeClock`: `scheduleDNF({ sessionId: 7, dnfTimerTime: 60000 }, 5)`: nothing at 59999 ms; at 60000 `XMPP_ResponseTypeEventTimedOut` with `EventSessionId` 7 to persona 5.
do:
- `MatchmakingService`: `Map<number, number>` for the queue (insertion order = first come), `Map<number, Set<number>>` for ignored events. All methods synchronous: `addPlayerToQueue`, `removePlayerFromQueue`, `getPlayerFromQueue`, `getPlayersFromQueue`, `ignoreEvent`, `resetIgnoredEvents`, `isEventIgnored`. `onModuleInit` registers `presence.onUpdated`, `hooks.onPersonaLogin`, `onPersonaLogout`, `onPersonaDeleted` (this one also drops the ignored events).
- `LobbyMessagingService`: `sendJoinMessage(lobby, source: { personaId, level }, recipientPersonaId)`, `sendLeaveMessage(lobby, sourcePersonaId, recipientPersonaId)`, `sendLobbyInvitation(lobby, recipientPersonaId, inviteLifetime)`, `sendRelay(launched: XmlInput<'XMPP_LobbyLaunchedType'>, tickets: XmlInput<'XMPP_P2PCryptoTicketType'>[])`. All synchronous (`void`), like `XmppService`. Skip Java's `udpRaceHostIp`: nothing ever sets it.
- `DnfTimerService.scheduleDNF(session, personaId): void` with `clock.setTimeout`.
check: UNIT(`c-matchmaking`), UNIT(`c-lobby-messaging`)
done when: both pass.

### P5 Lobbies: join, accept, leave, countdown, launch
files (exclusive): src/race/lobby.store.ts, src/race/lobby.service.ts, src/race/lobby-countdown.service.ts, test/unit/c-lobby-store.test.ts, test/e2e/c-lobby.test.ts
depends on: P4, P6 (`OPEN_CLASS_HASH`)
parallel: yes
test first:
- store: countdown for a start at 1000.700 s, base 60000, now 1010.700 s: 60000 - (1010700 - 1000000) = **49300**; `findAllOpen` drops a lobby of 36 s, the wrong class, a level outside `minLevel..maxLevel`, a full one, and keeps an open-class one and a private one; `findByEventStarted` drops private and full ones and those older than `lobbyCountdownTime`; `add` drops a lobby older than 6 hours.
- join event with nobody there: one lobby, creator invited, not an entrant. Second player: same lobby, invited, **still no entrant** (plan, fact 3). Both accept: grid 0 and 1, first player gets the join message.
- `Promise.all` of two `joinQueueEvent` for one event: one lobby in the store.
- event for 2 players: three `acceptinvite` with `Promise.all`: exactly two succeed, one gets `GameLocked`, two entrants.
- accept with 6000 ms left: `GameLocked`; with 6001 ms: accepted. Unknown lobby: `GameDoesNotExist`; accept twice while there is room: one entrant.
- wrong car class: `CarDataInvalid`, fatal; event of class 607077938 takes any car.
- queue: players 11, 12, 13 of the class waiting, 12 ignores the event, room for 4: 11 and 13 invited once each with `lobbyCountdownTime`, the creator only as creator.
- race now with only a private lobby open: the player is in the queue.
- private lobby: group [creator, 21, 22]: 21 and 22 invited with `IsPrivate` true; an empty group: no lobby.
- launch with `FakeClock` after 60000 ms: entrants 100 and 200: grid 0 = 200, grid 1 = 100; one `eventSessions` row with `lobbyId`; `registry.createSession` called once with the session id and `[200, 100]`, and each login session holds its own ticket from the returned map.
- one entrant: no session row, nothing sent. Two entrants, one leaves at 50 s: nothing sent. Three, one logged out: launched for two, `createSession` gets two ids. Two, one leaves **during** the session insert (fake `insert` that removes them): nothing sent.
- `getNextLobby` twice with `Promise.all`: the same lobby. Driver deleted: entrant removed, the others get the leave message.
do:
- `lobby.store.ts` exactly as plan 3.3.
- `LobbyService`: `joinFastLobby(personaId, carClassHash)`, `joinQueueEvent(personaId, eventId)`, `createPrivateLobby(creatorPersonaId, eventId)`, `createLobby(personaId, eventId, carClassHash, isPrivate): Promise<Lobby>`, `declineinvite(personaId, lobbyInviteId): void`, `acceptinvite(personaId, lobbyInviteId): Promise<XmlInput<'LobbyInfo'>>`, `removeEntrantFromLobby(personaId, lobbyId)`, `findLobby(id): Lobby | null`, `getNextLobby(lobby): Promise<Lobby>`. One private synchronous method opens a lobby: add to the store **and** schedule the countdown, before any message. Follow plan 3.4 row by row: awaits first, then check and change, then send. `LobbyStuckDurationInMilliseconds` 10000. `GridIndex` on accept = number of entrants before.
- `LobbyCountdownService.scheduleLobbyStart(lobby): void`, private `onTimeout(lobby)`. The tickets come from D's `RaceSessionRegistry.createSession`. An entrant counts if `tokenSessions.findByUserId(userId)?.activePersonaId === personaId`. Order: fewer than 2, stop; insert the session row; read the entrants again; fewer than 2, stop; tickets, messages and sending without any `await`.
- `onModuleInit` registers `hooks.onPersonaDeleted`.
check: UNIT(`c-lobby-store`), then E2E(`c-lobby`)
done when: both pass.

### P6 Reward arithmetic
files (exclusive): src/race/event-mode.ts, src/race/reward-vo.ts, src/race/reward-math.ts, src/race/card-decks.ts, test/unit/c-reward-math.test.ts
depends on: none
parallel: yes
test first (workings in plan 3.8):
- `getTimeConst(310000, 620000)` = 0.5; `(3600000, 300000)` = 1; `(5, 0)` = 1; `(0, 0)` = NaN and then `getBaseReward(400, 10, NaN, 1)` = 0.
- R1 without skill and items: parts in order [2000, 2000, Bonus, None], [0, 0, Bonus, None], [0, 0, Bonus, None], [400, 0, Amplifier, RepAmplifier], [0, 200, Amplifier, TokenAmplifier]; sum 2400 / 2200. R2: 1920, sum 2304 / 2112. Rank 3 of 2000 = 1680. R2b: 213. Rank 9: 0 / 0.
- amplifier: cash 2200 x2 adds 2200; rep x2 on 2400 adds 2400; type `INSURANCE` adds no part.
- R3: `skillCash(2000, 42, 30)` = 600.
- R4 pursuit parts with the seed values: 250, 400, 125, 1000, 0, 300, 6, 200, 150; sum 2431.
- `RewardVO` with economy off: cash parts 0; reputation off: rep parts 0; the part is still listed.
- `applyExp`: R6 (10, 14000, 2400) -> level 11, 1535; R7 (1, 0, 700) -> level 4, 300; stops at the maximum level 60; no gain keeps the level.
- `CardDecks`: ranks 0..4 -> `LD_CARD_SPECIAL_GOLD`, `LD_CARD_GOLD`, `LD_CARD_SILVER`, `LD_CARD_BRONZE`, `LD_CARD_BLUE`. `EventMode`: 9, 4, 19, 12, 24, 22; 5 -> `EngineError` `UnspecifiedError`.
do: pure functions, no injection.
- `event-mode.ts`: `EventMode` (name and id), `eventModeFromId(id)`, `OPEN_CLASS_HASH = 607077938`.
- `reward-vo.ts`: `class RewardVO` as Java (`baseRep`, `baseCash`, `rep`, `cash`, `parts`, `add(rep, cash, category, type)`).
- `reward-math.ts`: `getPlayerLevelConst(level, multiplier)`, `getTimeConst`, `getBaseReward`, `setTopSpeedReward(config, topSpeed, vo)`, `setPerfectStartReward`, `setRankReward(config, rank, vo)`, `setMultiplierReward(config, vo)`, `setPursitParamReward(value, repMultiplier, cashMultiplier, type, vo)`, `addAmplifier(amplifier, vo)`, `skillCash(cash, skillSum, maxSkill)`, `applyExp(level, repAtCurrentLevel, exp, maxLevel, expToNext: (level: number) => number): { level: number; repAtCurrentLevel: number; levelChanged: boolean }`. Every float step in `Math.fround`, every `(int)` with `toInt`, in Java's order. `setMultiplierReward` reads rep and cash before adding. `applyExp` keeps Java's repeated addition; say in a comment that it is deliberate. `expToNext` throws for a missing level.
check: UNIT(`c-reward-math`)
done when: it passes.

### P7 Reward service and legit check
files (exclusive): src/race/reward.service.ts, src/race/legit-race.service.ts, test/unit/c-legit-race.test.ts, test/e2e/c-reward.test.ts
depends on: P1, P6
parallel: yes
test first:
- legit: server time 999 with minimum 1000: false, report `Abnormal event time: 999 (below minimum of 1000 on event 3; session 7)`, petition type 3, persona 0; hacks 4: false, report `hacksDetected=4 (event 3; session 7)`; team escape disabled 3 of deployed 2: false without a report, but true with reason 8202; pursuit top speed 0 with infractions 1: false, with infractions 0: true; route clean: true.
- `applyRaceReward(2400, 4400, persona(level 10, 14000 rep, cash 100), true, tx)`: cash 4500, level 11, `repAtCurrentLevel` 1535, `rep` +2400; returned row equal to the stored one; `PROGRESSION` with cash 4400, rep 2400, level 11, `levelChanged` true, `inEvent` true. Economy off: cash unchanged. Level 60: level and rep unchanged. Missing level row: throws and nothing is written. `tx` null: no error.
- skill: parts 14 + 14 + 14 `SOCIALITE` and one `EXPLORER` on the default car, cash 2000: adds 600; the maximum is read from `SKILL_BOUNTY HUNTER_MAX_VALUE` for that type.
- amplifiers: inventory rows of type `AMPLIFIER` with `CASH` x2 and `INSURANCE`: one part. An amplifier product without an `amplifiers` row: throws.
- accolades after R1: `HasLeveledUp` false (R6); drop item off: `LuckyDrawInfo` empty; product fits: `RemainingUseCount` 15, description ends in ` x15`; `POWERUP` goes to `addStackedInventoryItem`; inventory full: `WasSold` true and `resalePrice` credited; cash reward 500: hash -429893590, `LB_CASH,500`, icon `128_cash`, credited even with the economy off; no table: random product; rank 9 with a configuration: throws.
- treasure hunt accolades: 5 boxes `LD_CARD_SILVER`, 180 animations, `Items` empty when nothing is given.
do:
- `RewardService`: `getRewardVO(persona, user)`, `setBaseReward(persona, event, config, durationMs, vo)`, `setSkillMultiplierReward(persona, vo, type: 'EXPLORER' | 'SOCIALITE' | 'BOUNTY HUNTER')`, `setAmplifierReward(persona, vo)`, `setPursuitReward(value, name, vo)` (`name` is the Java enum name; parameters `PURSUIT_<name>_REP_MULTIPLIER` / `_CASH_MULTIPLIER`), `applyRaceReward(exp, cash, persona, isInEvent, transaction | null): Promise<Persona>`, `getAccolades(persona, config | null, rank, vo)`, `getTreasureHuntAccolades(persona, hunt, huntConfig, vo, giveReward)`, `assertRankHasTable(rank)`.
- `applyRaceReward`: read the level rows and compute with `applyExp` first; then `creditCash`; then one `findOneAndUpdate` with `$set` level and `repAtCurrentLevel`, `$inc` rep, returning the new row. Never write cash or score here.
- Sold items and cash rewards go through `creditCash(personaId, amount)`.
- `LegitRaceService.isLegit(personaId, mode, packet, context, eventData): Promise<boolean>`; the mode replaces Java's `instanceof`.
check: UNIT(`c-legit-race`), then E2E(`c-reward`)
done when: both pass.

### P8 Rewards by mode
files (exclusive): src/race/reward-event.service.ts, src/race/reward-route.service.ts, src/race/reward-drag.service.ts, src/race/reward-pursuit.service.ts, src/race/reward-team-escape.service.ts, test/e2e/c-reward-event.test.ts
depends on: P5 (type `Lobby`), P7
parallel: yes
test first:
- route R1 complete: seven parts in the order of plan 3.8, 2400 / 4400. Drag with the same numbers: the same.
- pursuit R4: 2431 / 2431; reason 266: null; packet rank afterwards 1, 2 or 3 (random source injected as a function: 0 -> 1, 0.99 -> 3).
- team escape R5: 841 / 721; busted 0: base not divided; rank afterwards 1..4.
- reason 0, or not legit: `prepare` gives null, nothing is credited, `eventData.isLegit` set.
- configuration: no lobby = single player, private lobby = private, public or forgotten lobby = multiplayer; missing: `LuckyDrawNoTableDefinedForRace`, fatal, before any write.
- route rank 9 with drops on: `prepare` throws, cash unchanged.
do:
```ts
export interface RewardPlan { persona: Persona; config: EventReward; vo: RewardVO }
@Injectable() export abstract class RewardEventService<P extends ArbitrationPacket> {
  prepare(context: EventContext, personaId: number, packet: P, eventData: EventData): Promise<RewardPlan | null>;
  pay(plan: RewardPlan, packet: P, transaction: AchievementTransaction): Promise<XmlInput<'Accolades'>>;
}
```
`EventContext = { session: EventSession; event: Event; lobby: Lobby | null }` is declared in this file. The base class carries `@Injectable()` so that TypeScript records its constructor types for the four subclasses. Order of the parts per mode exactly as in the four Java classes. Pursuit always uses the single-player configuration.
check: E2E(`c-reward-event`)
done when: it passes.

### P9 Treasure hunt
files (exclusive): src/race/events.service.ts, test/e2e/c-treasure-hunt.test.ts
depends on: P7
parallel: yes
test first (`FakeClock`):
- no row: created with streak 1, 15 coins, today; two calls with `Promise.all`: one row.
- next day, all coins: coins 0, streak kept, not broken; next day with coins missing: broken; two days later with all coins: broken; a second call on the same day changes nothing.
- coins 1 -> 3: stored, null; 3 -> 3: stored; 3 -> 8 (difference 5): `SecurityKickedArbitration`; no row: null; `coins` null: error.
- last coin with streak 1, level 10: one Base part 12000 / 12000 (T1), streak 2, completed, `CurrentStreak` 1, achievements `PROGRESSION` twice, the second with `treasureStreak` 2 and `treasureStreakChanged`; then `/accolades`: `SecurityKickedArbitration`, cash paid once.
- `Promise.all` of two `accolades`: paid once.
- broken with the last coin: zero rewards, `Items` empty, nothing stored; then `accolades`: streak 1, not broken, 12000 / 12000.
- no configuration for the streak: `UnspecifiedError`, hunt still open, cash unchanged.
do: `EventsService.getTreasureHuntEventSession(personaId)`, `notifyCoinCollected(personaId, coins: number | null): Promise<XmlInput<'Accolades'> | null>`, `accolades(personaId, isCoinCollected)`. States, filters and order from plan 3.9: compute, claim, pay. New row: `numCoins` from `TREASURE_HUNT_COINS` (15), `seed` = `randomInt32()`, `_id` = persona id. Configuration = highest `streak` not above the current one. `TH_REP_MULTIPLIER` and `TH_CASH_MULTIPLIER` have no default. A failure after the claim is logged with the persona id.
check: E2E(`c-treasure-hunt`)
done when: it passes.

### P10 Event sessions, results of route and drag
files (exclusive): src/race/event.service.ts, src/race/powerup-tracking.service.ts, src/race/script-views.ts, src/race/event-result.service.ts, src/race/event-result-route.service.ts, src/race/event-result-drag.service.ts, test/unit/c-script-views.test.ts, test/e2e/c-event-result.test.ts
depends on: P5, P8
parallel: no
test first:
- views: a script `event.id == 3 && eventContext.arbitrationPacket.rank == 1 && !!eventSession.lobby && !eventSession.getLobby().getIsPrivate()` run with `node:vm` on the views is true for a public lobby and false for a private one or none; `(event.trackLength * eventContext.arbitrationPacket.fractionCompleted) * 1609.34` is a number.
- event service: `availableAtLevel` returns enabled events within the level, by id; `createEventSession` with the wrong class: `CarDataInvalid`; unknown event or persona 0: null; `createEventDataSession` twice: one row; unknown session: error.
- route, two players, public lobby: first (rank 1, reason 22): `Entrants` has both, own time in it; the other gets `XMPP_ResponseTypeRouteEntrantResult` and `XMPP_ResponseTypeEventTimingOut` 60000, and is timed out after 60000 ms; both results have the same `LobbyInviteId`, `ExitToLobby`; ignored events cleared.
- the same arbitration again, and twice with `Promise.all`: one success, one `SecurityKickedArbitration`, cash paid once.
- `HacksDetected` 32: legit and stored as 0; 36: stored 4, not legit, empty `Accolades`.
- the persona given to `commitTransaction` has the **new** cash and level.
- reward configuration missing: error, `finishReason` still 0, so the row is open. Damage service throws after paying: error, second try refused, cash paid once, one error logged.
- next lobby with 6000 ms left: `ExitToFreeroam` and no invite; single player: `ExitToFreeroam`; Race Again off: the same.
- drag: `TopSpeed` in the message, no best lap; `isDnfEnabled` false: no timing out.
- `createPowerupRecord(null, 1, 5)` and `(7, 1, 5)`.
do:
- `EventService`: `availableAtLevel(personaId): Promise<Event[]>`, `createEventDataSession(personaId, eventSessionId)`, `createEventSession(session: TokenSession, eventId): Promise<EventSession | null>`, `findEventSessionById(id: number | null): Promise<EventContext | null>`.
- `PowerupTrackingService.createPowerupRecord(eventSessionId, personaId, powerupHash)`.
- `script-views.ts` as plan 3.6.
- `EventResultService<P, N>` (abstract, `@Injectable()`): `handle(context, personaId, packet)` does steps 1 to 9 of plan 3.6; subclasses give `fillEventData(row, packet)`, `finish(context, row, packet)` (entrants, Race Again, messages, exit path) and `countsForAchievements(packet)` (default true). Shared helpers in the base: `raceAgain(context)`, `sendToOthers(context, racers, personaId, typeName, value, timeOutOthers: boolean)`. Save the DNF decision from the recorded rank. Racers = `eventData.find({ eventSessionId })` by `_id`, read after the claim.
check: UNIT(`c-script-views`), then E2E(`c-event-result`)
done when: both pass.

### P11 Results of pursuit and team escape
files (exclusive): src/race/event-result-pursuit.service.ts, src/race/event-result-team-escape.service.ts, test/e2e/c-event-result-pursuit.test.ts
depends on: P10
parallel: no
test first:
- pursuit won (518, heat 3.5): 2431 / 2431 with the R4 values, `Heat` 3.5 in the answer and on the default car, `EVENT` added, `ExitToFreeroam`, `LobbyInviteId` 0. Busted (266): empty `Accolades`, `Heat` 1 in both, no `EVENT`; other fields of the car unchanged.
- stored `rank` is the packet's, not the random one.
- team escape R5: 841 / 721; reason 518 with rank 1: others timed out, but nothing paid; own rank 2: no timing out even though the packet's rank is random afterwards; `BustedCount` 1: no `EVENT`; message without `Ranking`; `Entrants` carry `DistanceToFinish` and `FractionCompleted`.
do: the two subclasses. Pursuit sets the packet's `Rank` to 1 after the row is filled. Heat: `db.cars.updateOne({ _id }, { $set: { heat } })`.
check: E2E(`c-event-result-pursuit`)
done when: it passes.

### P12 Race endpoints and module
files (exclusive): src/race/event.controller.ts, src/race/events.controller.ts, src/race/match-making.controller.ts, src/race/powerups.controller.ts, src/race/race.module.ts, test/e2e/c-race-http.test.ts
depends on: P3, P9, P11
parallel: no
test first (`startTestApp({ extra: [SocialModule, RaceModule], clock })`; only `XmppService` replaced by a recorder):
- two clients: `joinqueueevent`, `acceptinvite`, clock +60 s, A's `relaycryptoticket` gives each their own ticket, `launched`, `arbitration` for both: rewards in the XML, second arbitration 503, both invited to the same next lobby.
- every S route without headers: 401. `joinqueueevent/abc`: 404. `leavelobby` without a lobby: 200, empty.
- `availableatlevel`: an event of another class has `IsLocked` true, the stored event is unchanged.
- `gettreasurehunteventsession` with the parameter off: all defaults. `notifycoincollected` before the last coin: 200, empty body.
- `launchevent` (single player): `SessionInfo` with the challenge, session's `activeLobbyId` 0; then `bust`: `PursuitEventResult`.
- arbitration with broken XML: 503, row still open. Mode 22: 200, empty, `eventSessionId` null.
- powerup: receivers `5-100-200`: sent to 100 and 200 only; item count one lower; `INVENTORY` transaction; one `usedPowerups` row with the session's event session id; receivers `x`: 503.
do: routes of plan 3.2. Arbitration takes `TextBody` and unmarshals by mode (4 and 9 route, 19 drag, 24 team escape, 12 pursuit); clears `session.eventSessionId` only after success, as Java. `acceptinvite` sets `activeLobbyId` before calling the lobby, as Java. Car class from `personaService.getDefaultCarEntity`; no car: `Error`. `EventDefinition` constants from `api/Events.java`. `RaceModule` imports the four modules of plan 3.1 and exports every service. `crypto/*` and `getrebroadcasters` are A's (plan, open point 8): do not add them.
check: E2E(`c-race-http`), then all C tests: `cd /home/user/wt/c && TEST_MONGO_URI=mongodb://127.0.0.1:27117 /root/orch/bin/heavy.sh bash -c 'npm run build && node --test "dist/test/unit/c-*.test.js" && node --test --test-concurrency=1 "dist/test/e2e/c-*.test.js"'`
done when: all pass.
