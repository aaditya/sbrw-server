// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ParameterService } from '../../src/account/parameter.service.js';
import { AchievementTransaction } from '../../src/achievements/achievement-transaction.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { Event } from '../../src/database/schemas/event.js';
import type { EventData } from '../../src/database/schemas/event-data.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import type { Lobby } from '../../src/race/lobby.store.js';
import { RewardDragService } from '../../src/race/reward-drag.service.js';
import type { EventContext, RewardEventService } from '../../src/race/reward-event.service.js';
import { RewardPursuitService } from '../../src/race/reward-pursuit.service.js';
import { RewardRouteService } from '../../src/race/reward-route.service.js';
import { RewardTeamEscapeService } from '../../src/race/reward-team-escape.service.js';
import type { ArbitrationPacket } from '../../src/xml/schema.generated.js';
import { insertRacer, setParameters } from '../support/race-fixtures.js';
import { RaceTestModule } from '../support/race-test-module.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

let server: TestApp;
let route: RewardRouteService;
let drag: RewardDragService;
let pursuit: RewardPursuitService;
let teamEscape: RewardTeamEscapeService;

before(async () => {
  server = await startTestApp({ extra: [RaceTestModule] });
  const get = <T>(type: abstract new (...args: never[]) => T) => server.app.get<T>(type, { strict: false });
  route = get(RewardRouteService);
  drag = get(RewardDragService);
  pursuit = get(RewardPursuitService);
  teamEscape = get(RewardTeamEscapeService);
  await setParameters(server, { ENABLE_DROP_ITEM: 'false' });
  await server.app.get(ParameterService).loadParameters();
});
after(() => server.close());

const PUBLIC = { isPrivate: false } as Lobby;

async function contextOf(eventId: number, lobby: Lobby | null = null, lobbyId = lobby ? 1 : null) {
  const event = await server.db.events.findById(eventId).lean<Event>().orFail();
  return { session: { _id: 1, eventId, lobbyId, nextLobbyId: null, started: 0, ended: null }, event, lobby };
}

const eventData = () => ({ serverTimeInMilliseconds: 620_000 }) as EventData;

const stored = (persona: Persona) => server.db.personas.findById(persona._id).lean<Persona>().orFail();

const amplify = (persona: Persona) =>
  server.db.insert(server.db.inventoryItems, {
    inventoryId: persona._id,
    personaId: persona._id,
    productId: 'SRV-AMP-CASH',
    status: 'ACTIVE',
    productType: 'AMPLIFIER',
  });

async function pay<P extends ArbitrationPacket>(
  service: RewardEventService<P>,
  context: EventContext,
  persona: Persona,
  packet: P,
) {
  const data = eventData();
  const plan = await service.prepare(context, persona._id, packet, data);
  if (!plan) {
    return null;
  }
  assert.equal(data.isLegit, true);
  assert.equal((await stored(persona)).cash, persona.cash, 'prepare writes nothing');
  return service.pay(plan, packet, new AchievementTransaction(persona._id));
}

const base = { CarId: 0, HacksDetected: 0, FinishReason: 22, Rank: 1, AlternateEventDurationInMilliseconds: 0 };
const racePacket = () =>
  ({ ...base, EventDurationInMilliseconds: 620_000, PerfectStart: 1, TopSpeed: 60 }) as never;
const chase = {
  CopsDeployed: 20,
  CopsDisabled: 8,
  CopsRammed: 5,
  CostToState: 40_000,
  Heat: 3,
  Infractions: 12,
  RoadBlocksDodged: 2,
  SpikeStripsDodged: 1,
  TopSpeed: 5,
};

test('a route and a drag pay the same seven parts', async () => {
  for (const service of [route, drag]) {
    const { persona } = await insertRacer(server);
    await amplify(persona);
    const accolades = await pay(service, await contextOf(3, PUBLIC), persona, racePacket());
    assert.deepEqual(
      accolades!.RewardInfo!.RewardPart!.map((part) => [
        part.RepPart,
        part.TokenPart,
        part.RewardCategory,
        part.RewardType,
      ]),
      [
        [2000, 2000, 'Bonus', 'None'],
        [0, 0, 'Bonus', 'None'],
        [0, 0, 'Bonus', 'None'],
        [0, 0, 'SkillMod', 'TokenAmplifier'],
        [400, 0, 'Amplifier', 'RepAmplifier'],
        [0, 200, 'Amplifier', 'TokenAmplifier'],
        [0, 2200, 'Amplifier', 'TokenAmplifier'],
      ],
    );
    assert.deepEqual(accolades!.FinalRewards, { Rep: 2400, Tokens: 4400 });
    assert.equal((await stored(persona)).cash, 4500);
  }
});

