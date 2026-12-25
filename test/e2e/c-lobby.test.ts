// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, mock, test } from 'node:test';
import type { Model } from 'mongoose';
import { AccountHooks } from '../../src/account/account-hooks.js';
import { ParameterService } from '../../src/account/parameter.service.js';
import { PersonaService } from '../../src/account/persona.service.js';
import { PresenceService } from '../../src/account/presence.service.js';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { Event } from '../../src/database/schemas/event.js';
import { OPEN_CLASS_HASH } from '../../src/race/event-mode.js';
import { LobbyCountdownService } from '../../src/race/lobby-countdown.service.js';
import { LobbyMessagingService } from '../../src/race/lobby-messaging.service.js';
import { LobbyService } from '../../src/race/lobby.service.js';
import { LobbyStore } from '../../src/race/lobby.store.js';
import { MatchmakingService } from '../../src/race/matchmaking.service.js';
import { RaceSessionRegistry } from '../../src/realtime/race/race-session-registry.js';
import type { XmppService } from '../../src/realtime/xmpp.service.js';
import { FakeClock } from '../support/fake-clock.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

interface Sent {
  personaId: number;
  typeName: string;
  value: any;
}

let testApp: TestApp;
let tokens: TokenSessionService;
let clock: FakeClock;
let store: LobbyStore;
let queue: MatchmakingService;
let hooks: AccountHooks;
let registry: RaceSessionRegistry;
let lobbies: LobbyService;
let sent: Sent[];
let group: number[];
/** personaId -> userId */
let users: Map<number, number>;
let lastCarId = 0;

before(async () => {
  testApp = await startTestApp({ seed: false });
  tokens = testApp.app.get(TokenSessionService);
});

after(async () => {
  await testApp.close();
});

beforeEach(async () => {
  mock.restoreAll();
  const { db, app } = testApp;
  const written = [db.personas, db.cars, db.events, db.eventSessions];
  await Promise.all(written.map((model: Model<any>) => model.deleteMany({})));
  clock = new FakeClock();
  sent = [];
  group = [];
  users = new Map();
  const xmpp = {
    sendToPersona: (personaId: number, typeName: string, value: unknown): boolean => {
      sent.push({ personaId, typeName, value });
      return true;
    },
    getAllPersonaByGroup: (): number[] => group,
  } as unknown as XmppService;
  hooks = new AccountHooks();
  store = new LobbyStore(clock);
  queue = new MatchmakingService(new PresenceService(), hooks);
  registry = new RaceSessionRegistry(() => clock.now().getTime());
  const messaging = new LobbyMessagingService(xmpp);
  const countdown = new LobbyCountdownService(
    db,
    clock,
    store,
    messaging,
    tokens,
    app.get(ParameterService),
    registry,
  );
  lobbies = new LobbyService(db, clock, store, queue, messaging, countdown, app.get(PersonaService), xmpp, hooks);
  lobbies.onModuleInit();
});

/** A logged in driver of an own user, with a car of the class. */
async function driver(personaId: number, carClassHash = 5): Promise<number> {
  const { db } = testApp;
  const user = await db.insert(db.users, { email: `${personaId}-${++lastCarId}@example.org`, password: 'none' });
  await db.personas.create({ _id: personaId, userId: user._id, name: `D${personaId}`, level: 10 });
  await db.cars.create({ _id: ++lastCarId, personaId, carClassHash });
  await tokens.createToken(user, '127.0.0.1');
  tokens.setActivePersonaId(tokens.findByUserId(user._id)!, personaId);
  users.set(personaId, user._id);
  return personaId;
}

async function drivers(...personaIds: number[]): Promise<void> {
  for (const personaId of personaIds) {
    await driver(personaId);
  }
}

async function event(values: Partial<Event> = {}): Promise<number> {
  const defaults = { _id: 1, carClassHash: 5, minLevel: 1, maxLevel: 60, maxPlayers: 4, lobbyCountdownTime: 60000 };
  const row = await testApp.db.events.create({ ...defaults, ...values });
  return row._id;
}

function sessionOf(personaId: number) {
  return tokens.findByUserId(users.get(personaId)!)!;
}

function invitations(personaId?: number): Sent[] {
  return sent.filter(
    (message) =>
      message.typeName === 'XMPP_ResponseTypeLobbyInvite' &&
      (personaId === undefined || message.personaId === personaId),
  );
}

