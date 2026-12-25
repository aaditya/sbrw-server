// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, mock, test } from 'node:test';
import { Logger } from '@nestjs/common';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import { CarDamageService } from '../../src/garage/car-damage.service.js';
import { EventResultDragService } from '../../src/race/event-result-drag.service.js';
import { EventResultRouteService } from '../../src/race/event-result-route.service.js';
import { EventService } from '../../src/race/event.service.js';
import { LobbyStore } from '../../src/race/lobby.store.js';
import { MatchmakingService } from '../../src/race/matchmaking.service.js';
import { PowerupTrackingService } from '../../src/race/powerup-tracking.service.js';
import { RewardRouteService } from '../../src/race/reward-route.service.js';
import { startRaceServer } from '../support/race-results.js';
import type { RaceServer, Racer } from '../support/race-results.js';

let race: RaceServer;
let route: EventResultRouteService;
let drag: EventResultDragService;
let events: EventService;

before(async () => {
  race = await startRaceServer();
  route = race.get(EventResultRouteService);
  drag = race.get(EventResultDragService);
  events = race.get(EventService);
});
after(() => race.server.close());

const engineError = (code: EngineErrorCode) => (error: unknown) =>
  error instanceof EngineError && error.code === code;
const kicked = engineError(EngineErrorCode.SecurityKickedArbitration);

const packet = (racer: Racer, values: object = {}) =>
  ({
    CarId: racer.carId,
    HacksDetected: 0,
    FinishReason: 22,
    Rank: 1,
    EventDurationInMilliseconds: 620_000,
    AlternateEventDurationInMilliseconds: 0,
    BestLapDurationInMilliseconds: 5_000,
    PerfectStart: 1,
    TopSpeed: 60,
    FractionCompleted: 1,
    LongestJumpDurationInMilliseconds: 0,
    SumOfJumpsDurationInMilliseconds: 0,
    NumberOfCollisions: 0,
    ...values,
  }) as never;

const stored = (racer: Racer) => race.server.db.personas.findById(racer.persona._id).lean<Persona>().orFail();
const dataOf = (sessionId: number, racer: Racer) =>
  race.server.db.eventData.findOne({ eventSessionId: sessionId, personaId: racer.persona._id }).lean().orFail();
const sentTo = (racer: Racer, typeName: string) =>
  race.sent.filter((message) => message.personaId === racer.persona._id && message.typeName === typeName);

test('the events of a level, and a new session', async () => {
  const { server } = race;
  const [a, b] = [await race.racer(), await race.racer()];
  const low = await race.event(3, { minLevel: 1, maxLevel: 10 });
  const high = await race.event(3, { minLevel: 11 });
  const off = await race.event(3, { isEnabled: false });
  const ids = (await events.availableAtLevel(a.persona._id)).map((event) => event._id);
  assert.deepEqual([low, high, off].map((event) => ids.includes(event._id)), [true, false, false]);
  assert.deepEqual(ids, [...ids].sort((x, y) => x - y));

  const classOnly = await race.event(3, { carClassHash: 12345 });
  await assert.rejects(events.createEventSession(a.login, classOnly._id), engineError(EngineErrorCode.CarDataInvalid));
  assert.equal(await events.createEventSession(a.login, 999_999), null);
  assert.equal(await events.createEventSession({ ...a.login, activePersonaId: 0 }, low._id), null);

  // The session admits who asked for it, and nobody else.
  const session = (await events.createEventSession(a.login, low._id))!;
  await assert.rejects(events.createEventDataSession(b.login, session._id), kicked);
  await assert.rejects(events.createEventDataSession(a.login, 999_999), kicked);
  await assert.rejects(events.createEventDataSession(a.login, null), kicked);
  await events.createEventDataSession(a.login, session._id);
  assert.equal(a.login.eventSessionId, session._id);
  await events.createEventDataSession(a.login, session._id);
  assert.equal(await server.db.eventData.countDocuments({ eventSessionId: session._id }), 1);
  // Once the session is left, it cannot be launched again.
  a.login.eventSessionId = null;
  await assert.rejects(events.createEventDataSession(a.login, session._id), kicked);
  assert.equal(await events.findEventSessionById(null), null);
  assert.equal(await events.findEventSessionById(999_999), null);
});

