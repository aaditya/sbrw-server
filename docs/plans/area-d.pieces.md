# Area D (realtime): pieces

- Plan: `/root/orch/plans/area-d.md` ("plan 3.3" = its section 3.3). Rulings: `docs/design.md`; where they differ, the ruling wins.
- Worktree `/home/user/wt/d`, branch `area-d`, base `claude/project-thread-40dvv4`.
- Paths are relative to the worktree. Imports end in `.js`. Constants that are limits are named and exported from the file that enforces them.
- P1 to P9 import nothing from other areas and nothing from Nest (`Logger` from `@nestjs/common` is allowed). Time comes in as `now: () => number`.
- Never log an address, a password or a message body.
- Exact strings and bytes in the tests are the ones in the plan. Write the hex in the test as constants; do not build the expected value with the code under test.

Order: P1, P2, P3, P4 at once. Then P5, P6 (after P1; P6 also after P2), P8 (after P3), P9 (after P4), P7 (after P5). P10 last.

```
P1 ─┬─ P5 ── P7 ─┐
    └─ P6 ───────┤
P2 ──── P6       ├─ P10
P3 ──── P8 ──────┤
P4 ──── P9 ──────┘
```

### P1 XML elements, addresses and the stream parser
files (exclusive): `src/realtime/xmpp/xml-element.ts`, `src/realtime/xmpp/jid.ts`, `src/realtime/xmpp/stream-parser.ts`, `src/realtime/xmpp/types.ts`, `test/unit/realtime-xml-stream.test.ts`
depends on: none
parallel: yes
test first: `test/unit/realtime-xml-stream.test.ts`
- `serialize(element('iq', undefined, { type: 'result', id: 'a"<&' }, []))` = `<iq type="result" id="a&quot;&lt;&amp;"/>`.
- text `a<b>&"c"` is written `a&lt;b&gt;&amp;"c"`; `\u0001` is removed, `\n` stays.
- child namespaces: a `query` in `jabber:iq:auth` inside an `iq` in `jabber:client` writes `xmlns` once, on `query`; its children in the same namespace write none.
- a prefix declared on the stream header and used in a stanza (`<x:ping xmlns:x='urn:xmpp:ping'/>`) comes out as `<ping xmlns="urn:xmpp:ping"/>`; `xml:lang` is kept; other prefixed attributes are dropped.
- parser: header plus two stanzas, once as one chunk and once byte by byte (with a two-byte and a four-byte UTF-8 character in a body), give the same events: `onHeader` once, `onStanza` twice, `onEnd` at `</stream:stream>`.
- whitespace between stanzas is ignored.
- `onError` with: `restricted-xml` for DOCTYPE, comment, processing instruction; `not-well-formed` for `<a></b>`; `invalid-namespace` for a root `<stream>` without the stream namespace; `policy-violation` for a stanza of 65,537 characters, for an unfinished one after 65,537 characters, and for depth 33. A stanza of exactly 65,536 characters passes. After the first error no event comes any more.
- `stop()` inside `onStanza`: later stanzas of the same chunk are not reported.
- `parseJid('Channel.EN__1@Conference.1.2.3.4/Sbrw.100')` = `{ node: 'channel.en__1', domain: 'conference.1.2.3.4', resource: 'Sbrw.100' }`; `parseJid('127.0.0.1')` has node and resource null; `''`, `'@x'`, `'a@'`, `'a@b/'`, and a node with a space or `<` give null; `formatJid` writes it back.
do:
```ts
// xml-element.ts
export interface XmlElement { readonly name: string; readonly ns: string | undefined; readonly attrs: Readonly<Record<string, string>>; readonly children: readonly (XmlElement | string)[] }
export function element(name: string, ns?: string, attrs?: Record<string, string | undefined>, children?: readonly (XmlElement | string)[]): XmlElement; // undefined attributes are left out
export function serialize(root: XmlElement, parentNs?: string): string;    // parentNs default 'jabber:client'; ns undefined = the parent's
export function escapeText(text: string): string;
export function child(parent: XmlElement, name: string, ns?: string): XmlElement | undefined;
export function textOf(node: XmlElement | undefined): string;              // '' if undefined; direct text only
// jid.ts
export interface Jid { node: string | null; domain: string; resource: string | null }
export function parseJid(text: string): Jid | null;
export function formatJid(jid: Jid): string;
// stream-parser.ts
export const MAX_STANZA_CHARS = 65_536; export const MAX_DEPTH = 32;
export class StreamParser { constructor(events: { onHeader(): void; onStanza(stanza: XmlElement): void; onEnd(): void; onError(condition: StreamErrorCondition): void }); write(text: string): void; stop(): void }
// types.ts
export type StreamErrorCondition = 'conflict' | 'connection-timeout' | 'invalid-namespace' | 'not-authorized' | 'not-well-formed' | 'policy-violation' | 'restricted-xml' | 'system-shutdown' | 'unsupported-stanza-type';
export interface ClientConnection { readonly streamId: string; send(stanza: XmlElement): void; close(error?: StreamErrorCondition): void; markAuthenticated(fullJid: string): void }
export interface StanzaHandler { onStanza(connection: ClientConnection, stanza: XmlElement): void; onClose(connection: ClientConnection): void }
```
Use `new SaxesParser({ xmlns: true })`. Count characters yourself: inside an event use `parser.position`; after `write` use your own running total, because `position` is wrong then (plan, section 2). The parser takes text; decoding bytes is P6's work, the byte-by-byte test uses a `StringDecoder`. A stanza is reported at its closing tag at depth 1.
check: `cd /home/user/wt/d && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/realtime-xml-stream.test.js'`
done when: the check passes.

