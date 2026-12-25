// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
// Acceptance criterion 4: two simulated players, using only what the server tells them over HTTP, chat and UDP.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createSocket } from 'node:dgram';
import type { Socket } from 'node:dgram';
import { once } from 'node:events';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { readSeed } from '../../src/database/seed.js';
import type { XmlTypeName, XmlTypes } from '../../src/xml/schema.generated.js';
import { marshal, unmarshal } from '../../src/xml/xml.js';
import { FakeClock } from '../support/fake-clock.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';
import { XmppTestClient } from '../support/xmpp-client.js';

const ADMIN_TOKEN = 'whole-game-admin-token';
const CAR_PRICE = 125_000;
const STARTING_CASH = 350_000;
const ACCEPT = 1;

const clock = new FakeClock();
let server: TestApp;
const open: { destroy?(): void; close?(): void }[] = [];

/** A port that was free a moment ago: the players are told the ports, so 0 will not do. */
async function freePort(): Promise<string> {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  return String(port);
}

before(async () => {
  const env = {
    ADMIN_TOKEN,
    XMPP_PORT: await freePort(),
    RACE_PORT: await freePort(),
    FREEROAM_PORT: await freePort(),
  };
  server = await startTestApp({ areas: true, clock, env });
});
after(async () => {
  for (const each of open) {
    each.destroy?.();
    each.close?.();
  }
  await server.close();
});

class Player {
  personaId = 0;
  carId = 0;
  private headers: Record<string, string> = {};
  private chat!: XmppTestClient;

  constructor(readonly name: string) {}

  async call(method: string, path: string, body?: string): Promise<string> {
    const answer = await server.request(method, path, { headers: this.headers, body });
    assert.equal(answer.status, 200, `${this.name} ${method} ${path}: ${answer.body}`);
    return answer.body;
  }

  async read<N extends XmlTypeName>(typeName: N, method: string, path: string, body?: string): Promise<XmlTypes[N]> {
    return unmarshal(typeName, await this.call(method, path, body));
  }

  /** The next chat message of the server that holds this element; others are passed over. */
  async receive<N extends XmlTypeName>(typeName: N, element: string): Promise<XmlTypes[N]> {
    for (;;) {
      const message = await this.chat.until('</message>');
      const escaped = /<body>([\s\S]*)<\/body>/.exec(message)?.[1] ?? '';
      const body = escaped.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
      if (body.includes(`<${element}>`)) {
        return unmarshal(typeName, body);
      }
    }
  }

  async register(): Promise<void> {
    const email = `${randomUUID()}@example.org`;
    // The launcher sends the SHA-1 of the password.
    const password = createHash('sha1').update(`${this.name} password`).digest('hex');
    const account = new URLSearchParams({ email, password }).toString();
    await this.call('GET', `/User/createUser?${account}`);
    const login = await this.read('LoginStatusVO', 'GET', `/User/authenticateUser?${account}`);
    this.headers = { userId: String(login.UserId), securityToken: login.LoginToken! };
    const session = await this.read('UserInfo', 'POST', '/User/GetPermanentSession');
    this.headers['securityToken'] = session.user!.securityToken!;
  }

  /** A new driver, chosen, and signed in to the chat at the address the server gives. */
  async createDriver(): Promise<void> {
    const profile = await this.read('ProfileData', 'POST', `/DriverPersona/CreatePersona?name=${this.name}&iconIndex=1`);
    this.personaId = profile.PersonaId;
    await this.call('POST', `/User/SecureLoginPersona?personaId=${this.personaId}`);
    const info = await this.read('ChatServer', 'GET', '/Session/GetChatInfo');
    assert.equal(info.ip, '127.0.0.1');
    const password = this.headers['securityToken']!.slice(0, 16);
    this.chat = await XmppTestClient.login(info.port, this.personaId, password);
    open.push(this.chat);
    await this.call('POST', `/DriverPersona/UpdatePersonaPresence?personaId=${this.personaId}&presence=1`);
  }

