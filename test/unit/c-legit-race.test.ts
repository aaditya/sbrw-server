// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { eventModeFromId } from '../../src/race/event-mode.js';
import { LegitRaceService } from '../../src/race/legit-race.service.js';
import type { SocialService } from '../../src/social/social.service.js';

const SPRINT = eventModeFromId(9);
const PURSUIT = eventModeFromId(12);
const TEAM_ESCAPE = eventModeFromId(24);
const context = { session: { _id: 7 }, event: { _id: 3, legitTime: 1000 } };
const packet = { CarId: 11, HacksDetected: 0, FinishReason: 22 };

let reports: unknown[][];
let legit: LegitRaceService;

beforeEach(() => {
  reports = [];
  const social = { sendReport: async (...args: unknown[]) => void reports.push(args) };
  legit = new LegitRaceService(social as unknown as SocialService);
});

const check = (mode: typeof SPRINT | typeof PURSUIT | typeof TEAM_ESCAPE, values: object = {}, time = 1000) =>
  legit.isLegit(5, mode, { ...packet, ...values }, context, { serverTimeInMilliseconds: time });

describe('LegitRaceService', () => {
  test('a clean result', async () => {
    assert.equal(await check(SPRINT), true);
    assert.deepEqual(reports, []);
  });

  test('a race shorter than the minimum is reported', async () => {
    assert.equal(await check(SPRINT, {}, 999), false);
    const text = 'Abnormal event time: 999 (below minimum of 1000 on event 3; session 7)';
    assert.deepEqual(reports, [[0, 5, 3, text, 11, 0, 0]]);
  });

  test('detected hacks are reported', async () => {
    assert.equal(await check(SPRINT, { HacksDetected: 4 }), false);
    assert.deepEqual(reports, [[0, 5, 3, 'hacksDetected=4 (event 3; session 7)', 11, 0, 4]]);
  });

  test('a negative HacksDetected pays nothing', async () => {
    assert.equal(await check(SPRINT, { HacksDetected: -1 }), false);
    assert.deepEqual(reports, [[0, 5, 3, 'hacksDetected=-1 (event 3; session 7)', 11, 0, -1]]);
  });

  test('team escape: no more cops disabled than deployed, unless the race was not finished', async () => {
    const cops = { CopsDisabled: 3, CopsDeployed: 2 };
    assert.equal(await check(TEAM_ESCAPE, cops), false);
    assert.equal(await check(TEAM_ESCAPE, { ...cops, FinishReason: 8202 }), true);
    assert.equal(await check(TEAM_ESCAPE, { CopsDisabled: 2, CopsDeployed: 2 }), true);
    assert.deepEqual(reports, []);
  });

  test('pursuit: cops, and no infractions without speed', async () => {
    const still = { CopsDisabled: 0, CopsDeployed: 0, TopSpeed: 0 };
    assert.equal(await check(PURSUIT, { ...still, Infractions: 1 }), false);
    assert.equal(await check(PURSUIT, { ...still, Infractions: 0 }), true);
    assert.equal(await check(PURSUIT, { ...still, Infractions: 1, TopSpeed: 50 }), true);
    assert.equal(await check(PURSUIT, { ...still, Infractions: 0, CopsDisabled: 1 }), false);
    assert.equal(await check(PURSUIT, { ...still, Infractions: 1, FinishReason: 8202 }), true);
    assert.deepEqual(reports, []);
  });
});
