# Area C plan: race and social

Item: every row marked C in "Layout" of `docs/design.md`. Worktree `/home/user/wt/c`, branch `area-c`. Pieces: `/root/orch/plans/area-c.pieces.md`.
Java paths are relative to `/home/user/soapbox-race-core/src/main/java/com/soapboxrace/core`. TypeScript paths are relative to the worktree. "A §n" is a section of `/root/orch/plans/contracts-a.md`.

## 1. Authorities

Acceptance criteria this area carries (`docs/design.md`, "Acceptance criteria"):
- 2: "No other service is needed: HTTP, XMPP chat, freeroam UDP and race UDP run in the one Node process. No Redis, MySQL, Openfire or native build step."
- 3: "Every HTTP endpoint of the Java server exists under `/Engine.svc` (also with doubled slashes) with the same method, path, auth, XML/JSON output, status codes and effects."
- 4: "A simulated client can register, log in, create a driver, buy a car, customise it, join an event with a second client, finish it and receive rewards, friends, chat and achievements." (C: join, finish, rewards, friends.)

Layout rows: "`src/race/` | Event, Events (treasure hunt), EventResult*, Reward*, LegitRace, PowerupTracking, powerups, Matchmaking, Lobby*, DNFTimer | C" and "`src/social/` | SocialRelationship, Social (petition), Admin commands, SendAnnouncement | C".

Binding clauses:
- Contract 1 (one BO, one service, Java method names; differences listed in section 8 below), 2 (modules), 3 (XML names), 4 ("lobbies and lobby entrants live in memory"), 5 ("Code that changes another user's data uses single atomic updates"), 7 (`Clock`), 8 (`XmppService`), 9 (Java `int`/`float`).
- Ruling "Money and items": "cash is changed with one conditional atomic update ... clamped as in Java".
- Ruling "Admin endpoints": "the token comes from `ADMIN_TOKEN` in `.env`. Unset means refused."
- Ruling "Scripts": "Nashorn getters become plain properties."
- Ruling "User-facing text is taken word for word from the Java server."
- "Where this file is silent, do what the Java code does."

## 2. Facts from the code

Nothing of areas A, B or D is on the base yet. Read for this plan: `contracts-a.md`, `area-a.pieces.md`, `area-d.md`; B had written nothing. What matters for C:

1. **A never calls C.** C registers `AccountHooks` (A §9): `onPersonaLogin`, `onPersonaLogout`, `onPersonaDeleted`, and `PresenceService.onUpdated` (A §8).
2. **Rows are plain objects** (A §0.2). Java relies on Hibernate managed entities in three places, and each becomes a bug if translated line by line:
   - `EventResultDragBO`, `...RouteBO`, `...TeamEscapeBO`, `...PursuitBO` load `personaEntity` **before** the rewards change it and pass it to `commitTransaction` afterwards. Here that row would be stale. Load it again after paying and pass the fresh row.
   - `EventsBO.accolades` does the same with the treasure hunt. Use the row returned by `applyRaceReward`.
   - `eventDataDao.getRacers` sees the caller's own unsaved result because Hibernate flushes first. Here: write the event data first, then read the racers.
3. **A joining player takes no slot until they accept.** `LobbyBO.joinLobby` adds an entrant to the list (`bo/LobbyBO.java:165`), but the list is `mappedBy` with `cascade = MERGE` only (`jpa/LobbyEntity.java:46`) and no `lobbyDao.update` follows, so Hibernate stores nothing. The entrant is stored only in `acceptinvite`, which calls `lobbyDao.update` (`:251`). Copying line 165 into an in-memory list would fill a two-player lobby at the invitation and make the player's own accept fail with `GameLocked` (`:220`, `size >= maxPlayers`). **Do not add an entrant in `joinLobby`.** (Reasoned from the mapping, not run.)
4. **The countdown is measured from the start second, not the start millisecond**: `jpa/LobbyEntity.java`, `getLobbyCountdownInMilliseconds` = `(int) (baseTime - (now - startedTime.toEpochSecond * 1000))`.
5. **Achievement scripts use Java names.** The seed's scripts read `event.id`, `event.eventModeId`, `event.carClassHash`, `event.trackLength`, `eventContext.arbitrationPacket.rank` (also `finishReason`, `copsDisabled`, `costToState`, `roadBlocksDodged`, `fractionCompleted`, `sumOfJumpsDurationInMilliseconds`), `eventSession.lobby` and `eventSession.getLobby().getIsPrivate()`. Our packets have XML names (`Rank`) and our rows have `_id`. C must hand over views with the Java names (section 3.6), or every race achievement silently stops counting.
6. **Parameter names come from Java enum names**, not XML values: `PURSUIT_COP_CARS_DEPLOYED_REP_MULTIPLIER`, `PURSUIT_PURSUIT_LENGTH_CASH_MULTIPLIER`; and `SkillModRewardType.toString()` has a space: `SKILL_BOUNTY HUNTER_MAX_VALUE`, product title `BOUNTY HUNTER`.
7. `SceneryUtil` is used only by `api/GetUserSettings.java`, which is area A; A ports it.
8. `LobbyDAO.findAllOpen` looks back a fixed 35 seconds; `findByEventStarted` looks back `event.lobbyCountdownTime`.
9. `MatchmakingBO` with Redis off does nothing. Here the queue always works.
10. Shared files C must touch: none. A adds `RaceModule` and `SocialModule` to `src/app.module.ts` in its last piece (A §10).

