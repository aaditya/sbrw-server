# SBRW server: design and rulings

Owner's request (Addy, 2026-12-25): "create an SBRW game server ... In NestJS and should work like soapbox-race repo, its in java. The goal is one repo, add credentials, npm i, it works. as simple. I want to use mongodb instead of SQL."

Behaviour authority: the Java server `/home/user/soapbox-race-core` (base `src/main/java/com/soapboxrace`). Where this file is silent, do what the Java code does. Setup authority: `/home/user/setting-up-sbrw/README.md`. Reference protocols: `/home/user/worldunitednfs/freeroam` (Go), `/home/user/vladmanyanov/sbrw-mp-sync-2018` (Java), `/home/user/igniterealtime/openfire-nonsaslauthentication-plugin`.
Everything below is a ruling by the orchestrator, provisional for the owner, unless it quotes the owner.

## Acceptance criteria
1. Fresh clone, `.env` with `MONGO_URI`, `npm i`, `npm start`: the server starts, fills an empty database by itself, and starts again on a filled one without changing data.
2. No other service is needed: HTTP, XMPP chat, freeroam UDP and race UDP run in the one Node process. No Redis, MySQL, Openfire or native build step.
3. Every HTTP endpoint of the Java server exists under `/Engine.svc` (also with doubled slashes) with the same method, path, auth, XML/JSON output, status codes and effects.
4. A simulated client can register, log in, create a driver, buy a car, customise it, join an event with a second client, finish it and receive rewards, friends, chat and achievements.
5. The old Express code was kept in `legacy/` during the port and removed after it; it is in the git history up to `eb6e9f0`.

## Stack
Node >= 22.12, ESM (`"type": "module"`, imports end in `.js`), TypeScript 7 `strict`, NestJS 12 on Express, `@nestjs/mongoose` 12 + mongoose 9, `saxes` (XML), `selfsigned` (certificate), `nodemailer` (mail). No other dependency. Tests: `node:test` + `node:assert/strict`, compiled by `tsc`, run from `dist/test`. Unit tests `test/unit/**`, tests that need MongoDB `test/e2e/**` (they read `TEST_MONGO_URI` and use a random database name they drop).

## Layout (one folder per area; each area owns its folder and nothing else)
| Folder | Owns | Area |
|---|---|---|
| `src/main.ts`, `src/app.module.ts`, `src/config/`, `src/common/` | start-up, `.env`, clock, per-user lock, number helpers, errors, auth guard, response writer | A |
| `src/xml/` | generated schema, marshal, unmarshal | A |
| `src/database/` | every mongoose schema and the `Db` service, seed | A |
| `seed/*.json` | reference data converted from `3. Data.sql` | A |
| `src/account/` | User, TokenSession, Persona, DriverPersona, Presence, Ban, HardwareInfo, InviteTicket, RecoveryPassword, OnlineUsers, Parameter, ServerInformation, LoginAnnouncement, NewsArticle, session/system/misc endpoints, modding | A |
| `src/garage/` | Product, Basket, Commerce, Inventory, Car, CarSlot, CarDamage, Performance, Drop, ItemReward, catalog, `Personas` endpoints | B |
| `src/achievements/` | Achievement, AchievementTransaction, contexts, scripting, badges | B |
| `src/race/` | Event, Events (treasure hunt), EventResult*, Reward*, LegitRace, PowerupTracking, powerups, Matchmaking, Lobby*, DNFTimer | C |
| `src/social/` | SocialRelationship, Social (petition), Admin commands, SendAnnouncement | C |
| `src/realtime/` | XMPP server, freeroam UDP, race UDP, the replacement of `OpenFireRestApiCli`, `OpenFireSoapBoxCli`, `XmppChat`, `XmppEvent` | D |

