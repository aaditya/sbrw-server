import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Logger } from '@nestjs/common';
import { AchievementsModule } from '../../src/achievements/achievements.module.js';
import { GarageModule } from '../../src/garage/garage.module.js';
import { XmppService } from '../../src/realtime/xmpp.service.js';
import { marshal, unmarshal } from '../../src/xml/xml.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

const PART = 783812074;

let server: TestApp;
let headers: Record<string, string>;
let personaId: number;

before(async () => {
  server = await startTestApp({ seed: true, extra: [GarageModule, AchievementsModule] });
});
after(() => server.close());

async function ok(method: string, path: string, body?: string): Promise<string> {
  const answer = await server.request(method, path, { headers, body });
  assert.equal(answer.status, 200, `${method} ${path}: ${answer.body}`);
  return answer.body;
}

async function refused(method: string, path: string, body?: string): Promise<void> {
  const answer = await server.request(method, path, { headers, body });
  assert.equal(answer.status, 503, `${method} ${path}: ${answer.body}`);
}

const basket = async (productId: string) => {
  const body = marshal('BasketTrans', { Items: { BasketItemTrans: [{ ProductId: productId, Quantity: 1 }] } });
  return unmarshal('CommerceResultTrans', await ok('POST', `/personas/${personaId}/baskets`, body));
};

const driver = async () => (await server.db.personas.findById(personaId).lean())!;
const cars = async () =>
  unmarshal('ArrayOfOwnedCarTrans', await ok('GET', `/personas/${personaId}/cars`)).OwnedCarTrans;
const defaultCar = async () => unmarshal('OwnedCarTrans', await ok('GET', `/personas/${personaId}/defaultcar`));
const inventory = async () => unmarshal('InventoryTrans', await ok('GET', '/personas/inventory/objects'));

/** Sends the default car back with these performance parts. */
async function customise(hashes: number[]) {
  const car = await defaultCar();
  car.CustomCar!.PerformanceParts!.PerformancePartTrans = hashes.map((PerformancePartAttribHash) => ({
    PerformancePartAttribHash,
  }));
  const body = marshal('CommerceSessionTrans', { UpdatedCar: car });
  return unmarshal('CommerceSessionResultTrans', await ok('POST', `/personas/${personaId}/commerce`, body));
}

test('register and create a driver', async () => {
  const email = `${randomUUID()}@example.org`;
  const password = createHash('sha1').update('password').digest('hex');
  const created = await server.request('GET', `/User/createUser?${new URLSearchParams({ email, password })}`);
  assert.equal(created.status, 200, created.body);
  const login = unmarshal('LoginStatusVO', created.body);
  headers = { userId: String(login.UserId), securityToken: login.LoginToken! };
  const session = unmarshal('UserInfo', await ok('POST', '/User/GetPermanentSession'));
  headers.securityToken = session.user!.securityToken!;
  const createPath = '/DriverPersona/CreatePersona?name=FLOWDRIVER&iconIndex=1';
  const profile = unmarshal('ProfileData', await ok('POST', createPath));
  personaId = profile.PersonaId;
  await ok('POST', `/User/SecureLoginPersona?personaId=${personaId}`);
  assert.deepEqual([profile.Cash, profile.Level], [350_000, 60]);
  assert.equal((await inventory()).InventoryItems!.InventoryItemTrans.length, 11);
});

test('buying a car, with achievements sent over XMPP; a failing send does not fail the purchase', async (t) => {
  t.mock.method(Logger.prototype, 'error', () => {});
  const xmpp = server.app.get(XmppService, { strict: false });
  const send = t.mock.method(xmpp, 'sendToPersona', () => {
    throw new Error('the chat is broken');
  });
  const bought = await basket('SRV-SCAR0');
  assert.equal(bought.Status, 'Success');
  assert.equal(bought.PurchasedCars!.OwnedCarTrans.length, 1);
  assert.deepEqual(bought.Wallets!.WalletTrans, [
    { Balance: 225_000, Currency: 'CASH' },
    { Balance: 0, Currency: 'BOOST' },
  ]);
  assert.deepEqual(bought.InvalidBasket, {});
  assert.equal(bought.InventoryItems!.InventoryItemTrans.length, 1);
  assert.equal((await driver()).score, 21);
  const [to, typeName] = send.mock.calls.at(-1)!.arguments;
  assert.deepEqual([to, typeName], [personaId, 'XMPP_ResponseTypeAchievementsAwarded']);
});

test('buying power-ups and customising the car', async () => {
  assert.equal((await basket('SRV-POWERUP0')).Wallets!.WalletTrans[0]!.Balance, 213_000);
  const stack = (await inventory()).InventoryItems!.InventoryItemTrans.find((item) => item.Hash === -537557654);
  assert.equal(stack!.RemainingUseCount, 30);

  const added = await customise([PART]);
  assert.equal(added.Status, 'Success');
  assert.equal(added.Wallets!.WalletTrans[0]!.Balance, 197_000);
  assert.equal(added.UpdatedCar!.CustomCar!.Rating, 229);
  const removed = await customise([]);
  assert.equal(removed.Wallets!.WalletTrans[0]!.Balance, 201_000);
  assert.equal(removed.UpdatedCar!.CustomCar!.Rating, 213);
});

