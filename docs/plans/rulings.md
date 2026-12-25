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
S14 (D-P9): a racer's grid index comes from the ticket, never from the sync hello.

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
F9: minimum race times and upper limits for pursuit figures stay as in Java until the owner decides.