## 3. Design

### 3.1 Files
```
src/race/race.module.ts            P12   src/race/event-mode.ts            P6
src/race/lobby.store.ts            P5    src/race/reward-vo.ts             P6
src/race/lobby.service.ts          P5    src/race/reward-math.ts           P6
src/race/lobby-countdown.service.ts P5   src/race/card-decks.ts            P6
src/race/lobby-messaging.service.ts P4
src/race/matchmaking.service.ts    P4    src/race/reward.service.ts        P7
src/race/dnf-timer.service.ts      P4    src/race/legit-race.service.ts    P7
src/race/event.service.ts          P10   src/race/reward-event.service.ts  P8 (base) + reward-{route,drag,pursuit,team-escape}.service.ts
src/race/powerup-tracking.service.ts P10 src/race/events.service.ts        P9
src/race/script-views.ts           P10   src/race/event-result.service.ts, event-result-{route,drag}.service.ts   P10
src/race/event-result-{pursuit,team-escape}.service.ts  P11
src/race/{event,events,match-making,powerups}.controller.ts   P12
src/social/social.service.ts, admin.service.ts, admin-command.ts   P1
src/social/social-relationship.service.ts                          P2
src/social/{friends,social,send-announcement}.controller.ts, social.module.ts   P3
```
Dependencies run one way: controllers -> event results -> rewards -> social; event results -> lobby -> countdown -> store. **C needs no `forwardRef`.** `RaceModule` imports `SocialModule`, `GarageModule`, `AchievementsModule`, `RealtimeModule`; `SocialModule` imports `RealtimeModule`. `RaceModule` importing `AchievementsModule` also gives the hook order A §9 asks for (B before C).

### 3.2 Routes (all under `/Engine.svc`; S = `@Secured()`)
| Method, path | Auth | Input | Answer |
|---|---|---|---|
| POST `/event/abort` | S | `eventSessionId` (unused) | '' ; session.eventSessionId = null |
| PUT `/event/launched` | S | `eventSessionId` | '' |
| POST `/event/arbitration` | S | `eventSessionId`, body by mode | `RouteEventResult`, `DragEventResult`, `TeamEscapeEventResult`, `PursuitEventResult`, or '' for mode 22 |
| POST `/event/bust` | S | `eventSessionId`, body `PursuitArbitrationPacket` | `PursuitEventResult` |
| GET `/events/availableatlevel` | S | | `EventsPacket` |
| GET `/events/gettreasurehunteventsession` | S | | `TreasureHuntEventSession` (all defaults if `ENABLE_TREASURE_HUNT` is not true) |
| GET `/events/notifycoincollected` | S | `coins` | `Accolades` or '' |
| GET `/events/accolades` | S | | `Accolades` |
| GET `/events/instancedaccolades` | S | `eventSessionId` | '' |
| PUT `/matchmaking/joinqueueracenow`, `/joinqueueevent/{eventId}`, `/leavequeue`, `/leavelobby`, `/makeprivatelobby/{eventId}`, `/declineinvite?lobbyInviteId` | S | | '' |
| GET `/matchmaking/launchevent/{eventId}` | S | | `SessionInfo` |
| PUT `/matchmaking/acceptinvite?lobbyInviteId` | S | | `LobbyInfo` |
| POST `/powerups/activated/{powerupHash}` | S | `targetId`, `receivers`, `eventSessionId` | '' |
| GET `/addfriendrequest` | S | `displayName` | `FriendResult` |
| GET `/resolvefriendsrequest` | S | `friendPersonaId`, `resolution` | `PersonaBase`; reject = **200 with an empty body** (`Response.ok(null)`), so use `@Xml()` and `marshal`, not `@Xml('PersonaBase')`, which would answer 204 |
| GET `/removefriend` | S | `friendPersonaId` | `PersonaBase` |
| GET `/getfriendlistfromuserid` | S | | `PersonaFriendsList` |
| GET `/blockplayer`, `/unblockplayer` | S | `otherPersonaId` | `PersonaBase` |
| GET `/getblockeduserlist` | S | | `ArrayOfBasicBlockPlayerInfo` |
| GET `/getblockersbyusers` | S | | `ArrayOfLong` |
| POST `/Social/petition` | S | `personaId`, `abuserPersonaId`, `petitionType`, `description`, `customCarID`, `chatMinutes` | '' |
| POST `/SendAnnouncement` | form token | `message`, `announcementAuth` | HTML text |

