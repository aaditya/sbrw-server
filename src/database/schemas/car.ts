import {
  bool,
  defineSchema,
  embedded,
  nullableDate,
  nullableText,
  num,
  numberId,
  requiredNum,
} from '../schema-options.js';

export interface Paint {
  group: number;
  hue: number;
  sat: number;
  slot: number;
  var: number;
}

export interface PerformancePart {
  performancePartAttribHash: number;
}

export interface SkillModPart {
  isFixed: boolean;
  skillModPartAttribHash: number;
}

export interface VisualPart {
  partHash: number;
  slotHash: number;
}

export interface Vinyl {
  hash: number;
  hue1: number;
  hue2: number;
  hue3: number;
  hue4: number;
  layer: number;
  mir: boolean;
  rot: number;
  sat1: number;
  sat2: number;
  sat3: number;
  sat4: number;
  scalex: number;
  scaley: number;
  shear: number;
  tranx: number;
  trany: number;
  var1: number;
  var2: number;
  var3: number;
  var4: number;
}

export interface Car {
  _id: number;
  personaId: number;
  durability: number;
  heat: number;
  baseCar: number;
  carClassHash: number;
  level: number;
  physicsProfileHash: number;
  rating: number;
  resalePrice: number;
  rideHeightDrop: number;
  skillModSlotCount: number;
  version: number;
  isPreset: boolean;
  name: string | null;
  ownershipType: string;
  expirationDate: Date | null;
  paints: Paint[];
  performanceParts: PerformancePart[];
  skillModParts: SkillModPart[];
  vinyls: Vinyl[];
  visualParts: VisualPart[];
}

const paint = embedded({ group: num, hue: num, sat: num, slot: num, var: num });
const performancePart = embedded({ performancePartAttribHash: num });
const skillModPart = embedded({ isFixed: bool, skillModPartAttribHash: num });
const visualPart = embedded({ partHash: num, slotHash: num });
const vinyl = embedded({
  hash: num,
  hue1: num,
  hue2: num,
  hue3: num,
  hue4: num,
  layer: num,
  mir: bool,
  rot: num,
  sat1: num,
  sat2: num,
  sat3: num,
  sat4: num,
  scalex: num,
  scaley: num,
  shear: num,
  tranx: num,
  trany: num,
  var1: num,
  var2: num,
  var3: num,
  var4: num,
});

export const carSchema = defineSchema<Car>(
  {
    _id: numberId,
    personaId: requiredNum,
    durability: num,
    heat: num,
    baseCar: num,
    carClassHash: num,
    level: num,
    physicsProfileHash: num,
    rating: num,
    resalePrice: num,
    rideHeightDrop: num,
    skillModSlotCount: num,
    version: num,
    isPreset: bool,
    name: nullableText,
    ownershipType: { type: String, default: 'CustomizedCar' },
    expirationDate: nullableDate,
    paints: [paint],
    performanceParts: [performancePart],
    skillModParts: [skillModPart],
    vinyls: [vinyl],
    visualParts: [visualPart],
  },
  [[{ personaId: 1, _id: 1 }], [{ expirationDate: 1 }, { sparse: true }]],
);
