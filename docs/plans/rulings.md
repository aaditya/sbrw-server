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
