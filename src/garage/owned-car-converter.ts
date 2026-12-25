// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import type { Car } from '../database/schemas/car.js';
import type { CustomCarTrans, OwnedCarTrans } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';

export function entity2Trans(car: Car): XmlInput<'OwnedCarTrans'> {
  return {
    Id: car._id,
    Durability: car.durability,
    Heat: car.heat,
    OwnershipType: car.ownershipType,
    ...(car.expirationDate && { ExpirationDate: car.expirationDate }),
    CustomCar: {
      BaseCar: car.baseCar,
      CarClassHash: car.carClassHash,
      Id: car._id,
      IsPreset: car.isPreset,
      Level: car.level,
      Name: car.name ?? undefined,
      PhysicsProfileHash: car.physicsProfileHash,
      Rating: car.rating,
      ResalePrice: car.resalePrice,
      RideHeightDrop: car.rideHeightDrop,
      SkillModSlotCount: car.skillModSlotCount,
      Version: car.version,
      Paints: {
        CustomPaintTrans: car.paints.map((paint) => ({
          Group: paint.group,
          Hue: paint.hue,
          Sat: paint.sat,
          Slot: paint.slot,
          Var: paint.var,
        })),
      },
      PerformanceParts: {
        PerformancePartTrans: car.performanceParts.map((part) => ({
          PerformancePartAttribHash: part.performancePartAttribHash,
        })),
      },
      SkillModParts: {
        SkillModPartTrans: car.skillModParts.map((part) => ({
          IsFixed: part.isFixed,
          SkillModPartAttribHash: part.skillModPartAttribHash,
        })),
      },
      Vinyls: {
        CustomVinylTrans: car.vinyls.map((vinyl) => ({
          Hash: vinyl.hash,
          Hue1: vinyl.hue1,
          Hue2: vinyl.hue2,
          Hue3: vinyl.hue3,
          Hue4: vinyl.hue4,
          Layer: vinyl.layer,
          Mir: vinyl.mir,
          Rot: vinyl.rot,
          Sat1: vinyl.sat1,
          Sat2: vinyl.sat2,
          Sat3: vinyl.sat3,
          Sat4: vinyl.sat4,
          ScaleX: vinyl.scalex,
          ScaleY: vinyl.scaley,
          Shear: vinyl.shear,
          TranX: vinyl.tranx,
          TranY: vinyl.trany,
          Var1: vinyl.var1,
          Var2: vinyl.var2,
          Var3: vinyl.var3,
          Var4: vinyl.var4,
        })),
      },
      VisualParts: {
        VisualPartTrans: car.visualParts.map((part) => ({ PartHash: part.partHash, SlotHash: part.slotHash })),
      },
    },
  };
}

/** The car's own values, not its parts. The ownership type stays what it was, as in Java. */
export function trans2Entity(trans: OwnedCarTrans, car: Partial<Car>): void {
  const custom = trans.CustomCar!;
  car.durability = trans.Durability;
  car.heat = trans.Heat;
  car.baseCar = custom.BaseCar;
  car.carClassHash = custom.CarClassHash;
  car.level = custom.Level;
  car.name = custom.Name ?? null;
  car.physicsProfileHash = custom.PhysicsProfileHash;
  car.isPreset = custom.IsPreset;
  car.rating = custom.Rating;
  car.resalePrice = custom.ResalePrice;
  car.rideHeightDrop = custom.RideHeightDrop;
  car.skillModSlotCount = custom.SkillModSlotCount;
  car.version = custom.Version;
}

export function details2NewEntity(trans: CustomCarTrans, car: Partial<Car>): void {
  car.paints = (trans.Paints?.CustomPaintTrans ?? []).map((paint) => ({
    group: paint.Group,
    hue: paint.Hue,
    sat: paint.Sat,
    slot: paint.Slot,
    var: paint.Var,
  }));
  car.performanceParts = (trans.PerformanceParts?.PerformancePartTrans ?? []).map((part) => ({
    performancePartAttribHash: part.PerformancePartAttribHash,
  }));
  car.skillModParts = (trans.SkillModParts?.SkillModPartTrans ?? []).map((part) => ({
    isFixed: part.IsFixed,
    skillModPartAttribHash: part.SkillModPartAttribHash,
  }));
  car.vinyls = (trans.Vinyls?.CustomVinylTrans ?? []).map((vinyl) => ({
    hash: vinyl.Hash,
    hue1: vinyl.Hue1,
    hue2: vinyl.Hue2,
    hue3: vinyl.Hue3,
    hue4: vinyl.Hue4,
    layer: vinyl.Layer,
    mir: vinyl.Mir,
    rot: vinyl.Rot,
    sat1: vinyl.Sat1,
    sat2: vinyl.Sat2,
    sat3: vinyl.Sat3,
    sat4: vinyl.Sat4,
    scalex: vinyl.ScaleX,
    scaley: vinyl.ScaleY,
    shear: vinyl.Shear,
    tranx: vinyl.TranX,
    trany: vinyl.TranY,
    var1: vinyl.Var1,
    var2: vinyl.Var2,
    var3: vinyl.Var3,
    var4: vinyl.Var4,
  }));
  car.visualParts = (trans.VisualParts?.VisualPartTrans ?? []).map((part) => ({
    partHash: part.PartHash,
    slotHash: part.SlotHash,
  }));
}
