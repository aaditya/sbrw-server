// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Module } from '@nestjs/common';
import { AchievementService, BadgeSource } from '../../src/achievements/achievement.service.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import type { Db } from '../../src/database/db.service.js';
import type { Achievement } from '../../src/database/schemas/achievement.js';

/** A driver without badges, in place of area A's DriverPersonaService. */
@Module({
  providers: [
    AchievementService,
    ScriptingService,
    { provide: BadgeSource, useValue: { getBadges: async () => ({ BadgePacket: [{ BadgeDefinitionId: 30 }] }) } },
  ],
})
export class AchievementTestModule {}

/** One achievement with its ranks as [id, threshold, points], and its badge. */
export async function insertAchievement(
  db: Db,
  values: Partial<Achievement> & { _id: number },
  ranks: [number, number, number][],
): Promise<void> {
  await db.badgeDefinitions.create({ _id: values._id, name: `name ${values._id}`, description: 'd', icon: 'i' });
  await db.achievements.create({
    badgeDefinitionId: values._id,
    autoUpdate: true,
    visible: true,
    shouldOverwriteProgress: false,
    statConversion: 'None',
    ...values,
  });
  await db.achievementRanks.create(
    ranks.map(([_id, thresholdValue, points], index) => ({
      _id,
      achievementId: values._id,
      rank: index + 1,
      thresholdValue,
      points,
      rarity: 0,
    })),
  );
}

/** Rows 1, 15, 19, 20 and 61 of the seed. */
export async function insertSeedAchievements(db: Db): Promise<void> {
  await insertAchievement(
    db,
    {
      _id: 1,
      category: 'EVENT',
      updateTrigger:
        '(event.eventModeId == 4 || event.eventModeId == 9) && eventContext.arbitrationPacket.rank == 1 && ' +
        'event.carClassHash == -405837480 && !!eventSession.lobby && !eventSession.getLobby().getIsPrivate()',
      updateValue: '1',
    },
    [[1, 6, 4], [2, 30, 4], [3, 90, 4], [4, 150, 4], [5, 240, 4]],
  );
  await insertAchievement(
    db,
    {
      _id: 15,
      category: 'COMMERCE',
      updateTrigger: 'commerceCtx.commerceTypeVal == 0 && ownedCar.getExpirationDate() == null',
      updateValue: '1',
    },
    [[71, 2, 5], [72, 5, 5], [73, 15, 5], [74, 45, 5], [75, 90, 5]],
  );
  await insertAchievement(
    db,
    {
      _id: 19,
      category: 'PROGRESSION',
      updateTrigger: 'personaAchievement.currentValue != progression.level',
      updateValue: 'progression.level',
      shouldOverwriteProgress: true,
    },
    [[91, 5, 4], [92, 15, 4], [93, 25, 4], [94, 35, 4], [95, 45, 4]],
  );
  await insertAchievement(
    db,
    {
      _id: 20,
      category: 'PROGRESSION',
      updateTrigger: 'personaAchievement.currentValue != progression.score',
      updateValue: 'progression.score',
      shouldOverwriteProgress: true,
    },
    [[96, 100, 0], [97, 200, 0], [98, 300, 0], [99, 400, 0], [100, 500, 0]],
  );
  await insertAchievement(
    db,
    {
      _id: 61,
      category: 'COMMERCE',
      updateTrigger:
        'commerceCtx.commerceTypeVal == 0 && commerceCtx.carClassesEntity.manufactor == "VOLKSWAGEN" && ' +
        'ownedCar.getExpirationDate() == null',
      updateValue: '1',
    },
    [[301, 1, 1], [302, 4, 1], [303, 9, 1]],
  );
}
