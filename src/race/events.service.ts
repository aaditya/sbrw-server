// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable, Logger } from '@nestjs/common';
import { DriverPersonaService } from '../account/driver-persona.service.js';
import { ParameterService } from '../account/parameter.service.js';
import type { AchievementProgressionContext } from '../achievements/achievement-contexts.js';
import type { AchievementTransaction } from '../achievements/achievement-transaction.js';
import { AchievementService } from '../achievements/achievement.service.js';
import { Clock } from '../common/clock.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { randomInt32, toInt, wrapInt } from '../common/java-number.js';
import { localDate } from '../common/time.js';
import { Db, isDuplicateKey } from '../database/db.service.js';
import type { Persona } from '../database/schemas/persona.js';
import type { TreasureHuntConfig } from '../database/schemas/treasure-hunt-config.js';
import type { TreasureHunt } from '../database/schemas/treasure-hunt.js';
import type { User } from '../database/schemas/user.js';
import type { XmlInput } from '../xml/xml.js';
import { getPlayerLevelConst } from './reward-math.js';
import type { RewardVO } from './reward-vo.js';
import { RewardService } from './reward.service.js';

/** A bit for each of the 15 coins. */
const ALL_COINS = 32767;
const DAY_MS = 24 * 60 * 60_000;

/** A reward that is worked out but not paid yet. */
interface Reward {
  persona: Persona;
  hunt: TreasureHunt;
  config: TreasureHuntConfig;
  vo: RewardVO;
}