**Not here although the brief lists them:** `/crypto/*`, `/getrebroadcasters` and `SceneryUtil`. Area A builds and tests all three (`contracts-a.md` §11 and the `a-system` piece of `area-a.pieces.md`); a second copy would register the same routes twice. Open point 8. The `userId` header is already proven equal to the session's user by `@Secured()`, so C uses `session.userId` where Java reads the header. Missing numbers arrive as `null` (`QueryInt`); where Java would throw a `NullPointerException`, C throws a plain `Error`, which gives the same 503 `UnspecifiedError`. Use A's `PathInt`, `QueryInt`, `QueryText` and `FormText`, never Nest's `@Param`, `@Query` or `@Body`.

### 3.3 Lobbies in memory (`lobby.store.ts`)
```ts
export const OPEN_CLASS_HASH = 607077938;            // lives in event-mode.ts (P6)
export interface LobbyEntrant { readonly personaId: number; readonly userId: number; readonly level: number; gridIndex: number }
export interface Lobby {
  readonly id: number; readonly event: Event; readonly isPrivate: boolean;
  readonly personaId: number;                         // who opened it
  readonly startedTime: Date; readonly entrants: LobbyEntrant[];
  nextLobby?: Promise<Lobby>;                         // Race Again, shared by everyone who finishes
}
@Injectable() export class LobbyStore {               // every method synchronous
  add(lobby: Lobby): void;                            // first drops lobbies older than 6 hours
  find(id: number | null): Lobby | null;
  findAllOpen(carClassHash: number, level: number): Lobby[];
  findByEventStarted(event: Event): Lobby[];
  findByEntrant(personaId: number): Lobby[];
}
export function lobbyCountdownMs(lobby: Lobby, now: Date): number;   // fact 4, base = event.lobbyCountdownTime
```
Why 6 hours and no timer: a finished race still needs its lobby (private or not, Race Again), and no race lasts that long. A lobby whose id is known but no longer in the store counts as public with no Race Again.

States of a lobby and who causes each change:
| From | To | Cause |
|---|---|---|
| none | open | `createLobby` (join event, private lobby, Race Again); timer set at the same moment |
| open | open, one more entrant | `acceptinvite`, only while more than 6000 ms remain and there is room |
| open | open, one fewer | `removeEntrantFromLobby`, driver deleted |
| open | closed for joining | 6000 ms or less left; nothing to do, `acceptinvite` checks the time |
| closed | launched | the timer, with 2 or more entrants still logged in |
| closed | expired | the timer, with fewer than 2; nothing is sent (as Java) |

### 3.4 What can change during each `await`
JavaScript runs one task at a time, so a stretch of code without `await` cannot be interrupted. **Rule for the lobby code: do every `await` first, then check and change in one synchronous stretch, then send messages.**

