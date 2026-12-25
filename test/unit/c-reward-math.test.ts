// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { EventReward } from '../../src/database/schemas/event-reward.js';
import { CardDecks } from '../../src/race/card-decks.js';
import { eventModeFromId, OPEN_CLASS_HASH } from '../../src/race/event-mode.js';
import {
  addAmplifier,
  applyExp,
  getBaseReward,
  getPlayerLevelConst,
  getTimeConst,
  setMultiplierReward,
  setPerfectStartReward,
  setPursitParamReward,
  setRankReward,
  setTopSpeedReward,
  skillCash,
} from '../../src/race/reward-math.js';
import { RewardVO } from '../../src/race/reward-vo.js';
import type { EnumRewardCategory, EnumRewardType } from '../../src/xml/schema.generated.js';

/** The reward configuration of seed event 3, as the database stores it (not yet rounded to float). */
const route: EventReward = {
  _id: '3_generic',
  baseRepReward: 400,
  levelRepRewardMultiplier: 1,
  finalRepRewardMultiplier: 0.2,
  perfectStartRepMultiplier: 0,
  topSpeedRepMultiplier: 0,
  rank1RepMultiplier: 1,
  rank2RepMultiplier: 0.96,
  rank3RepMultiplier: 0.84,
  rank4RepMultiplier: 0.64,
  rank5RepMultiplier: 0.64,
  rank6RepMultiplier: 0.64,
  rank7RepMultiplier: 0.64,
  rank8RepMultiplier: 0.64,
  baseCashReward: 400,
  levelCashRewardMultiplier: 1,
  finalCashRewardMultiplier: 0.1,
  perfectStartCashMultiplier: 0,
  topSpeedCashMultiplier: 0,
  rank1CashMultiplier: 1,
  rank2CashMultiplier: 0.96,
  rank3CashMultiplier: 0.84,
  rank4CashMultiplier: 0.64,
  rank5CashMultiplier: 0.64,
  rank6CashMultiplier: 0.64,
  rank7CashMultiplier: 0.64,
  rank8CashMultiplier: 0.64,
  minTopSpeedTrigger: 10,
  rewardTableRank1Id: 1,
  rewardTableRank2Id: 2,
  rewardTableRank3Id: 3,
  rewardTableRank4Id: 4,
  rewardTableRank5Id: 4,
  rewardTableRank6Id: 4,
  rewardTableRank7Id: 4,
  rewardTableRank8Id: 4,
};

function withBase(base: number): RewardVO {
  const vo = new RewardVO(true, true);
  vo.baseRep = base;
  vo.baseCash = base;
  return vo;
}

type PartRow = [number, number, EnumRewardCategory | undefined, EnumRewardType | undefined];

function rows(vo: RewardVO): PartRow[] {
  return vo.parts.map((part) => [part.RepPart, part.TokenPart, part.RewardCategory, part.RewardType]);
}

/** R1 to R2 without skill and items: rank, perfect start, top speed, multiplier. */
function raceAtRank(rank: number): RewardVO {
  const vo = withBase(2000);
  setRankReward(route, rank, vo);
  setPerfectStartReward(route, 1, vo);
  setTopSpeedReward(route, 60, vo);
  setMultiplierReward(route, vo);
  return vo;
}

describe('base reward', () => {
  test('the time constant is capped at 1 and divides like a float', () => {
    assert.equal(getTimeConst(310000, 620000), 0.5);
    assert.equal(getTimeConst(3600000, 300000), 1);
    assert.equal(getTimeConst(5, 0), 1);
    assert.ok(Number.isNaN(getTimeConst(0, 0)));
    assert.equal(getBaseReward(400, 10, getTimeConst(0, 0), 1), 0);
  });

  test('R1: 400 at level 10 in twice the time limit is 2000', () => {
    const levelConst = getPlayerLevelConst(10, route.levelRepRewardMultiplier);
    assert.equal(levelConst, 10);
    assert.equal(getBaseReward(400, levelConst, 0.5, 1), 2000);
  });

  test('the level constant is a float product', () => {
    // 0.1f is 0.100000001490116; times 3 is 0.300000004470348, the nearest float to which is 0.3f.
    assert.equal(getPlayerLevelConst(3, 0.1), Math.fround(0.3));
  });
});