/** EventsBO: the daily treasure hunt. */
@Injectable()
export class EventsService {
  private readonly logger = new Logger('TreasureHunt');

  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly parameters: ParameterService,
    private readonly drivers: DriverPersonaService,
    private readonly rewards: RewardService,
    private readonly achievements: AchievementService,
  ) {}

  /** Today's hunt, started on the first call of the day. */
  async getTreasureHuntEventSession(personaId: number): Promise<XmlInput<'TreasureHuntEventSession'>> {
    const hunt = (await this.find(personaId)) ?? (await this.create(personaId));
    const today = this.today();
    if (hunt.thDate === today) {
      return toSession(hunt);
    }
    const renewed = await this.db.treasureHunts
      .findOneAndUpdate(
        { _id: personaId, thDate: hunt.thDate },
        {
          $set: {
            coinsCollected: 0,
            isStreakBroken: isStreakBroken(hunt, today),
            seed: randomInt32(),
            thDate: today,
            isCompleted: false,
          },
        },
        { returnDocument: 'after' },
      )
      .lean<TreasureHunt>();
    // null: another call started the day first.
    return toSession(renewed ?? (await this.require(personaId)));
  }

  /** coins: a bit for each coin found. The accolades with the last one, otherwise null. */
  async notifyCoinCollected(personaId: number, coins: number | null): Promise<XmlInput<'Accolades'> | null> {
    const hunt = await this.find(personaId);
    if (!hunt) {
      return null;
    }
    if (hunt.coinsCollected === ALL_COINS) {
      throw new EngineError(EngineErrorCode.SecurityKickedArbitration, true);
    }
    if (coins === null) {
      throw new Error('No coins were sent');
    }
    const difference = wrapInt(coins - hunt.coinsCollected);
    // At most one bit: one coin more, or none.
    if ((difference & (difference - 1)) !== 0) {
      throw new EngineError(EngineErrorCode.SecurityKickedArbitration, true);
    }
    const { matchedCount } = await this.db.treasureHunts.updateOne(
      { _id: personaId, coinsCollected: hunt.coinsCollected },
      { $set: { coinsCollected: coins } },
    );
    return matchedCount > 0 && coins === ALL_COINS ? this.accolades(personaId, true) : null;
  }

  /**
   * Pays a finished hunt once. A broken streak is only shown with the last coin (isCoinCollected), so that the
   * player can still revive it; asking again gives it up and pays day 1.
   */
  async accolades(personaId: number, isCoinCollected: boolean): Promise<XmlInput<'Accolades'>> {
    const persona = await this.db.personas.findById(personaId).lean<Persona>();
    const hunt = await this.find(personaId);
    if (!persona) {
      throw new Error(`No driver ${personaId}`);
    }
    if (!hunt) {
      throw new EngineError(EngineErrorCode.InvalidOperation, true);
    }
    if (hunt.coinsCollected !== ALL_COINS || hunt.isCompleted) {
      throw new EngineError(EngineErrorCode.SecurityKickedArbitration, true);
    }

    if (!hunt.isStreakBroken) {
      const reward = await this.prepare(persona, hunt, true);
      await this.claim(personaId, { seed: randomInt32(), streak: hunt.streak + 1 });
      return this.logged(personaId, async () => {
        const transaction = this.achievements.createTransaction(personaId);
        const { row, accolades } = await this.pay(reward, transaction);
        addStreakProgress(transaction, row, hunt.streak + 1);
        await this.achievements.commitTransactionSafely(row, transaction);
        return accolades;
      });
    }

    if (isCoinCollected) {
      const { vo, config } = await this.prepare(persona, hunt, false);
      return this.rewards.getTreasureHuntAccolades(persona, hunt, config, vo, false);
    }

    const restarted = { ...hunt, streak: 1, isStreakBroken: false };
    const reward = await this.prepare(persona, restarted, true);
    await this.claim(personaId, { streak: 1, isStreakBroken: false });
    return this.logged(personaId, async () => {
      const transaction = this.achievements.createTransaction(personaId);
      addStreakProgress(transaction, persona, 1);
      const { row, accolades } = await this.pay(reward, transaction);
      await this.achievements.commitTransactionSafely(row, transaction);
      return accolades;
    });
  }

  /** Everything that can fail because of the data, before anything is written. */
  private async prepare(persona: Persona, hunt: TreasureHunt, giveReward: boolean): Promise<Reward> {
    const config = await this.db.treasureHuntConfigs
      .findOne({ streak: { $lte: hunt.streak } })
      .sort({ streak: -1 })
      .lean<TreasureHuntConfig>();
    if (!config) {
      throw new EngineError(EngineErrorCode.UnspecifiedError, true);
    }
    const user = await this.db.users.findById(persona.userId).lean<User>().orFail();
    const vo = this.rewards.getRewardVO(persona, user);
    const { baseRep, baseCash, repMultiplier, cashMultiplier } = config;
    if (baseRep === null || baseCash === null || repMultiplier === null || cashMultiplier === null) {
      throw new Error(`Treasure hunt configuration ${config._id} is incomplete`);
    }
    const base = (value: number, name: 'REP' | 'CASH') => {
      const level = persona.level + this.parameters.getIntParam(`REWARD_${name}_BASELINE_LEVEL`, 0);
      const forHunt = Math.fround(
        getPlayerLevelConst(level, value) * Math.fround(this.parameters.getFloatParam(`TH_${name}_MULTIPLIER`)),
      );
      return Math.fround(forHunt * Math.fround(this.parameters.getFloatParam(`${name}_REWARD_MULTIPLIER`, 1)));
    };
    const rep = base(baseRep, 'REP');
    const cash = base(baseCash, 'CASH');
    if (giveReward) {
      const withDays = (value: number, perDay: number) =>
        toInt(Math.fround(value + Math.fround(Math.fround(perDay) * Math.fround(hunt.streak))));
      vo.baseRep = toInt(rep);
      vo.baseCash = toInt(cash);
      vo.add(withDays(rep, repMultiplier), withDays(cash, cashMultiplier), 'Base', 'None');
      await this.rewards.setSkillMultiplierReward(persona, vo, 'EXPLORER');
      await this.rewards.setAmplifierReward(persona, vo);
    }
    return { persona, hunt, config, vo };
  }

  private async pay({ persona, hunt, config, vo }: Reward, transaction: AchievementTransaction) {
    const row = await this.rewards.applyRaceReward(vo.rep, vo.cash, persona, false, transaction);
    return { row, accolades: await this.rewards.getTreasureHuntAccolades(row, hunt, config, vo, true) };
  }

  /** Marks today's hunt as paid. Only one caller gets through. */
  private async claim(personaId: number, values: Partial<TreasureHunt>): Promise<void> {
    const { matchedCount } = await this.db.treasureHunts.updateOne(
      { _id: personaId, coinsCollected: ALL_COINS, isCompleted: false },
      { $set: { ...values, thDate: this.today(), isCompleted: true } },
    );
    if (matchedCount === 0) {
      throw new EngineError(EngineErrorCode.SecurityKickedArbitration, true);
    }
  }

  /** After the claim nothing is tried again, so a failure is recorded. */
  private async logged<T>(personaId: number, payout: () => Promise<T>): Promise<T> {
    try {
      return await payout();
    } catch (error) {
      const stack = error instanceof Error ? error.stack : String(error);
      this.logger.error(`The treasure hunt of driver ${personaId} was claimed but not fully paid`, stack);
      throw error;
    }
  }

  private async create(personaId: number): Promise<TreasureHunt> {
    const persona = await this.db.personas.findById(personaId).lean<Persona>().orFail();
    try {
      await this.drivers.createThInformation(persona);
    } catch (error) {
      if (!isDuplicateKey(error)) {
        throw error;
      }
    }
    return this.require(personaId);
  }

  private find(personaId: number): Promise<TreasureHunt | null> {
    return this.db.treasureHunts.findById(personaId).lean<TreasureHunt>().exec();
  }

  private require(personaId: number): Promise<TreasureHunt> {
    return this.db.treasureHunts.findById(personaId).lean<TreasureHunt>().orFail().exec();
  }

  private today(): string {
    return localDate(this.clock.now());
  }
}

/** Two days or more since the last hunt, or one that was left unfinished. */
function isStreakBroken(hunt: TreasureHunt, today: string): boolean {
  if (hunt.thDate === null) {
    throw new Error(`The treasure hunt of driver ${hunt._id} has no date`);
  }
  // Both are plain dates, which Date.parse reads as midnight UTC.
  const days = (Date.parse(today) - Date.parse(hunt.thDate)) / DAY_MS;
  return days >= 2 || hunt.coinsCollected !== ALL_COINS;
}

function toSession(hunt: TreasureHunt): XmlInput<'TreasureHuntEventSession'> {
  return {
    CoinsCollected: hunt.coinsCollected,
    IsStreakBroken: hunt.isStreakBroken,
    NumCoins: hunt.numCoins,
    Seed: hunt.seed,
    Streak: hunt.streak,
  };
}

function addStreakProgress(transaction: AchievementTransaction, persona: Persona, streak: number): void {
  const progression: AchievementProgressionContext = {
    cash: 0,
    rep: 0,
    level: persona.level,
    score: persona.score,
    treasureStreak: streak,
    levelChanged: false,
    scoreChanged: false,
    treasureStreakChanged: true,
    inEvent: false,
  };
  transaction.add('PROGRESSION', { persona, progression });
}
