# Orchestrator rulings on the four plans (2026-12-25, provisional for the owner)
Where a ruling and a plan differ, the ruling wins.
1. Area A keeps `crypto/*`, `getrebroadcasters`, `SceneryUtil`, `carclasses` and `Gifts/*`. B's P12 and C's P12 leave them out.
2. Area A: the `socialRelationships` index `{userId, remoteUserId}` is unique.
3. Area A: `unmarshal` gives `undefined` for an empty date element (`<ExpirationDate/>`), and for an empty number element.
4. Area B: `commitTransaction` changes only `score` (atomic) on the persona, never the whole row.
5. Friend requests: only the receiver can accept. Blocking someone who has blocked you leaves their block in place.
6. The hardware id is stored only after a successful login or registration.
7. `PersonaService.repairAllCars` is not built if it has no caller. `debitCash` and `creditCash` as in contracts-a.md.
8. A partly failed bundle or race reward: as planned by B and C (money returned, result stays claimed, error logged).
9. Unmatched paths answer an empty 200. The JSP admin forms are not ported.
10. Differences from Java listed in the plans are accepted, except where this file says otherwise. Each is listed in the pull request.
11. XMPP before TLS: login is allowed without TLS, as Openfire does by default, because the real client is untested.
12. Every builder works in its own worktree and branch; the orchestrator merges.

# Security rulings after orch-security attacked the plans (each needs one test for its limit)
S1 (B-P1, B-P9): `getDifferences` compares as multisets: each element of `first` matches at most one element of `second`. `[1]` to `[1,1]` adds `[1]`; `[1,1]` to `[1]` removes `[1]`. A duplicated part is paid for each time; adding and removing never raises cash.
S2 (C-P5, C-P10, C-P12): `LobbyStore` keeps `eventSessionId -> Set<personaId>` for 6 hours, written by the countdown (launched entrants) and by `createEventSession` (the caller). `launched`, `arbitration` and `bust` answer `SecurityKickedArbitration` if the persona is not in the set. `arbitration` and `bust` also require `eventSessionId === session.eventSessionId`. A repeated `launched` succeeds only if that id is already the session's current one.
S3 (A-P7, C-P3): `GetPersonaBaseFromList` reads at most the first 100 ids. Motto and petition description are cut to 255 characters before storing.
S4 (A-P8): at most 2 scrypt calls run at once and 32 wait; beyond that answer 503 at once. Applies to login, registration and reset.
S5 (D-P5, D-P7): before any client stanza is relayed, every descendant element's name and decoded text goes through `isForged`. More than one child with local name `body`: 403.
S6 (D-P6, D-P7): per XMPP session 20 stanzas at once, refilled at 5 per second; relayed body at most 8,192 characters. Excess is dropped; after 100 drops the sender is closed with `policy-violation`.
S7 (C-P1): after the kick text and `deleteByUserId`, call `xmpp.removePersona` for every driver of that user.
S8 (A-P10): an in-memory set of user ids being mailed; a second request meanwhile gets the "already sent" text. A successful reset calls `deleteByUserId`.
S9 (D-P8): unproven freeroam clients have their own pool of 4,000; when it is full the oldest unproven one is evicted. Proven clients are never displaced. At most one reply per client per 50 ms.
S10 (D-P9): each race talker may have at most 60 packets per second forwarded; the rest are dropped.
S11 (C-P12): use up the power-up first, then send; at most 32 receivers, otherwise 503.
S12 (A-P8): the owner of the hardware row is `session.userId`, never the `UserID` in the body.
S13 (C-P3): the petition's reporter is `session.activePersonaId`. (A-P1): an `ADMIN_TOKEN` shorter than 16 characters is refused at start. (A-P2): XML element names are looked up in a `Map`.
S14 (D-P9), changed on 2026-12-26 after the first race of two real games: a racer's grid index is the one its game names in its first sync hello, if that place is in the race and no other racer has claimed it; otherwise the first free place. Before, it came from the ticket. The games number the racers differently from the launch message, and a game that got the other car under its own number dropped every packet.

# Later rulings
L1 (C-P12): negative counts and values that are not finite in a pursuit or team escape packet are read as 0, so no division by zero or negative factor reaches the reward. Upper bounds stay as in Java and are named for the owner.
L2 (C-P12): the race controller clears `session.eventSessionId` after a handled result with any finish reason.
F1: a commerce request with more than 500 entries in any of the five part lists answers `Fail_InvalidBasket`; nothing changes.
F2: stanza limits (S6) measure the serialized length of all children, not only `body`.
F3: `createToken` and `startSession` re-check (old token, ban) after their last await, right before storing.
F4: `bust` answers `SecurityKickedArbitration` unless the event mode is `PURSUIT_SP`. `HacksDetected !== 0` counts as hacking.
F5: a password reset also removes the chat account of every driver of the user.
F6: HTTP: `maxConnections` 2,000, request timeout 30 s, at most 20 waiting requests per user (503 beyond).
F7: every body type has the 1 MB limit on game endpoints; whitespace before the XML declaration of an XMPP stream is ignored; `PUBLIC_HOST` with `/`, `:` or whitespace is refused at start (an IPv6 address is not supported by the game).
F8: a failed commerce gives back the money without the cash maximum (`refund`) and the inventory items already taken.
F9: replaced by G1 to G5. The owner decided on 2026-12-25: "login attempts at 5 in an hour", and yes to minimum race times and a cap on pursuit cash. The values below, except the 5, were chosen by the orchestrator.

G1 (login): at most 5 failed logins per rolling hour per account (lower-cased email; an unknown email counts the same, so an answer never tells whether an account exists). Normal logins do not count. A try is reserved before the password check and given back when the password is right, so parallel tries cannot exceed 5. A 503 from the busy password checker gives the reservation back. An empty email or password is refused without counting.
G2 (login): so that a stranger cannot lock a player out, an address that registered the account (`users.ipAddress`) or logged in to it since the start has its own allowance of 5, apart from the shared allowance of all other addresses. A right password clears that allowance. A password reset clears all allowances of the account. An address also gets at most 20 failed logins per rolling hour over all accounts, IPv6 by /64 as for connections; this one is off with `MAX_CONNECTIONS_PER_IP=0` (behind a reverse proxy all players share one address). All of it is in memory, with a fixed maximum of entries (the oldest goes first), and a restart forgets it. Past a limit the password is not checked, and the answer is that of a failed login with the Description `LoginFailureLimitReached` (Java's code -520).
G3 (race time): a result that would be paid needs a minimum server time. The event's own `legitTime`, when above 0, is used exactly as in Java (for every result). When it is 0: `trackLength` km at 400 km/h (9 s per km) and at least 10 s; circuit or sprint without a length 45 s; drag without a length 10 s; pursuit 30 s. A result that is not paid anyway (did not finish, busted) has no computed minimum. Too short: refused and reported as Java does for `legitTime`.
G4 (pursuit pay): one single player pursuit or team escape pays at most 50,000 cash and 50,000 rep per minute of server time (counted by the millisecond), and at most 500,000 of each. (First 25,000 and 250,000; doubled because the review showed that a level 60 driver with the 2x amplifier would be cut in honest play.) Every part of the reward is cut to the room that is left, so the parts still add up to the total. The lucky draw is not part of it.
G5 (parameters): `PURSUIT_MAX_REWARD_PER_MINUTE` (50000) and `PURSUIT_MAX_REWARD` (500000) are read with these defaults in code and are also in the seed. 0 turns a cap off.