test('a pursuit', async () => {
  const context = await contextOf(385);
  for (const [random, rank] of [[0, 1], [0.99, 3]] as const) {
    const { persona } = await insertRacer(server);
    pursuit.random = () => random;
    const packet = { ...base, ...chase, FinishReason: 518, EventDurationInMilliseconds: 300_000, Rank: 0 };
    const accolades = await pay(pursuit, context, persona, packet as never);
    assert.deepEqual(accolades!.FinalRewards, { Rep: 2431, Tokens: 2431 });
    assert.equal(packet.Rank, rank);
  }
  const { persona } = await insertRacer(server);
  const busted = { ...base, ...chase, FinishReason: 266, EventDurationInMilliseconds: 300_000 };
  assert.equal(await pay(pursuit, context, persona, busted as never), null);
});

test('a team escape divides the base by the times busted', async () => {
  const context = await contextOf(357, PUBLIC);
  const packet = () =>
    ({
      ...base,
      ...chase,
      CopsDeployed: 10,
      CopsDisabled: 4,
      CopsRammed: 3,
      RoadBlocksDodged: 1,
      SpikeStripsDodged: 0,
      BustedCount: 1,
      EventDurationInMilliseconds: 460_000,
      Rank: 1,
    }) as never;
  const { persona } = await insertRacer(server);
  teamEscape.random = () => 0.99;
  const busted = packet() as { Rank: number; BustedCount: number };
  const accolades = await pay(teamEscape, context, persona, busted as never);
  assert.deepEqual(accolades!.FinalRewards, { Rep: 841, Tokens: 721 });
  assert.equal(busted.Rank, 4);

  const second = await insertRacer(server);
  const free = { ...(packet() as object), BustedCount: 0 };
  const plan = await teamEscape.prepare(context, second.persona._id, free as never, eventData());
  assert.deepEqual([plan!.vo.baseRep, plan!.vo.baseCash], [240, 240]);
});

test('nothing for a race that was not finished or is not legit', async () => {
  const context = await contextOf(3);
  const { persona } = await insertRacer(server);
  for (const values of [{ FinishReason: 0 }, { HacksDetected: 4 }]) {
    const data = eventData();
    const packet = { ...(racePacket() as object), ...values };
    assert.equal(await route.prepare(context, persona._id, packet as never, data), null);
    assert.equal(data.isLegit, !('HacksDetected' in values));
  }
  assert.equal((await stored(persona)).cash, 100);
});

test('the lobby decides the reward configuration', async () => {
  const seeded = (await server.db.eventRewards.findById('3_generic').lean())!;
  for (const [id, baseCashReward] of [['solo', 100], ['many', 200], ['closed', 300]] as const) {
    await server.db.eventRewards.create({ ...seeded, _id: id, baseCashReward });
  }
  const context = await contextOf(3);
  const event = {
    ...context.event,
    singleplayerRewardConfigId: 'solo',
    multiplayerRewardConfigId: 'many',
    privateRewardConfigId: 'closed',
  };
  const { persona } = await insertRacer(server);
  const baseCash = async (lobby: Lobby | null, lobbyId: number | null) => {
    const session = { ...context.session, lobbyId };
    const plan = await route.prepare({ session, event, lobby }, persona._id, racePacket(), eventData());
    return plan!.vo.baseCash;
  };
  assert.equal(await baseCash(null, null), 500);
  assert.equal(await baseCash(PUBLIC, 1), 1000);
  assert.equal(await baseCash(null, 1), 1000);
  assert.equal(await baseCash({ isPrivate: true } as Lobby, 1), 1500);

  const missing = { ...context, event: { ...event, singleplayerRewardConfigId: 'nope' } };
  await assert.rejects(
    route.prepare(missing, persona._id, racePacket(), eventData()),
    (error) =>
      error instanceof EngineError && error.code === EngineErrorCode.LuckyDrawNoTableDefinedForRace && error.fatal,
  );
});

