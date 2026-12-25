// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
// The arithmetic of RewardBO. Java computes in float, so every step is rounded with Math.fround, in Java's order,
// and every (int) cast is toInt. The stored multipliers are doubles and are rounded here.
import { toInt } from '../common/java-number.js';
import type { Amplifier } from '../database/schemas/amplifier.js';
import type { EventReward } from '../database/schemas/event-reward.js';
import type { EnumRewardType } from '../xml/schema.generated.js';
import type { RewardVO } from './reward-vo.js';

const f = Math.fround;

export function getPlayerLevelConst(level: number, multiplier: number): number {
  return f(f(multiplier) * f(level));
}

export function getTimeConst(legitTime: number, routeTime: number): number {
  return Math.min(f(f(legitTime) / f(routeTime)), 1);
}

export function getBaseReward(
  baseReward: number,
  playerLevelConst: number,
  timeConst: number,
  globalMultiplier: number,
): number {
  return toInt(f(f(f(f(baseReward) * f(playerLevelConst)) * f(timeConst)) * f(globalMultiplier)));
}

/** base * multiplier as Java's (int) of a float product. */
function share(base: number, multiplier: number): number {
  return toInt(f(f(base) * f(multiplier)));
}

export function setTopSpeedReward(config: EventReward, topSpeed: number, vo: RewardVO): void {
  if (f(topSpeed) >= f(config.minTopSpeedTrigger)) {
    vo.add(
      share(vo.baseRep, config.topSpeedRepMultiplier),
      share(vo.baseCash, config.topSpeedCashMultiplier),
      'Bonus',
      'None',
    );
  }
}

export function setPerfectStartReward(config: EventReward, perfectStart: number, vo: RewardVO): void {
  if (perfectStart === 1) {
    vo.add(
      share(vo.baseRep, config.perfectStartRepMultiplier),
      share(vo.baseCash, config.perfectStartCashMultiplier),
      'Bonus',
      'None',
    );
  }
}

export function setRankReward(config: EventReward, rank: number, vo: RewardVO): void {
  const multipliers: [number, number][] = [
    [config.rank1RepMultiplier, config.rank1CashMultiplier],
    [config.rank2RepMultiplier, config.rank2CashMultiplier],
    [config.rank3RepMultiplier, config.rank3CashMultiplier],
    [config.rank4RepMultiplier, config.rank4CashMultiplier],
    [config.rank5RepMultiplier, config.rank5CashMultiplier],
    [config.rank6RepMultiplier, config.rank6CashMultiplier],
    [config.rank7RepMultiplier, config.rank7CashMultiplier],
    [config.rank8RepMultiplier, config.rank8CashMultiplier],
  ];
  const [rep, cash] = multipliers[rank - 1] ?? [0, 0];
  vo.add(share(vo.baseRep, rep), share(vo.baseCash, cash), 'Bonus', 'None');
}

export function setMultiplierReward(config: EventReward, vo: RewardVO): void {
  // Both are read before the first part is added.
  const rep = share(vo.rep, config.finalRepRewardMultiplier);
  const cash = share(vo.cash, config.finalCashRewardMultiplier);
  vo.add(rep, 0, 'Amplifier', 'RepAmplifier');
  vo.add(0, cash, 'Amplifier', 'TokenAmplifier');
}

export function setPursitParamReward(
  value: number,
  repMultiplier: number,
  cashMultiplier: number,
  type: EnumRewardType,
  vo: RewardVO,
): void {
  const rep = share(f(f(vo.baseRep) * f(value)), repMultiplier);
  const cash = share(f(f(vo.baseCash) * f(value)), cashMultiplier);
  vo.add(rep, cash, 'Pursuit', type);
}

/** What an amplifier item adds on top of the total so far. */
function extra(total: number, multiplier: number | null): number {
  if (multiplier === null) {
    throw new Error('The amplifier has no multiplier');
  }
  return toInt(f(f(f(total) * f(multiplier)) - f(total)));
}

export function addAmplifier(
  amplifier: Pick<Amplifier, 'ampType' | 'cashMultiplier' | 'repMultiplier'>,
  vo: RewardVO,
): void {
  switch (amplifier.ampType) {
    case 'CASH':
      vo.add(0, extra(vo.cash, amplifier.cashMultiplier), 'Amplifier', 'TokenAmplifier');
      break;
    case 'REP':
      vo.add(extra(vo.rep, amplifier.repMultiplier), 0, 'Amplifier', 'RepAmplifier');
      break;
    case null:
      throw new Error('The amplifier has no type');
  }
}

/** The cash the skill mods add: skillSum percent of cash, at most maxSkill percent. */
export function skillCash(cash: number, skillSum: number, maxSkill: number): number {
  return share(cash, f(Math.min(f(maxSkill), f(skillSum)) / 100));
}

export interface LevelProgress {
  level: number;
  repAtCurrentLevel: number;
  levelChanged: boolean;
}

/**
 * The level part of applyRaceReward. A driver at the maximum level gains nothing, so the caller must not add rep then
 * either. expToNext throws for a level without a row.
 */
export function applyExp(
  level: number,
  repAtCurrentLevel: number,
  exp: number,
  maxLevel: number,
  expToNext: (level: number) => number,
): LevelProgress {
  const progress: LevelProgress = { level, repAtCurrentLevel, levelChanged: false };
  if (level >= maxLevel) {
    return progress;
  }
  let needed = expToNext(level);
  let total = repAtCurrentLevel + exp;
  if (total < needed) {
    progress.repAtCurrentLevel = total;
    return progress;
  }
  progress.levelChanged = true;
  do {
    progress.level += 1;
    progress.repAtCurrentLevel = total - needed;
    needed = expToNext(progress.level);
    // Deliberate: Java adds the whole gain again for every further level.
    total = progress.repAtCurrentLevel + exp;
  } while (total >= needed && progress.level < maxLevel);
  return progress;
}
