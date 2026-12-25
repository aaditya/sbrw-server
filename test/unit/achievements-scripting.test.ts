import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AchievementCommerceContext, AchievementCustomizationContext } from '../../src/achievements/achievement-contexts.js';
import { AchievementTransaction } from '../../src/achievements/achievement-transaction.js';
import { scriptView } from '../../src/achievements/script-view.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import type { Product } from '../../src/database/schemas/product.js';

const engine = new ScriptingService();

test('a script sees its bindings', () => {
  assert.equal(engine.eval('1 + a', { a: 2 }), 3);
  assert.equal(engine.eval('typeof process', {}), 'undefined');
});

test('a broken or endless script throws', () => {
  assert.throws(() => engine.eval('1 +', {}));
  assert.throws(() => engine.eval('missing.x', {}));
  const started = performance.now();
  assert.throws(() => engine.eval('while (true) {}', {}), /timed out/);
  assert.ok(performance.now() - started < 1000);
});

test('one bindings object is one context', () => {
  const bindings: Record<string, unknown> = { a: 1 };
  engine.eval('var seen = a', bindings);
  bindings['a'] = 5;
  assert.equal(engine.eval('a + seen', bindings), 6);
  assert.equal(engine.eval('typeof seen', { a: 1 }), 'undefined');
});

test('a source is compiled once', () => {
  assert.equal(engine.compile('2 * 3'), engine.compile('2 * 3'));
});

const run = (script: string, bindings: Record<string, object>): unknown =>
  engine.eval(script, Object.fromEntries(Object.entries(bindings).map(([name, value]) => [name, scriptView(value)])));

test('rows and XML objects look like beans', () => {
  assert.equal(run('x.id == 232', { x: { _id: 232 } }), true);
  assert.equal(run('x.rank == 1 && x.getRank() == 1', { x: { Rank: 1 } }), true);
  assert.equal(run('x.getIsPrivate() || x.isPrivate || x.private', { x: { isPrivate: false } }), false);
  assert.equal(run('s.getLobby().getIsPrivate()', { s: { lobby: { isPrivate: true } } }), true);
  assert.equal(run('!!x.lobby', { x: { lobby: null } }), false);
  assert.equal(run('x.getExpirationDate() == null', { x: { expirationDate: null } }), true);
  assert.equal(run('x.getExpirationDate() == null', { x: {} }), true);
  assert.equal(run('list.map(function (e) { return e.id })[0]', { list: [{ _id: 4 }] }), 4);
});

test('a view keeps this, ignores assignments and leaves dates alone', () => {
  const target = { base: 2, twice() { return this.base * 2; }, when: new Date(0) };
  const view = scriptView(target);
  assert.equal(engine.eval('x.twice()', { x: view }), 4);
  engine.eval('x.base = 9', { x: view });
  assert.equal(target.base, 2);
  assert.equal(view.when, target.when);
});

// Copied from the seed.
const TRIGGER_1 =
  '(event.eventModeId == 4 || event.eventModeId == 9) && eventContext.arbitrationPacket.rank == 1 && ' +
  'event.carClassHash == -405837480 && !!eventSession.lobby && !eventSession.getLobby().getIsPrivate()';
const TRIGGER_67 =
  '(event.eventModeId == 4 || event.eventModeId == 9) && event.id != 232 && !!eventSession.lobby && ' +
  '!eventSession.getLobby().getIsPrivate() && (eventContext.arbitrationPacket.rank == 1 || ' +
  '(eventContext.arbitrationPacket.rank != 1 && personaAchievement.currentValue != 0))';
const VALUE_67 = '(personaAchievement.currentValue + 1) * +(eventContext.arbitrationPacket.rank == 1)';
const VALUE_13 = '(event.trackLength * eventContext.arbitrationPacket.fractionCompleted) * 1609.34';

const race = (rank: number, lobby: object | null, id = 1) => ({
  event: { _id: id, eventModeId: 4, carClassHash: -405837480, trackLength: 2.5 },
  eventContext: { arbitrationPacket: { Rank: rank, FractionCompleted: 1 } },
  eventSession: { lobby },
  personaAchievement: { currentValue: 3 },
});

test('the triggers and values of the seed', () => {
  const open = { isPrivate: false };
  assert.equal(run(TRIGGER_1, race(1, open)), true);
  assert.equal(run(TRIGGER_1, race(1, { isPrivate: true })), false);
  assert.equal(run(TRIGGER_1, race(1, null)), false);
  assert.equal(run(TRIGGER_1, race(2, open)), false);
  assert.equal(run(TRIGGER_67, race(1, open, 232)), false);
  assert.equal(run(VALUE_67, race(1, open)), 4);
  assert.equal(run(VALUE_67, race(2, open)), 0);
  assert.equal((run(VALUE_13, race(1, open)) as number).toFixed(2), '4023.35');
});

test('the commerce context', () => {
  assert.equal(new AchievementCommerceContext('CAR_PURCHASE').commerceTypeVal, 0);
  assert.equal(new AchievementCommerceContext('BUNDLE_PURCHASE').commerceTypeVal, 1);
});

test('the customization context numbers its types and counts parts by rarity', () => {
  const types = ['SKILLS', 'PERF', 'VINYLS', 'AFTERMARKET', 'PAINT'] as const;
  assert.deepEqual(types.map((type) => new AchievementCustomizationContext(type).typeVal), [0, 1, 2, 3, 4]);
  const context = new AchievementCustomizationContext('PERF');
  context.performancePartsAdded = [3, 4, null].map((rarity) => ({
    part: { PerformancePartAttribHash: 1 },
    productEntity: { rarity, subType: 'ppart_engine' } as Product,
  }));
  assert.equal(context.countPerfPartsWithRating(3), 1);
  assert.equal(context.countPerfPartsWithRating(3, false), 2);
  assert.equal(context.countPerfPartsWithRatingAndType(3, 'PPART_ENGINE'), 1);
  assert.equal(context.countPerfPartsWithRatingAndType(3, 'PPART_TIRES'), 0);
  assert.equal(run('ctx.typeVal == 1 && ctx.countPerfPartsWithRating(3) == 1', { ctx: context }), true);
  assert.throws(() => run('ctx.getPaintsAdded()', { ctx: context }), /not PAINT/);
});

test('a transaction is committed once', () => {
  const transaction = new AchievementTransaction(100);
  assert.throws(() => transaction.clear());
  transaction.add('EVENT', { a: 1 });
  transaction.add('EVENT', { a: 2 });
  assert.deepEqual(transaction.entries.get('EVENT'), [{ a: 1 }, { a: 2 }]);
  transaction.markCommitted();
  assert.equal(transaction.isCommitted, true);
  assert.throws(() => transaction.add('EVENT', {}));
  assert.throws(() => transaction.markCommitted());
  transaction.clear();
  assert.equal(transaction.entries.size, 0);
});
