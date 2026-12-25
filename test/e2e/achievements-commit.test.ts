import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Logger } from '@nestjs/common';
import { AccountHooks } from '../../src/account/account-hooks.js';
import { AchievementCommerceContext } from '../../src/achievements/achievement-contexts.js';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import { scriptView } from '../../src/achievements/script-view.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import type { Achievement } from '../../src/database/schemas/achievement.js';
import type { CarClasses } from '../../src/database/schemas/car-classes.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import { marshal } from '../../src/xml/xml.js';
import type { XmlInput } from '../../src/xml/xml.js';
import { AchievementTestModule, insertAchievement, insertSeedAchievements } from '../support/achievement-fixtures.js';
import { insertPersona } from '../support/garage-fixtures.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

type Message = XmlInput<'XMPP_ResponseTypeAchievementsAwarded'>;

const messages: { personaId: number; message: Message }[] = [];
let server: TestApp;
let achievements: AchievementService;

before(async () => {
  server = await startTestApp({ seed: false, extra: [AchievementTestModule] });
  achievements = server.app.get(AchievementService, { strict: false });
  await insertSeedAchievements(server.db);
  await insertAchievement(server.db, { _id: 901, category: 'BROKEN', updateTrigger: '(', updateValue: '1' }, [[9010, 1, 7]]);
  await insertAchievement(server.db, { _id: 902, category: 'BROKEN', updateTrigger: 'true', updateValue: '0 / 0' }, [
    [9020, 1, 7],
  ]);
  await insertAchievement(server.db, { _id: 903, category: 'BROKEN', updateTrigger: 'true', updateValue: '1' }, [
    [9030, 1, 2],
  ]);
  await insertAchievement(server.db, { _id: 904, category: 'LOGIN', updateTrigger: 'persona.level > 0', updateValue: '1' }, [
    [9040, 5, 1],
  ]);
  await achievements.loadData();
  achievements.onAwarded((personaId, message) => messages.push({ personaId, message }));
});
after(() => server.close());

const rows = async (personaId: number) =>
  new Map(
    (await server.db.personaAchievements.find({ personaId }).lean()).map((row) => [
      row.achievementId,
      {
        currentValue: row.currentValue,
        canProgress: row.canProgress,
        states: row.ranks.map((rank) => rank.state),
      },
    ]),
  );

const score = async (personaId: number) => (await server.db.personas.findById(personaId).lean())!.score;

const win = (isPrivate = false) => ({
  event: { _id: 1, eventModeId: 4, carClassHash: -405837480 },
  eventContext: { arbitrationPacket: { Rank: 1 } },
  eventSession: { lobby: { isPrivate } },
});

function commit(persona: Persona, category: string, parameters: Record<string, unknown>): Promise<void> {
  const transaction = achievements.createTransaction(persona._id);
  transaction.add(category, parameters);
  return achievements.commitTransaction(persona, transaction);
}

async function driverWithWins(wins: number): Promise<Persona> {
  const persona = await insertPersona(server.db);
  await server.db.insert(server.db.personaAchievements, {
    personaId: persona._id,
    achievementId: 1,
    canProgress: true,
    currentValue: wins,
    ranks: [{ achievementRankId: 1, state: 'InProgress', achievedOn: null }],
  });
  return persona;
}

test('a sixth win completes the first rank and starts the second', async () => {
  const persona = await driverWithWins(5);
  await server.db.insert(server.db.personaBadges, { personaId: persona._id, slot: 0, badgeDefinitionId: 1 });
  await commit(persona, 'EVENT', win());
  assert.deepEqual((await rows(persona._id)).get(1), {
    currentValue: 6,
    canProgress: true,
    states: ['RewardWaiting', 'InProgress'],
  });
  assert.equal(await score(persona._id), 4);
  assert.equal(persona.score, 4);

  const sent = messages.filter((entry) => entry.personaId === persona._id);
  assert.equal(sent.length, 1);
  const xml = marshal('XMPP_ResponseTypeAchievementsAwarded', sent[0]!.message);
  for (const part of [
    '<AchievementDefinitionId>1</AchievementDefinitionId>',
    '<AchievementRankId>1</AchievementRankId>',
    '<Points>4</Points>',
    '<Clip>AchievementFlasherBase</Clip>',
    '<Name>name 1</Name>',
    '<Score>4</Score>',
    '<CurrentValue>6</CurrentValue>',
  ]) {
    assert.ok(xml.includes(part), `${part} in ${xml}`);
  }
  const badges = sent[0]!.message.AchievementsAwarded!.Badges!;
  assert.deepEqual(badges, [{ AchievementRankId: 1, BadgeDefinitionId: 1, IsRare: true, Rarity: 0, SlotId: 0 }]);
});

test('points for a rank are given once', async () => {
  const persona = await driverWithWins(4);
  await commit(persona, 'EVENT', win());
  assert.equal((await rows(persona._id)).get(1)!.currentValue, 5);
  assert.equal(await score(persona._id), 0);
  await commit(persona, 'EVENT', win());
  assert.equal((await rows(persona._id)).get(1)!.currentValue, 6);
  await commit(persona, 'EVENT', win());
  assert.equal((await rows(persona._id)).get(1)!.currentValue, 7);
  assert.equal(await score(persona._id), 4);
});

