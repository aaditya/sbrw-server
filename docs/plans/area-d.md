# Area D (realtime): plan

Worktree `/home/user/wt/d`, branch `area-d`, base `claude/project-thread-40dvv4`. Everything lives in `src/realtime/` and `test/`. Pieces: `area-d.pieces.md`.

Path short forms: **JAVA** = `/home/user/soapbox-race-core/src/main/java/com/soapboxrace`, **FR** = `/home/user/worldunitednfs/freeroam`, **MP** = `/home/user/vladmanyanov/sbrw-mp-sync-2018/br/com/sbrw/mp`, **AUTH** = `/home/user/igniterealtime/openfire-nonsaslauthentication-plugin/src/java/org/jivesoftware/openfire/handler/IQAuthHandler.java`, **CA** = `/root/orch/plans/contracts-a.md`.

Three labels tell you how sure a protocol statement is:
- **[source]**: read in the code named beside it.
- **[derived]**: worked out from that code; the reasoning is given.
- **[memory]**: general knowledge of Openfire or of the game client. Nothing on this machine proves it. No client capture exists here (`sbrw-capture` records HTTP only).

## 1. Authorities (`docs/design.md`)

- Criterion 2: "No other service is needed: HTTP, XMPP chat, freeroam UDP and race UDP run in the one Node process. No Redis, MySQL, Openfire or native build step."
- Criterion 4: "A simulated client can register, log in, create a driver, buy a car, customise it, join an event with a second client, finish it and receive rewards, friends, chat and achievements." (D's part: chat, server messages, race packets.)
- Layout, area D: "XMPP server, freeroam UDP, race UDP, the replacement of `OpenFireRestApiCli`, `OpenFireSoapBoxCli`, `XmppChat`, `XmppEvent`".
- Contract 7: "`Clock` service (`now(): Date`, timers) injected; tests drive a fake one."
- Contract 8: "Realtime API (area D provides, others call): `XmppService.sendToPersona(personaId, typeName, value)`, `.sendToRoom(...)`, `.registerPersona(personaId, password)`, `.sendChatAnnouncement(text)`, `.getTotalOnlineUsers()`, `.getAllPersonasInGroup / occupants` as `OpenFireRestApiCli` offers; the Java method names are kept as thin methods where callers use them."
- Ruling XMPP: "STARTTLS with a certificate generated into `data/` at first start; TLS 1.0 and old ciphers allowed because the game client is from 2010; accounts exist only in memory, set at `GetPermanentSession`. A client may speak only as itself."
- Ruling UDP: "limits on packet size, sessions and clients; keyed by address and port; never answer more bytes to an unproven sender than it sent."
- Ruling credit: freeroam is MPL-2.0 "keep its header"; sbrw-mp-sync "by Nilzao (attribution asked in its headers)".
- Personal data (project sheet): an IP address is never logged. D logs counts and persona ids, never addresses, passwords or message bodies.

## 2. Facts from the code

**Who the server talks as.** `JAVA/core/xmpp/OpenFireConnector.java`: `send` builds a message with subject `1337733113377331`, stanza id `JN_1234567`, body = the XML, to `sbrw.<personaId>@<XMPP_IP>`, no type. The engine logs in as `sbrw.engine.engine`, resource `EA_Chat` (underscore). `OpenFireRestApiCli.getAllPersonaByGroup` looks players up with resource `EA-Chat` (hyphen). `JAXBUtility.marshal` writes a fragment without XML declaration and without formatting.

**Password.** `UserBO.createXmppUser`: first 16 characters of the security token, one account per persona. A calls it through `AccountHooks.onPersonaPassword` (CA 9).

**Room names.** `createGeneralChatRoom`: `channel.` + shortName + `__` + n, n = 1..amount. Seed: `(1,2,'TXT_CHAT_LANG_ENGLISH','EN')` gives `channel.EN__1` and `channel.EN__2`. Groups: the room name contains `group.channel.`; the client creates it.

**Nickname in a room [derived].** `getAllOccupantsInRoom` parses the persona id after the last `.` of the occupant's `jid`. A real JID `sbrw.100@1.2.3.4/EA-Chat` would give `4/EA-Chat`, so that `jid` must be the room address `room@conference.1.2.3.4/<nick>` and the nick ends in `.<personaId>`, most likely `sbrw.100`.

**Online count.** `getTotalOnlineUsers`: sessions minus one (the engine), never below 0. Here it is simply the number of logged-in personas.

**TLS clue.** `setting-up-sbrw/Files/Build tools/sbrwopenfirelauncher.bat` starts Openfire on Java 10 with `-Djsse.enableCBCProtection=false`. That switch turns off the splitting of TLS 1.0 CBC records. So (a) the client uses a CBC cipher over TLS 1.0 and (b) it cannot read split records. OpenSSL splits too (an empty record first) unless `SSL_OP_DONT_INSERT_EMPTY_FRAGMENTS` is set. **This flag is required**, or login may hang after the handshake.

**Callers of the old classes** (all in B and C except the hooks): `AdminBO`, `DNFTimerBO`, `SocialRelationshipBO`, `LobbyMessagingBO`, `AchievementBO`, `Powerups`, `EventResult{Route,Drag,TeamEscape}BO`, `LobbyBO.createPrivateLobby`, `SendAnnouncement`. `AdminBO.sendKick` sends the deliberately broken text `<NewsArticleTrans><ExpiryTime><`; so a raw text method is needed.

**Libraries.** `saxes` 6.0.0: `write(chunk)` is incremental, carries a split surrogate or CR, and `position` inside an event = characters read since the parser was made (`saxes.js:350,487`; after `write` returns, `position` is wrong, so count characters yourself). Without a handler it throws at the first error. `selfsigned` 5.5: `generate()` is async; default hash is SHA-1 and default life 365 days, so both must be given. `@types/node` has `constants.SSL_OP_DONT_INSERT_EMPTY_FRAGMENTS` (`crypto.d.ts:117`).

**From A (CA)**: `AppConfig` (`publicHost`, `xmppPort`, `freeroamPort`, `racePort`, `dataDir`), `Clock`, `marshal(typeName, value)`, `XmlInput`, `XmlTypeName`, `Db.chatRooms` (`shortName`, `amount`), `AccountHooks`, `safeEqual`, `FakeClock`, `startTestApp`. `ParameterService` is not needed: every D setting comes from `AppConfig`.

## 3. Design

### 3.1 Shape

The protocol classes are plain TypeScript: they take `now: () => number` (milliseconds) and a `send` function, know nothing about Nest, and need nothing from A. Only the last piece (P10) touches Nest, `Clock`, `AppConfig`, `Db`, `marshal` and the hooks.

```
src/realtime/
  realtime.module.ts            exports XmppService, RaceSessionRegistry
  realtime-servers.service.ts   start and stop of the three servers, sweeps
  xmpp.service.ts               the API other areas call
  xmpp-chat.ts                  createSystemMessage
  udp/udp-endpoint.ts           dgram wrapper
  xmpp/xml-element.ts  jid.ts  stream-parser.ts  types.ts
  xmpp/tls-context.ts           certificate file and TLS options
  xmpp/client-connection.ts     one socket: stream, STARTTLS, limits
  xmpp/xmpp-listener.ts         net server, connection limits
  xmpp/stanza-router.ts         login, IQ, messages, presence, sessions
  xmpp/body-guard.ts            refuses forged game messages
  xmpp/muc-rooms.ts             rooms
  freeroam/client-packet.ts     parse a client datagram, car position
  freeroam/freeroam-world.ts    clients, slots, replies
  race/race-session-registry.ts tickets
  race/race-packets.ts          byte layouts
  race/race-relay.ts            sessions and forwarding
```

### 3.2 API for the other areas

```ts
// src/realtime/xmpp.service.ts
@Injectable() export class XmppService {
  sendToPersona<N extends XmlTypeName>(personaId: number, typeName: N, value: XmlInput<N>): boolean; // OpenFireSoapBoxCli.send(Object, Long)
  send(message: string, personaId: number): boolean;           // OpenFireSoapBoxCli.send(String, Long): text as it is
  sendToRoom<N extends XmlTypeName>(roomName: string, typeName: N, value: XmlInput<N>): number; // occupants reached
  sendChatAnnouncement(text: string): void;                    // system chat line to everybody online
  registerPersona(personaId: number, password: string): void;  // createUpdatePersona
  removePersona(personaId: number): void;                      // forget the account, end its session
  getTotalOnlineUsers(): number;
  getAllPersonaByGroup(personaId: number): number[];           // all occupants, the caller included, as in Java; [] = no group
  getAllOccupantsInRoom(roomName: string): number[];
}
// src/realtime/xmpp-chat.ts
export function createSystemMessage(message: string): string;  // XmppChat.createSystemMessage
// src/realtime/race/race-session-registry.ts
// a plain class; the module provides it with a factory, others inject it by its class
export class RaceSessionRegistry {
  createSession(eventSessionId: number, personaIdsInGridOrder: readonly number[]): Map<number, string>; // personaId -> relay crypto ticket, base64
}
```

- None of these throws for an offline persona or an unknown room; the boolean says whether a session received it. They are synchronous (no database).
- `XmppEvent` is not ported as a class. `sendRaceEnd(x)` = `sendToPersona(id, 'XMPP_ResponseTypeRouteEntrantResult', x)`; `sendTeamEscapeEnd` = `'XMPP_ResponseTypeTeamEscapeEntrantResult'`; `sendDragEnd` = `'XMPP_ResponseTypeDragEntrantResult'`; `sendEventTimingOut(s)` = `'XMPP_ResponseTypeEventTimingOut'` with `{ EventTimingOut: { EventSessionId: s._id, TimeInMilliseconds: event.dnfTimerTime } }`.
- `createSystemMessage` returns the Java text word for word (single quotes, `\n` line ends, no final line end). `<`, `>` and `&` in the message are escaped; Java does not, but every Java caller passes text without them, and an announcement must not break the XML.
- **Area C, `LobbyCountdownBO`**: do not build the ticket there. Sort the entrants as Java does, call `registry.createSession(eventSessionId, ids)` and store each value with `setRelayCryptoTicket`. A's `relaycryptoticket` endpoint then serves it unchanged.
- D registers in `onModuleInit`: `onPersonaPassword` -> `registerPersona`, `onPersonaDeleted` -> `removePersona`, `countOnlineUsers` -> `getTotalOnlineUsers`.

### 3.3 XMPP: the whole dialogue

Example values: domain `127.0.0.1`, persona 100, password `0123456789abcdef`, stream id `3c1f9a7be0123456789abcde`. Server strings are exact (tests compare them), one line each; `C` and `S` are not part of the text.

Writing rules: double quotes, attributes in the order shown, an element without children is `<name/>`. In text `&`, `<`, `>` are escaped; in attributes also `"`. Characters XML 1.0 forbids are removed.

**1. Stream open**
```
C <?xml version='1.0'?><stream:stream to='127.0.0.1' xmlns='jabber:client' xmlns:stream='http://etherx.jabber.org/streams' version='1.0'>
S <?xml version='1.0' encoding='UTF-8'?><stream:stream xmlns:stream="http://etherx.jabber.org/streams" xmlns="jabber:client" from="127.0.0.1" id="3c1f9a7be0123456789abcde" xml:lang="en" version="1.0">
S <stream:features><starttls xmlns="urn:ietf:params:xml:ns:xmpp-tls"/><auth xmlns="http://jabber.org/features/iq-auth"/></stream:features>
```
The id is 12 random bytes in hex, made once per connection and used again after STARTTLS (so a digest is right whichever header the client read). `to` and `version` are not checked. The root must be `stream` in the stream namespace, else stream error `invalid-namespace`.

**2. STARTTLS**
```
C <starttls xmlns='urn:ietf:params:xml:ns:xmpp-tls'/>
S <proceed xmlns="urn:ietf:params:xml:ns:xmpp-tls"/>
  (TLS handshake; the client then opens the stream again)
S same header, same id, then <stream:features><auth xmlns="http://jabber.org/features/iq-auth"/></stream:features>
```
Anything already read after `</starttls>` is thrown away, never interpreted (command injection through STARTTLS). A second `<starttls>` gets stream error `policy-violation`. Order: pause the raw socket, remove its `data` listener, write `<proceed>`, and in the write callback wrap it: `new TLSSocket(socket, { isServer: true, secureContext })`. Listen for `error` on both sockets. New `StreamParser` and new `StringDecoder`.

TLS is offered, not forced: Openfire's default is optional, and nothing here proves the client always starts it (open point 2).

**3. Login (`jabber:iq:auth`) [source: AUTH]**
```
C <iq type='get' id='EA-Chat-1'><query xmlns='jabber:iq:auth'><username>sbrw.100</username></query></iq>
S <iq type="result" id="EA-Chat-1"><query xmlns="jabber:iq:auth"><username>sbrw.100</username><password/><digest/><resource/></query></iq>
C <iq type='set' id='EA-Chat-2'><query xmlns='jabber:iq:auth'><username>sbrw.100</username><digest>9eb90663b960d682b9466601fe629cce92ad8028</digest><resource>EA-Chat</resource></query></iq>
S <iq type="result" id="EA-Chat-2" to="sbrw.100@127.0.0.1/EA-Chat"/>
```
- `digest` = lower-case hex SHA-1 of stream id + password. The example is SHA-1 of `3c1f9a7be0123456789abcde0123456789abcdef`. If `<password>` is present it is used and `digest` ignored, as in AUTH. Compare with `timingSafeEqual` on equal-length hashes.
- Username: trimmed, lower case, an `@127.0.0.1` tail is cut off, an `@other` tail fails. It must match `^sbrw\.(\d{1,15})$`. `sbrw.engine.engine` therefore can never log in.
- No `<resource>`: error 406 `modify` `not-acceptable`. Wrong user or password: 401 `auth` `not-authorized`. Empty `<query/>` (anonymous): 403 `auth` `forbidden`. A `set` after login: 405 `cancel` `not-allowed`. The 5th failure on a connection closes it with stream error `policy-violation`.
- **One session per persona.** If the persona is already logged in, the old session leaves its rooms, gets stream error `conflict` and is closed (AUTH does this for the same resource). The new login succeeds.

**4. Session, bind, roster, presence.** After login:

| Request | Answer |
|---|---|
| `iq set`, `<session xmlns="urn:ietf:params:xml:ns:xmpp-session"/>` | `<iq type="result" id="..." to="FULL"/>` |
| `iq set`, `<bind xmlns="urn:ietf:params:xml:ns:xmpp-bind"/>` | result with `<bind xmlns="..."><jid>FULL</jid></bind>`; the requested resource is ignored, login already chose it |
| `iq get`, `<query xmlns="jabber:iq:roster"/>` | result with `<query xmlns="jabber:iq:roster"/>` |
| `<presence/>` with no `to`, or to the server | nothing is sent. `type="unavailable"` leaves all rooms |

**5. Disco** (if the client asks)
```
C <iq type='get' id='d1' to='127.0.0.1'><query xmlns='http://jabber.org/protocol/disco#info'/></iq>
S <iq type="result" id="d1" from="127.0.0.1" to="FULL"><query xmlns="http://jabber.org/protocol/disco#info"><identity category="server" type="im" name="SBRW"/><feature var="http://jabber.org/protocol/disco#info"/><feature var="http://jabber.org/protocol/disco#items"/><feature var="urn:xmpp:ping"/></query></iq>
```
- `disco#items` to the server: one `<item jid="conference.127.0.0.1" name="Public Chatrooms"/>`.
- `disco#info` to `conference.<domain>`: identity `conference`/`text`/`Public Chatrooms`, features `http://jabber.org/protocol/muc`, `disco#info`, `disco#items`.
- `disco#items` to `conference.<domain>`: one `<item jid="channel.en__1@conference.127.0.0.1" name="channel.en__1"/>` per configured room. Group rooms are private and not listed.
- `disco#info` to a room: identity with the room name, feature muc; unknown room: 404 `cancel` `item-not-found`.

**6. Room join.** Room addresses are `<room>@conference.<domain>`. Node and domain are compared and written in lower case, as Openfire's stringprep does [memory]; the nick keeps its case. Persona 200 is already in the room:
```
C <presence to='channel.EN__1@conference.127.0.0.1/sbrw.100'><x xmlns='http://jabber.org/protocol/muc'/></presence>
S (to 100) <presence from="channel.en__1@conference.127.0.0.1/sbrw.200" to="sbrw.100@127.0.0.1/EA-Chat"><x xmlns="http://jabber.org/protocol/muc#user"><item affiliation="none" role="participant"/></x></presence>
S (to 200) <presence from="channel.en__1@conference.127.0.0.1/sbrw.100" to="sbrw.200@127.0.0.1/EA-Chat"><x xmlns="http://jabber.org/protocol/muc#user"><item affiliation="none" role="participant"/></x></presence>
S (to 100) <presence from="channel.en__1@conference.127.0.0.1/sbrw.100" to="sbrw.100@127.0.0.1/EA-Chat"><x xmlns="http://jabber.org/protocol/muc#user"><item affiliation="none" role="participant"/><status code="110"/></x></presence>
S (to 100) history, oldest first
```
- Order for the joiner: the others' presence in join order, own presence with 110, then history.
- **A history message** is the original message plus `<delay xmlns="urn:xmpp:delay" from="channel.en__1@conference.127.0.0.1" stamp="2026-12-25T11:42:00.000Z"/>` as last child, `to` = joiner. The last 25 groupchat messages with a body are kept per room (Openfire's default number [memory]). `<history>` inside `<x>` is honoured: `maxstanzas`, `maxchars` (0 = none; otherwise whole messages from the newest back until the body characters exceed it), `seconds`, `since`.
- No `<subject/>` message is sent after the history, although XEP-0045 asks for one: our rooms never have a subject, and this client uses `<subject>` as a message checksum [memory].
- **A room that does not exist is created** and is usable at once. The creator gets `affiliation="owner" role="moderator"` and the statuses `110` then `201`. A created room disappears when the last occupant leaves; configured rooms stay.
- **Nick rules**: missing nick: 400 `modify` `jid-malformed`. Nick used by another session in the room: 409 `cancel` `conflict`. A nick that ends in `.<digits>` where the digits are not the sender's persona id: 403 `auth` `forbidden` (speaking as someone else). Any other nick is accepted, because the exact form is only derived (section 2).
- At most 20 rooms per session: 405 `cancel` `not-allowed`.
- Presence to a room one is in, with the `muc` element: the list and history are sent again to that client only. Without it: a status update, relayed to all with the sender's children. With another nick: 405 `not-allowed`.
- Presence error form: `<presence from="room/nick" to="FULL" type="error"><x xmlns="http://jabber.org/protocol/muc"/><error code="409" type="cancel"><conflict xmlns="urn:ietf:params:xml:ns:xmpp-stanzas"/></error></presence>`.
- **Leave**: `<presence type='unavailable' to='room/nick'/>`: every occupant, the leaver included (with status 110), gets `<presence from="room/nick" to="..." type="unavailable"><x xmlns="...muc#user"><item affiliation="none" role="none"/></x></presence>`. A lost connection does the same for the others.

**7. Group room administration** (`iq` to the room): `muc#owner` `get` from the owner: result with `<query xmlns="http://jabber.org/protocol/muc#owner"><x xmlns="jabber:x:data" type="form"/></query>`; `set` with a form: empty result, nothing changes; `set` with `<destroy/>`: everybody gets `unavailable` with `<destroy/>` in the `x`, then an empty result. Not the owner: 403 `forbidden`.
Invitation: `<message to="room"><x xmlns="...muc#user"><invite to="sbrw.200@127.0.0.1"><reason>..</reason></invite></x></message>` from an occupant is delivered to 200 as `<message from="room" to="FULL200"><x xmlns="...muc#user"><invite from="FULL100"><reason>..</reason></invite></x><x xmlns="jabber:x:conference" jid="room"/></message>`. `<decline to=..>` goes the other way in the same manner.

**8. Groupchat**
```
C <message to='channel.EN__1@conference.127.0.0.1' type='groupchat' id='m1'><subject>123</subject><body>&lt;ChatBroadcast/&gt;</body></message>
S (to every occupant, the sender too) <message from="channel.en__1@conference.127.0.0.1/sbrw.100" to="FULL_OF_OCCUPANT" type="groupchat" id="m1"><subject>123</subject><body>&lt;ChatBroadcast/&gt;</body></message>
```
Children pass unchanged. Sender not in the room: 406 `modify` `not-acceptable`. Subject without body (subject change): 403 `forbidden`. `type="chat"` to `room/nick`: delivered to that occupant with `from="room/sendersNick"`; no such nick: 404 `item-not-found`.

**9. Private message**: to `sbrw.200@127.0.0.1` or with any resource. Delivered with `from="sbrw.100@127.0.0.1/EA-Chat"`; `type`, `id` and children unchanged. The client's own `from` is always ignored. Offline receiver: dropped without an answer. (Openfire would store it. Stale lobby invitations delivered hours later help nobody.) Directed presence to a persona is delivered the same way.

**10. Server message** (what `sendToPersona` sends)
```
S <message from="sbrw.engine.engine@127.0.0.1/EA_Chat" to="sbrw.100@127.0.0.1" id="JN_1234567"><subject>1337733113377331</subject><body>&lt;response status="1" ticket="0"&gt;...&lt;/response&gt;</body></message>
```
`sendToRoom`: the same subject and body with `type="groupchat"`, `from="room/sbrw.engine.engine"`, not kept in the history.

**11. Ping.** `<iq type='get' id='p1'><ping xmlns='urn:xmpp:ping'/></iq>` -> `<iq type="result" id="p1" to="FULL"/>`. After 180 s without a byte from the client the server sends `<iq type="get" id="ping-1" from="127.0.0.1" to="FULL"><ping xmlns="urn:xmpp:ping"/></iq>` (counter per connection). After 360 s without a byte: stream error `connection-timeout`. (Openfire's defaults [memory].)

**12. Close.** `</stream:stream>` from the client: answer `</stream:stream>`, end the socket. The router's `onClose` runs exactly once per connection, however it ended. Stream error form: `<stream:error><conflict xmlns="urn:ietf:params:xml:ns:xmpp-streams"/></stream:error></stream:stream>`, then end; destroy after 5 s if the peer does not close. If the error happens before the header was sent, the header goes first.

**Everything else**

| Case | Answer |
|---|---|
| unknown `iq` `get`/`set` to the server or a room | `<iq type="error" id="x" from=".." to="FULL">` + a copy of the child + `<error code="503" type="cancel"><service-unavailable xmlns="urn:ietf:params:xml:ns:xmpp-stanzas"/></error></iq>` |
| `iq` to another persona | relayed with the right `from`; offline and `get`/`set`: 503 as above |
| `iq` `result`/`error` to the server | ignored (answers to our ping) |
| `iq` with no `id`, or `type` not one of the four | 400 `modify` `bad-request` |
| `iq` other than `jabber:iq:auth` before login | 401 `auth` `not-authorized` |
| `message` or `presence` before login | stream error `not-authorized` |
| any other top-level element | stream error `unsupported-stanza-type` |
| not well formed | stream error `not-well-formed` |
| DOCTYPE, comment, processing instruction | stream error `restricted-xml` |

`from` in an answer is the request's `to` (normalised), and is left out if the request had none. `to` is left out before login.

**Forged game messages (security).** The client acts on the body XML of a message, whoever sent it. "A client may speak only as itself" is therefore also checked in the body. `isForged(body, personaId)` is true if
1. the body has a start tag (any prefix) named `LobbyInvite`, `LobbyLaunched`, `LobbyEntrantAdded`, `LobbyEntrantRemoved`, `RouteEntrantResult`, `DragEntrantResult`, `TeamEscapeEntrantResult`, `EventTimingOut`, `EventTimedOut`, `PowerupActivated`, `AchievementsAwarded`, `PersonaBase`, `FriendPersona` or `NewsArticleTrans`: only the server sends these (`JAVA/jaxb/xmpp`, `AdminBO.sendKick`); or
2. it has a `FromPersonaId` element whose content, trimmed, is not exactly the sender's id (so CDATA and character references also fail).

Applied to groupchat, room-private and private messages. A forged message is not delivered; the sender gets `<message type="error">` with 403 `auth` `forbidden`. The game subject itself is **not** blocked: patched clients may use the same constant for normal chat (open point 3).

**Limits**

| Limit | Value | Then |
|---|---|---|
| one stanza (also the stream header) | 65,536 characters | stream error `policy-violation` |
| element depth | 32 | `policy-violation` |
| time until logged in | 30 s from accept, TLS included | `connection-timeout` |
| connections in total | 4,000 | new socket destroyed |
| connections of one address not yet logged in | 20 | new socket destroyed. Logged-in ones do not count, because behind Docker or a proxy everybody has the same address |
| unsent output of one connection | 1 MiB | socket destroyed |
| failed logins per connection | 5 | `policy-violation` |

Stanza size is measured in characters from the end of the previous stanza to the end of this one, and also for an unfinished stanza after each chunk. Timeouts are checked by a sweep every 5 s, so they are up to 5 s late.

**TLS context**: RSA 2048, SHA-256, 10 years, CN = `publicHost`, SAN type 7 if `net.isIP`, else 2; `keyUsage` digitalSignature + keyEncipherment (the RSA key exchange of old clients needs the second). Files `data/xmpp-key.pem` (mode 0600) and `data/xmpp-cert.pem`, each written to a temporary name and renamed. Both present: reuse, even if `publicHost` changed (the client does not check the name [memory]; Openfire's was self-signed too). One missing or unreadable as PEM: make both again. Context: `minVersion: 'TLSv1'`, `ciphers: 'ALL:!aNULL:!eNULL:!EXPORT:@SECLEVEL=0'`, `secureOptions: constants.SSL_OP_DONT_INSERT_EMPTY_FRAGMENTS`.

### 3.4 Freeroam UDP (port 9999) [source: FR/server.go, client.go, packet.go, carstate/]

All numbers big-endian except the persona id. Keyed by `address:port`. Datagrams over 1,024 bytes are ignored.

**Handshake, client to server, exactly 58 bytes, byte 2 = `06`**

| Offset | Size | Meaning |
|---|---|---|
| 0 | 2 | sequence |
| 2 | 1 | `06` |
| 3 | 32 | ticket |
| 35 | 17 | not read (IV) |
| 52 | 2 | client tick |
| 54 | 4 | checksum, not read |

**Handshake reply, 11 bytes**: seq (2) = 0, `01`, server tick (2), tick difference (2), `49 26 03 01`.
Server tick = Unix milliseconds modulo 65536. Tick difference = (client tick - server tick) modulo 65536, fixed at the handshake.

Worked example, `now = 1700000000000`: 1700000000000 mod 65536 = 26624 = `6800`; client tick `2710` (10000); 10000 - 26624 = -16624 = `bf10`.
```
in  (58) 000006 + 49 x 00 + 2710 + 00000000
out (11) 0000016800bf1049260301
```
A handshake from a known address replaces that client.

**Data packet, client to server**, at least 21 bytes

| Offset | Size | Meaning |
|---|---|---|
| 0 | 2 | client sequence |
| 2 | 6 | not read |
| 8 | 2 | echo: the last server sequence the client received |
| 10 | 6 | not read |
| 16 | to length-5 | subpackets: type (1), length (1), data |
| length-5 | 1 | `ff` |
| length-4 | 4 | checksum, not read |

Subpackets: `00` channel info: data[1] = 1 means "own channel first", data[2..] = channel name up to a zero. `01` player info: data[1..33) = name up to a zero, data[41..45) = persona id, little-endian. `12` car state, below. Unknown types are skipped by length. A subpacket that runs past the end ends the reading. Shorter than 3 (`00`) or 33 (`01`): ignored. The data is stored and forwarded byte for byte. The name and persona id are not used by the relay.

**Car state**, bits from the highest down: time 16, then 2, 1, 1, **ground** 1, 1, 6 bits. A packed number of `n` bits with limit `m`: read raw; if raw >= m read one more bit b and use `b + 2*raw - m`; value = (raw + 0.5) * scale + offset.

| Ground | bits | limit | scale | offset | | Air | bits | limit | scale | offset |
|---|---|---|---|---|---|---|---|---|---|---|
| posY | 17 | 62144 | 0.039999999 | -5000 | | yaw | 9 | 224 | skip | |
| posZ | 11 | 96 | skip | | | pitch | 8 | 112 | skip | |
| posX | 17 | 62144 | 0.059999999 | 0 | | roll | 9 | 224 | skip | |
| | | | | | | posY | 17 | 62144 | 0.15000001 | -15000 |
| | | | | | | posZ | 11 | 96 | skip | |
| | | | | | | posX | 17 | 62144 | 0.15000001 | -15000 |

y = -posY. Only x and y are needed (rotation and speeds serve only the live map of the Go server, which is not ported). A car state that ends before posX is ignored; Go reads the missing bits as nothing.

| Example (raw posY, posZ, posX) | Hex | x | y |
|---|---|---|---|
| ground 50000, 50, 20000 | `123408061a8032271000` | 1200.0299799995 | 2999.9800500005 |
| ground 62200 + bit 1 (-> 1 + 124400 - 62144 = 62257), 50, 20000 | `1234080797c419138800` | 1200.0299799995 | 2509.7000622575 |
| ground 50000, 50, 21000 | `123508061a8032290400` | 1260.0299789995 | 2999.9800500005 |
| ground 50000, 50, 30000 | `123408061a80323a9800` | 1800.0299699995 | 2999.9800500005 |
| air: 100, 50, 100, 50000, 50, 40000 | `1234000321919186a00c938800` | -8999.92459999 (±1e-6) | 7499.924499995 (±1e-6) |

Working of the first: posY = 50000.5 * 0.039999999 - 5000 = 2000.0199499995 - 5000 = -2999.9800500005; x = 20000.5 * 0.059999999 = 1200.0299799995. Tests compare with tolerance 1e-6.

**State reply, server to client**

| Offset | Size | Meaning |
|---|---|---|
| 0 | 2 | server sequence |
| 2 | 1 | `02` |
| 3 | 2 | server tick |
| 5 | 2 | tick difference |
| 7 | 2 | server sequence again |
| 9 | 3 | `ff ff 00` |
| 12 | | 14 slots |
| end | 4 | `01 01 01 01` |

A slot is one of: `ff ff` empty; `00 ff` nothing new; `00` + car subpacket + `ff` position; `00` + channel + player + car subpackets + `ff` full.

**What happens for a data packet from client c** (Go's order):
1. Last-seen time = now. For each slot already sent in full and not acknowledged: echo = the sequence of its full packet means acknowledged; otherwise missed count + 1.
2. Read the subpackets.
3. If c does not yet have channel, player and car: no reply.
4. Spawn ticks. Go adds one waiting player every 200 ms from a timer. Here: ticks due = floor((now - handshake time) / 200); for each tick not yet used (at most 14 matter) move the first waiting player into the first empty slot. Same result, no timer per client.
5. Visible players: every other complete client within 300 units (since 2026-12-26 at any distance if both are proven: the map and the teleport to a friend need the position), sorted by whole-number distance (`Math.trunc`), stable; if c asked for its own channel first, those with the same channel name come before the others. Take 14.
6. Slots whose player is no longer visible become empty. The waiting list keeps only visible players, and visible players in neither place are appended.
7. Write the slots. `fulls` starts at 0. For each slot: sent in full before and no newer car state -> `00 ff`; else `fulls >= 3` -> position; else never sent in full -> full; else acknowledged or missed < 5 -> position; else full again, missed = 0. A full increases `fulls` and remembers the sequence.

A client silent for 5 s is removed (sweep every 1 s).

Two small corrections of Go: "newer car state" is a counter, not a 16-bit time that can repeat; a slot never sent in full is not counted as acknowledged. Known and kept: a player who changes channel or name stays shown with the old data until the slot is made again.

**Worked example.** `now` = T = 1700000000000. A (tick `2710`) and B (tick `2710`) shake hands at T. Gaps (below) are fixed to 1. Client packets:
```
A1 (90) 00010200000000000000000000000000 00080000454e5f5f3100 012d00414c504841+27x00+8x00+64000000 120a123408061a8032271000 ff 00000000
B1 (90) the same with player 012d00425241564f+27x00+8x00+c8000000 and car 120a123508061a8032290400
B2 (33) 00020200000000000001000000000000 120a123508061a8032290400 ff 00000000
```
At T+100 A sends A1, then B sends B1. Tick 26724 = `6864`. No spawn tick is due yet, both get 44 bytes:
```
0001026864bf100001ffff00 + 28 x ff + 01010101
```
At T+200 B sends B2 (tick `68c8`): one spawn tick, A enters slot 0, distance 60: 113 bytes:
```
00020268c8bf100002ffff00 00 00080000454e5f5f3100 012d00414c504841+27x00+8x00+64000000 120a123408061a8032271000 ff + 26 x ff + 01010101
```
At T+400 B sends B2 with echo `0002`; A has sent nothing new (tick `6990`): 44 bytes:
```
0003026990bf100003ffff00 00ff + 26 x ff + 01010101
```

**Never more bytes to an unproven sender.** Each client has a budget = bytes received - bytes sent, counted from the handshake (58 - 11 = 47).
- Unproven: a reply is sent only if its smallest form (44 bytes) fits; each slot body is written only if it still fits, otherwise `00 ff` if that slot was sent in full before, else `ff ff`, and the slot's state does not change. In the example B: 47 + 90 - 44 = 93; + 33 = 126, minus 113 = 13; + 33 = 46, minus 44 = 2. So a normal client sees no difference.
- Proof: the ticket (changed 2026-12-25, after the first captures of the real game). `crypto/cryptoticket` gives every login a ticket of its own (`0a0b0c0d`, 16 random bytes, 12 zero bytes), and the game sends it at offset 3 of the handshake. A known ticket makes the client proven at once: no budget. One ticket holds one client, so a handshake from a new port removes the client of the old one. A request without a login still gets Java's common ticket, whose holder stays unproven. The first design took the echo as proof, with random steps of 1..16 in the sequence: the real game ignores every reply unless the sequence starts at 0 and rises by 1, and then echoes `ffff`.
- A client with 100 packets and still unproven is logged once (no address): it shook hands without the ticket of a login.

Limits: 4,000 clients; 64 unproven per address. Over the limit a handshake is ignored.

### 3.5 Race sync UDP (port 9998) [source: MP/handler/race, MP/pktvo/race]

**Can the packets be checked against sessions made by C? Yes.** The hello packet carries the relay ticket that our own HTTP server handed to that player. The ticket names session, player count and persona, and has 34 unused bytes. We put 16 random bytes there. Identity is then the ticket, not the address: a client that comes back from another port sends its hello again and takes its place over. **Only packets after the hello rely on the address**, as in the original. A port that changes in mid-race without a new hello cannot be matched safely, because those packets carry only a grid index that anybody can write; they are ignored, as today.
Risk: the client would have to read the unused bytes to notice. It treats the ticket as opaque [derived: the hello repeats it unchanged; EA's was encrypted].

**Ticket, 48 bytes** (Java `LobbyCountdownBO` plus the random part)

| Offset | Size | Meaning |
|---|---|---|
| 0 | 1 | grid index |
| 1 | 4 | `0a 0b 0c 0d` |
| 5 | 4 | event session id |
| 9 | 1 | number of racers |
| 10 | 4 | persona id |
| 14 | 16 | random (Java: zero) |
| 30 | 18 | zero |

Example: grid 0, session 7, 2 racers, persona 100, random `000102..0f`:
`000a0b0c0d000000070200000064000102030405060708090a0b0c0d0e0f000000000000000000000000000000000000`, base64 `AAoLDA0AAAAHAgAAAGQAAQIDBAUGBwgJCgsMDQ4PAAAAAAAAAAAAAAAAAAAAAAAA`.

Ids are written as 32-bit (`intValue()`). `authenticate(ticket)` needs: length 48, bytes 1..4, a known session, the racer count, a persona of it at that grid index, and the random part equal (`timingSafeEqual`).

**Client packets**

| Packet | Recognised by | Read |
|---|---|---|
| hello, 75 bytes [derived length] | byte 0 = `00`, byte 3 = `06` | ticket at 4 (48), IV at 52 (16, not read), client time at 69 (2). Needs length >= 71 |
| sync hello, 26 | byte 0 = `00`, byte 3 = `07`, length 26 | counter at 9 (2), session at 16 (4), byte 20: grid index = b >>> 5, racers = (b & 0x0e) >> 1 (8 is stored as 0) |
| sync, 22 | same, length 22 | counter at 9 |
| keep-alive, 18 | same, length 18 | counter at 9 |
| player | byte 0 = `01`, length >= 17 | subpackets from 10. "Before" packet if bytes 6..9 are all `ff` |

**Server packets.** Header (8): `00`, packet counter (2, first packet = 1), type (1), server time (2, ms mod 65536), client time of the hello (2). Trailer always `01 01 01 01`.
- type `01` hello reply: no payload. 12 bytes.
- type `02` sync: counter (2) = client counter + 1, ack bits (2), body. Ack bits for client counter n: 1..16 -> `ffff ^ (8000 >> (n-1))`, otherwise `ffff`. (1 -> `7fff`, 2 -> `bfff`, 3 -> `dfff`, 16 -> `fffe`.)
  - start body (9): `00 06 00`, session (4), racer bits, `ff`. Racer bits: 2 `03`, 3 `07`, 4 `0f`, 5 `1f`, 6 `3f`, 7 `7f`, anything else `ff`. The third byte is always 0 in the original.
  - sync body (6): `01 03 00 40 b7 ff`. Keep-alive body (1): `ff`.
- player packet: `01`, grid index, player counter (2, first = 1), second counter (2), `ff ff`, payload, `ff`, `01 01 01 01`.

All counters are 16-bit and wrap. The packet counter belongs to the talker who receives the packet; the player counters belong to the talker whose data is sent (all receivers of one broadcast get the same bytes).

**State of a talker** (one entrant): address, client time, packet counter 0, copy of its sync hello or null, grid index, `playerInfo` (type `02`) and `carState` (type `12`) or null, player counter 0, second counter `ffff`, `counterRunning` false, `allInfo` true.

**Rules**
1. **Hello** with a good ticket: a new talker (fresh state) replaces the persona's old one. When the number of talkers equals the number of racers, every talker gets a hello reply (each time a hello arrives while full). Until then no answer. As in the original, a race waits for all.
2. **Sync hello**: copy it, set the grid index, answer the sender with a start packet. If now all talkers present have one, send every talker a start packet built from its own copy; the last sender therefore gets two.
3. **Sync** and **keep-alive**: answer the sender.
4. **Player, "before"** form: read subpackets from offset 10 while the type is `02` or `12` and the data fits; stop at anything else. If all talkers now have both parts: each talker's data goes to all the others: `playerInfo` if its `allInfo` is true, else its `carState`; second counter +1 first if `counterRunning`.
5. **Player, any form**, if all talkers have both parts: set the sender's `allInfo` false, `counterRunning` true, second counter 1 then +1 (so always 2), and send bytes 10 to length-6 to all the others.
A "before" packet does step 4, then step 5.

Length-6 is right: in both places the original treats the last 6 bytes as `ff`, 4 checksum bytes and 1 more. Do not "correct" it.

**Changed on 2026-12-26, after recordings of two real games.** These replace the rules above and the player packets of the example below.
- The two bytes called second counter, and the two after them, confirm what has arrived from the racer the packet goes to: the highest counter, then a bit for each of the 16 before it. The sync packets do the same. The game drops a packet that confirms a counter it has not sent yet.
- A client's own counter is at 1 (2) in control packets and at 4 (2) in player packets, which start at 0. The bytes at 9 are its confirmation of ours.
- "Before" means that the client has not accepted a player packet yet. Until it has, it gets the other racer's `playerInfo` and newest `carState`; after that, the sender's data as it is.
- The grid index: see S14 in `rulings.md`.

**Worked example.** Time `6800`, session 7, personas 100 (grid 0) and 200 (grid 1), client time `1388`.
```
hello of 100 (75)   00000106 + ticket + 16 x aa + 00 + 1388 + 00000000         -> no answer
hello of 200                                                                  -> both get (12):
                    000001016800138801010101
sync hello 100 (26) 0000020700000000000001ffff0006000000000704ff00000000     -> 100 gets (25):
                    000002026800138800027fff0006000000000703ff01010101
sync hello 200 (26) 0000020700000000000001ffff0006000000000724ff00000000     -> 200 gets the same bytes; then both get
                    000003026800138800027fff0006000000000703ff01010101
```
(byte 20: `04` = grid 0, 2 racers; `24` = grid 1, 2 racers.) Single answers, in this order, for a talker that has had two packets before:
```
sync (22)           0000030700000000000002ffff01020000ff00000000  -> (22) 00000302680013880003bfff01030040b7ff01010101
keep-alive (18)     0000040700000000000003ffffff00000000          -> (17) with packet counter 4: 00000402680013880004dfffff01010101
```
Player packets:
```
before of 100 (27)  010000010000ffffffff 0203414c50 120412345678 ff aabbccdd 00   -> nothing (200 has none yet)
before of 200 (27)  010100010000ffffffff 0203425241 120498765432 ff aabbccdd 00   -> step 4:
   to 200 (18)      01000001ffffffff0203414c50ff01010101
   to 100 (18)      01010001ffffffff0203425241ff01010101
                                                                             -> step 5:
   to 100 (24)      010100020002ffff0203425241120498765432ff01010101
```

**Not ported**: the `99` packet that wrote ticket files into `keys/`, and the single byte `1` the original sends back for **every** datagram (`SecurityHandler`). The ticket check replaces both, and the byte would answer anybody.

**Limits**: datagram 1,024 bytes; 2 to 8 racers; only holders of a ticket get any answer, and the ticket is given only to a logged-in player, so the sender counts as proven by it. Before the hello there is no answer at all. A talker silent for 60 s (`UdpRelayTimeoutInMilliseconds`, `GetRegionInfo`) is removed; a session without talkers ends. The registry forgets a session 5 minutes after it was created or last used; the relay keeps it alive while it has talkers.

### 3.6 UDP socket and life cycle

`UdpEndpoint(name, onMessage)`: `listen(port): Promise<number>` (real port), `send(data, to)`, `close()`. A handler that throws is caught and logged; an error of the socket is logged (Windows reports closed peers this way), it never stops the process. A port that is in use rejects `listen`, and start-up ends with one clear line naming the port.

`RealtimeServers`: `onApplicationBootstrap`: configured rooms from `db.chatRooms`, certificate, then the three listeners. `onApplicationShutdown`: XMPP clients get stream error `system-shutdown`, sockets closed. Sweeps through `Clock.setInterval`: XMPP 5 s, freeroam 1 s, race 5 s, registry 60 s.

### 3.7 Never lost, never twice

No database write exists in area D. Accounts, sessions, rooms and races are in memory; after a restart the players log in again, because A's security tokens are in memory too (CA 4). Nothing data-dependent can throw into a caller: `XmppService` methods return, and every packet and stanza handler is behind one catch.

## 4. Tasks

The ten pieces are the tasks; files, tests and commands are in `area-d.pieces.md`.

1. XML elements, addresses, stream parser. 2. Certificate and TLS context. 3. UDP socket and freeroam packet reading. 4. Race tickets and byte layouts. 5. Rooms. 6. One XMPP connection. 7. Stanza router. 8. Freeroam world. 9. Race relay. 10. Module, services, listener, end-to-end test.

## 5. Repository-wide checks

None exist (project sheet). `.gitignore` already has `data/` (line 69). MPL header in `src/realtime/freeroam/*.ts` and its tests. In `src/realtime/race/race-packets.ts` and `race-relay.ts`: "Based on the Soapbox Race World MP source code by Nilzao, 2018". The README's credit list belongs to the orchestrator.

## 6. Open points

None stops the build.

1. **Real client never tested** (stops the merge for the owner, or is accepted). Everything marked [memory] or [derived] needs one session with the real game: TLS, login, one chat line, one group, two cars in freeroam, one race. If the client offers only SSLv3 or RC4 (3DES: not checked), Node's OpenSSL very likely cannot serve it. The Java 10 evidence (section 2) says AES-CBC on TLS 1.0, which Node can.
2. **Login without TLS allowed** (security, can wait). Built: allowed, as Openfire's default. The password is part of a token that already travels over plain HTTP. To force TLS: add `<required/>` and refuse `jabber:iq:auth` before it; about 5 lines.
3. **Forged body check** (security, can wait). If real clients send one of the listed names to each other, that feature stops working and the name must leave the list. The log line names the element, not the text.
4. **`messages/game`** of the old REST plugin is in no source here. Built: `sendChatAnnouncement` sends `createSystemMessage(text)` as a server message to every logged-in persona. Can wait.
5. **Random part in the race ticket** (security, can wait). If a client refuses it, leave the 16 bytes zero and drop that one comparison; the other checks stay.
6. **Random sequence steps in freeroam**: closed 2026-12-25. The game does not accept them, nor a random first sequence; see the ticket in 3.4.
7. **A race waits until all entrants said hello**, as in the original. If one crashes while loading, the others wait for the game's own 30 s limit. Can wait.
8. **Offline messages are dropped**, Openfire stored them. Can wait.
9. **Kicking someone out of a group** (`muc#admin`) answers 503; no source shows the client using it. Can wait.

## 7. Order and dependencies

- P1 to P9 need nothing outside `src/realtime`. They can start now.
- P10 needs from A: `src/config/config.ts`, `src/common/clock.ts`, `src/xml/xml.ts` with the generated schema, `src/database/db.service.ts`, `src/account/account-hooks.ts`, `test/support/fake-clock.ts`, `test/support/test-app.ts` (compare when built). `area-d` must have A's branch merged in first.
- Area C calls: `RaceSessionRegistry.createSession`, and `XmppService` as in 3.2. B calls `sendToPersona` with `XMPP_ResponseTypeAchievementsAwarded`.
- The orchestrator (or A's last piece) adds `RealtimeModule` to `src/app.module.ts`.