  async buyCar(): Promise<void> {
    const body = marshal('BasketTrans', { Items: { BasketItemTrans: [{ ProductId: 'SRV-SCAR0', Quantity: 1 }] } });
    const bought = await this.read('CommerceResultTrans', 'POST', `/personas/${this.personaId}/baskets`, body);
    assert.equal(bought.Status, 'Success');
    this.carId = bought.PurchasedCars!.OwnedCarTrans[0]!.Id;
  }

  async friends(): Promise<number[]> {
    const list = await this.read('PersonaFriendsList', 'GET', '/getfriendlistfromuserid');
    return (list.friendPersona?.FriendPersona ?? []).map((friend) => friend.personaId);
  }

  async stored(): Promise<XmlTypes['ProfileData']> {
    return this.read('ProfileData', 'GET', `/DriverPersona/GetPersonaInfo?personaId=${this.personaId}`);
  }
}

/** Says hello to the race server with the ticket. */
async function hello(socket: Socket, host: string, port: number, ticket: string): Promise<void> {
  const data = Buffer.alloc(75);
  data[3] = 0x06;
  Buffer.from(ticket, 'base64').copy(data, 4);
  socket.send(data, port, host);
}

/** The level and the rep left over, worked out from the rep table of the seed. */
function levelAfter(rep: number): { level: number; left: number } {
  const needed = new Map(
    (readSeed('levelReps') as { _id: number; expPoint: number }[]).map((row) => [row._id, row.expPoint]),
  );
  let level = 1;
  let left = rep;
  while (left >= needed.get(level)!) {
    left -= needed.get(level)!;
    level += 1;
  }
  return { level, left };
}

