// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { randomUUID } from 'node:crypto';
import type { Db } from '../../src/database/db.service.js';
import type { Car } from '../../src/database/schemas/car.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import type { Product } from '../../src/database/schemas/product.js';

/** A driver and the user that owns them. */
export async function insertPersona(db: Db, values: Partial<Omit<Persona, '_id'>> = {}): Promise<Persona> {
  const userId =
    values.userId ??
    (await db.insert(db.users, { email: `${randomUUID()}@example.org`, password: 'no password' }))._id;
  return db.insert(db.personas, {
    name: randomUUID().toUpperCase(),
    cash: 100_000,
    boost: 0,
    level: 1,
    ...values,
    userId,
  });
}

export function insertProduct(db: Db, values: Partial<Omit<Product, '_id'>> = {}): Promise<Product> {
  return db.insert(db.products, {
    productId: randomUUID(),
    productType: 'POWERUP',
    currency: 'CASH',
    icon: 'icon',
    entitlementTag: 'tag',
    enabled: true,
    ...values,
  });
}

export function insertCar(db: Db, personaId: number, values: Partial<Omit<Car, '_id' | 'personaId'>> = {}): Promise<Car> {
  return db.insert(db.cars, { durability: 100, ...values, personaId });
}