| Method | `await` | What can change meanwhile | Answer |
|---|---|---|---|
| `acceptinvite` | read the persona | another player takes the last slot; the time runs under 6 s | room and time are checked after the read, and the entrant is added in the same stretch. Of two players for one slot exactly one gets in, the other gets `GameLocked` |
| `joinQueueEvent` | read persona, event, car | the lobby it would join fills, closes or appears | the store is searched after the reads |
| `joinQueueEvent` | `db.nextId('lobbies')` before opening a lobby | a second player opens a lobby for the same event; both would wait alone | search the store once more after `nextId`; if a lobby is there, join it and drop the number |
| `joinFastLobby` | read the persona | lobbies open or fill | search after the read; then join or queue without an `await` between |
| `createLobby` | read the event, `nextId` | the player at the front of the queue leaves it | the queue is read after both, in the same stretch as the invitations; an invitation to someone who left is only a pop-up |
| `createPrivateLobby` | event, `nextId` (the group list itself is synchronous) | someone leaves the group | they get an invitation they can decline |
| `removeEntrantFromLobby` | read the persona | the timer fires and takes the player along | removal after launch only sends the "left" message; the client is loading the race and leaves through `/event/abort` |
| countdown `onTimeout` | insert the event session | a player leaves or logs out | entrants are read **again** after the insert; those without a login session, or logged in with another driver, are skipped (Java throws there and the whole race fails). With fewer than 2 left nothing is sent |
| `prepareRaceAgain` | create the next lobby | the second finisher arrives and also finds none | the promise is stored on the old lobby before the first `await`, so both get the same lobby; if it fails it is cleared |
| arbitration | everything before the claim | the same arbitration arrives again | requests of one user already run one after another; and the claim is one `updateOne` with `finishReason: 0` in its filter. The second gets `SecurityKickedArbitration` |
| arbitration | after the claim | another racer finishes | each writes only their own `eventData` row and single fields of the session |
| `launched` | read session and car, insert | a repeat of the call | the unique index on `eventSessionId + personaId`; a duplicate key means the row is there, answer '' |
| treasure hunt payout | reads before the claim | the same call again | claim with `coinsCollected: 32767, isCompleted: false` in the filter |
| `addFriend` | reads | the other player sends a request at the same moment | section 3.7 |

### 3.5 Lobby messages and launch
- Invitation to the lobby's own creator: only `EventId` and `LobbyInviteId` are set (defaults 10000, 0, false are written by the schema). To anyone else also `InvitedByPersonaId`, `InviteLifetimeInMilliseconds`, `IsPrivate`. Lifetimes: 10000 when joining or creating; `event.lobbyCountdownTime` for queued players and private invitations.
- Launch: entrants sorted by persona id, highest first; `GridIndex` 0, 1, ...; `Heat` 1; `State` `'Unknown'`; challenge `aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` / `FFFFFFFFFFFFFFFF` / 14 / 50; `IsNewRelayServer` true; host and port from `UDP_RACE_IP` / `UDP_RACE_PORT`. Each player gets the P2P tickets of the others only.
- Relay tickets are made by area D: `registry.createSession(eventSessionId, personaIdsInGridOrder)` returns one per persona (`area-d.md` 3.2). C stores each with `setRelayCryptoTicket`; A's endpoint serves it. C never builds the bytes.