function ofType(typeName: string): Sent[] {
  return sent.filter((message) => message.typeName === typeName);
}

function lobbyId(): number {
  return invitations()[0]!.value.LobbyInvite.LobbyInviteId;
}

/** A lobby of the event with these drivers in it. */
async function lobbyOf(eventId: number, ...personaIds: number[]): Promise<number> {
  await lobbies.joinQueueEvent(personaIds[0]!, eventId);
  const id = lobbyId();
  for (const personaId of personaIds) {
    await lobbies.acceptinvite(personaId, id);
  }
  sent.length = 0;
  return id;
}

function refusedWith(code: EngineErrorCode, fatal = false): (error: unknown) => boolean {
  return (error) => error instanceof EngineError && error.code === code && error.fatal === fatal;
}

describe('joining', () => {
  test('inviting takes no slot: an entrant is added when the invitation is accepted', async () => {
    await drivers(100, 200);
    const eventId = await event({ maxPlayers: 2 });

    await lobbies.joinQueueEvent(100, eventId);
    const lobby = lobbies.findLobby(lobbyId())!;
    assert.deepEqual(lobby.entrants, []);
    await lobbies.joinQueueEvent(200, eventId);

    assert.deepEqual(
      invitations().map((message) => [message.personaId, message.value.LobbyInvite.LobbyInviteId]),
      [
        [100, lobby.id],
        [200, lobby.id],
      ],
    );
    assert.deepEqual(lobby.entrants, []);

    await lobbies.acceptinvite(100, lobby.id);
    const info = await lobbies.acceptinvite(200, lobby.id);

    assert.deepEqual(info, {
      Countdown: {
        LobbyId: lobby.id,
        EventId: eventId,
        LobbyCountdownInMilliseconds: 60000,
        LobbyStuckDurationInMilliseconds: 10000,
      },
      Entrants: {
        LobbyEntrantInfo: [
          { PersonaId: 100, Level: 10, GridIndex: 0 },
          { PersonaId: 200, Level: 10, GridIndex: 1 },
        ],
      },
      EventId: eventId,
      LobbyInviteId: lobby.id,
      LobbyId: lobby.id,
    });
    assert.deepEqual(
      ofType('XMPP_ResponseTypeEntrantAdded').map((message) => message.personaId),
      [100],
    );
  });

  test('two players joining an event at once share one lobby', async () => {
    await drivers(100, 200);
    const eventId = await event();

    await Promise.all([lobbies.joinQueueEvent(100, eventId), lobbies.joinQueueEvent(200, eventId)]);

    assert.equal(store.findByEventStarted({ _id: eventId, lobbyCountdownTime: 60000 } as Event).length, 1);
    assert.equal(new Set(invitations().map((message) => message.value.LobbyInvite.LobbyInviteId)).size, 1);
    assert.equal(invitations().length, 2);
  });

  test('of three players for two slots, two get in', async () => {
    await drivers(100, 200, 300);
    const eventId = await event({ maxPlayers: 2 });
    await lobbies.joinQueueEvent(100, eventId);
    const id = lobbyId();

    const results = await Promise.allSettled([100, 200, 300].map((personaId) => lobbies.acceptinvite(personaId, id)));

    const refused = results.filter((result) => result.status === 'rejected');
    assert.equal(refused.length, 1);
    assert.ok(refusedWith(EngineErrorCode.GameLocked)(refused[0]!.reason));
    assert.equal(lobbies.findLobby(id)!.entrants.length, 2);
  });

  test('no one gets in with 6 seconds left or less', async () => {
    await drivers(100, 200);
    const eventId = await event();
    await lobbies.joinQueueEvent(100, eventId);
    const id = lobbyId();

    await clock.advance(53999);
    await lobbies.acceptinvite(100, id);
    await clock.advance(1);

    await assert.rejects(lobbies.acceptinvite(200, id), refusedWith(EngineErrorCode.GameLocked));
  });

  test('accepting twice makes one entrant, and an unknown lobby does not exist', async () => {
    await drivers(100);
    const eventId = await event();
    await lobbies.joinQueueEvent(100, eventId);

    await lobbies.acceptinvite(100, lobbyId());
    await lobbies.acceptinvite(100, lobbyId());

    assert.equal(lobbies.findLobby(lobbyId())!.entrants.length, 1);
    await assert.rejects(lobbies.acceptinvite(100, 999999), refusedWith(EngineErrorCode.GameDoesNotExist));
    await assert.rejects(lobbies.acceptinvite(999, lobbyId()), refusedWith(EngineErrorCode.PersonaNotFound));
  });

  test("the car has to be of the event's class, unless the event takes any", async () => {
    await driver(100, 6);
    const eventId = await event();
    const openEventId = await event({ _id: 2, carClassHash: OPEN_CLASS_HASH });

    await assert.rejects(lobbies.joinQueueEvent(100, eventId), refusedWith(EngineErrorCode.CarDataInvalid, true));
    await lobbies.joinQueueEvent(100, openEventId);

    assert.equal(invitations(100).length, 1);
  });

  test('a new lobby invites the waiting players who have not turned the event down, once each', async () => {
    await drivers(100, 11, 12, 13);
    const eventId = await event();
    for (const personaId of [100, 11, 12, 13]) {
      queue.addPlayerToQueue(personaId, 5);
    }
    queue.ignoreEvent(12, eventId);

    await lobbies.joinQueueEvent(100, eventId);

    assert.deepEqual(
      invitations().map((message) => [message.personaId, message.value.LobbyInvite.InviteLifetimeInMilliseconds]),
      [
        [100, undefined],
        [11, 60000],
        [13, 60000],
      ],
    );
  });

  test('race now joins an open lobby', async () => {
    await drivers(100, 200);
    const eventId = await event();
    await lobbies.joinQueueEvent(100, eventId);

    await lobbies.joinFastLobby(200, 5);

    assert.equal(invitations(200)[0]!.value.LobbyInvite.LobbyInviteId, lobbyId());
    assert.deepEqual(queue.getPlayersFromQueue(5), []);
  });

  test('race now queues the player when every open lobby is private or turned down', async () => {
    await drivers(100, 101, 200);
    const eventId = await event();
    group = [100, 101];
    await lobbies.createPrivateLobby(100, eventId);

    await lobbies.joinFastLobby(200, 5);

    assert.deepEqual(invitations(200), []);
    assert.deepEqual(queue.getPlayersFromQueue(5), [200]);

    queue.removePlayerFromQueue(200);
    await lobbies.joinQueueEvent(101, eventId);
    lobbies.declineinvite(200, invitations(101).at(-1)!.value.LobbyInvite.LobbyInviteId);
    await lobbies.joinFastLobby(200, 5);

    assert.deepEqual(invitations(200), []);
    assert.deepEqual(queue.getPlayersFromQueue(5), [200]);
  });

  test('a private lobby invites the rest of the group, and needs a group', async () => {
    await drivers(100, 21, 22);
    const eventId = await event();

    await lobbies.createPrivateLobby(100, eventId);
    assert.deepEqual(sent, []);
    assert.deepEqual(store.findAllOpen(5, 10), []);

    group = [100, 21, 22];
    await lobbies.createPrivateLobby(100, eventId);

    assert.deepEqual(
      invitations().map((message) => [message.personaId, message.value.LobbyInvite.IsPrivate]),
      [
        [100, undefined],
        [21, true],
        [22, true],
      ],
    );
  });

  test('everyone who wants to race again gets the same next lobby', async () => {
    await drivers(100, 200);
    const eventId = await event();
    const old = lobbies.findLobby(await lobbyOf(eventId, 100, 200))!;

    const [first, second] = await Promise.all([lobbies.getNextLobby(old), lobbies.getNextLobby(old)]);

    assert.equal(first, second);
    assert.notEqual(first.id, old.id);
    assert.equal(first.personaId, 100);
    assert.equal(invitations().length, 1);
  });
});

