import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { TestContext } from 'node:test';
import mongoose from 'mongoose';
import { AccountHooks } from '../../src/account/account-hooks.js';
import { RecoveryPasswordService } from '../../src/account/recovery-password.service.js';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { createApp } from '../../src/bootstrap.js';
import { Clock } from '../../src/common/clock.js';
import { AppConfig, loadConfig } from '../../src/config/config.js';
import { RaceSessionRegistry } from '../../src/realtime/race/race-session-registry.js';
import { RealtimeServers } from '../../src/realtime/realtime-servers.service.js';
import type { RealtimePorts } from '../../src/realtime/realtime-servers.service.js';
import { RealtimeModule } from '../../src/realtime/realtime.module.js';
import { FakeClock } from '../support/fake-clock.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';
import { testMongoUri } from '../support/test-db.js';
import { XmppTestClient } from '../support/xmpp-client.js';

const PASSWORD = '0123456789abcdef';
const ROOM = 'channel.EN__1@conference.127.0.0.1';
const bounded = () => ({ signal: AbortSignal.timeout(5000) });

/** Knows which of its timers are still to run. */
class ArmedClock extends FakeClock {
  readonly armed = new Set<number>();

  protected override arm(id: number, ms: number, fire: () => Promise<void>): void {
    this.armed.add(id);
    super.arm(id, ms, fire);
  }

  protected override disarm(id: number): void {
    this.armed.delete(id);
    super.disarm(id);
  }
}

let server: TestApp;
let ports: RealtimePorts;
let closed = false;

before(async () => {
  server = await startTestApp({ extra: [RealtimeModule] });
  ports = server.app.get(RealtimeServers).ports();
});
after(async () => {
  if (!closed) {
    await server.close();
  }
});

async function online(t: TestContext, personaId: number): Promise<XmppTestClient> {
  await server.app.get(AccountHooks).personaPassword(personaId, PASSWORD);
  const client = await XmppTestClient.login(ports.xmpp, personaId, PASSWORD);
  t.after(() => client.destroy());
  return client;
}

async function udpClient(t: TestContext, port: number) {
  const socket = createSocket('udp4');
  t.after(() => socket.close());
  await new Promise<void>((resolve) => socket.bind(0, '127.0.0.1', resolve));
  return {
    exchange: async (data: Buffer): Promise<Buffer> => {
      const reply = once(socket, 'message', bounded());
      socket.send(data, port, '127.0.0.1');
      return (await reply)[0] as Buffer;
    },
    send: (data: Buffer): void => void socket.send(data, port, '127.0.0.1'),
    next: async (): Promise<Buffer> => (await once(socket, 'message', bounded()))[0] as Buffer,
  };
}

test('the chat rooms of the seed exist', async (t) => {
  const client = await online(t, 100);
  client.send("<iq type='get' id='d' to='conference.127.0.0.1'>"
    + "<query xmlns='http://jabber.org/protocol/disco#items'/></iq>");
  const items = await client.until('</iq>');
  assert.match(items, /jid="channel\.en__1@conference\.127\.0\.0\.1"/);
  assert.match(items, /jid="channel\.en__2@conference\.127\.0\.0\.1"/);
});

test('two clients chat, and a deleted persona is disconnected', async (t) => {
  const first = await online(t, 101);
  const second = await online(t, 102);
  const muc = "<x xmlns='http://jabber.org/protocol/muc'/>";
  first.send(`<presence to='${ROOM}/sbrw.101'>${muc}</presence>`);
  await first.until('<status code="110"/></x></presence>');
  second.send(`<presence to='${ROOM}/sbrw.102'>${muc}</presence>`);
  await second.until('<status code="110"/></x></presence>');

  first.send(`<message to='${ROOM}' type='groupchat'><body>hello room</body></message>`);
  assert.match(await second.until('</message>'), /from="channel\.en__1@[^"]*\/sbrw\.101".*<body>hello room<\/body>/);
  first.send("<message to='sbrw.102@127.0.0.1' type='chat'><body>hello you</body></message>");
  assert.match(await second.until('</message>'),
    /from="sbrw\.101@127\.0\.0\.1\/EA-Chat".*<body>hello you<\/body>/);

  await server.app.get(AccountHooks).personaDeleted(102);
  await second.until('<not-authorized xmlns="urn:ietf:params:xml:ns:xmpp-streams"/></stream:error></stream:stream>');
});

