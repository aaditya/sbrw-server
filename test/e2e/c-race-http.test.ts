// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, mock, test } from 'node:test';
import { ParameterService } from '../../src/account/parameter.service.js';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { EngineErrorCode } from '../../src/common/engine-error.js';
import type { Event } from '../../src/database/schemas/event.js';
import type { EventData } from '../../src/database/schemas/event-data.js';
import { MatchmakingService } from '../../src/race/matchmaking.service.js';
import { RaceModule } from '../../src/race/race.module.js';
import { XmppService } from '../../src/realtime/xmpp.service.js';
import { SocialModule } from '../../src/social/social.module.js';
import { marshal, unmarshal } from '../../src/xml/xml.js';
import { FakeClock } from '../support/fake-clock.js';
import { insertRacer, setParameters } from '../support/race-fixtures.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

const clock = new FakeClock();
let server: TestApp;
let sent: { personaId: number; typeName: string; value: any }[] = [];
let events = 2_000;

before(async () => {
  server = await startTestApp({ extra: [SocialModule, RaceModule], clock });
  await setParameters(server, { ENABLE_DROP_ITEM: 'false', ENABLE_TREASURE_HUNT: 'false' });
  await server.app.get(ParameterService).loadParameters();
  mock.method(server.app.get(XmppService, { strict: false }), 'sendToPersona', (personaId: number,
    typeName: string, value: unknown) => {
    sent.push({ personaId, typeName, value });
    return true;
  });
});
after(() => server.close());

/** A copy of a seed event that takes any car and any time. */
async function event(seedId: number, values: Partial<Event> = {}): Promise<Event> {
  const seeded = await server.db.events.findById(seedId).lean<Event>().orFail();
  const row = { ...seeded, _id: ++events, isEnabled: true, carClassHash: 607077938, legitTime: 0, ...values };
  await server.db.events.create(row);
  return row;
}

async function driver() {
  const { persona, car, user } = await insertRacer(server);
  const login = server.app.get(TokenSessionService).findByUserId(user.userId)!;
  login.activePersonaId = persona._id;
  const call = async (method: string, path: string, body?: string) =>
    server.request(method, path, { headers: user.headers, body });
  const ok = async (method: string, path: string, body?: string): Promise<string> => {
    const answer = await call(method, path, body);
    assert.equal(answer.status, 200, `${method} ${path}: ${answer.body}`);
    return answer.body;
  };
  return { personaId: persona._id, carId: car._id, login, call, ok };
}
type Driver = Awaited<ReturnType<typeof driver>>;

const last = (to: Driver, typeName: string) =>
  sent.filter((message) => message.personaId === to.personaId && message.typeName === typeName).at(-1)?.value;

const routePacket = (who: Driver, values: object = {}) =>
  marshal('RouteArbitrationPacket', {
    CarId: who.carId,
    EventDurationInMilliseconds: 100_000,
    FinishReason: 22,
    Rank: 1,
    FractionCompleted: 1,
    ...values,
  });

const escapePacket = (who: Driver, values: object = {}) =>
  marshal('TeamEscapeArbitrationPacket', {
    CarId: who.carId,
    EventDurationInMilliseconds: 460_000,
    FinishReason: 22,
    Rank: 1,
    ...values,
  });

const rows = (eventSessionId: number) =>
  server.db.eventData.find({ eventSessionId }).sort({ personaId: 1 }).lean<EventData[]>();

/** A single player session, launched. */
async function alone(who: Driver, eventId: number): Promise<number> {
  const info = unmarshal('SessionInfo', await who.ok('GET', `/matchmaking/launchevent/${eventId}`));
  assert.equal(info.EventId, eventId);
  assert.equal(info.Challenge?.ChallengeId, 'a'.repeat(32));
  assert.equal(who.login.activeLobbyId, 0);
  await who.ok('PUT', `/event/launched?eventSessionId=${info.SessionId}`);
  // A race that is paid has to have taken its minimum time.
  await clock.advance(200_000);
  return info.SessionId;
}

