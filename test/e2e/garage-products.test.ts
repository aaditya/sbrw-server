import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Module } from '@nestjs/common';
import type { Product } from '../../src/database/schemas/product.js';
import { DropService } from '../../src/garage/drop.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import { insertPersona, insertProduct } from '../support/garage-fixtures.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

@Module({ providers: [ProductService, DropService] })
class TestModule {}

let server: TestApp;
let products: ProductService;
let drops: DropService;

before(async () => {
  server = await startTestApp({ seed: false, extra: [TestModule] });
  products = server.app.get(ProductService, { strict: false });
  drops = server.app.get(DropService, { strict: false });
});
after(() => server.close());

const ids = (list: Product[]) => list.map((product) => product._id);

test('the products of a category that a driver may see', async () => {
  const insert = (values: Partial<Product> = {}) =>
    insertProduct(server.db, { categoryName: 'STORE_POWERUPS', productType: 'POWERUP', ...values });
  const plain = await insert();
  const level2 = await insert({ minLevel: 2 });
  await insert({ enabled: false });
  const premium = await insert({ premium: true });
  const novice = await insertPersona(server.db);
  const rich = await insertPersona(server.db, { level: 2 });
  await server.db.users.updateOne({ _id: rich.userId }, { $set: { premium: true } });

  const seen = async (personaId: number) =>
    ids(await products.productsInCategory('store_powerups', 'powerup', personaId));
  assert.deepEqual(await seen(0), [plain._id]);
  assert.deepEqual(await seen(novice._id), [plain._id]);
  assert.deepEqual(await seen(rich._id), [plain._id, level2._id, premium._id]);
});

test('bundles nest, without a CategoryId', async () => {
  const top = await insertProduct(server.db, { categoryId: 'c', productTitle: 'top', hash: 5, price: 10 });
  const middle = await insertProduct(server.db, { parentProductId: top._id, productTitle: 'middle' });
  await insertProduct(server.db, { parentProductId: middle._id, productTitle: 'bottom' });
  const [trans] = await products.getProductTransList([top]);
  assert.equal(trans!.Hash, 5);
  assert.equal(trans!.Price, 10);
  assert.equal('CategoryId' in trans!, false);
  const inner = trans!.BundleItems!.ProductTrans!;
  assert.deepEqual(inner.map((item) => item.ProductTitle), ['middle']);
  assert.deepEqual(inner[0]!.BundleItems!.ProductTrans!.map((item) => item.ProductTitle), ['bottom']);
});

test('the categories with their vinyls', async () => {
  const category = await server.db.insert(server.db.categories, {
    id: 42,
    catalogVersion: '2',
    name: 'NAME',
    filterType: 1,
    priority: 3,
    showInNavigationPane: true,
  });
  await server.db.insert(server.db.vinylProducts, {
    parentCategoryId: category._id,
    enabled: true,
    productTitle: 'seen',
    description: 'not sent',
    hash: 9,
  });
  await server.db.insert(server.db.vinylProducts, { parentCategoryId: category._id, enabled: false });
  const result = await products.getCategories(0);
  const [trans] = result.CategoryTrans!;
  assert.equal(trans!.Id, '42');
  assert.equal(trans!.CatalogVersion, 2);
  const vinyls = trans!.Products!.ProductTrans!;
  assert.deepEqual(vinyls.map((vinyl) => [vinyl.ProductTitle, vinyl.Hash]), [['seen', 9]]);
  assert.equal('Description' in vinyls[0]!, false);
});

test('finding by traits and keys', async () => {
  const part = await insertProduct(server.db, { productType: 'VISUALPART', subType: 'x', rarity: 2, enabled: false });
  assert.deepEqual(ids(await products.findByTraits({ type: 'visualpart' })), [part._id]);
  assert.deepEqual(ids(await products.findByTraits({ type: 'visualpart', subType: 'X', rating: 2 })), [part._id]);
  assert.deepEqual(await products.findByTraits({ type: 'visualpart', rating: 3 }), []);

  const body = await insertProduct(server.db, { hash: 77, entitlementTag: 'paint' });
  await insertProduct(server.db, { hash: 77, entitlementTag: 'paint' });
  assert.equal((await products.findByHash(77))?._id, body._id);
  assert.equal((await products.findByEntitlementTag('paint'))?._id, body._id);
  assert.equal((await products.findByProductId(body.productId))?._id, body._id);
  assert.equal(await products.findByProductId('none'), null);
});

test('a random drop is droppable, enabled and has a weight', async () => {
  const insert = (values: Partial<Product>) =>
    insertProduct(server.db, { productType: 'DROPTYPE', isDropable: true, dropWeight: 1, ...values });
  await assert.rejects(products.getRandomDrop('DROPTYPE'), /No droppable products/);
  await insert({ isDropable: false });
  await insert({ enabled: false });
  await insert({ dropWeight: 0 });
  await insert({ dropWeight: null });
  const good = await insert({});
  for (let i = 0; i < 20; i += 1) {
    assert.equal((await products.getRandomDrop('DROPTYPE'))._id, good._id);
  }
});

test('a random product item and its lucky draw', async (t) => {
  const part = await insertProduct(server.db, {
    productType: 'PERFORMANCEPART',
    isDropable: true,
    dropWeight: 1,
    hash: 1,
    productTitle: 'title',
    useCount: 3,
    resalePrice: 4000,
  });
  t.mock.method(Math, 'random', () => 0);
  const drawn = await drops.getRandomProductItem();
  assert.equal(drawn._id, part._id);
  assert.deepEqual(drops.copyProduct2LuckyDraw(drawn), {
    Description: 'title',
    Hash: 1,
    Icon: 'icon',
    RemainingUseCount: 3,
    ResellPrice: 4000,
    VirtualItem: 'c4ca4238a0b923820dcc509a6f75849b',
    VirtualItemType: 'PERFORMANCEPART',
    WasSold: false,
  });
});
