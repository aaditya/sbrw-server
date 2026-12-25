// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, mock, test } from 'node:test';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import type { AchievementTransaction } from '../../src/achievements/achievement-transaction.js';
import type { Car } from '../../src/database/schemas/car.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import { EventResultPursuitService } from '../../src/race/event-result-pursuit.service.js';
import { EventResultTeamEscapeService } from '../../src/race/event-result-team-escape.service.js';
import { RewardPursuitService } from '../../src/race/reward-pursuit.service.js';
import { RewardTeamEscapeService } from '../../src/race/reward-team-escape.service.js';
import { startRaceServer } from '../support/race-results.js';
import type { RaceServer, Racer } from '../support/race-results.js';

let race: RaceServer;
let pursuit: EventResultPursuitService;
let teamEscape: EventResultTeamEscapeService;
const categories: string[][] = [];

before(async () => {
  race = await startRaceServer();
  pursuit = race.get(EventResultPursuitService);
  teamEscape = race.get(EventResultTeamEscapeService);
  race.get(RewardPursuitService).random = () => 0.99;
  race.get(RewardTeamEscapeService).random = () => 0.99;
  const achievements = race.get(AchievementService);
  const commit = achievements.commitTransactionSafely.bind(achievements);
  mock.method(achievements, 'commitTransactionSafely', (persona: Persona, transaction: AchievementTransaction) => {
    categories.push([...transaction.entries.keys()]);
    return commit(persona, transaction);
  });
});
after(() => race.server.close());

const chase = {
  CopsDeployed: 20,
  CopsDisabled: 8,
  CopsRammed: 5,
  CostToState: 40_000,
  Infractions: 12,
  RoadBlocksDodged: 2,
  SpikeStripsDodged: 1,
  TopSpeed: 5,
  Heat: 3.5,
  HacksDetected: 0,
  AlternateEventDurationInMilliseconds: 0,
  LongestJumpDurationInMilliseconds: 0,
  SumOfJumpsDurationInMilliseconds: 0,
};
const chasePacket = (racer: Racer, FinishReason: number) =>
  ({ ...chase, CarId: racer.carId, FinishReason, Rank: 0, EventDurationInMilliseconds: 300_000 }) as never;

const escapePacket = (racer: Racer, values: object = {}) =>
  ({
    ...chase,
    CopsDeployed: 10,
    CopsDisabled: 4,
    CopsRammed: 3,
    RoadBlocksDodged: 1,
    SpikeStripsDodged: 0,
    CarId: racer.carId,
    FinishReason: 22,
    Rank: 1,
    BustedCount: 1,
    DistanceToFinish: 12,
    FractionCompleted: 1,
    PerfectStart: 0,
    NumberOfCollisions: 0,
    EventDurationInMilliseconds: 460_000,
    ...values,
  }) as never;

const car = (racer: Racer) => race.server.db.cars.findById(racer.carId).lean<Car>().orFail();
const stored = (racer: Racer) => race.server.db.personas.findById(racer.persona._id).lean<Persona>().orFail();
const sentTo = (racer: Racer, typeName: string) =>
  race.sent.filter((message) => message.personaId === racer.persona._id && message.typeName === typeName);

test('a pursuit that is won', async () => {
  const a = await race.racer();
  const { context } = await race.launch(await race.event(385), [a], null);
  const before = await car(a);
  const result = await pursuit.handle(context, a.login, chasePacket(a, 518));
  // Heat 3.5 pays 350 instead of the 300 of heat 3.
  assert.deepEqual(result.Accolades!.FinalRewards, { Rep: 2481, Tokens: 2481 });
  assert.deepEqual(
    [result.Heat, result.ExitPath, result.LobbyInviteId, result.InviteLifetimeInMilliseconds],
    [3.5, 'ExitToFreeroam', 0, 0],
  );
  assert.deepEqual(await car(a), { ...before, heat: 3.5, durability: 95 });
  assert.ok(categories.at(-1)!.includes('EVENT'));
  // The packet's rank is recorded, not the one drawn for the cards.
  const row = await race.server.db.eventData.findOne({ eventSessionId: context.session._id }).lean().orFail();
  assert.deepEqual([row.rank, row.heat], [0, 3.5]);
});

test('a bust', async () => {
  const a = await race.racer();
  await race.server.db.cars.updateOne({ _id: a.carId }, { $set: { heat: 4 } });
  const { context } = await race.launch(await race.event(385), [a], null);
  const result = await pursuit.handle(context, a.login, chasePacket(a, 266));
  assert.deepEqual(result.Accolades, {});
  assert.deepEqual([result.Heat, (await car(a)).heat], [1, 1]);
  assert.equal(categories.at(-1)!.includes('EVENT'), false);
  assert.equal((await stored(a)).cash, 100);
});

test('a team escape', async () => {
  const [a, b] = [await race.racer(), await race.racer()];
  const { context } = await race.launch(await race.event(357), [a, b]);
  const result = await teamEscape.handle(context, a.login, escapePacket(a));
  assert.deepEqual(result.Accolades!.FinalRewards, { Rep: 841, Tokens: 721 });
  const [entry] = result.Entrants!.TeamEscapeEntrantResult!;
  assert.deepEqual([entry!.DistanceToFinish, entry!.FractionCompleted, entry!.Ranking], [12, 1, 1]);
  const [message] = sentTo(b, 'XMPP_ResponseTypeTeamEscapeEntrantResult');
  assert.equal('Ranking' in message!.value.TeamEscapeEntrantResult, false);
  assert.equal(sentTo(b, 'XMPP_ResponseTypeEventTimingOut').length, 1);
  assert.equal(categories.at(-1)!.includes('EVENT'), false);
});

test('who is timed out goes by the recorded rank and the finish reason', async () => {
  const handled = async (values: object) => {
    const [a, b] = [await race.racer(), await race.racer()];
    const { context } = await race.launch(await race.event(357), [a, b]);
    await teamEscape.handle(context, a.login, escapePacket(a, values));
    return { a, timedOut: sentTo(b, 'XMPP_ResponseTypeEventTimingOut').length };
  };
  const escaped = await handled({ FinishReason: 518, BustedCount: 0 });
  assert.equal(escaped.timedOut, 1);
  assert.equal((await stored(escaped.a)).cash, 100);
  assert.ok(categories.at(-1)!.includes('EVENT'));
  assert.equal((await handled({ Rank: 2 })).timedOut, 0);
});