for (const [level, total] of [
  [60, 21],
  [1, 1],
] as const) {
  test(`the first car of a level ${level} driver ends at score ${total}`, async () => {
    const persona = await insertPersona(server.db, { level });
    await commit(persona, 'COMMERCE', {
      commerceCtx: new AchievementCommerceContext('CAR_PURCHASE', { manufactor: 'VOLKSWAGEN' } as CarClasses),
      ownedCar: { expirationDate: null },
    });
    const state = await rows(persona._id);
    assert.equal(await score(persona._id), total);
    assert.deepEqual(state.get(15), { currentValue: 1, canProgress: true, states: ['InProgress'] });
    assert.deepEqual(state.get(61), { currentValue: 1, canProgress: true, states: ['RewardWaiting', 'InProgress'] });
    assert.deepEqual(
      state.get(19),
      level === 60
        ? { currentValue: 45, canProgress: false, states: Array(5).fill('RewardWaiting') }
        : { currentValue: 1, canProgress: true, states: ['InProgress'] },
    );
    assert.deepEqual(state.get(20), { currentValue: total, canProgress: true, states: ['InProgress'] });
  });
}

test('a private race changes nothing and still sends the message', async () => {
  const persona = await insertPersona(server.db);
  await commit(persona, 'EVENT', win(true));
  assert.equal((await rows(persona._id)).size, 0);
  assert.equal(messages.filter((entry) => entry.personaId === persona._id).length, 1);
});

test('a broken script skips its achievement only', async (t) => {
  const errors = t.mock.method(Logger.prototype, 'error', () => {});
  const persona = await insertPersona(server.db);
  await commit(persona, 'BROKEN', {});
  const state = await rows(persona._id);
  assert.deepEqual([...state.keys()].filter((id) => id > 900), [903]);
  assert.equal(await score(persona._id), 2);
  assert.equal(errors.mock.callCount(), 2);
});

test('only the score of the driver is written', async () => {
  const persona = await driverWithWins(5);
  await server.db.personas.updateOne({ _id: persona._id }, { $set: { cash: 7 } });
  await commit(persona, 'EVENT', win());
  const stored = (await server.db.personas.findById(persona._id).lean())!;
  assert.deepEqual([stored.cash, stored.score], [7, 4]);
});

test('a transaction is committed once', async () => {
  const persona = await insertPersona(server.db);
  const transaction = achievements.createTransaction(persona._id);
  await achievements.commitTransaction(persona, transaction);
  await assert.rejects(achievements.commitTransaction(persona, transaction));
});

test('the safe commit logs a failure', async (t) => {
  const errors = t.mock.method(Logger.prototype, 'error', () => {});
  t.mock.method(server.db.personaAchievements, 'find', () => {
    throw new Error('database gone');
  });
  const persona = await insertPersona(server.db);
  await achievements.commitTransactionSafely(persona, achievements.createTransaction(persona._id));
  assert.equal(errors.mock.callCount(), 1);
});

test('a login is an achievement entry', async () => {
  const persona = await insertPersona(server.db);
  await server.app.get(AccountHooks).personaLogin(persona);
  assert.equal((await rows(persona._id)).get(904)!.currentValue, 1);
});

test('the scripts of the seed run', async (t) => {
  const seeded = await startTestApp({ seed: true });
  t.after(() => seeded.close());
  const scripted = (await seeded.db.achievements.find().lean<Achievement[]>()).filter((row) => row.updateTrigger);
  assert.equal(scripted.length, 60);
  const engine = new ScriptingService();
  const packet = {
    Rank: 1,
    FinishReason: 22,
    CostToState: 100,
    CopsDisabled: 1,
    RoadBlocksDodged: 1,
    SumOfJumpsDurationInMilliseconds: 1000,
    FractionCompleted: 1,
  };
  const typical: Record<string, Record<string, unknown>> = {
    EVENT: { ...win(), event: { ...win().event, trackLength: 2.5 }, eventContext: { arbitrationPacket: packet } },
    COMMERCE: {
      commerceCtx: new AchievementCommerceContext('CAR_PURCHASE', { manufactor: 'AUDI' } as CarClasses),
      ownedCar: { expirationDate: null },
    },
    PROGRESSION: {
      progression: { cash: 1, level: 2, score: 3, treasureStreak: 4, treasureStreakChanged: true },
    },
  };
  for (const row of scripted) {
    const bindings = Object.fromEntries(
      Object.entries({ ...typical[row.category!], personaAchievement: { currentValue: 0 } }).map(([name, value]) => [
        name,
        scriptView(value),
      ]),
    );
    assert.equal(typeof engine.eval(row.updateTrigger!, bindings), 'boolean', `trigger ${row._id}`);
    assert.ok(Number.isFinite(engine.eval(row.updateValue!, bindings)), `value ${row._id}`);
  }
});

// Last in the file: a listener cannot be taken away again.
test('a listener that fails does not fail the commit, and the others are still told', async (t) => {
  t.mock.method(Logger.prototype, 'error', () => {});
  const told: number[] = [];
  achievements.onAwarded(() => {
    throw new Error('the chat is broken');
  });
  achievements.onAwarded(async () => Promise.reject(new Error('so is this one')));
  achievements.onAwarded((personaId) => told.push(personaId));
  const persona = await driverWithWins(0);
  await commit(persona, 'EVENT', win());
  assert.deepEqual(told, [persona._id]);
});