## Contracts between areas (so they can be planned and built at the same time)
1. **One Java BO = one injectable service**, `FooBO` -> `FooService` in `<area>/foo.service.ts`, public method names and argument order as in Java, async where they touch the database. An area calls another area only through these. A signature that must differ is listed in the plan under "Contract changes".
2. **Area module**: `src/<area>/<area>.module.ts` exports all its services. Import cycles between services use `@Inject(forwardRef(() => X)) private readonly x: Ref<X>` with `Ref<T> = T` from `src/common/ref.ts` (ESM reads decorator metadata at class load, so a plain type annotation would crash); modules in a cycle import each other through `forwardRef`.
3. **XML**: `src/xml/schema.generated.ts` is produced by `tools/generate-xml-schema.mjs` from the JAXB classes. For each class it exports an interface with the same name whose properties are the **XML element names** (`CustomCar`, `Durability`, `PerformancePartTrans: PerformancePartTrans[]`), and metadata: order (propOrder, base class first), type, list, wrapper element, attribute, default, primitive or not. `marshal(typeName, value): string` and `unmarshal(typeName, xml)`. Like JAXB: a missing primitive is written as 0/false, a missing object is left out, an empty list writes nothing (a wrapped one keeps its empty wrapper; a missing one writes neither), floats and doubles are printed as Java prints them (`1.0`, `1.2345678E7`), text is escaped, root name is `@XmlRootElement` or else `@XmlType` name, no namespace. Unmarshal ignores namespaces and unknown elements and refuses DOCTYPE. Enums are string unions of the XML values.
4. **Database**: `Db` (injectable, `src/database/db.service.ts`) has one typed mongoose model per collection (`db.personas`, `db.cars`, ...) and `nextId(name)`. `_id` is a number (game ids must be integers) from an atomic counter; string-keyed tables use the string as `_id`. Field names are the JPA property names; a `@ManyToOne` becomes `<name>Id`. Car parts, paints, vinyls and skill mods are arrays inside the car; achievement ranks progress is an array inside the persona achievement; lobbies and lobby entrants live in memory. Every JPA named query has a matching index if it is not by `_id`. Unique: user email, persona name.
5. **Request context**: `@Secured()` on a controller or handler checks `userId` + `securityToken`; `@Session()` injects the `TokenSession`. Secured requests of one user run one after another (`UserLock`), which replaces Java's database locks. Code that changes another user's data uses single atomic updates.
6. **Errors**: `throw new EngineError(EngineErrorCode.X, fatal)` -> 503 with `EngineExceptionTrans`, message codes only, never a stack trace to the client. Any other error -> 503 `UnspecifiedError`, logged. 401 as in Java.
7. **Time**: `Clock` service (`now(): Date`, timers) injected; tests drive a fake one.
8. **Realtime API** (area D provides, others call): `XmppService.sendToPersona(personaId, typeName, value)`, `.sendToRoom(...)`, `.registerPersona(personaId, password)`, `.sendChatAnnouncement(text)`, `.getTotalOnlineUsers()`, `.getAllPersonasInGroup / occupants` as `OpenFireRestApiCli` offers; the Java method names are kept as thin methods where callers use them.
9. **Numbers**: Java `int`, `float` and `double` semantics are kept with `Math.trunc`, `Math.fround` and 32-bit wrap where the Java code depends on them.

## Rulings
- **Money and items**: cash is changed with one conditional atomic update (`cash >= cost`), clamped as in Java; order is check, debit, grant; if a grant fails the debit is given back and the request fails. No MongoDB transactions, because a plain local MongoDB has none.
- **Passwords**: the launcher sends SHA-1 of the password; store it hashed again with `crypto.scrypt` and a random salt, compare in constant time. Never log query strings: they carry the password.
- **Launcher checks** (`LaunchFilter`) as in Java, off by default.
- **Admin endpoints** (`Reload*`, `SendAnnouncement`, `CreateTicket`): the token comes from `ADMIN_TOKEN` in `.env`. Unset means refused. The placeholder tokens in the seed are not copied.
- **Scripts** from the database (achievements, reward tables) run through `node:vm` with only the documented variables and a time limit; they belong to the operator, so this is protection from mistakes, not a sandbox. Nashorn getters become plain properties.
- **Parameters** stay in the `parameters` collection with the Java defaults. Addresses and ports come from `.env` and win over the database.
- **`.env`**: `MONGO_URI` required. Optional with defaults: `PORT` 8680, `PUBLIC_HOST` 127.0.0.1, `XMPP_PORT` 5222, `FREEROAM_PORT` 9999, `RACE_PORT` 9998, `ADMIN_TOKEN`, `SMTP_URL`, `MAIL_FROM`. Read with `process.loadEnvFile`. A missing `MONGO_URI` or an unreachable database ends with one clear line, not a stack trace.
- **Modding**: on by default with an empty mod list served by this server (the setup guide says power-ups in events need ModNet), switchable by the Java parameters.
- **XMPP**: STARTTLS with a certificate generated into `data/` at first start; TLS 1.0 and old ciphers allowed because the game client is from 2010; accounts exist only in memory, set at `GetPermanentSession`. A client may speak only as itself.
- **UDP**: limits on packet size, sessions and clients; keyed by address and port; never answer more bytes to an unproven sender than it sent.
- **Not ported**: Sentry error reporting, Mailjet-specific code, MySQL, Redis, REST API of Openfire.
- **User-facing text** is taken word for word from the Java server.
- **Credit** in file headers and README: soapbox-race-core (GPL-3.0), WorldUnited freeroam (MPL-2.0, keep its header), sbrw-mp-sync by Nilzao (attribution asked in its headers).
