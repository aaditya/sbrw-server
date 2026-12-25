# SBRW Server

A game server for Need for Speed: World (Soapbox Race World client), written with NestJS and MongoDB. It is a port of
[soapbox-race-core](https://github.com/SoapboxRaceWorld/soapbox-race-core) and runs everything the game talks to in one
Node process: the HTTP API, the XMPP chat, the free roam server and the race relay. Openfire, Redis, MySQL and native
build steps are not needed.

**State:** tested with simulated clients, and **not yet with the real game**. Expect problems when you first connect it,
and please report them.

## Quick start

You need [Node.js](https://nodejs.org) 22.12 or newer and a MongoDB server you can reach (tested with MongoDB 8).

```sh
git clone https://github.com/aaditya/sbrw-server.git
cd sbrw-server
cp .env.example .env     # then put your MONGO_URI in .env
npm i
npm start
```

On Windows, copy the file with `copy .env.example .env`.

Then add this server in the launcher with the address `http://<host>:8680/Engine.svc`, where `<host>` is `127.0.0.1` on
the computer that runs the server. Register an account from the launcher and log in.

The first start fills an empty database with the game data (cars, shop, events, achievements). Later starts change
nothing in it. New drivers start at level 60 with 350,000 cash (parameters `STARTING_LEVEL_NUMBER` and
`STARTING_CASH_AMOUNT`).

## Hosting for others

1. Set `PUBLIC_HOST` in `.env` to the address the others use to reach you: your LAN address, public IP or domain name.
   The game gets the chat and race addresses from it.
2. Open these ports in the firewall, and forward them in your router if you host from home:

   | Port | Protocol | What |
   |---|---|---|
   | 8680 | TCP | HTTP API (launcher and game) |
   | 5222 | TCP | chat (XMPP) |
   | 9998 | UDP | races |
   | 9999 | UDP | free roam |

3. Players add `http://<PUBLIC_HOST>:8680/Engine.svc` to their launcher.

Know before you open it to strangers:

- The HTTP API is **not encrypted**, as with other servers of this game. Tell players to use a password they use
  nowhere else.
- Failed logins are limited to 5 an hour per account, and 20 an hour per address. An address that registered the
  account, or has logged in to it since the last restart, has its own 5, so a stranger cannot lock the player out
  there. From a new address, or after a restart from any address but the registration one, a stranger can, until the
  hour is over or the password is reset. The counts are kept in memory, so a restart forgets them.
- Run **one** process per database. Sessions, lobbies and chat live in memory, so a restart logs everyone out.

The chat server makes its own certificate in `data/` at the first start. Delete `data/` to make a new one.

## Settings (`.env`)

Only `MONGO_URI` is required. Variables that are already set in the environment win over the file.

| Setting | Default | What |
|---|---|---|
| `MONGO_URI` | (required) | the MongoDB to use, for example `mongodb://127.0.0.1:27017/sbrw` |
| `PUBLIC_HOST` | `127.0.0.1` | the address players use: a host name or IPv4 address only, no `http://`, port or path |
| `PORT` | `8680` | HTTP |
| `XMPP_PORT` | `5222` | chat |
| `RACE_PORT` | `9998` | race relay (UDP) |
| `FREEROAM_PORT` | `9999` | free roam (UDP) |
| `MAX_CONNECTIONS_PER_IP` | `50` | HTTP connections one IP address (IPv6: one /64) may have open at once. `0` turns it off, and the limit of failed logins per address: needed behind a reverse proxy, where all players come from its address. There the own 5 tries per account do not protect a player either |
| `ADMIN_TOKEN` | unset | password of the admin requests below, **at least 16 characters**. Unset: they are refused |
| `SMTP_URL` | unset | mail server for password resets, for example `smtps://user:password@smtp.example.com:465` |
| `MAIL_FROM` | parameter `EMAIL_FROM` | sender of those mails |

With `SMTP_URL` set, players reset a password at `http://<PUBLIC_HOST>:8680/forgotPasswd`. Without it no mail is sent.
The link in the mail is always `http://<PUBLIC_HOST>:<PORT>/...`, also when a proxy with HTTPS stands in front.

## Running the server

**Admins.** To make a user an admin, set `isAdmin` on their row in MongoDB:

```js
db.users.updateOne({ email: 'you@example.com' }, { $set: { isAdmin: true } });
```

After logging in again, an admin who reports a player in the game can type a command as the description: `/ban`,
`/ban 1d reason`, `/kick` or `/unban`.

**Admin requests** are form posts to `/Engine.svc/...` with `ADMIN_TOKEN`:

| Path | Fields |
|---|---|
| `ReloadParameters` | `adminAuth` |
| `ReloadAchievements` | `adminAuth` |
| `ReloadLoginAnnouncements` | `adminAuth` |
| `SendAnnouncement` | `announcementAuth`, `message` |
| `CreateTicket` | `ticketAuth`, `discordName` |

```sh
curl -d adminAuth="$ADMIN_TOKEN" http://127.0.0.1:8680/Engine.svc/ReloadParameters
```

**Parameters.** Rates, limits and switches are in the `parameters` collection (`{ _id: name, value: text }`), with the
names of the Java server. After a change, call `ReloadParameters` or restart. The addresses and ports always come from
`.env`. `SERVER_INFO_NAME` is the name the launcher shows.

**Cheat limits.** The game reports its own results, so the server limits what it pays by its own clock.

- A race that would be paid must have taken at least 9 s per km of its track (400 km/h) and at least 10 s. An event
  without a track length needs 45 s (sprint, circuit), 10 s (drag) or 30 s (team escape); a single player pursuit
  needs 30 s. A shorter one pays nothing and is reported. To set the time of an event yourself, set `legitTime`
  (milliseconds) on its document in the `events` collection; it then holds for every result of that event, finished
  or not. `0` goes back to the computed time.
- A pursuit or team escape pays at most `PURSUIT_MAX_REWARD_PER_MINUTE` (50000) cash, and as much rep, per minute, and
  at most `PURSUIT_MAX_REWARD` (500000) of each. These are parameters; `0` turns one off. Amplifiers are inside the
  cap. The lucky draw is not counted.

**Invite only.** Add a parameter `TICKET_TOKEN` with any value. A registration then needs an invite ticket, which you
make with `CreateTicket`.

**Mods.** ModNet is on and the server publishes an empty mod list at `/index.json`. To serve your own mods, point the
parameter `MODDING_BASE_PATH` at your mod host, and set `MODDING_SERVER_ID` and `MODDING_FEATURES` as for
soapbox-race-core. `MODDING_ENABLED` = `false` turns it off.

## Development

```sh
npm run build
npm test                                                  # unit tests, no database
TEST_MONGO_URI=mongodb://127.0.0.1:27017 npm run test:e2e # each test file makes and drops its own database
```

| Folder | What |
|---|---|
| `src/common`, `src/config`, `src/xml`, `src/database` | start-up, HTTP, XML as JAXB writes it, MongoDB schemas and seed |
| `src/account` | users, sessions, drivers, server information |
| `src/garage`, `src/achievements` | shop, cars, inventory, achievements |
| `src/race`, `src/social` | events, lobbies, rewards, friends, reports |
| `src/realtime` | XMPP chat, free roam and race UDP |
| `seed`, `tools` | the game data and the scripts that generate it and the XML types from the Java server |
| `legacy` | the earlier Express server, kept for reference and not used |
| `docs` | design notes |

To regenerate after the Java server changes:

```sh
node tools/generate-xml-schema.mjs <soapbox-race-core>/src/main/java/com/soapboxrace
node tools/convert-seed.mjs "<...>/3. Data.sql" "<...>/2. Schema.sql"   # the SQL files of setting-up-sbrw
```

## Credits

- [soapbox-race-core](https://github.com/SoapboxRaceWorld/soapbox-race-core) by the Soapbox Race World team (GPL-3.0):
  the behaviour and the data this server is ported from.
- WorldUnited freeroam (MPL-2.0): the free roam server in `src/realtime/freeroam` is derived from it, and those files
  stay under the MPL.
- [sbrw-mp-sync](https://github.com/vladmanyanov/sbrw-mp-sync-2018) by Nilzao: the race relay is based on it.

## Licence

GPL-3.0, see [LICENSE](LICENSE).
