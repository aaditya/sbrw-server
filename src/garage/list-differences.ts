// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import type {
  CustomPaintTrans,
  CustomVinylTrans,
  PerformancePartTrans,
  SkillModPartTrans,
  VisualPartTrans,
} from '../xml/schema.generated.js';

export interface Differences<T> {
  kept: T[];
  added: T[];
  removed: T[];
}

/**
 * Compares as multisets: each element of first matches at most one of second (security ruling S1).
 * Java compares as sets, so a duplicated part would not be paid for.
 */
export function getDifferences<T>(
  first: readonly T[],
  second: readonly T[],
  equals: (a: T, b: T) => boolean,
): Differences<T> {
  const removed = [...first];
  const kept: T[] = [];
  const added: T[] = [];
  for (const item of second) {
    const match = removed.findIndex((old) => equals(old, item));
    if (match === -1) {
      added.push(item);
    } else {
      removed.splice(match, 1);
      kept.push(item);
    }
  }
  return { kept, added, removed };
}

function sameFields<T>(...fields: (keyof T)[]): (a: T, b: T) => boolean {
  return (a, b) => fields.every((field) => a[field] === b[field]);
}

export const samePaint = sameFields<CustomPaintTrans>('Group', 'Hue', 'Sat', 'Slot', 'Var');

export const sameVinyl = sameFields<CustomVinylTrans>(
  'Hash',
  'Hue1',
  'Hue2',
  'Hue3',
  'Hue4',
  'Layer',
  'Mir',
  'Rot',
  'Sat1',
  'Sat2',
  'Sat3',
  'Sat4',
  'ScaleX',
  'ScaleY',
  'Shear',
  'TranX',
  'TranY',
  'Var1',
  'Var2',
  'Var3',
  'Var4',
);

export const samePerformancePart = sameFields<PerformancePartTrans>('PerformancePartAttribHash');

export const sameSkillModPart = sameFields<SkillModPartTrans>('IsFixed', 'SkillModPartAttribHash');

/** VisualPartTrans.equals looks at the part only, not the slot. */
export const sameVisualPart = sameFields<VisualPartTrans>('PartHash');