### P2 Certificate and TLS options for the old client
files (exclusive): `src/realtime/xmpp/tls-context.ts`, `test/unit/realtime-tls.test.ts`
depends on: none
parallel: yes
test first: `test/unit/realtime-tls.test.ts` (temporary directory per test)
- first call creates `xmpp-key.pem` and `xmpp-cert.pem`; the key file has mode 0600 (skip on Windows); no temporary file is left.
- second call returns the same certificate bytes.
- with one file deleted, or the certificate replaced by `garbage`, both are made again.
- the certificate (`new X509Certificate`) has `CN=127.0.0.1`, SAN `IP Address:127.0.0.1`, more than 9 years left; for host `play.example.org` the SAN is `DNS:play.example.org`.
- a TLS 1.0 client with only `AES128-SHA` (`minVersion` and `maxVersion` `'TLSv1'`, ciphers `AES128-SHA:@SECLEVEL=0`, `rejectUnauthorized: false`) connects and echoes `hello`.
- **no empty records**: on that same connection, one server write of 10 bytes produces exactly one record of type `0x17` on the wire (count record headers on the raw socket after the handshake: type 1 byte, version 2, length 2).
- a TLS 1.2 client connects too.
do: `export async function loadTlsContext(dataDir: string, host: string, now: () => number): Promise<SecureContext>`, everything as in plan 3.3 "TLS context". `selfsigned.generate` needs `algorithm: 'sha256'`, `keySize: 2048`, `notBeforeDate`, `notAfterDate` and the extensions given explicitly. Create `dataDir` if it is missing. A comment says why the empty-fragment flag is set.
check: `cd /home/user/wt/d && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/realtime-tls.test.js'`
done when: the check passes.