test('a password reset ends the chat of every driver', async (t) => {
  const { db } = server;
  const user = await db.insert(db.users, { email: 'reset@example.org', password: 'none', created: new Date() });
  const drivers = [];
  for (const name of ['RESET1', 'RESET2']) {
    const persona = await db.insert(db.personas, { userId: user._id, name });
    drivers.push(await online(t, persona._id));
  }
  const expirationDate = new Date(server.app.get(Clock).now().getTime() + 3_600_000);
  await db.insert(db.recoveryPasswords, { userId: user._id, randomKey: 'key', expirationDate, isClose: false });

  const ended = drivers.map((client) => client.until('<not-authorized'));
  assert.equal(await server.app.get(RecoveryPasswordService).resetPassword('new password', 'key'), 'Password changed!');
  await Promise.all(ended);
});

test('freeroam answers a handshake on its UDP port', async (t) => {
  const client = await udpClient(t, ports.freeroam);
  const handshake = Buffer.alloc(58);
  handshake[2] = 0x06;
  assert.equal((await client.exchange(handshake)).length, 11);
});

test('a freeroam ticket is good for as long as its login', async () => {
  const { userId } = await server.signUp();
  const sessions = server.app.get(TokenSessionService);
  const ticket = sessions.findByUserId(userId)!.freeroamTicket;
  assert.equal(sessions.isFreeroamTicket(ticket), true);
  const other = await server.signUp();
  assert.notEqual(sessions.findByUserId(other.userId)!.freeroamTicket, ticket);
  sessions.deleteByUserId(userId);
  assert.equal(sessions.isFreeroamTicket(ticket), false);
});

test('two racers with tickets of the registry both get a hello reply', async (t) => {
  const tickets = server.app.get(RaceSessionRegistry).createSession(7, [100, 200]);
  const hello = (personaId: number): Buffer => {
    const data = Buffer.alloc(75);
    data[3] = 0x06;
    Buffer.from(tickets.get(personaId)!, 'base64').copy(data, 4);
    return data;
  };
  const first = await udpClient(t, ports.race);
  const second = await udpClient(t, ports.race);
  const replies = Promise.all([first.next(), second.next()]);
  first.send(hello(100));
  second.send(hello(200));
  assert.deepEqual((await replies).map((reply) => reply.length), [12, 12]);
});

test('closing the server ends every connection', { timeout: 6000 }, async (t) => {
  const client = await online(t, 103);
  const goodbye = client.until('<system-shutdown xmlns="urn:ietf:params:xml:ns:xmpp-streams"/>');
  await server.close();
  closed = true;
  await goodbye;
});

test('a used XMPP port stops the start with a message that names it', async (t) => {
  const taken = createServer();
  taken.listen(0);
  await once(taken, 'listening');
  const { port } = taken.address() as AddressInfo;
  const uri = testMongoUri();
  const dataDir = await mkdtemp(join(tmpdir(), 'sbrw-test-'));
  const open = (): number => mongoose.connections.filter(({ readyState }) => readyState !== 0).length;
  const openBefore = open();
  const clock = new ArmedClock();
  t.after(async () => {
    taken.close();
    const connection = await mongoose.createConnection(uri).asPromise();
    await connection.dropDatabase();
    await connection.close();
    await rm(dataDir, { recursive: true, force: true });
  });
  const env = { MONGO_URI: uri, XMPP_PORT: String(port), FREEROAM_PORT: '0', RACE_PORT: '0' };
  const config = new AppConfig({ ...loadConfig(env), dataDir });
  await assert.rejects(createApp(config, { extra: [RealtimeModule], seed: false, clock }),
    { name: 'StartupError', message: `XMPP port ${port} is already in use` });
  assert.equal(clock.armed.size, 0, 'timers left running');
  assert.equal(open(), openBefore, 'database connections left open');
});