test('a route with two players', async () => {
  const [a, b] = [await race.racer(), await race.racer()];
  const event = await race.event(3);
  const { context } = await race.launch(event, [a, b]);
  const sessionId = context.session._id;
  race.get(MatchmakingService).ignoreEvent(a.persona._id, event._id);
  const commit = mock.method(race.get(AchievementService), 'commitTransactionSafely');

  const first = await route.handle(context, a.login, packet(a));
  const durations = first.Entrants!.RouteEntrantResult!.map((entry) => [
    entry!.PersonaId,
    entry!.EventDurationInMilliseconds,
  ]);
  assert.deepEqual(durations, [
    [a.persona._id, 620_000],
    [b.persona._id, 0],
  ]);
  assert.equal(first.ExitPath, 'ExitToLobby');
  assert.equal(first.Durability, 95);
  assert.equal(race.get(MatchmakingService).isEventIgnored(a.persona._id, event._id), false);
  const [result] = sentTo(b, 'XMPP_ResponseTypeRouteEntrantResult');
  assert.equal(result!.value.RouteEntrantResult.BestLapDurationInMilliseconds, 5_000);
  assert.deepEqual(sentTo(b, 'XMPP_ResponseTypeEventTimingOut')[0]!.value.EventTimingOut, {
    EventSessionId: sessionId,
    TimeInMilliseconds: 60_000,
  });
  assert.equal(sentTo(a, 'XMPP_ResponseTypeRouteEntrantResult').length, 0);

  // The achievements get the driver as paid.
  const [given] = commit.mock.calls[0]!.arguments;
  const paid = await stored(a);
  assert.deepEqual([given.cash, given.level], [paid.cash, paid.level]);
  assert.equal(paid.cash, 100 + first.Accolades!.FinalRewards!.Tokens!);
  assert.ok(paid.cash > 100);
  commit.mock.restore();

  const second = await route.handle(context, b.login, packet(b, { Rank: 2 }));
  assert.equal(second.LobbyInviteId, first.LobbyInviteId);
  assert.equal(second.ExitPath, 'ExitToLobby');
  await race.clock.advance(60_000);
  assert.equal(sentTo(b, 'XMPP_ResponseTypeEventTimedOut').length, 1);
  assert.equal((await race.server.db.eventSessions.findById(sessionId).lean())!.ended! > 0, true);
});

test('outsiders are refused', async () => {
  const [a, b] = [await race.racer(), await race.racer()];
  const { context } = await race.launch(await race.event(3), [a]);
  const { context: other } = await race.launch(await race.event(3), [b]);
  // In the session of another, or not in the one the driver is in now.
  b.login.eventSessionId = context.session._id;
  await assert.rejects(route.handle(context, b.login, packet(b)), kicked);
  a.login.eventSessionId = other.session._id;
  await assert.rejects(route.handle(context, a.login, packet(a)), kicked);
  await assert.rejects(route.handle(other, a.login, packet(a)), kicked);
  assert.equal((await stored(a)).cash, 100);
});

test('the same arbitration pays once', async () => {
  const a = await race.racer();
  const { context } = await race.launch(await race.event(3), [a]);
  // Both are past the check of the finish reason before either claims the result.
  const rewards = race.get(RewardRouteService);
  const prepare = rewards.prepare.bind(rewards);
  let waiting = 0;
  let open!: () => void;
  const both = new Promise<void>((resolve) => (open = resolve));
  const gate = mock.method(rewards, 'prepare', async (...args: Parameters<typeof prepare>) => {
    const plan = await prepare(...args);
    if (++waiting === 2) {
      open();
    }
    await both;
    return plan;
  });
  const outcomes = await Promise.allSettled([
    route.handle(context, a.login, packet(a)),
    route.handle(context, a.login, packet(a)),
  ]);
  gate.mock.restore();
  const failed = outcomes.filter((outcome) => outcome.status === 'rejected');
  assert.equal(failed.length, 1);
  assert.ok(kicked(failed[0]!.reason));
  await assert.rejects(route.handle(context, a.login, packet(a)), kicked);
  const won = outcomes.find((outcome) => outcome.status === 'fulfilled')!;
  assert.equal((await stored(a)).cash, 100 + won.value.Accolades!.FinalRewards!.Tokens!);
});

test('hacks', async () => {
  for (const [hacks, kept] of [[32, 0], [36, 4]] as const) {
    const a = await race.racer();
    const { context } = await race.launch(await race.event(3), [a]);
    const result = await route.handle(context, a.login, packet(a, { HacksDetected: hacks }));
    const row = await dataOf(context.session._id, a);
    assert.deepEqual([row.hacksDetected, row.isLegit], [kept, kept === 0]);
    assert.equal(Boolean(result.Accolades!.FinalRewards), kept === 0);
  }
});

test('a missing reward configuration leaves the result open', async () => {
  const a = await race.racer();
  const event = await race.event(3, { multiplayerRewardConfigId: 'nope' });
  const { context } = await race.launch(event, [a]);
  await assert.rejects(
    route.handle(context, a.login, packet(a)),
    engineError(EngineErrorCode.LuckyDrawNoTableDefinedForRace),
  );
  assert.equal((await dataOf(context.session._id, a)).finishReason, 0);
});