test('two players: from registration to the rewards of a race together', async () => {
  // Drivers start at level 1, so that the race has a level to raise.
  await server.db.parameters.updateOne({ _id: 'STARTING_LEVEL_NUMBER' }, { $set: { value: '1' } });
  const reload = await server.request('POST', '/ReloadParameters', { form: { adminAuth: ADMIN_TOKEN } });
  assert.equal(reload.body, 'SUCCESS! reloaded parameters');

  const players = [new Player('ALICE'), new Player('BRUNO')] as const;
  const [alice, bruno] = players;
  for (const player of players) {
    await player.register();
    await player.createDriver();
    await player.buyCar();
    const driver = await player.stored();
    assert.deepEqual([driver.Cash, driver.Level], [STARTING_CASH - CAR_PRICE, 1]);
  }

  // Friends.
  const asked = await alice.read('FriendResult', 'GET', `/addfriendrequest?displayName=${bruno.name}`);
  assert.equal(asked.result, 0);
  assert.equal((await bruno.receive('XMPP_FriendPersonaType', 'FriendPersona')).personaId, alice.personaId);
  await bruno.call('GET', `/resolvefriendsrequest?friendPersonaId=${alice.personaId}&resolution=${ACCEPT}`);
  await alice.receive('XMPP_ResponseTypePersonaBase', 'PersonaBase');
  assert.deepEqual(await alice.friends(), [bruno.personaId]);
  assert.deepEqual(await bruno.friends(), [alice.personaId]);

  // The same race.
  const offered = await alice.read('EventsPacket', 'GET', '/events/availableatlevel');
  const race = offered.Events!.EventDefinition.find((e) => !e.IsLocked && (e.EventModeId === 9 || e.EventModeId === 4))!;
  let lobbyId = 0;
  for (const player of players) {
    await player.call('PUT', `/matchmaking/joinqueueevent/${race.EventId}`);
    const invite = await player.receive('XMPP_ResponseTypeLobbyInvite', 'LobbyInvite');
    lobbyId = invite.LobbyInvite!.LobbyInviteId;
    const lobby = await player.read('LobbyInfo', 'PUT', `/matchmaking/acceptinvite?lobbyInviteId=${lobbyId}`);
    assert.equal(lobby.LobbyId, lobbyId);
  }
  const joined = await alice.receive('XMPP_ResponseTypeEntrantAdded', 'LobbyEntrantAdded');
  assert.equal(joined.LobbyEntrantAdded!.PersonaId, bruno.personaId);

  // The countdown ends.
  await clock.advance(60_000);
  const racing = [];
  for (const player of players) {
    const message = await player.receive('XMPP_ResponseTypeLobbyLaunched', 'LobbyLaunched');
    const launched = message.LobbyLaunched!;
    assert.equal(launched.LobbyId, lobbyId);
    const other = player === alice ? bruno : alice;
    assert.deepEqual(launched.CryptoTickets!.P2PCryptoTicket.map((each) => each.PersonaId), [other.personaId]);
    const ticket = await player.read('UdpRelayCryptoTicket', 'GET', `/crypto/relaycryptoticket/${player.personaId}`);
    const sessionId = launched.EventSession!.SessionId;
    await player.call('PUT', `/event/launched?eventSessionId=${sessionId}`);
    const socket = createSocket('udp4');
    open.push(socket);
    racing.push({ player, sessionId, socket, launched, ticket: ticket.CryptoTicket! });
  }
  assert.equal(racing[0]!.sessionId, racing[1]!.sessionId);

  // The race server answers once both have said hello.
  const replies = Promise.all(
    racing.map(({ socket }) => once(socket, 'message', { signal: AbortSignal.timeout(5000) })),
  );
  for (const { socket, launched, ticket } of racing) {
    await hello(socket, launched.UdpRelayHost!, launched.UdpRelayPort, ticket);
  }
  for (const [reply] of await replies) {
    assert.equal((reply as Buffer).length, 12);
  }

  // Both finish.
  await clock.advance(100_000);
  for (const [index, { player, sessionId }] of racing.entries()) {
    const packet = marshal('RouteArbitrationPacket', {
      CarId: player.carId,
      EventDurationInMilliseconds: 95_000 + index * 1000,
      FinishReason: 22,
      Rank: index + 1,
      FractionCompleted: 1,
    });
    const path = `/event/arbitration?eventSessionId=${sessionId}`;
    const result = await player.read('RouteEventResult', 'POST', path, packet);
    assert.deepEqual(
      result.Entrants!.RouteEntrantResult.map((each) => [each.PersonaId, each.Ranking]).slice(0, index + 1),
      racing.slice(0, index + 1).map((each, rank) => [each.player.personaId, rank + 1]),
    );

    const rewards = result.Accolades!.FinalRewards!;
    assert.ok(rewards.Tokens > 0 && rewards.Rep > 0, JSON.stringify(rewards));
    // The lucky draw may give cash, or an item there was no room for, which is sold.
    const drawn = result.Accolades!.LuckyDrawInfo?.Items?.LuckyDrawItem ?? [];
    const extra = drawn.reduce(
      (sum, item) =>
        sum + (item.WasSold ? item.ResellPrice : item.VirtualItemType === 'REWARD' ? item.RemainingUseCount : 0),
      0,
    );
    const cash = STARTING_CASH - CAR_PRICE + rewards.Tokens + extra;
    const { level, left } = levelAfter(rewards.Rep);
    assert.ok(level > 1);
    const driver = await player.stored();
    assert.deepEqual([driver.Cash, driver.Level, driver.RepAtCurrentLevel], [cash, level, left]);
    const row = await server.db.personas.findById(player.personaId).lean().orFail();
    assert.deepEqual([row.cash, row.level, row.rep], [cash, level, rewards.Rep]);
  }

  // Alice was told Bruno's result.
  const told = await alice.receive('XMPP_ResponseTypeRouteEntrantResult', 'RouteEntrantResult');
  assert.equal(told.RouteEntrantResult!.PersonaId, bruno.personaId);
});