### P3 UDP socket and reading freeroam packets
files (exclusive): `src/realtime/udp/udp-endpoint.ts`, `src/realtime/freeroam/client-packet.ts`, `test/unit/realtime-freeroam-packet.test.ts`, `test/unit/realtime-udp-endpoint.test.ts`
depends on: none
parallel: yes
test first:
- endpoint: `listen(0)` gives a port above 0; a datagram is answered to its sender; a handler that throws does not stop the next datagram; `listen` on a used port rejects with a message that contains the port; `close()` twice is fine.
- `parseHandshake`: the 58-byte example gives client tick 10000; 57 or 59 bytes, or byte 2 = `07`, give null.
- `parseDataPacket` of A1 (plan 3.4): echo 0, channel name `EN__1`, `ownChannelFirst` false, channel, player and car bytes equal to the subpacket data, x 1200.03, y 2999.98.
- B2: echo 1, only a car. 20 bytes: null. A subpacket of type `07` between two known ones is skipped. A length that runs past the end stops reading and keeps what came before. Channel with data[1] = 1: `ownChannelFirst` true.
- `decodeCarPosition`: the five rows of the table in plan 3.4, tolerance 1e-6; the first example cut to 9 bytes: null.
do:
```ts
// udp-endpoint.ts
export interface UdpAddress { readonly address: string; readonly port: number }
export type SendDatagram = (data: Buffer, to: UdpAddress) => void;
export const MAX_DATAGRAM_BYTES = 1024;   // longer ones are dropped here
export function addressKey(a: UdpAddress): string;   // 'address:port'
export class UdpEndpoint { constructor(name: string, onMessage: (data: Buffer, from: UdpAddress) => void); listen(port: number): Promise<number>; readonly send: SendDatagram; close(): Promise<void> }
// client-packet.ts (MPL header)
export function parseHandshake(data: Buffer): { clientTick: number } | null;
export interface DataPacket { echo: number; channel?: { raw: Buffer; name: string; ownChannelFirst: boolean }; player?: Buffer; car?: { raw: Buffer; x: number; y: number } }
export function parseDataPacket(data: Buffer): DataPacket | null;
export function decodeCarPosition(car: Buffer): { x: number; y: number } | null;
```
Copy bytes that are kept (`Buffer.from`). Socket type `udp4`. The bit reader is a private function of `client-packet.ts`.
check: `cd /home/user/wt/d && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/realtime-freeroam-packet.test.js dist/test/unit/realtime-udp-endpoint.test.js'`
done when: the check passes.

