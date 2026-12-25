// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import type { Event } from '../../src/database/schemas/event.js';
import { readSeed } from '../../src/database/seed.js';
import { eventModeFromId } from '../../src/race/event-mode.js';
import { LegitRaceService, minimumRaceTimeMs } from '../../src/race/legit-race.service.js';
import type { SocialService } from '../../src/social/social.service.js';

const SPRINT = eventModeFromId(9);
const PURSUIT = eventModeFromId(12);
const TEAM_ESCAPE = eventModeFromId(24);
const context = { session: { _id: 7 }, event: { _id: 3, legitTime: 1000, trackLength: 5 } };
/** An event of 5 km where the operator set no time. */
const computed = { session: { _id: 7 }, event: { _id: 3, legitTime: 0, trackLength: 5 } };
const packet = { CarId: 11, HacksDetected: 0, FinishReason: 22 };

let reports: unknown[][];
let legit: LegitRaceService;

beforeEach(() => {
  reports = [];
  const social = { sendReport: async (...args: unknown[]) => void reports.push(args) };
  legit = new LegitRaceService(social as unknown as SocialService);
});

const check = (mode: typeof SPRINT | typeof PURSUIT | typeof TEAM_ESCAPE, values: object = {}, time = 1000) =>
  legit.isLegit(5, mode, { ...packet, ...values }, context, { serverTimeInMilliseconds: time }, true);

const race = (time: number, paid: boolean, on = computed) =>
  legit.isLegit(5, SPRINT, packet, on, { serverTimeInMilliseconds: time }, paid);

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

  test('without a time on the event, a paid result needs the computed minimum', async () => {
    assert.equal(await race(44_999, true), false);
    const text = 'Abnormal event time: 44999 (below minimum of 45000 on event 3; session 7)';
    assert.deepEqual(reports, [[0, 5, 3, text, 11, 0, 0]]);
    assert.equal(await race(45_000, true), true);
    assert.equal(reports.length, 1);
  });

  test('a quick result that is not paid anyway is not reported', async () => {
    assert.equal(await race(1, false), true);
    assert.deepEqual(reports, []);
  });

  test('the time on the event wins over the computed one, for every result', async () => {
    assert.equal(await race(1000, true, context), true);
    assert.equal(await race(999, false, context), false);
    const longer = { ...context, event: { ...context.event, legitTime: 60_000 } };
    assert.equal(await race(59_999, true, longer), false);
  });

  test('the computed minimum', () => {
    const minimum = (id: number, trackLength: number) => minimumRaceTimeMs(eventModeFromId(id), trackLength);
    // Sprint, circuit, drag and team escape: 9 s per km, at least 10 s.
    assert.deepEqual([9, 4, 19, 24].map((id) => minimum(id, 5)), [45_000, 45_000, 45_000, 45_000]);
    assert.deepEqual([minimum(9, 0.5), minimum(19, 0.85), minimum(9, 1.41085)], [10_000, 10_000, 12_698]);
    // Without a length.
    assert.deepEqual([9, 4, 19, 24, 12].map((id) => minimum(id, 0)), [45_000, 45_000, 10_000, 30_000, 30_000]);
    // A single player pursuit has no track to drive.
    assert.equal(minimum(12, 20), 30_000);
  });

  test('every enabled event of the seed has a minimum that a race can reach', () => {
    const events = (readSeed('events') as unknown as Event[]).filter((event) => event.isEnabled);
    for (const event of events) {
      const mode = eventModeFromId(event.eventModeId);
      if (mode.name !== 'MEETINGPLACE') {
        const minimum = minimumRaceTimeMs(mode, event.trackLength);
        // The longest, Palmont World Loop of 37.2 km, is at 335 s.
        assert.ok(minimum > 0 && minimum < 336_000, `event ${event._id}: ${minimum}`);
        if (event.rewardsTimeLimit > 0) {
          assert.ok(minimum < event.rewardsTimeLimit, `event ${event._id}: ${minimum} of ${event.rewardsTimeLimit}`);
        }
      }
    }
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
