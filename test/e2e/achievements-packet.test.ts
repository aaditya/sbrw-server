import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import { marshal } from '../../src/xml/xml.js';
import { AchievementTestModule, insertAchievement } from '../support/achievement-fixtures.js';
import { FakeClock } from '../support/fake-clock.js';
import { insertPersona } from '../support/garage-fixtures.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

const clock = new FakeClock();
let server: TestApp;
let achievements: AchievementService;

before(async () => {
  server = await startTestApp({ seed: false, extra: [AchievementTestModule], clock });
  achievements = server.app.get(AchievementService, { strict: false });
  await insertAchievement(server.db, { _id: 5, progressText: 'TEXT', category: 'EVENT' }, [
    [51, 1, 3],
    [52, 2, 3],
  ]);
  await achievements.loadData();
});
after(() => server.close());

const ranksOf = async (personaId: number) => {
  const packet = await achievements.loadAll(personaId);
  return packet.Definitions!.AchievementDefinitionPacket![0]!.AchievementRanks!.AchievementRankPacket!;
};

test('a driver without progress sees the first rank in progress', async () => {
  const persona = await insertPersona(server.db);
  const packet = await achievements.loadAll(persona._id);
  const [definition] = packet.Definitions!.AchievementDefinitionPacket!;
  assert.deepEqual(
    [definition!.CanProgress, definition!.CurrentValue, definition!.ProgressText, definition!.IsVisible],
    [true, 0, 'TEXT', true],
  );
  assert.deepEqual(
    (await ranksOf(persona._id)).map((rank) => [rank.State, rank.AchievedOn]),
    [
      ['InProgress', '0001-01-01T00:00:00'],
      ['Locked', '0001-01-01T00:00:00'],
    ],
  );
  assert.equal(packet.Badges!.BadgeDefinitionPacket![0]!.Name, 'name 5');
  assert.match(marshal('AchievementsPacket', packet), /<AchievementRankId>51<\/AchievementRankId>/);
});

test('stored states are sent, with the date on a 12-hour clock', async () => {
  const persona = await insertPersona(server.db);
  await server.db.insert(server.db.personaAchievements, {
    personaId: persona._id,
    achievementId: 5,
    canProgress: false,
    currentValue: 2,
    ranks: [
      { achievementRankId: 51, state: 'Completed', achievedOn: new Date(2026, 0, 2, 15, 4, 5) },
      { achievementRankId: 52, state: 'RewardWaiting', achievedOn: new Date(2026, 0, 2, 0, 4, 5) },
    ],
  });
  assert.deepEqual(
    (await ranksOf(persona._id)).map((rank) => [rank.State, rank.AchievedOn]),
    [
      ['Completed', '2026-01-02T03:04:05'],
      ['RewardWaiting', '2026-01-02T12:04:05'],
    ],
  );
});

test('there is no packet without an active driver', async () => {
  await assert.rejects(achievements.loadAll(0), (error: EngineError) => {
    assert.equal(error.code, EngineErrorCode.FailedSessionSecurityPolicy);
    assert.equal(error.fatal, true);
    return true;
  });
});

test('rarity is refreshed every half hour, in the database and in the packet', async () => {
  await server.db.personas.deleteMany({});
  await server.db.personaAchievements.deleteMany({});
  const [first] = await Promise.all(Array.from({ length: 4 }, () => insertPersona(server.db)));
  await server.db.insert(server.db.personaAchievements, {
    personaId: first!._id,
    achievementId: 5,
    ranks: [{ achievementRankId: 51, state: 'RewardWaiting', achievedOn: clock.now() }],
  });
  await clock.advance(1_800_000);
  assert.equal((await server.db.achievementRanks.findById(51).lean())!.rarity, 0.25);
  assert.equal((await server.db.achievementRanks.findById(52).lean())!.rarity, 0);
  assert.deepEqual(
    (await ranksOf(first!._id)).map((rank) => [rank.Rarity, rank.IsRare]),
    [
      [0.25, false],
      [0, true],
    ],
  );
});

test('without drivers no rarity is written', async (t) => {
  await server.db.personas.deleteMany({});
  const write = t.mock.method(server.db.achievementRanks, 'bulkWrite');
  await achievements.updateRankRarities();
  assert.equal(write.mock.callCount(), 0);
});