### P4 Race tickets and race packet layouts
files (exclusive): `src/realtime/race/race-session-registry.ts`, `src/realtime/race/race-packets.ts`, `test/unit/realtime-race-packets.test.ts`, `test/unit/realtime-race-registry.test.ts`
depends on: none
parallel: yes
test first:
- registry with the random source fixed to `000102..0f`: `createSession(7, [100, 200])` gives for 100 exactly the base64 of plan 3.5; for 200 the bytes start `010a0b0c0d0000000702000000c8`.
- `authenticate` of the ticket for 100 = `{ sessionId: 7, personaId: 100, gridIndex: 0, racers: 2 }`; null for: one random byte changed, another persona id, another grid index, another racer count, unknown session, 47 bytes.
- after 5 minutes without use the ticket is refused after `sweep()`; with `keepAlive(7)` after 4 minutes it still works at 8.
- 1 or 9 personas: throws `RangeError` (a caller's mistake).
- `ackBits`: 1 -> `7fff`, 2 -> `bfff`, 3 -> `dfff`, 16 -> `fffe`, 0 and 17 -> `ffff`.
- `racerBits`: 2 -> `03`, 3 -> `07`, 7 -> `7f`, 8 -> `ff`, 0 -> `ff`.
- `parseRacePacket` of the hello (75), both sync hellos (grid 0 and 1, racers 2, session 7, counter 1), sync (counter 2), keep-alive (counter 3), and "before of 100": `kind: 'player'`, `before: true`, playerInfo `0203414c50`, carState `120412345678`, `forwarded` = `0203414c50120412345678`. Null for: empty, 3 bytes, a hello of 70 bytes, type `07` with 20 bytes, a player packet of 16 bytes, first byte `99`.
- writers: `helloReply`, `startReply`, `syncReply`, `keepAliveReply`, `playerPacket` give the byte strings of plan 3.5.
do:
```ts
// race-session-registry.ts
export interface RaceTicket { sessionId: number; personaId: number; gridIndex: number; racers: number }
export class RaceSessionRegistry { constructor(now: () => number, randomBytes?: (size: number) => Buffer); createSession(eventSessionId: number, personaIdsInGridOrder: readonly number[]): Map<number, string>; authenticate(ticket: Buffer): RaceTicket | null; keepAlive(sessionId: number): void; sweep(): void }
// race-packets.ts (credit line for Nilzao)
export type RacePacket = { kind: 'hello'; ticket: Buffer; clientTime: number } | { kind: 'syncHello'; counter: number; sessionId: number; gridIndex: number; racers: number } | { kind: 'sync' | 'keepAlive'; counter: number } | { kind: 'player'; before: boolean; playerInfo: Buffer | null; carState: Buffer | null; forwarded: Buffer };
export function parseRacePacket(data: Buffer): RacePacket | null;
export interface ServerHeader { packetCounter: number; serverTime: number; clientTime: number }
export function helloReply(h: ServerHeader): Buffer;
export function startReply(h: ServerHeader, clientCounter: number, sessionId: number, racers: number): Buffer;
export function syncReply(h: ServerHeader, clientCounter: number): Buffer;
export function keepAliveReply(h: ServerHeader, clientCounter: number): Buffer;
export function playerPacket(gridIndex: number, counter: number, secondCounter: number, payload: Buffer): Buffer;
```
Counters are written modulo 65536. Random parts are compared with `timingSafeEqual`.
check: `cd /home/user/wt/d && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/realtime-race-packets.test.js dist/test/unit/realtime-race-registry.test.js'`
done when: the check passes.

### P5 Chat rooms
files (exclusive): `src/realtime/xmpp/muc-rooms.ts`, `src/realtime/xmpp/stanza-error.ts`, `test/unit/realtime-muc.test.ts`
depends on: P1
parallel: yes
test first: `test/unit/realtime-muc.test.ts` with fake occupants that record serialized stanzas, domain `127.0.0.1`
- join as second occupant: exactly the three presences of plan 3.3 step 6, in that order per receiver.
- creating `group.channel.7`: owner, moderator, statuses 110 then 201; after the last one leaves, a new joiner is the owner again (the room was gone); `channel.en__1` from `configure(['channel.EN__1'])` never makes anybody owner and survives empty.
- groupchat: both occupants get the exact string of step 8; the sender not in the room: 406; subject only: 403; `chat` to `room/sbrw.200`: only 200 gets it.
- history: of 26 messages a new joiner gets 25, oldest first, with the `delay` child; `maxstanzas='0'` none, `maxstanzas='2'` two, `maxchars='0'` none, `seconds='10'` only the last 10 s, `since` likewise.
- errors: no nick 400, nick in use 409 (exact presence error string), nick `sbrw.200` used by 100 403, nick `Racer` accepted, 21st room 405, other nick while inside 405.
- second join with the `muc` element: list and history only to that client. Without: status relayed to all with its children.
- leave: exact unavailable presences; `leaveAll` tells the others and not the leaver.
- `muc#owner` get, set, destroy, and 403 for a non-owner; invitation and decline as in step 7; an inviter outside the room: 406.
- `groupOf(100)` = both persona ids for `group.channel.7`; `[]` if only in `channel.en__1`; `occupantsOf('CHANNEL.en__1')` ignores case.
- `announce(room, subject, body)`: the string of step 10 for rooms, not in the history of the next joiner.
do:
```ts
export interface Occupant { readonly personaId: number; readonly jid: string; send(stanza: XmlElement): void }
export class MucRooms {
  constructor(domain: string, now: () => number, deliver: (personaId: number, build: (jid: string) => XmlElement) => boolean);  // deliver: for invitations
  configure(names: readonly string[]): void;
  handlePresence(from: Occupant, stanza: XmlElement, to: Jid): void;
  handleMessage(from: Occupant, stanza: XmlElement, to: Jid): void;
  handleIq(from: Occupant, stanza: XmlElement, to: Jid): boolean;   // false = not known here, the router answers 503
  leaveAll(from: Occupant): void;
  configuredRooms(): string[];  has(room: string): boolean;
  occupantsOf(room: string): number[];  groupOf(personaId: number): number[];
  announce(room: string, subject: string, body: string): number;
}
// stanza-error.ts
export function stanzaError(request: XmlElement, to: string | undefined, condition: StanzaErrorCondition): XmlElement;
```
`stanza-error.ts` holds the one table condition -> code and type: `bad-request` 400 modify, `jid-malformed` 400 modify, `not-authorized` 401 auth, `forbidden` 403 auth, `item-not-found` 404 cancel, `not-allowed` 405 cancel, `not-acceptable` 406 modify, `conflict` 409 cancel, `service-unavailable` 503 cancel. Attribute order: iq `type,id,from,to`; message and presence `from,to,type,id`. For a message error, copy no children.
check: `cd /home/user/wt/d && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/realtime-muc.test.js'`
done when: the check passes.

### P6 One XMPP connection: stream, STARTTLS and limits
files (exclusive): `src/realtime/xmpp/client-connection.ts`, `src/realtime/xmpp/xmpp-listener.ts`, `test/unit/realtime-xmpp-connection.test.ts`
depends on: P1, P2
parallel: yes
test first: `test/unit/realtime-xmpp-connection.test.ts`, real sockets on port 0, a recording `StanzaHandler`, a hand-driven `now`, `sweep()` called by the test
- header and features: exact strings of plan 3.3 step 1 (id matched with `/^[0-9a-f]{24}$/`).
- STARTTLS with a TLS 1.0 `AES128-SHA` client: `<proceed>`, then the same id again and features without `starttls`; a stanza sent over TLS reaches the handler.
- **injection**: `<starttls .../><iq type='get' id='evil'/>` in one write: `evil` never reaches the handler.
- a second `<starttls>` over TLS: `policy-violation`.
- `</stream:stream>` is answered with the same and the socket ends; `onClose` once. A reset socket: `onClose` once.
- not well-formed input before the header: header, then the error string of step 12.
- not logged in 30 s after accept: `connection-timeout`; a connection with `markAuthenticated` stays.
- after `markAuthenticated`, 180 s silent: the ping string of step 11 with id `ping-1`, once; 360 s: `connection-timeout`; one byte in between starts the count again.
- the 21st not-logged-in connection of one address is destroyed at once; when the first 20 log in, the next is accepted. A limit of 2 in total (constructor option) refuses the third.
- a client that never reads: the socket is destroyed once more than 1 MiB is waiting.
- `listener.close()`: every client gets `system-shutdown`; the port is free afterwards.
do:
```ts
export class XmppClientConnection implements ClientConnection { /* + sweep(): void; readonly authenticated: boolean */ }
export class XmppListener {
  constructor(options: { domain: string; secureContext: SecureContext; handler: StanzaHandler; now: () => number; maxConnections?: number });
  listen(port: number): Promise<number>; sweep(): void; close(): Promise<void>;
}
```
The STARTTLS order is given in plan 3.3 step 2; follow it exactly. A handler that throws closes only that connection and logs the error without the stanza. `starttls` is handled here; every other stanza goes to the handler.
check: `cd /home/user/wt/d && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/realtime-xmpp-connection.test.js'`
done when: the check passes.

### P7 Login, sessions and stanza routing
files (exclusive): `src/realtime/xmpp/stanza-router.ts`, `src/realtime/xmpp/body-guard.ts`, `test/unit/realtime-stanza-router.test.ts`, `test/unit/realtime-body-guard.test.ts`
depends on: P1, P5
parallel: yes
test first (fake `ClientConnection` with stream id `3c1f9a7be0123456789abcde`; account 100 with password `0123456789abcdef`):
- login get and set by digest: exact strings of plan 3.3 step 3; also by `<password>`; upper-case digest; username `SBRW.100@127.0.0.1`.
- refused: wrong digest 401, unknown persona 401, `sbrw.engine.engine` 401, `sbrw.100@other` 401, no resource 406, empty query 403, second `set` after login 405; the 5th failure closes with `policy-violation`.
- second login of 100 on a new connection: the old one gets `close('conflict')`, has left its rooms before the new session answers, and its later `onClose` does not end the new session. `onlineCount()` is 1.
- before login: other iq 401, message closes with `not-authorized`.
- after login: session, bind, roster, ping, the three disco answers, unknown iq with a copied child and 503, iq without id 400, iq `result` ignored, `<foo/>` closes with `unsupported-stanza-type`.
- private message 100 -> 200 with a false `from`: exact delivered string with the true `from`; offline receiver: nothing; iq to an offline persona: 503.
- presence and messages to `conference.127.0.0.1` reach the rooms; `onClose` and `<presence type='unavailable'/>` leave them.
- forged body to a room and to a persona: not delivered, 403 to the sender.
- `sendServerMessage(100, '<a/>')`: exact string of step 10 with that body, returns true; offline: false.
- `removeAccount(100)` ends the session with `not-authorized`; the old password no longer works.
- body guard: `<LobbyInvite>`, `<x:LobbyInvite a='1'>` true; the text `LobbyInvite` without a tag false; `<LobbyInviteX>` false; own id with spaces false; another id, `<![CDATA[5]]>`, `&#49;00`, and one right plus one wrong id true; `<NewsArticleTrans><ExpiryTime><` true.
do:
```ts
export const GAME_SUBJECT = '1337733113377331';
export class StanzaRouter implements StanzaHandler {
  constructor(domain: string, now: () => number);          // creates and owns its MucRooms
  readonly rooms: MucRooms;
  setAccount(personaId: number, password: string): void; removeAccount(personaId: number): void;
  onStanza(...): void; onClose(...): void;
  onlineCount(): number; onlinePersonas(): number[];
  sendServerMessage(personaId: number, body: string): boolean;
}
export function isForged(body: string, personaId: number): boolean;   // body-guard.ts
```
A changed password does not end a running session (as with Openfire). Passwords and digests are compared as equal-length SHA-1 hashes with `timingSafeEqual`; for an unknown persona do the comparison too, against a fixed value.
check: `cd /home/user/wt/d && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/realtime-stanza-router.test.js dist/test/unit/realtime-body-guard.test.js'`
done when: the check passes.

### P8 Freeroam world
files (exclusive): `src/realtime/freeroam/freeroam-world.ts`, `test/unit/realtime-freeroam-world.test.ts`
depends on: P3
parallel: yes
test first: `test/unit/realtime-freeroam-world.test.ts`, `now` set by hand, `sequenceGap: () => 1` unless said
- the whole worked example of plan 3.4, byte for byte: both handshake replies, both 44-byte replies at T+100, the 113 bytes at T+200, the 44 bytes at T+400 with `00ff`.
- a data packet from an unknown address: no answer. A client without a car: no answer.
- a new car of A after B has it in full: B gets the position slot `00120a...ff`.
- a player at 1800.03 (600 away) never appears; one that drives away leaves its slot (`ffff`).
- 16 others, viewer already proven, a packet every 200 ms: 14 slots filled, one more per packet, nearest first. After a pause of 1 s, five players enter at once: the reply holds 3 fulls, the other two are sent as positions and follow in full in the next reply.
- own channel first: a farther player of the same channel comes before a nearer one of another.
- a full packet not acknowledged (viewer proven, echo stays at an older sequence, the other player sends a new car state each time): positions for 4 packets, full again at the 5th.
- silent for more than 5 s and `sweep()`: gone; at exactly 5 s it is removed too (Go: active means less than 5 s).
- **budget**: an unproven client that sends one complete packet and then 21-byte packets is never sent more bytes in total than it sent (check the sum after each of 50 packets).
- **proof**: with gap 3, echoing 8 different sent sequences makes later replies rise by 1; a wrong echo after 7 starts again; repeating one echo does not count.
- 65th unproven client of one address: no answer; the option `maxClients: 2` refuses the third.
- a new handshake from the same address starts again at sequence 0.
do:
```ts
export class FreeroamWorld {
  constructor(options: { now: () => number; send: SendDatagram; sequenceGap?: () => number; maxClients?: number });  // gap default randomInt(1, 17)
  handle(data: Buffer, from: UdpAddress): void; sweep(): void; clientCount(): number;
}
```
MPL header. Steps in the order of plan 3.4. Keep the slot logic in its own functions (`updateSlots`, `writeSlot`), each readable without the others.
check: `cd /home/user/wt/d && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/realtime-freeroam-world.test.js'`
done when: the check passes.

### P9 Race relay
files (exclusive): `src/realtime/race/race-relay.ts`, `test/unit/realtime-race-relay.test.ts`
depends on: P3 (types `UdpAddress`, `SendDatagram`, `addressKey`), P4
parallel: yes
test first: `test/unit/realtime-race-relay.test.ts`, `now` = 1700000000000 (server time `6800`)
- the whole worked example of plan 3.5, byte for byte and with the right receivers: hellos, both sync hellos (the last sender gets two), sync, keep-alive, both "before" packets.
- a further packet of 100 that is not "before" goes only to 200, with second counter `0002`.
- a second "before" packet of 200: 100 gets the car state only (`allInfo` is false), second counter `0003`; then the forwarded packet with `0002`.
- a hello with a wrong random part, or of an unknown session: no answer, and its address stays unknown.
- **changed port**: 200 sends its hello again from a new port: both talkers get a hello reply, later packets go to the new port only, packets from the old port are ignored. Two players behind one address with different ports work side by side.
- three racers, two hellos: no answer yet.
- silent for more than 60 s and `sweep()`: the talker gets nothing more; when all are gone `sessionCount()` is 0; while one is active the registry's session outlives its 5 minutes.
- packets with random content of 0 to 1,024 bytes from a known address never throw (200 rounds with a fixed seed).
do: `export class RaceRelay { constructor(options: { now: () => number; send: SendDatagram; registry: RaceSessionRegistry }); handle(data: Buffer, from: UdpAddress): void; sweep(): void; sessionCount(): number }`. Rules 1 to 5 of plan 3.5. Credit line for Nilzao.
check: `cd /home/user/wt/d && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/realtime-race-relay.test.js'`
done when: the check passes.

### P10 Module, services for the other areas, end-to-end test
files (exclusive): `src/realtime/xmpp-chat.ts`, `src/realtime/xmpp.service.ts`, `src/realtime/realtime-servers.service.ts`, `src/realtime/realtime.module.ts`, `test/unit/realtime-xmpp-service.test.ts`, `test/support/xmpp-client.ts`, `test/e2e/realtime.test.ts`
depends on: P1 to P9; from area A (compare when built): `AppConfig`, `Clock`, `marshal`, `Db`, `AccountHooks`, `FakeClock`, `startTestApp`. Merge A's branch into `area-d` first.
parallel: no
test first:
- unit: `createSystemMessage('Banned user!')` equals the Java text exactly (`JAVA/core/xmpp/XmppChat.java`); `a<b&c` becomes `a&lt;b&amp;c`.
- unit: `sendToPersona(100, 'XMPP_ResponseTypeEventTimedOut', { EventTimedOut: { EventSessionId: 7 } })` delivers a body equal to `marshal` of the same value; `send('<NewsArticleTrans><ExpiryTime><', 100)` delivers that text unchanged after unescaping; offline: false; `sendChatAnnouncement` reaches two online personas; `getAllPersonaByGroup` and `getTotalOnlineUsers`.
- e2e (`startTestApp({ extra: [RealtimeModule] })`, all ports 0), with a small XMPP client in `test/support/xmpp-client.ts` that speaks TLS 1.0 with `AES128-SHA` and logs in with a digest:
  - rooms from the seed: `channel.en__1` and `channel.en__2` are in `disco#items`.
  - two clients whose passwords were set through `AccountHooks` join `channel.EN__1`, chat, and one sends the other a private message.
  - a persona deleted through the hook is disconnected.
  - freeroam: a handshake on the real UDP port gets 11 bytes. Race: `createSession` tickets, two hellos, both get 12 bytes.
  - `close()` ends within 6 s with no open handle.
- e2e: a used XMPP port stops the start with a message that contains the port.
do: `XmppService` as in plan 3.2; `RealtimeServers` as in plan 3.6 (also `ports(): { xmpp: number; freeroam: number; race: number }` for tests). `RealtimeModule` provides `StanzaRouter`, `RaceSessionRegistry`, `FreeroamWorld` and `RaceRelay` with factories (`now: () => clock.now().getTime()`) and exports `XmppService` and `RaceSessionRegistry`. The hooks are registered in `XmppService.onModuleInit`. Do not edit `src/app.module.ts`. One start line in the log: the three ports.
check: `cd /home/user/wt/d && TEST_MONGO_URI=mongodb://127.0.0.1:27117 /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/realtime-*.test.js dist/test/e2e/realtime.test.js'`
done when: the check passes, and `npm run build` is clean.