test('two drivers: queue, lobby, launch, result, and on to the same next lobby', async () => {
  const [a, b] = [await driver(), await driver()];
  const race = await event(100);
  await a.ok('PUT', `/matchmaking/joinqueueevent/${race._id}`);
  const lobbyId = last(a, 'XMPP_ResponseTypeLobbyInvite').LobbyInvite.LobbyInviteId as number;
  const first = unmarshal('LobbyInfo', await a.ok('PUT', `/matchmaking/acceptinvite?lobbyInviteId=${lobbyId}`));
  assert.equal(first.LobbyId, lobbyId);
  assert.equal(a.login.activeLobbyId, lobbyId);
  await b.ok('PUT', '/matchmaking/joinqueueracenow');
  await b.ok('PUT', `/matchmaking/acceptinvite?lobbyInviteId=${lobbyId}`);
  assert.ok(last(a, 'XMPP_ResponseTypeEntrantAdded'));

  await clock.advance(race.lobbyCountdownTime);
  const launched = last(a, 'XMPP_ResponseTypeLobbyLaunched').LobbyLaunched;
  const sessionId = launched.EventSession.SessionId as number;
  for (const who of [a, b]) {
    const ticket = unmarshal('UdpRelayCryptoTicket',
      await who.ok('GET', `/crypto/relaycryptoticket/${who.personaId}`));
    assert.equal(ticket.CryptoTicket, who.login.relayCryptoTicket);
  }
  assert.notEqual(a.login.relayCryptoTicket, b.login.relayCryptoTicket);

  server.app.get(MatchmakingService, { strict: false }).addPlayerToQueue(a.personaId, 1);
  await a.ok('PUT', `/event/launched?eventSessionId=${sessionId}`);
  await b.ok('PUT', `/event/launched?eventSessionId=${sessionId}`);
  assert.deepEqual(server.app.get(MatchmakingService, { strict: false }).getPlayersFromQueue(1), []);
  await clock.advance(200_000);

  const arbitration = `/event/arbitration?eventSessionId=${sessionId}`;
  const results = [];
  for (const [rank, who] of [a, b].entries()) {
    const body = routePacket(who, { Rank: rank + 1 });
    results.push(unmarshal('RouteEventResult', await who.ok('POST', arbitration, body)));
    assert.equal(who.login.eventSessionId, null);
    assert.equal((await who.call('POST', arbitration, body)).status, 503);
  }
  for (const result of results) {
    assert.ok(result.Accolades!.FinalRewards!.Tokens > 0);
    assert.equal(result.ExitPath, 'ExitToLobby');
  }
  assert.notEqual(results[0]!.LobbyInviteId, lobbyId);
  assert.equal(results[0]!.LobbyInviteId, results[1]!.LobbyInviteId);
});

test('every route needs a session', async () => {
  const routes = [
    ['POST', '/event/abort'], ['PUT', '/event/launched'], ['POST', '/event/arbitration'], ['POST', '/event/bust'],
    ['GET', '/events/availableatlevel'], ['GET', '/events/gettreasurehunteventsession'],
    ['GET', '/events/notifycoincollected'], ['GET', '/events/accolades'], ['GET', '/events/instancedaccolades'],
    ['PUT', '/matchmaking/joinqueueracenow'], ['PUT', '/matchmaking/joinqueueevent/1'],
    ['PUT', '/matchmaking/leavequeue'], ['PUT', '/matchmaking/leavelobby'],
    ['PUT', '/matchmaking/makeprivatelobby/1'], ['PUT', '/matchmaking/declineinvite'],
    ['GET', '/matchmaking/launchevent/1'], ['PUT', '/matchmaking/acceptinvite'], ['POST', '/powerups/activated/1'],
  ] as const;
  for (const [method, path] of routes) {
    assert.equal((await server.request(method, path)).status, 401, `${method} ${path}`);
  }
});

test('the small routes', async () => {
  const a = await driver();
  assert.equal((await a.call('PUT', '/matchmaking/joinqueueevent/abc')).status, 404);
  for (const path of ['/matchmaking/leavelobby', '/matchmaking/leavequeue', '/matchmaking/declineinvite']) {
    assert.equal(await a.ok('PUT', path), '', path);
  }
  a.login.eventSessionId = 5;
  assert.equal(await a.ok('POST', '/event/abort?eventSessionId=5'), '');
  assert.equal(a.login.eventSessionId, null);
  assert.equal(await a.ok('GET', '/events/instancedaccolades?eventSessionId=5'), '');
  assert.equal(await a.ok('GET', '/events/gettreasurehunteventsession'),
    marshal('TreasureHuntEventSession', {}));
  assert.equal(await a.ok('GET', '/events/notifycoincollected?coins=1'), '');
  assert.equal((await a.call('GET', '/events/accolades')).status, 503);
});