### 3.6 Arbitration (one order for all modes)
`EventResultService.handle(context, personaId, packet)`; `context = { session: EventSession, event: Event, lobby: Lobby | null }` from `EventService.findEventSessionById`.
1. Clear bit 32 of `HacksDetected` (`Number(BigInt(h) & ~32n)`, because it is a Java `long`).
2. Read the player's `eventData`. Missing: `Error`. `finishReason !== 0`: `EngineError(SecurityKickedArbitration, true)`.
3. Fill the row in memory (basic fields, then the mode's fields). Server time = `ended - serverTimeStarted`.
4. `rewards.prepare(...)`: legit check, reads and **all arithmetic**. Everything that can fail because of data (no reward configuration, rank without a table, missing level row) fails here, before anything is written.
5. **Claim**: `db.eventData.updateOne({ _id, finishReason: 0 }, { $set: row })`; `matchedCount` 0 = `SecurityKickedArbitration`.
6. `rewards.pay(...)`: cash, level, lucky draw.
7. Damage, entrants, Race Again, messages to the others, DNF timers.
8. Achievements: `EVENT` with the views below, `commitTransaction(freshPersona, transaction)`.
9. `eventSessions.updateOne({ _id }, { $set: { ended } })`; `resetIgnoredEvents` if the lobby was public.

**Never twice, and what if step 6 to 9 fails:** the claim stays, the request answers 503, and `Logger.error` records persona id and event session id (no personal data). Java rolls the whole transaction back and would let the client send again; without MongoDB transactions a second try could pay twice, so C prefers a recorded loss. Open point 4.

A result whose own `FinishReason` is 0 leaves the row open, as in Java.

Differences by mode:
| | route (4, 9) | drag (19) | team escape (24) | pursuit (12) |
|---|---|---|---|---|
| paid if legit and finish reason | 22 | 22 | 22 | 518 |
| base divided by (busted + 1) after the rank reward | | | yes | |
| rank used for the lucky draw | own | own | random 1..4 | random 1..3 |
| DNF for the others if own **recorded** rank is 1, `isDnfEnabled`, and reason | 22 | 22 | 22 or 518 | |
| `EVENT` achievements | always | always | `BustedCount` 0 | not busted (266) |
| Race Again | yes | yes | yes | no, `ExitToFreeroam` |
| car heat | | | | `isBusted ? 1 : Heat`, on the default car, `$set` of `heat` only |

In team escape and pursuit the packet's `Rank` is overwritten before the achievements run, as in Java; the DNF decision uses the rank stored in step 3. The team escape message leaves `Ranking`, `DistanceToFinish` and `FractionCompleted` out, as Java does.

**Views for the scripts** (`script-views.ts`):
```ts
withId(row)         -> { ...row, id: row._id }                       // event, eventData, car
personaView(p)      -> { ...p, personaId: p._id }
packetView(packet)  -> same values, first letter of each key lower case   // every packet field name fits this rule
sessionView(s, l)   -> { ...withId(s), lobby: l && { id, isPrivate, personaId, getIsPrivate() }, getLobby() }
```
`EVENT` = `{ persona, event, eventData, eventSession, eventContext: { eventMode, eventModeInt, arbitrationPacket, eventSessionEntity }, car }`. `PROGRESSION` = `{ persona, progression: { cash, rep, level, score, treasureStreak, levelChanged, scoreChanged, treasureStreakChanged, inEvent } }`. `INVENTORY` = `{ persona, ctx: { inventoryItemEntity, event: 'QUANTITY_DECREASED', eventVal: 1 } }`.

### 3.7 Friends and blocks
Status of a row (`userId` = whose list): 0 request received, 1 friends, 2 blocked, 3 request sent.
| Action | Rows | Atomic by |
|---|---|---|
| add | insert (target, me, 0) and (me, target, 3) | **insert in ascending `userId` order**, so two simultaneous requests collide on the same first row; duplicate key on the first: `AlreadyFriends`; on the second: delete the first, `AlreadyFriends` |
| accept | (me, friend) 0 -> 1, then (friend, me) 3 -> 1 | status in each filter; if the second matches nothing, delete the first and answer `SocialFriendRequestNotResolvable` |
| reject | delete both, only with status 0 / 3 | filter |
| remove | delete both, refused if either is 2 | filter `status: { $ne: 2 }` |
| block | mine -> 2 (insert if none); delete the other's row unless it is itself a block | filter |
| unblock | delete mine with status 2 | filter, `deletedCount` |

This needs `userId + remoteUserId` **unique**; A §3 lists it as a plain index (section 7).

### 3.8 Rewards: numbers
All `float` steps go through `Math.fround`; `(int)` is `toInt`. `int * float` first converts the int (`Math.fround`). Products run left to right with a round after each.
- `levelConst = fround(fround(mult * level) + baseline)`; `timeConst = min(fround(fround(legit) / fround(duration)), 1)`; `base = toInt(fround(fround(fround(base * levelConst) * timeConst) * global))`. Duration 0 with a limit gives `Infinity`, so 1; 0/0 gives `NaN`, so 0.
- The base is not itself paid: parts are added from rank, perfect start, top speed, pursuit values, skill mods, multiplier, amplifiers.

`0.1f`, `0.2f`, `0.4f`, `0.05f`, `0.025f` are high by 1.49e-8 relative; `0.3f` by 3.97e-8; `0.001f` by 4.75e-8; `0.96f` low by 2.24e-8, `0.84f` by 3.12e-8; `0.00005f` low by 2.53e-8 (mantissa 13743895.35 rounded down to 13743895).

**Example R1, route, seed event 3** (base 400/400, level multipliers 1/1, final 0.2/0.1, rank 1 multiplier 1, perfect start and top speed 0, trigger 10, limit 310000). Level 10, rank 1, 620000 ms, perfect start 1, top speed 60, public lobby, one `CASH` amplifier x2, no skill mods.
- time 310000 / 620000 = 0.5; level 10; base = 400 x 10 x 0.5 = 2000 / 2000.
- Bonus/None 2000 / 2000 (rank); Bonus/None 0 / 0 (perfect start); Bonus/None 0 / 0 (top speed); SkillMod/TokenAmplifier 0 / 0.
- Amplifier/RepAmplifier: 2000 x 0.2f = 400.000006, rounds to 400.0 (step 3.05e-5) = 400 / 0.
- Amplifier/TokenAmplifier: 2000 x 0.1f = 200.000003, rounds to 200.0 = 0 / 200. So far 2400 / 2200.
- Amplifier/TokenAmplifier (the item): 2200 x 2 - 2200 = 0 / 2200. **Total 2400 rep, 4400 cash.** Seven parts.

**R2, rank 2, same race:** 2000 x 0.96f = 1919.999957; step at 1920 is 1.22e-4, so it rounds to 1920.0 = 1920. Final 384 rep (384.0000057) and 192 cash. Without amplifier **2304 rep, 2112 cash**. Rank 3: 2000 x 0.84f = 1679.9999476, half step 6.1e-5, rounds to 1680.
**R2b, truncation:** base 333, rank 4: 333 x 0.64f = 213.12 = 213.

**R3, skill mods:** cash so far 2000, `SOCIALITE` parts 14 + 14 + 14 = 42, cap 30, 30 / 100 = 0.3f; 2000 x 0.3f = 600.0000238, step 6.1e-5, = **600**.

**R4, pursuit, seed event 385** (base 50/50, limit 3600000, final 0). Level 10, 300000 ms: time min(12, 1) = 1; base 500 / 500. Seed parameters:
| value | working | rep = cash |
|---|---|---|
| deployed 20 | 500 x 20 x 0.025f = 250.0000037 | 250 |
| disabled 8 | 4000 x 0.1f | 400 |
| rammed 5 | 2500 x 0.05f | 125 |
| cost to state 40000 | 2e7 x 0.00005f = 999.9999747; nearest floats 1000 (2.5e-5 away) and 999.999939 (3.6e-5) | 1000 |
| length 300000 | x 0 | 0 |
| heat 3 | 1500 x 0.2f | 300 |
| infractions 12 | 6000 x 0.001f = 6.0000003 | 6 |
| road blocks 2 | 1000 x 0.2f | 200 |
| spike strips 1 | 500 x 0.3f = 150.000006 | 150 |
Top speed, skill, multiplier 0. **Total 2431 / 2431.**

**R5, team escape, seed event 357** (base 24/24, limit 460000, final 0.4/0.2, all ranks 1). Level 10, 460000 ms, rank 1, busted once: base 240; rank part 240 / 240; then base 240 / 2 = 120. Deployed 10: 30; disabled 4: 48; rammed 3: 18; cost 40000: 4.8e6 x 0.00005f = 239.999994, half step 7.6e-6, rounds to 240; length 0; infractions 12: 1.44 = 1; road blocks 1: 24; spike strips 0. Sum 240+30+48+18+240+0+1+24+0 = 601. Multiplier: 601 x 0.4f = 240.4 = 240 rep; 601 x 0.2f = 120.2 = 120 cash. **Total 841 rep, 721 cash.**

**R6, level up after R1:** level 10 with 14000 rep, +2400. 16400 >= 14865: level 11 with 1535. Java then adds the same 2400 **again** for the next test: 3935 < 18621, stop. Stored: level 11, 1535, total rep +2400. `HasLeveledUp` is computed **after** the change: 1535 + 2400 = 3935 >= 18621 is false, so the client is told `false`.
**R7, the double counting:** level 1 with 0, +700: 700 >= 150, level 2 with 550; 550 + 700 = 1250 >= 518, level 3 with 732; 732 + 700 = 1432 >= 1132, level 4 with 300; 300 + 700 = 1000 < 2017, stop. Java stores **level 4, 300**; correct counting would be level 3, 32. Kept, open point 5.
**R8:** level at the maximum: rep parts are 0, level and rep unchanged. Cash at the maximum: cash parts 0.

**T1, treasure hunt, seed configuration** (1200/1200, day multipliers 0, streak 1), level 10, streak 1, multipliers 1: 1200 x 10 = 12000, day part 0: one Base/None part 12000 / 12000, SkillMod part 0. Total **12000 / 12000**; level 10 with 0 rep: 12000 < 14865, so level 10 with 12000; streak becomes 2.

### 3.9 Treasure hunt
`coinsCollected` is a bit mask of 15 coins; complete = 32767. The date is `localDate(clock.now())`.
| From | To | Cause |
|---|---|---|
| no row | new, streak 1 | `getTreasureHuntEventSession`; insert, duplicate key ignored |
| any, `thDate` not today | new for today; broken if 2 or more days passed or not all coins were collected | the same call; filter on the old `thDate` |
| open | one more coin | `notifyCoinCollected`; `(d & (d - 1)) !== 0` for the difference = `SecurityKickedArbitration`; filter on the old value |
| all coins, streak whole | completed, streak + 1, paid with the old streak | the last coin or `/accolades` |
| all coins, streak broken | unchanged, preview with zero rewards | the last coin |
| all coins, streak broken | completed, streak 1, paid with streak 1 | `/accolades` |
Reads and arithmetic, then the claim, then the payout, as in 3.6. The broken path adds the streak's `PROGRESSION` entry before the reward's; the whole path after it.

## 4. Tasks
T1 social reports, admin commands (P1). T2 friends and blocks (P2). T3 social endpoints (P3). T4 queue, messages, DNF (P4). T5 lobby (P5). T6 reward arithmetic (P6). T7 reward service, legit check (P7). T8 rewards by mode (P8). T9 treasure hunt (P9). T10 events, results for route and drag (P10). T11 results for pursuit and team escape (P11). T12 race endpoints and module (P12). Files, tests and commands are in the pieces file.

## 5. Repository-wide checks
None exist. New files carry a header naming soapbox-race-core (GPL-3.0). `personas`, `eventData` and the rest are declared by A; C adds no index and no collection.

## 6. Open points
1. **Stops the build: C cannot compile before B and D exist.** `tsc` needs `src/garage`, `src/achievements` and `src/realtime`. Options: (a) the orchestrator commits files with the signatures of section 7 and bodies that throw, replaced at the merge; (b) C is built after B and D. I would do (a). It costs one small commit. P6 needs only A and can start either way.
2. **Permissions, stops the merge: accepting a friend request.** Java checks only that both rows exist (`bo/SocialRelationshipBO.java:180`), so the **sender** can accept their own request, and a block can be turned into a friendship. Built: only a received request (status 0) can be resolved, anything else is `SocialFriendRequestNotResolvable`. To undo: drop two filters.
3. **Privacy, stops the merge: blocking someone who has blocked you.** Java deletes their block (`:272`), and a later unblock leaves them unprotected. Built: their row is deleted only if it is not a block. Java also sends your presence to everyone in your list, blocked people included; kept as Java.
4. **Can wait: a failure after the arbitration claim** loses that race's remaining rewards and is logged; paying twice is impossible. Changing it later needs a stored payout state.
5. **Can wait: two Java oddities kept**, since the design says to follow Java: repeated counting of rep on a level up (R7) and `HasLeveledUp` computed too late (R6). Each is one line to change.
6. **Can wait: three deliberate differences in matchmaking.** (a) A new lobby invites different queued players; Java asks the queue again without removing anyone, so it invites the same first player up to `maxPlayers - 1` times and nobody else. (b) "Race now" puts the player in the queue when every open lobby is private or ignored; Java does nothing and the player waits for ever. (c) Entrants who logged out are skipped at the launch; Java aborts the whole race.
7. **Can wait: adding another driver of your own account** as a friend answers `CannotAddSelf`; Java would write two rows for the same pair, which the unique index forbids.
8. **Please confirm (stops the merge if ruled otherwise): `crypto/*`, `getrebroadcasters` and `SceneryUtil` stay in A.** The brief of this plan gives them to C, but A's plan already builds and tests them and is their only user. This plan leaves them out. If C must have them, A drops them and P12 gets two small controllers.
9. **Can wait, as Java:** a client can report any rank for itself, and can claim a session it was never invited to. Only the finish reason, time and hacks checks stand in the way.

## 7. Order and dependencies
**From A** (`contracts-a.md`): `Db`, `isDuplicateKey`, `Clock`, `EngineError`, `Secured`, `Session`, `Xml`, `Html`, `QueryInt`, `PathInt`, `QueryText`, `FormText`, `TextBody`, `XmlBody`, `toInt`, `wrapInt`, `randomInt32`, `localDate`, `safeEqual`, `marshal`, `unmarshal`, `XmlInput`; `TokenSessionService`, `ParameterService`, `PersonaService.getDefaultCarEntity`, `DriverPersonaService.creditCash` / `getPersonaBase`, `PresenceService`, `BanService`, `AccountHooks`; tests: `startTestApp`, `FakeClock`. **Asked of A:** make the index `userId + remoteUserId` of `socialRelationships` unique. C reads the class of the default car from `getDefaultCarEntity`, so it does not need B's `getDefaultCar`.

**From B** (no contract written yet; compare when built):
```ts
// src/garage/inventory.service.ts
getInventory(persona: Persona): Promise<Inventory>;
canInventoryHold(inventory: Inventory, product: Product): boolean | Promise<boolean>;
addInventoryItem(inventory: Inventory, productId: string, quantity: number): Promise<InventoryItem>;
addStackedInventoryItem(inventory: Inventory, productId: string, quantity: number): Promise<InventoryItem>;
decreaseItemCount(inventory: Inventory, hash: number): Promise<InventoryItem>;
// src/garage/drop.service.ts
getRandomProductItem(): Promise<Product>;
copyProduct2LuckyDraw(product: Product): XmlInput<'LuckyDrawItem'>;
// src/garage/item-reward.service.ts
getGenerator().table().tableName(name).weighted(true).build(): Promise<ItemRewardBase>;
// classes ItemRewardCash { cash }, ItemRewardProduct { getProducts(): Product[] }, ItemRewardQuantityProduct extends ItemRewardProduct { useCount }
// src/garage/car-damage.service.ts
induceCarDamage(personaId: number, packet: { CarId: number }, event: Event): Promise<number>;
// src/achievements/achievement.service.ts and achievement-transaction.ts
createTransaction(personaId: number): AchievementTransaction;      // .add(category: string, parameters: Record<string, unknown>): void
commitTransaction(persona: Persona, transaction: AchievementTransaction): Promise<void>;
```
`commitTransaction` must write **only `score`** of the persona (Java saves the whole entity; doing that with a plain row would undo a reward).

**From D** (`area-d.md` 3.2; all synchronous, none throws for an offline persona):
```ts
// src/realtime/xmpp.service.ts
sendToPersona<N extends XmlTypeName>(personaId: number, typeName: N, value: XmlInput<N>): boolean;
send(message: string, personaId: number): boolean;           // raw text, for the kick string and system messages
getAllPersonaByGroup(personaId: number): number[];           // the caller included; [] = no group
sendChatAnnouncement(text: string): void;
// src/realtime/xmpp-chat.ts
createSystemMessage(message: string): string;
// src/realtime/race/race-session-registry.ts
RaceSessionRegistry.createSession(eventSessionId: number, personaIdsInGridOrder: readonly number[]): Map<number, string>;   // 2 to 8 racers
```
`XmppEvent` is not ported (by D's plan): C sends its messages with `sendToPersona`. Because sending is synchronous, the whole launch after the session insert has no `await` at all.

**What others get from C:** `RaceModule`, `SocialModule`.

## 8. Contract changes against the Java names
1. `RewardXBO.getAccolades(...)` is split into `prepare` (reads and arithmetic) and `pay` (writes), so the claim can sit between them.
2. `RewardBO.applyRaceReward` returns the new persona row; `updateCash(cash + x)` became `creditCash(x)`.
3. `EventBO.findEventSessionById` returns `{ session, event, lobby } | null`.
4. `LobbyMessagingBO` takes persona ids where only the id is used.
5. `MatchmakingBO` gains `getPlayersFromQueue(carClass): number[]`; `initialize` and `shutdown` are gone (no Redis).
6. `LobbyBO` gains `findLobby(id)` and `getNextLobby(lobby)`.
7. `LobbyDAO.findByEventAndPersona` is not ported: `createLobby` already returns the lobby.
None of these is called from another area.