describe('reward parts', () => {
  test('R1: rank 1, without skill and items', () => {
    const vo = raceAtRank(1);

    assert.deepEqual(rows(vo), [
      [2000, 2000, 'Bonus', 'None'],
      [0, 0, 'Bonus', 'None'],
      [0, 0, 'Bonus', 'None'],
      [400, 0, 'Amplifier', 'RepAmplifier'],
      [0, 200, 'Amplifier', 'TokenAmplifier'],
    ]);
    assert.deepEqual([vo.rep, vo.cash], [2400, 2200]);
  });

  test('R2 and rank 3: float products that land on the whole number', () => {
    const second = raceAtRank(2);
    assert.deepEqual(rows(second)[0], [1920, 1920, 'Bonus', 'None']);
    assert.deepEqual([second.rep, second.cash], [2304, 2112]);
    assert.deepEqual(rows(raceAtRank(3))[0], [1680, 1680, 'Bonus', 'None']);
  });

  test('R2b: the part is truncated', () => {
    const vo = withBase(333);
    setRankReward(route, 4, vo);
    assert.deepEqual([vo.rep, vo.cash], [213, 213]);
  });

  test('a rank outside 1 to 8 pays nothing but is still listed', () => {
    const vo = withBase(2000);
    setRankReward(route, 9, vo);
    assert.deepEqual(rows(vo), [[0, 0, 'Bonus', 'None']]);
  });

  test('perfect start and top speed only when earned', () => {
    const config = { ...route, perfectStartRepMultiplier: 0.1, topSpeedCashMultiplier: 0.2 };
    const vo = withBase(2000);

    setPerfectStartReward(config, 0, vo);
    setTopSpeedReward(config, 9.5, vo);
    assert.deepEqual(rows(vo), []);

    setPerfectStartReward(config, 1, vo);
    setTopSpeedReward(config, 10, vo);
    assert.deepEqual(rows(vo), [
      [200, 0, 'Bonus', 'None'],
      [0, 400, 'Bonus', 'None'],
    ]);
  });

  test('R3: the skill sum is capped, then paid on the cash so far', () => {
    assert.equal(skillCash(2000, 42, 30), 600);
  });

  test('R4: the pursuit parts with the seed multipliers', () => {
    const vo = withBase(500);
    const values: [number, number, EnumRewardType][] = [
      [20, 0.025, 'CopCarsDeployed'],
      [8, 0.1, 'CopCarsDisabled'],
      [5, 0.05, 'CopCarsRammed'],
      [40000, 0.00005, 'CostToState'],
      [300000, 0, 'PursuitLength'],
      [3, 0.2, 'HeatLevel'],
      [12, 0.001, 'Infractions'],
      [2, 0.2, 'RoadblocksDodged'],
      [1, 0.3, 'SpikeStripsDodged'],
    ];

    for (const [value, multiplier, type] of values) {
      setPursitParamReward(value, multiplier, multiplier, type, vo);
    }

    assert.deepEqual(
      rows(vo),
      [250, 400, 125, 1000, 0, 300, 6, 200, 150].map((part, i) => [part, part, 'Pursuit', values[i]?.[2]]),
    );
    assert.deepEqual([vo.rep, vo.cash], [2431, 2431]);
  });
});

describe('amplifiers', () => {
  const amplifier = (ampType: string | null) => ({ ampType, cashMultiplier: 2, repMultiplier: 2 });

  test('a cash amplifier doubles the cash, a rep amplifier the rep, others add nothing', () => {
    const vo = withBase(0);
    vo.add(2400, 2200, 'Bonus', 'None');

    addAmplifier(amplifier('CASH'), vo);
    addAmplifier(amplifier('REP'), vo);
    addAmplifier(amplifier('INSURANCE'), vo);

    assert.deepEqual(rows(vo).slice(1), [
      [0, 2200, 'Amplifier', 'TokenAmplifier'],
      [2400, 0, 'Amplifier', 'RepAmplifier'],
    ]);
  });

  test('an amplifier without its type or multiplier is an error', () => {
    const vo = withBase(0);
    assert.throws(() => addAmplifier(amplifier(null), vo));
    assert.throws(() => addAmplifier({ ampType: 'CASH', cashMultiplier: null, repMultiplier: 2 }, vo));
    assert.throws(() => addAmplifier({ ampType: 'REP', cashMultiplier: 2, repMultiplier: null }, vo));
    assert.deepEqual(rows(vo), []);
  });
});