test('an event of another car class is locked for this driver only', async () => {
  const a = await driver();
  const other = await event(100, { carClassHash: 1 });
  const open = await event(100);
  const packet = unmarshal('EventsPacket', await a.ok('GET', '/events/availableatlevel'));
  const locked = (id: number) => packet.Events!.EventDefinition.find(({ EventId }) => EventId === id)!.IsLocked;
  assert.deepEqual([locked(other._id), locked(open._id)], [true, false]);
  assert.equal((await server.db.events.findById(other._id).lean().orFail()).isLocked, false);
});

test('a single player pursuit ends with a bust', async () => {
  const a = await driver();
  const sessionId = await alone(a, (await event(385))._id);
  const body = marshal('PursuitArbitrationPacket', {
    CarId: a.carId, FinishReason: 266, EventDurationInMilliseconds: 100_000, Heat: 1,
  });
  const result = unmarshal('PursuitEventResult', await a.ok('POST', `/event/bust?eventSessionId=${sessionId}`, body));
  assert.equal(result.EventSessionId, sessionId);
  assert.equal(a.login.eventSessionId, null);
});

test('a result that cannot be read leaves the race open; any finish reason that is handled ends it', async () => {
  const a = await driver();
  const sessionId = await alone(a, (await event(100))._id);
  const arbitration = `/event/arbitration?eventSessionId=${sessionId}`;
  assert.equal((await a.call('POST', arbitration, '<RouteArbitrationPacket>')).status, 503);
  assert.equal((await rows(sessionId))[0]!.finishReason, 0);
  assert.equal(a.login.eventSessionId, sessionId);
  await a.ok('POST', arbitration, routePacket(a, { FinishReason: 8202 }));
  assert.equal(a.login.eventSessionId, null);
});

test('a meeting place has no result', async () => {
  const a = await driver();
  const sessionId = await alone(a, (await event(100, { eventModeId: 22 }))._id);
  assert.equal(await a.ok('POST', `/event/arbitration?eventSessionId=${sessionId}`, '<x/>'), '');
  assert.equal(a.login.eventSessionId, null);
});

test('negative counts and values that are not finite are read as 0 in a team escape and a pursuit', async () => {
  const race = await event(100, { eventModeId: 24 });
  const reward = async (values: object) => {
    const a = await driver();
    const sessionId = await alone(a, race._id);
    const answer = await a.ok('POST', `/event/arbitration?eventSessionId=${sessionId}`, escapePacket(a, values));
    const [row] = await rows(sessionId);
    return { rewards: unmarshal('TeamEscapeEventResult', answer).Accolades!.FinalRewards, row: row! };
  };
  const zeroes = await reward({});
  // A bust count of -1 would divide the reward by nothing.
  const forged = await reward({ BustedCount: -1, CopsDeployed: -5, TopSpeed: NaN, DistanceToFinish: Infinity });
  assert.deepEqual(forged.rewards, zeroes.rewards);
  assert.deepEqual([forged.row.bustedCount, forged.row.copsDeployed, forged.row.topSpeed,
    forged.row.distanceToFinish], [0, 0, 0, 0]);

  const b = await driver();
  const sessionId = await alone(b, (await event(385))._id);
  const body = marshal('PursuitArbitrationPacket', {
    CarId: b.carId, FinishReason: 518, EventDurationInMilliseconds: 100_000, Heat: Infinity, CostToState: -1,
  });
  await b.ok('POST', `/event/bust?eventSessionId=${sessionId}`, body);
  const [row] = await rows(sessionId);
  assert.deepEqual([row!.heat, row!.costToState], [0, 0]);
});

test('bust on a circuit session is refused and pays nothing', async () => {
  const a = await driver();
  const sessionId = await alone(a, (await event(100))._id);
  const before = await server.db.personas.findById(a.personaId).lean().orFail();
  const body = marshal('PursuitArbitrationPacket', {
    CarId: a.carId, FinishReason: 518, EventDurationInMilliseconds: 100_000, Heat: 3, CostToState: 40_000,
  });
  const answer = await a.call('POST', `/event/bust?eventSessionId=${sessionId}`, body);
  assert.equal(answer.status, 503);
  assert.equal(unmarshal('EngineExceptionTrans', answer.body).ErrorCode, EngineErrorCode.SecurityKickedArbitration);
  assert.deepEqual(await server.db.personas.findById(a.personaId).lean().orFail(), before);
  assert.equal((await rows(sessionId))[0]!.finishReason, 0);
  assert.equal(a.login.eventSessionId, sessionId);
});
