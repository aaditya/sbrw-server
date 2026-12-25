import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getDifferences,
  samePaint,
  samePerformancePart,
  sameSkillModPart,
  sameVinyl,
  sameVisualPart,
} from '../../src/garage/list-differences.js';
import { details2NewEntity, entity2Trans, trans2Entity } from '../../src/garage/owned-car-converter.js';
import { pickWeighted } from '../../src/garage/pick-weighted.js';
import type { Car, Vinyl } from '../../src/database/schemas/car.js';
import type { CustomCarTrans, CustomVinylTrans, OwnedCarTrans } from '../../src/xml/schema.generated.js';
import { marshal, unmarshal } from '../../src/xml/xml.js';

const same = (a: number, b: number): boolean => a === b;

test('differences keep, add and remove', () => {
  assert.deepEqual(getDifferences([1, 2], [2, 3], same), { kept: [2], added: [3], removed: [1] });
});

test('differences count every copy (security ruling S1)', () => {
  assert.deepEqual(getDifferences([1], [1, 1], same), { kept: [1], added: [1], removed: [] });
  assert.deepEqual(getDifferences([1, 1], [1], same), { kept: [1], added: [], removed: [1] });
});

const vinyl: CustomVinylTrans = {
  Hash: 1, Hue1: 2, Hue2: 3, Hue3: 4, Hue4: 5, Layer: 6, Mir: true, Rot: 7, Sat1: 8, Sat2: 9, Sat3: 10, Sat4: 11,
  ScaleX: 12, ScaleY: 13, Shear: 14, TranX: 15, TranY: 16, Var1: 17, Var2: 18, Var3: 19, Var4: 20,
};

test('each kind of part has its own equality', () => {
  assert.equal(sameVisualPart({ PartHash: 1, SlotHash: 2 }, { PartHash: 1, SlotHash: 3 }), true);
  assert.equal(sameVisualPart({ PartHash: 1, SlotHash: 2 }, { PartHash: 4, SlotHash: 2 }), false);
  const paint = { Group: 1, Hue: 2, Sat: 3, Slot: 4, Var: 5 };
  assert.equal(samePaint(paint, { ...paint }), true);
  assert.equal(samePaint(paint, { ...paint, Var: 6 }), false);
  assert.equal(sameVinyl(vinyl, { ...vinyl }), true);
  assert.equal(sameVinyl(vinyl, { ...vinyl, ScaleX: 0 }), false);
  assert.equal(samePerformancePart({ PerformancePartAttribHash: 1 }, { PerformancePartAttribHash: 2 }), false);
  const skill = { IsFixed: false, SkillModPartAttribHash: 1 };
  assert.equal(sameSkillModPart(skill, { ...skill }), true);
  assert.equal(sameSkillModPart(skill, { ...skill, IsFixed: true }), false);
});

test('a weighted draw', () => {
  const weights = { a: 1, b: 0, c: 3 };
  const draw = (random: number) => pickWeighted(['a', 'b', 'c'] as const, (item) => weights[item], () => random);
  assert.equal(draw(0.5), 'c');
  assert.equal(draw(0), 'a');
  assert.equal(pickWeighted(['a', 'b'], () => null, () => 0.75), 'b');
  assert.equal(pickWeighted(['a', 'b'], () => 0, () => 0.75), 'a');
  assert.equal(pickWeighted(['a', 'b'], (item) => (item === 'a' ? 0 : 1), () => 0), 'b');
  assert.equal(pickWeighted([0.1, 0.2, 0], (weight) => weight, () => 0.9999999), 0.2);
  assert.throws(() => pickWeighted([], () => 1));
});

const storedVinyl: Vinyl = {
  hash: 1, hue1: 2, hue2: 3, hue3: 4, hue4: 5, layer: 6, mir: true, rot: 7, sat1: 8, sat2: 9, sat3: 10, sat4: 11,
  scalex: 12, scaley: 13, shear: 14, tranx: 15, trany: 16, var1: 17, var2: 18, var3: 19, var4: 20,
};

const car: Car = {
  _id: 7,
  personaId: 100,
  durability: 95,
  heat: 1,
  baseCar: 11,
  carClassHash: 12,
  level: 13,
  physicsProfileHash: 14,
  rating: 15,
  resalePrice: 16,
  rideHeightDrop: 17,
  skillModSlotCount: 5,
  version: 18,
  isPreset: true,
  name: 'scirocco',
  ownershipType: 'PresetCar',
  expirationDate: null,
  paints: [{ group: 1, hue: 2, sat: 3, slot: 4, var: 5 }],
  performanceParts: [{ performancePartAttribHash: 21 }],
  skillModParts: [{ isFixed: true, skillModPartAttribHash: 22 }],
  vinyls: [storedVinyl],
  visualParts: [{ partHash: 23, slotHash: 24 }],
};

test('a car goes to XML under the XML names', () => {
  const trans = entity2Trans(car);
  assert.equal(trans.Id, 7);
  assert.equal(trans.CustomCar?.Id, 7);
  assert.equal('ExpirationDate' in trans, false);
  assert.deepEqual(trans.CustomCar?.Vinyls?.CustomVinylTrans, [vinyl]);
  const xml = marshal('OwnedCarTrans', trans);
  assert.match(xml, /<TranX>15<\/TranX>/);
  assert.match(xml, /<IsFixed>true<\/IsFixed>/);
  const date = new Date('2026-01-02T03:04:05.000Z');
  assert.deepEqual(entity2Trans({ ...car, expirationDate: date }).ExpirationDate, date);
});

test('a car comes back from XML, keeping its ownership type', () => {
  const trans: OwnedCarTrans = unmarshal('OwnedCarTrans', marshal('OwnedCarTrans', entity2Trans(car)));
  const target: Partial<Car> = { ownershipType: 'CustomizedCar' };
  trans2Entity(trans, target);
  details2NewEntity(trans.CustomCar!, target);
  const { _id, personaId, expirationDate, ownershipType, ...rest } = car;
  assert.deepEqual(target, { ...rest, ownershipType: 'CustomizedCar' });
});

test('a car without lists has empty ones', () => {
  const target: Partial<Car> = {};
  details2NewEntity({} as CustomCarTrans, target);
  assert.deepEqual(target, { paints: [], performanceParts: [], skillModParts: [], vinyls: [], visualParts: [] });
});
