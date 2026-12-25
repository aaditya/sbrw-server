// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { toInt } from '../common/java-number.js';
import { Db } from '../database/db.service.js';
import type { CarClasses } from '../database/schemas/car-classes.js';
import type { Car } from '../database/schemas/car.js';
import type { Product } from '../database/schemas/product.js';

const f = Math.fround;
const TWO_THIRDS = f(0.666666666666666);

/** The sum of what the performance parts add, in percent. */
interface Boosts {
  topSpeed: number;
  accel: number;
  handling: number;
}

@Injectable()
export class PerformanceService {
  constructor(private readonly db: Db) {}

  /** Fills carClassHash and rating of the row; the caller saves it. A car of an unknown class keeps both. */
  async calcNewCarClass(car: Car, ignoreParts = car.durability === 0): Promise<void> {
    const carClass = await this.db.carClasses.findOne({ hash: car.physicsProfileHash }).lean<CarClasses>();
    if (!carClass) {
      return;
    }
    const rating = rate(carClass, ignoreParts ? { topSpeed: 0, accel: 0, handling: 0 } : await this.boosts(car));
    car.rating = rating;
    car.carClassHash = classHash(rating);
  }

  private async boosts(car: Car): Promise<Boosts> {
    const hashes = car.performanceParts.map((part) => part.performancePartAttribHash);
    const products = await this.db.products
      .find({ hash: { $in: hashes } })
      .sort({ _id: -1 })
      .lean<Product[]>();
    // Of a doubled hash the lowest id wins, so it is set last.
    const byHash = new Map(products.map((product) => [product.hash, product]));
    const sum: Boosts = { topSpeed: 0, accel: 0, handling: 0 };
    for (const hash of hashes) {
      const product = byHash.get(hash);
      sum.topSpeed += product?.topSpeed ?? 0;
      sum.accel += product?.accel ?? 0;
      sum.handling += product?.handling ?? 0;
    }
    return sum;
  }
}

/** The float arithmetic of PerformanceBO, step by step. */
function rate(carClass: CarClasses, boosts: Boosts): number {
  let tt = f(boosts.topSpeed * 0.01);
  let ta = f(boosts.accel * 0.01);
  let th = f(boosts.handling * 0.01);
  const totalChanges = f(1 / f(f(f(f(tt + ta) + th) * TWO_THIRDS) + 1));
  tt = f(tt * totalChanges);
  ta = f(ta * totalChanges);
  th = f(th * totalChanges);
  const rest = f(f(f(1 - tt) - ta) - th);

  const blend = (stock: number, var1: number, var2: number, var3: number): number =>
    toInt(f(f(f(f(rest * stock) + f(var1 * th)) + f(var2 * ta)) + f(var3 * tt)));
  const topSpeed = blend(carClass.tsStock, carClass.tsVar1, carClass.tsVar2, carClass.tsVar3);
  const accel = blend(carClass.acStock, carClass.acVar1, carClass.acVar2, carClass.acVar3);
  const handling = blend(carClass.haStock, carClass.haVar1, carClass.haVar2, carClass.haVar3);
  return toInt(f(f(topSpeed + accel + handling) / 3));
}

function classHash(rating: number): number {
  if (rating < 250) {
    return 872416321;
  }
  if (rating < 400) {
    return 415909161;
  }
  if (rating < 500) {
    return 1866825865;
  }
  if (rating < 600) {
    return -406473455;
  }
  return rating < 750 ? -405837480 : -2142411446;
}
