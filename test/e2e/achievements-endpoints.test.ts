import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Logger, Module } from '@nestjs/common';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { AchievementRewardService } from '../../src/achievements/achievement-reward.service.js';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import { AchievementsController } from '../../src/achievements/achievements.controller.js';
import { BadgesController } from '../../src/achievements/badges.controller.js';
import { ReloadAchievementsController } from '../../src/achievements/reload-achievements.controller.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import { EngineErrorCode } from '../../src/common/engine-error.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import { CarDamageService } from '../../src/garage/car-damage.service.js';
import { CarGrantService } from '../../src/garage/car-grant.service.js';
import { CarSlotService } from '../../src/garage/car-slot.service.js';
import { InventoryService } from '../../src/garage/inventory.service.js';
import { ItemRewardService } from '../../src/garage/item-reward.service.js';
import { PerformanceService } from '../../src/garage/performance.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import { unmarshal } from '../../src/xml/xml.js';
import { insertAchievement } from '../support/achievement-fixtures.js';
import { insertPersona } from '../support/garage-fixtures.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

@Module({
  controllers: [AchievementsController, BadgesController, ReloadAchievementsController],
  providers: [
    AchievementRewardService,
    AchievementService,
    CarDamageService,
    CarGrantService,
    CarSlotService,
    InventoryService,
    ItemRewardService,
    PerformanceService,
    ProductService,
    ScriptingService,
  ],
})
class TestModule {}

const TOKEN = 'a-token-of-sixteen-characters';

let server: TestApp;
let redeemer: AchievementRewardService;

before(async () => {
  server = await startTestApp({ seed: false, extra: [TestModule], env: { ADMIN_TOKEN: TOKEN } });
  redeemer = server.app.get(AchievementRewardService, { strict: false });
  await insertAchievement(server.db, { _id: 70, category: 'EVENT', progressText: 'before' }, [
    [700, 1, 1],
    [701, 2, 1],
    [702, 3, 1],
  ]);
  await server.db.achievementRanks.updateOne(
    { _id: 700 },
    { $set: { rewardDescription: 'CASH', rewardVisualStyle: 'style' } },
  );
  await server.db.achievementRanks.updateOne({ _id: 701 }, { $set: { rewardDescription: 'BROKEN' } });
  await server.db.insert(server.db.achievementRewards, {
    internalRewardDescription: 'CASH',
    rewardScript: 'generator.cashReward(100000)',
  });
  await server.db.insert(server.db.achievementRewards, { internalRewardDescription: 'BROKEN', rewardScript: 'e' });
  await server.app.get(AchievementService, { strict: false }).loadData();
});
after(() => server.close());

/** A driver with a session, playing that driver unless active is false. */
async function player(active = true) {
  const { userId, headers } = await server.signUp();
  const persona = await insertPersona(server.db, { userId });
  if (active) {
    const session = server.app.get(TokenSessionService).findByUserId(userId)!;
    session.allowedPersonaIds.add(persona._id);
    session.activePersonaId = persona._id;
  }
  return { persona, headers };
}

async function earn(persona: Persona, states: Record<number, 'Locked' | 'RewardWaiting'>): Promise<void> {
  await server.db.insert(server.db.personaAchievements, {
    personaId: persona._id,
    achievementId: 70,
    canProgress: true,
    currentValue: 1,
    ranks: Object.entries(states).map(([id, state]) => ({
      achievementRankId: Number(id),
      state,
      achievedOn: null,
    })),
  });
}

const cashOf = async (persona: Persona) => (await server.db.personas.findById(persona._id).lean())!.cash;
const statesOf = async (persona: Persona) =>
  (await server.db.personaAchievements.findOne({ personaId: persona._id }).lean())!.ranks.map((rank) => rank.state);

const redeem = (headers: Record<string, string>, rank: number | string) =>
  server.request('GET', `/achievements/redeemreward?achievementRankId=${rank}`, { headers });

const assertError = (answer: { status: number; body: string }, code: EngineErrorCode) => {
  assert.equal(answer.status, 503, answer.body);
  assert.ok(answer.body.includes(`<ErrorCode>${code}</ErrorCode>`), answer.body);
};