test('a failure after the claim is logged and pays no second time', async () => {
  const a = await race.racer();
  const { context } = await race.launch(await race.event(3), [a]);
  const damage = mock.method(race.get(CarDamageService), 'induceCarDamage', async () => {
    throw new Error('no damage');
  });
  const log = mock.method(Logger.prototype, 'error', () => {});
  await assert.rejects(route.handle(context, a.login, packet(a)), /no damage/);
  damage.mock.restore();
  const cash = (await stored(a)).cash;
  assert.ok(cash > 100);
  await assert.rejects(route.handle(context, a.login, packet(a)), kicked);
  assert.equal((await stored(a)).cash, cash);
  const where = `driver ${a.persona._id}, event session ${context.session._id}`;
  assert.equal(log.mock.calls.filter((call) => String(call.arguments[0]).includes(where)).length, 1);
  log.mock.restore();
});

test('where the player goes afterwards', async () => {
  const exit = async (isPrivate: boolean | null, values: object = {}, secondsOld?: number) => {
    const a = await race.racer();
    const { context, lobby } = await race.launch(await race.event(3, values), [a], isPrivate);
    if (secondsOld !== undefined) {
      const startedTime = new Date(race.clock.now().getTime() - secondsOld * 1000);
      lobby!.nextLobby = Promise.resolve({ ...lobby!, id: 4242, startedTime });
    }
    const result = await route.handle(context, a.login, packet(a));
    return [result.ExitPath, result.LobbyInviteId];
  };
  assert.deepEqual(await exit(false, {}, 54), ['ExitToFreeroam', 0]);
  assert.deepEqual(await exit(false, {}, 53), ['ExitToLobby', 4242]);
  assert.deepEqual(await exit(null), ['ExitToFreeroam', 0]);
  assert.deepEqual(await exit(false, { isRaceAgainEnabled: false }), ['ExitToFreeroam', 0]);
  assert.equal(race.get(LobbyStore).find(4242), null);
});

test('a drag', async () => {
  const [a, b] = [await race.racer(), await race.racer()];
  const { context } = await race.launch(await race.event(3, { eventModeId: 19, isDnfEnabled: false }), [a, b]);
  const result = await drag.handle(context, a.login, packet(a));
  assert.equal(result.Entrants!.DragEntrantResult!.length, 2);
  const [message] = sentTo(b, 'XMPP_ResponseTypeDragEntrantResult');
  assert.equal(message!.value.DragEntrantResult.TopSpeed, 60);
  assert.equal('BestLapDurationInMilliseconds' in message!.value.DragEntrantResult, false);
  assert.equal(sentTo(b, 'XMPP_ResponseTypeEventTimingOut').length, 0);
});

test('a used power-up is recorded', async () => {
  const a = await race.racer();
  const session = (await events.createEventSession(a.login, (await race.event(3))._id))!;
  const tracking = race.get(PowerupTrackingService);
  await tracking.createPowerupRecord(null, a.persona._id, 5);
  await tracking.createPowerupRecord(session._id, a.persona._id, 5);
  await tracking.createPowerupRecord(999_999, a.persona._id, 5);
  const rows = await race.server.db.usedPowerups.find({ personaId: a.persona._id }).sort({ _id: 1 }).lean();
  assert.deepEqual(rows.map((row) => [row.eventSessionId, row.powerupHash]), [
    [null, 5],
    [session._id, 5],
    [null, 5],
  ]);
});

test('a sprint of 5 km that took less than 45 s is refused and reported', async () => {
  const drive = async (ms: number) => {
    const a = await race.racer();
    const { context } = await race.launch(await race.event(3), [a]);
    const serverTimeStarted = race.clock.now().getTime() - ms;
    await race.server.db.eventData.updateOne({ eventSessionId: context.session._id }, { $set: { serverTimeStarted } });
    const result = await route.handle(context, a.login, packet(a, { EventDurationInMilliseconds: ms }));
    const reports = await race.server.db.reports.find({ abuserPersonaId: a.persona._id }).lean();
    return {
      paid: (await stored(a)).cash > 100,
      isLegit: (await dataOf(context.session._id, a)).isLegit,
      rewarded: Boolean(result.Accolades!.FinalRewards),
      reports: reports.map((report) => report.description?.replace(/; session \d+/, '')),
    };
  };
  const eventId = (ms: string) => ms.replace(/on event \d+/, 'on event');
  const tooShort = await drive(44_999);
  assert.deepEqual(
    { ...tooShort, reports: tooShort.reports.map((report) => eventId(report!)) },
    {
      paid: false,
      isLegit: false,
      rewarded: false,
      reports: ['Abnormal event time: 44999 (below minimum of 45000 on event)'],
    },
  );
  assert.deepEqual(await drive(45_000), { paid: true, isLegit: true, rewarded: true, reports: [] });
});
