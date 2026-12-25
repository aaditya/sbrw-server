import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Module } from '@nestjs/common';
import { ParameterService } from '../../src/account/parameter.service.js';
import { WalletService } from '../../src/garage/wallet.service.js';
import { insertPersona } from '../support/garage-fixtures.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

@Module({ providers: [WalletService] })
class TestModule {}

let server: TestApp;
let wallet: WalletService;

before(async () => {
  server = await startTestApp({ seed: false, extra: [TestModule] });
  wallet = server.app.get(WalletService, { strict: false });
  await server.db.parameters.create({ _id: 'MAX_PLAYER_CASH_FREE', value: '1000' });
  await server.app.get(ParameterService).loadParameters();
});
after(() => server.close());

const balances = async (personaId: number) => {
  const persona = (await server.db.personas.findById(personaId).lean())!;
  return [persona.cash, persona.boost];
};

test('a debit that the balance does not cover changes nothing', async () => {
  const { _id } = await insertPersona(server.db, { cash: 100 });
  assert.equal((await wallet.change(_id, { cash: -60 }))?.cash, 40);
  assert.equal(await wallet.change(_id, { cash: -41 }), null);
  assert.deepEqual(await balances(_id), [40, 0]);
  assert.equal(await wallet.change(_id, { cash: -10, boost: -1 }), null);
  assert.deepEqual(await balances(_id), [40, 0]);
});

test('of 20 debits at once only those that are covered succeed', async () => {
  const { _id } = await insertPersona(server.db, { cash: 100, boost: 5 });
  const results = await Promise.all(Array.from({ length: 20 }, () => wallet.change(_id, { cash: -10 })));
  assert.equal(results.filter(Boolean).length, 10);
  assert.deepEqual(await balances(_id), [0, 5]);
});

test('cash stops at the maximum, and a balance above it is left', async () => {
  const under = await insertPersona(server.db, { cash: 900 });
  assert.equal((await wallet.change(under._id, { cash: 500, boost: 2 }))?.cash, 1000);
  assert.deepEqual(await balances(under._id), [1000, 2]);
  const over = await insertPersona(server.db, { cash: 5000 });
  assert.equal((await wallet.change(over._id, { cash: 1 }))?.cash, 5000);
});

test('an amount that is no number is refused', async () => {
  const { _id } = await insertPersona(server.db, { cash: 100 });
  await assert.rejects(wallet.change(_id, { cash: NaN }));
  await assert.rejects(wallet.change(_id, { boost: Infinity }));
  assert.deepEqual(await balances(_id), [100, 0]);
});