test('a reward is paid once', async (t) => {
  t.mock.method(Logger.prototype, 'error', () => {});
  const { persona, headers } = await player();
  await earn(persona, { 700: 'RewardWaiting', 702: 'Locked' });
  const answer = await redeem(headers, 700);
  assert.equal(answer.status, 200, answer.body);
  const rewards = unmarshal('AchievementRewards', answer.body);
  assert.equal(rewards.Status, 'Success');
  assert.equal(rewards.AchievementRankId, 700);
  assert.equal(rewards.VisualStyle, 'style');
  assert.deepEqual(rewards.Wallets!.WalletTrans, [{ Balance: 200_000, Currency: 'CASH' }]);
  assert.equal(rewards.CommerceItems!.CommerceItemTrans[0]!.Title, 'LB_CASH,100000');
  assert.deepEqual(await statesOf(persona), ['Completed', 'Locked']);
  for (const rank of [700, 702, 999]) {
    assert.equal((await redeem(headers, rank)).status, 503);
  }
  assert.equal(await cashOf(persona), 200_000);
});

test('two redeems at once pay once', async (t) => {
  t.mock.method(Logger.prototype, 'error', () => {});
  const { persona } = await player();
  await earn(persona, { 700: 'RewardWaiting' });
  const results = await Promise.allSettled([
    redeemer.redeemReward(persona._id, 700),
    redeemer.redeemReward(persona._id, 700),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(await cashOf(persona), 200_000);
});

test('a reward that cannot be given keeps waiting', async (t) => {
  t.mock.method(Logger.prototype, 'error', () => {});
  const { persona } = await player();
  await earn(persona, { 700: 'RewardWaiting', 701: 'RewardWaiting' });
  await assert.rejects(redeemer.redeemReward(persona._id, 701));
  const rewards = server.app.get(ItemRewardService, { strict: false });
  t.mock.method(rewards, 'grantRewards', async () => {
    throw new Error('the database is gone');
  });
  await assert.rejects(redeemer.redeemReward(persona._id, 700), /the database is gone/);
  assert.deepEqual(await statesOf(persona), ['RewardWaiting', 'RewardWaiting']);
});

test('loadall and badges/set need a driver and a session', async () => {
  const { headers } = await player(false);
  assertError(
    await server.request('GET', '/achievements/loadall', { headers }),
    EngineErrorCode.FailedSessionSecurityPolicy,
  );
  assertError(
    await server.request('PUT', '/badges/set', { headers, body: '<BadgeBundle/>' }),
    EngineErrorCode.FailedSessionSecurityPolicy,
  );
  assert.equal((await server.request('GET', '/achievements/loadall')).status, 401);
  assert.equal((await redeem({}, 700)).status, 401);
  assert.equal((await server.request('PUT', '/badges/set', { body: '<BadgeBundle/>' })).status, 401);
});

test('badges are set', async () => {
  const { persona, headers } = await player();
  const body =
    '<BadgeBundle><Badges><BadgeInput><BadgeDefinitionId>70</BadgeDefinitionId><SlotId>1</SlotId></BadgeInput>' +
    '</Badges></BadgeBundle>';
  const answer = await server.request('PUT', '/badges/set', { headers, body });
  assert.deepEqual([answer.status, answer.body], [200, '']);
  const badges = await server.db.personaBadges.find({ personaId: persona._id }).lean();
  assert.deepEqual(badges.map((badge) => [badge.slot, badge.badgeDefinitionId]), [[1, 70]]);
});

test('reloading the achievements', async () => {
  const { headers } = await player();
  const reload = (adminAuth: string) => server.request('POST', '/ReloadAchievements', { form: { adminAuth } });
  await server.db.achievements.updateOne({ _id: 70 }, { $set: { progressText: 'after' } });
  const wrong = await reload('wrong');
  assert.deepEqual([wrong.status, wrong.body], [200, 'ERROR! invalid admin token']);
  assert.match(wrong.headers.get('content-type')!, /text\/html/);
  assert.match((await server.request('GET', '/achievements/loadall', { headers })).body, />before</);
  assert.equal((await reload(TOKEN)).body, 'SUCCESS! reloaded achievements data');
  assert.match((await server.request('GET', '/achievements/loadall', { headers })).body, />after</);
});

test('reloading without ADMIN_TOKEN is refused', async (t) => {
  const open = await startTestApp({ seed: false, extra: [TestModule] });
  t.after(() => open.close());
  const answer = await open.request('POST', '/ReloadAchievements', { form: { adminAuth: TOKEN } });
  assert.equal(answer.body, 'ERROR! no admin token set in DB');
});