describe('leaving', () => {
  test('the others are told, when a driver leaves and when a driver is deleted', async () => {
    await drivers(100, 200, 300);
    const id = await lobbyOf(await event(), 100, 200, 300);

    await lobbies.removeEntrantFromLobby(200, id);
    await hooks.personaDeleted(300);

    assert.deepEqual(
      ofType('XMPP_ResponseTypeEntrantRemoved').map((message) => [
        message.personaId,
        message.value.LobbyEntrantRemoved.PersonaId,
      ]),
      [
        [100, 200],
        [300, 200],
        [100, 300],
      ],
    );
    assert.deepEqual(
      lobbies.findLobby(id)!.entrants.map((entrant) => entrant.personaId),
      [100],
    );
  });

  test('leaving an unknown lobby is refused', async () => {
    await drivers(100);

    await assert.rejects(lobbies.removeEntrantFromLobby(100, 999999), refusedWith(EngineErrorCode.GameDoesNotExist));
  });
});

describe('launch', () => {
  test('starts a session, tickets for the grid and the message for each racer', async () => {
    await drivers(100, 200);
    const eventId = await event();
    const id = await lobbyOf(eventId, 100, 200);
    const createSession = mock.method(registry, 'createSession');

    await clock.advance(60000);

    const rows = await testApp.db.eventSessions.find().lean();
    assert.equal(rows.length, 1);
    const session = rows[0]!;
    assert.deepEqual([session.eventId, session.lobbyId, session.started], [eventId, id, clock.now().getTime()]);
    assert.equal(createSession.mock.callCount(), 1);
    assert.deepEqual(createSession.mock.calls[0]!.arguments, [session._id, [200, 100]]);
    const tickets = createSession.mock.calls[0]!.result!;
    assert.equal(sessionOf(100).relayCryptoTicket, tickets.get(100));
    assert.equal(sessionOf(200).relayCryptoTicket, tickets.get(200));
    assert.equal(store.isInEventSession(session._id, 100), true);
    assert.equal(store.isInEventSession(session._id, 200), true);

    const launched = ofType('XMPP_ResponseTypeLobbyLaunched');
    assert.deepEqual(
      launched.map((message) => message.personaId),
      [200, 100],
    );
    assert.deepEqual(launched[0]!.value.LobbyLaunched, {
      IsNewRelayServer: true,
      LobbyId: id,
      UdpRelayHost: '127.0.0.1',
      UdpRelayPort: 0,
      Entrants: {
        LobbyEntrantInfo: [
          { PersonaId: 200, Level: 10, Heat: 1, GridIndex: 0, State: 'Unknown' },
          { PersonaId: 100, Level: 10, Heat: 1, GridIndex: 1, State: 'Unknown' },
        ],
      },
      EventSession: {
        EventId: eventId,
        SessionId: session._id,
        Challenge: {
          ChallengeId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          Pattern: 'FFFFFFFFFFFFFFFF',
          LeftSize: 14,
          RightSize: 50,
        },
      },
      CryptoTickets: { P2PCryptoTicket: [{ PersonaId: 100, SessionKey: 'AAAAAAAAAAAAAAAAAAAAAA==' }] },
    });
  });

  test('a lobby with one entrant expires', async () => {
    await drivers(100);
    await lobbyOf(await event(), 100);

    await clock.advance(60000);

    assert.equal(await testApp.db.eventSessions.countDocuments(), 0);
    assert.deepEqual(sent, []);
  });

  test('a lobby that someone left until one remains expires', async () => {
    await drivers(100, 200);
    const id = await lobbyOf(await event(), 100, 200);
    await clock.advance(50000);
    await lobbies.removeEntrantFromLobby(200, id);
    sent.length = 0;

    await clock.advance(10000);

    assert.equal(await testApp.db.eventSessions.countDocuments(), 0);
    assert.deepEqual(sent, []);
  });

  test('drivers who logged out stay behind', async () => {
    await drivers(100, 200, 300);
    await lobbyOf(await event(), 100, 200, 300);
    tokens.deleteByUserId(users.get(300)!);
    const createSession = mock.method(registry, 'createSession');

    await clock.advance(60000);

    assert.deepEqual(createSession.mock.calls[0]!.arguments[1], [200, 100]);
    assert.deepEqual(
      ofType('XMPP_ResponseTypeLobbyLaunched').map((message) => message.personaId),
      [200, 100],
    );
  });

  test('a driver who leaves while the session is being stored stops a race for two', async () => {
    await drivers(100, 200);
    const id = await lobbyOf(await event(), 100, 200);
    const { db } = testApp;
    const insert = db.insert.bind(db);
    mock.method(db, 'insert', async (model: any, values: any) => {
      const row = await insert(model, values);
      await lobbies.removeEntrantFromLobby(200, id);
      return row;
    });
    const createSession = mock.method(registry, 'createSession');

    await clock.advance(60000);

    assert.equal(createSession.mock.callCount(), 0);
    assert.deepEqual(ofType('XMPP_ResponseTypeLobbyLaunched'), []);
  });
});