test('a rank without a reward table stops the reward before it is paid', async () => {
  await setParameters(server, { ENABLE_DROP_ITEM: 'true' });
  await server.app.get(ParameterService).loadParameters();
  const { persona } = await insertRacer(server);
  const packet = { ...(racePacket() as object), Rank: 9 };
  await assert.rejects(route.prepare(await contextOf(3), persona._id, packet as never, eventData()), /rank 9/);
  assert.equal((await stored(persona)).cash, 100);
});

const forged = () =>
  ({
    ...base,
    FinishReason: 518,
    BustedCount: 0,
    PerfectStart: 1,
    Heat: 1e9,
    CopsDeployed: 1_000_000_000,
    CopsDisabled: 1_000_000_000,
    CopsRammed: 1_000_000_000,
    CostToState: 1_000_000_000,
    Infractions: 1_000_000_000,
    RoadBlocksDodged: 1_000_000_000,
    SpikeStripsDodged: 1_000_000_000,
    TopSpeed: 1e9,
    EventDurationInMilliseconds: 60_000,
  }) as never;

/** The totals of the reward after this much server time, checked against its parts. */
async function capped<P extends ArbitrationPacket>(service: RewardEventService<P>, eventId: number, ms: number) {
  const { persona } = await insertRacer(server);
  const packet = { ...(forged() as object), FinishReason: eventId === 385 ? 518 : 22 } as never;
  const found = await contextOf(eventId);
  // Without its length the team escape is long enough after 30 s, so that 60 s can be looked at.
  const context = { ...found, event: { ...found.event, trackLength: 0 } };
  const plan = await service.prepare(context, persona._id, packet, { serverTimeInMilliseconds: ms } as EventData);
  const { vo } = plan!;
  const sum = (name: 'RepPart' | 'TokenPart') => vo.parts.reduce((total, part) => total + part[name]!, 0);
  assert.ok(vo.parts.every((part) => part.RepPart! >= 0 && part.TokenPart! >= 0));
  assert.deepEqual([sum('RepPart'), sum('TokenPart')], [vo.rep, vo.cash]);
  return [vo.rep, vo.cash];
}

async function setCaps(perMinute: string, max: string) {
  await setParameters(server, { PURSUIT_MAX_REWARD_PER_MINUTE: perMinute, PURSUIT_MAX_REWARD: max });
  await server.app.get(ParameterService).loadParameters();
}

test('a pursuit and a team escape pay at most so much per minute of server time, and at most so much', async () => {
  await setParameters(server, { ENABLE_DROP_ITEM: 'false' });
  // The defaults of the code, as on a database that was seeded without the parameters.
  await server.db.parameters.deleteMany({ _id: /^PURSUIT_MAX_/ });
  await server.app.get(ParameterService).loadParameters();
  for (const [service, eventId] of [[pursuit, 385], [teamEscape, 357]] as const) {
    assert.deepEqual(await capped<any>(service, eventId, 60_000), [50_000, 50_000]);
    assert.deepEqual(await capped<any>(service, eventId, 150_001), [125_000, 125_000]);
    assert.deepEqual(await capped<any>(service, eventId, 3_600_000), [500_000, 500_000]);
  }
});

test('the caps are parameters, and 0 turns one off', async () => {
  await setCaps('1000', '1500');
  assert.deepEqual(await capped(pursuit, 385, 60_000), [1000, 1000]);
  assert.deepEqual(await capped(pursuit, 385, 600_000), [1500, 1500]);
  await setCaps('0', '1500');
  assert.deepEqual(await capped(pursuit, 385, 60_000), [1500, 1500]);
  await setCaps('1000', '0');
  assert.deepEqual(await capped(pursuit, 385, 600_000), [10_000, 10_000]);
  await setCaps('0', '0');
  const [rep, cash] = await capped(pursuit, 385, 60_000);
  assert.ok(rep! > 2_000_000_000 && cash! > 2_000_000_000);
});
