// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { Module } from '@nestjs/common';
import { ParameterService } from '../../src/account/parameter.service.js';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import type { UsedPowerup } from '../../src/database/schemas/used-powerup.js';
import { InventoryService } from '../../src/garage/inventory.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import { PowerupTrackingService } from '../../src/race/powerup-tracking.service.js';
import { PowerupsController } from '../../src/race/powerups.controller.js';
import { RealtimeModule } from '../../src/realtime/realtime.module.js';
import { XmppService } from '../../src/realtime/xmpp.service.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

const HASH = -987654321;
const TAG = 'nitro_test';

/** The race module has these; here they are all the endpoint needs. */
@Module({
  imports: [RealtimeModule],
  controllers: [PowerupsController],
  providers: [PowerupTrackingService, InventoryService, ProductService, AchievementService, ScriptingService],
})
class PowerupTestModule {}

let server: TestApp;
let names = 0;
let sent: { personaId: number; value: unknown }[] = [];
let user: { persona: Persona; headers: { userId: string; securityToken: string } };
let committed: string[][] = [];

before(async () => {
  server = await startTestApp({ extra: [PowerupTestModule] });
  await server.db.insert(server.db.products, {
    productId: 'TEST-NITRO',
    entitlementTag: TAG,
    hash: HASH,
    productTitle: 'NITRO',
    productType: 'POWERUP',
    currency: 'CASH',
    icon: 'icon',
  });
  server.app.get(XmppService).sendToPersona = (personaId, _, value) => {
    sent.push({ personaId, value });
    return true;
  };
  const achievements = server.app.get(AchievementService);
  achievements.commitTransactionSafely = async (_, transaction) => {
    committed.push([...transaction.entries.keys()]);
  };
  // The session the drivers are in: a powerup is only recorded against one that exists.
  await server.db.eventSessions.create({ _id: 77, eventId: 1 });
  user = await player();
});
after(() => server.close());

beforeEach(async () => {
  sent = [];
  committed = [];
  await server.db.parameters.updateOne({ _id: 'ENABLE_POWERUP_DECREASE' }, { $set: { value: 'true' } });
  await server.app.get(ParameterService).loadParameters();
});

const left = async (): Promise<number | undefined> =>
  (await server.db.inventoryItems.findOne({ personaId: user.persona._id, entitlementTag: TAG }).lean())
    ?.remainingUseCount;

async function player() {
  const { userId, headers } = await server.signUp();
  const persona: Persona = await server.db.insert(server.db.personas, { userId, name: `PWR${++names}` });
  const sessions = server.app.get(TokenSessionService);
  const session = sessions.findByUserId(userId)!;
  session.allowedPersonaIds.add(persona._id);
  sessions.setActivePersonaId(session, persona._id);
  session.eventSessionId = 77;
  const inventory = server.app.get(InventoryService);
  await inventory.addInventoryItem(await inventory.getInventory(persona), 'TEST-NITRO', 100);
  return { persona, headers };
}

const activate = (receivers: string | null, hash = HASH) =>
  server.request(
    'POST',
    `/powerups/activated/${hash}?targetId=200&eventSessionId=5${receivers === null ? '' : `&receivers=${receivers}`}`,
    { headers: user.headers },
  );
const records = () =>
  server.db.usedPowerups.find({ personaId: user.persona._id }, { _id: 0 }).sort({ _id: 1 }).lean<UsedPowerup[]>();

test('it needs a session', async () => {
  assert.equal((await server.request('POST', `/powerups/activated/${HASH}?receivers=100`)).status, 401);
});

test('the powerup is used up and sent to every player', async () => {
  const count = (await left())!;
  const response = await activate('5-100-200');
  assert.deepEqual([response.status, response.body], [200, '']);
  // Ids up to 10 are not players.
  assert.deepEqual(
    sent.map(({ personaId }) => personaId),
    [100, 200],
  );
  assert.deepEqual(sent[0]!.value, {
    PowerupActivated: { Id: HASH, TargetPersonaId: 200, PersonaId: user.persona._id },
  });
  assert.equal(await left(), count - 1);
  assert.deepEqual(committed, [['INVENTORY']]);
  assert.deepEqual(
    (await records()).map(({ eventSessionId, powerupHash }) => [eventSessionId, powerupHash]),
    [[77, HASH]],
  );
});

test('a powerup is used up first: one the driver does not have is not sent', async () => {
  const before = (await records()).length;
  assert.equal((await activate('100', 12345)).status, 503);
  assert.equal(sent.length, 0);
  assert.equal((await records()).length, before);
});

test('at most 32 receivers', async () => {
  const ids = (length: number) => Array.from({ length }, (_, index) => 100 + index).join('-');
  const count = (await left())!;
  assert.equal((await activate(ids(33))).status, 503);
  assert.deepEqual([sent.length, await left()], [0, count]);
  assert.equal((await activate(ids(32))).status, 200);
  assert.equal(sent.length, 32);
});

test('receivers that are no ids are refused before anything happens', async () => {
  const count = (await left())!;
  for (const receivers of ['x', '100-x', '', null]) {
    assert.equal((await activate(receivers)).status, 503, `receivers ${receivers}`);
  }
  assert.deepEqual([sent.length, await left()], [0, count]);
});

test('without the decrease the powerup is only sent and recorded', async () => {
  await server.db.parameters.updateOne({ _id: 'ENABLE_POWERUP_DECREASE' }, { $set: { value: 'false' } });
  await server.app.get(ParameterService).loadParameters();
  const count = (await left())!;
  assert.equal((await activate('100-')).status, 200);
  assert.deepEqual([sent.length, await left(), committed.length], [1, count, 0]);
});
