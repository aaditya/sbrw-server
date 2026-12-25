import { readFile } from 'node:fs/promises';
import type { Db } from '../../src/database/db.service.js';
import type { Product } from '../../src/database/schemas/product.js';
import { insertProduct } from './garage-fixtures.js';

const SCIROCCO = -1965895939;

/** SRV-SCAR0 with its basket definition and car class, and the insurance, as the seed has them. */
export async function insertSeedCar(db: Db): Promise<{ car: Product; insurance: Product }> {
  await db.carClasses.create({
    _id: 'scirocco', manufactor: 'VOLKSWAGEN', hash: SCIROCCO,
    tsStock: 205, tsVar1: 782, tsVar2: 716, tsVar3: 877,
    acStock: 290, acVar1: 732, acVar2: 797, acVar3: 765,
    haStock: 144, haVar1: 338, haVar2: 304, haVar3: 324,
  });
  const car = await insertProduct(db, {
    productId: 'SRV-SCAR0', productType: 'PRESETCAR', entitlementTag: 'SCIROCCO_base_2', hash: -2136324513,
    productTitle: 'WHITE', price: 125_000, resalePrice: 62_500, useCount: 1,
  });
  // Compiled tests run from dist/, the fixtures stay in test/.
  const definition = await readFile(new URL('../../../test/fixtures/basket-scirocco.xml', import.meta.url), 'utf8');
  await db.basketDefinitions.create({ _id: 'SRV-SCAR0', ownedCarTrans: definition.trim() });
  const insurance = await insertProduct(db, {
    productId: 'SRV-AMP-INSURANCE', productType: 'AMPLIFIER', entitlementTag: 'INSURANCE_AMPLIFIER', hash: 8483711,
    currency: '_NS', price: 2137, durationMinute: 10080,
  });
  await db.insert(db.amplifiers, { productId: 'SRV-AMP-INSURANCE', ampType: 'INSURANCE' });
  return { car, insurance };
}