describe('RewardVO', () => {
  test('economy off zeroes cash, reputation off zeroes rep, and the part is still listed', () => {
    const noCash = new RewardVO(false, true);
    noCash.add(10, 20, 'Bonus', 'None');
    assert.deepEqual(rows(noCash), [[10, 0, 'Bonus', 'None']]);
    assert.deepEqual([noCash.rep, noCash.cash], [10, 0]);

    const noRep = new RewardVO(true, false);
    noRep.add(10, 20, 'Bonus', 'None');
    assert.deepEqual(rows(noRep), [[0, 20, 'Bonus', 'None']]);
    assert.deepEqual([noRep.rep, noRep.cash], [0, 20]);
  });
});

describe('applyExp', () => {
  // levelReps of the seed, levels 1 to 4 and 10 to 11.
  const table = new Map([
    [1, 150],
    [2, 518],
    [3, 1132],
    [4, 2017],
    [10, 14865],
    [11, 18621],
  ]);
  const expToNext = (level: number): number => {
    const exp = table.get(level);
    assert.ok(exp !== undefined, `no level ${level}`);
    return exp;
  };

  test('R6: one level up keeps the rest', () => {
    assert.deepEqual(applyExp(10, 14000, 2400, 60, expToNext), {
      level: 11,
      repAtCurrentLevel: 1535,
      levelChanged: true,
    });
  });

  test("R7: the same gain is counted again for every further level, as in Java's loop", () => {
    assert.deepEqual(applyExp(1, 0, 700, 60, expToNext), { level: 4, repAtCurrentLevel: 300, levelChanged: true });
  });

  test('stops at the maximum level', () => {
    assert.deepEqual(applyExp(59, 0, 1000, 60, () => 100), { level: 60, repAtCurrentLevel: 900, levelChanged: true });
    assert.deepEqual(applyExp(60, 5, 1000, 60, () => 100), { level: 60, repAtCurrentLevel: 5, levelChanged: false });
  });

  test('a gain that reaches no new level is added up', () => {
    assert.deepEqual(applyExp(10, 100, 200, 60, expToNext), { level: 10, repAtCurrentLevel: 300, levelChanged: false });
  });
});

describe('card decks and event modes', () => {
  test('a deck for each rank', () => {
    assert.deepEqual(
      [0, 1, 2, 3, 4].map((rank) => CardDecks.forRank(rank)),
      ['LD_CARD_SPECIAL_GOLD', 'LD_CARD_GOLD', 'LD_CARD_SILVER', 'LD_CARD_BRONZE', 'LD_CARD_BLUE'],
    );
  });

  test('event modes by id', () => {
    assert.deepEqual(
      [9, 4, 19, 12, 24, 22].map((id) => eventModeFromId(id).name),
      ['SPRINT', 'CIRCUIT', 'DRAG', 'PURSUIT_SP', 'PURSUIT_MP', 'MEETINGPLACE'],
    );
    assert.throws(
      () => eventModeFromId(5),
      (error: unknown) => error instanceof EngineError && error.code === EngineErrorCode.UnspecifiedError && error.fatal,
    );
    assert.equal(OPEN_CLASS_HASH, 607077938);
  });
});

test('a limit cuts every part to the room that is left, so the parts still add up', () => {
  const vo = new RewardVO(true, true);
  vo.limit = 100;
  for (const [rep, cash] of [[60, 30], [60, 30], [60, 30], [-5, 2_147_483_647], [Infinity, NaN]] as const) {
    vo.add(rep, cash, 'Pursuit', 'None');
  }
  assert.deepEqual(vo.parts.map((part) => [part.RepPart, part.TokenPart]), [
    [60, 30],
    [40, 30],
    [0, 30],
    [0, 10],
    [0, 0],
  ]);
  assert.deepEqual([vo.rep, vo.cash], [100, 100]);
});