test('a second car, the car slots and selling the first car', async () => {
  assert.equal((await basket('SRV-SCAR1')).Wallets!.WalletTrans[0]!.Balance, 101_000);
  const slots = unmarshal('CarSlotInfoTrans', await ok('GET', `/personas/${personaId}/carslots`));
  assert.equal(slots.CarsOwnedByPersona!.OwnedCarTrans.length, 2);
  assert.deepEqual([slots.DefaultOwnedCarIndex, slots.OwnedCarSlotsCount], [1, 251]);
  assert.deepEqual(slots.ObtainableSlots!.ProductTrans.map((product) => product.ProductId), ['SRV-GARAGESLOT']);

  const [first, second] = await cars();
  const one = unmarshal('OwnedCarTrans', await ok('GET', `/personas/${personaId}/cars/${first!.Id}`));
  assert.equal(one.CustomCar!.Name, first!.CustomCar!.Name);
  assert.equal(await ok('PUT', `/personas/${personaId}/defaultcar/${first!.Id}`), '');
  assert.equal((await defaultCar()).Id, first!.Id);
  assert.equal(unmarshal('OwnedCarTrans', await ok('PUT', `/personas/${personaId}/cars`, '<x/>')).Id, first!.Id);
  await ok('PUT', `/personas/${personaId}/defaultcar/${second!.Id}`);

  const left = await ok('POST', `/personas/${personaId}/cars?serialNumber=${first!.Id}`);
  assert.equal(unmarshal('OwnedCarTrans', left).Id, second!.Id);
  assert.equal((await driver()).cash, 163_500);
  assert.equal(await ok('POST', `/personas/${personaId}/cars?serialNumber=${second!.Id}`), '');
  assert.deepEqual((await cars()).map((car) => car.Id), [second!.Id]);
});

test('a card pack, a reward and selling a part', async () => {
  const pack = await basket('SRV-CARDPACK-BRONZE');
  assert.equal(pack.Status, 'Success');
  const titles = pack.CommerceItems!.CommerceItemTrans.map((item) => item.Title!);
  assert.equal(titles.length, 5);
  const cash = titles.reduce((sum, title) => sum + Number(/^LB_CASH,(\d+)$/.exec(title)?.[1] ?? 0), 0);
  assert.equal((await driver()).cash, 113_500 + cash);

  const redeem = '/achievements/redeemreward?achievementRankId=301';
  const reward = unmarshal('AchievementRewards', await ok('GET', redeem));
  assert.equal(reward.Status, 'Success');
  await refused('GET', redeem);

  // The redeemed part is a performance part, which can be sold for its resale price.
  const part = reward.InventoryItems!.InventoryItemTrans[0]!;
  assert.equal(part.VirtualItemType, 'performancepart');
  const owned = (await inventory()).InventoryItems!.InventoryItemTrans;
  const row = owned.find((item) => item.EntitlementTag === part.EntitlementTag)!;
  const before = (await driver()).cash;
  assert.equal(await ok('GET', `/personas/inventory/sell/${part.EntitlementTag}`), '');
  assert.ok(row.ResellPrice > 0);
  assert.equal((await driver()).cash, before + row.ResellPrice);
  assert.equal((await inventory()).InventoryItems!.InventoryItemTrans.length, owned.length - 1);
});

test('what cannot be bought', async () => {
  for (const productId of ['-1', 'SRV-GARAGESLOT']) {
    assert.equal((await basket(productId)).Status, 'Fail_InsufficientFunds');
  }
  assert.equal((await basket('SRV-NOTHING')).Status, 'Fail_InvalidBasket');
});

test('the catalog, achievements and badges', async () => {
  const categories = unmarshal('ArrayOfCategoryTrans', await ok('GET', '/catalog/categories'));
  assert.equal(categories.CategoryTrans.length, 54);
  const products = await ok(
    'GET',
    '/catalog/productsInCategory?categoryName=STORE_POWERUPS&clientProductType=POWERUP',
  );
  assert.equal(unmarshal('ArrayOfProductTrans', products).ProductTrans.length, 10);
  assert.equal(unmarshal('ArrayOfProductTrans', await ok('GET', '/catalog/productsInCategory')).ProductTrans.length, 0);
  assert.equal(unmarshal('AchievementsPacket', await ok('GET', '/achievements/loadall')).PersonaId, personaId);
  assert.equal(await ok('PUT', '/badges/set', '<BadgeBundle><Badges/></BadgeBundle>'), '');
});

test('another user\'s driver, wrong paths and no session', async () => {
  const stranger = await server.signUp();
  const own = { headers, personaId };
  headers = stranger.headers;
  const path = `/personas/${own.personaId}`;
  await refused('POST', `${path}/commerce`, '<CommerceSessionTrans/>');
  await refused('POST', `${path}/baskets`, '<BasketTrans/>');
  await refused('GET', `${path}/carslots`);
  await refused('POST', `${path}/cars?serialNumber=1`);
  await refused('PUT', `${path}/cars`);
  await refused('PUT', `${path}/defaultcar/1`);
  headers = own.headers;
  assert.equal((await server.request('GET', '/personas/abc/cars', { headers })).status, 404);
  assert.equal((await server.request('GET', `${path}/cars`)).status, 401);
  assert.equal((await server.request('GET', '/catalog/categories')).status, 401);
});
