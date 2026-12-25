import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PasswordService } from '../../src/account/password.js';
import { StatusReply } from '../../src/common/http.js';

const passwords = new PasswordService();

test('the right password fits, a wrong one does not', async () => {
  const stored = await passwords.hash('secret');
  assert.ok(stored.startsWith('scrypt$16384$8$1$'));
  assert.ok(!stored.includes('secret'));
  assert.equal(await passwords.verify('secret', stored), true);
  assert.equal(await passwords.verify('Secret', stored), false);
});

test('two hashes of one password differ', async () => {
  assert.notEqual(await passwords.hash('secret'), await passwords.hash('secret'));
});

test('a missing or broken stored text never fits and never throws', async () => {
  for (const stored of [null, '', 'no password', 'scrypt$3$8$1$YQ==$YQ==', 'scrypt$16384$8$1$$']) {
    assert.equal(await passwords.verify('secret', stored), false, String(stored));
  }
});

test('two hashes run and 32 wait; the next is refused at once with 503', async () => {
  const service = new PasswordService();
  let finished = 0;
  const accepted = Array.from({ length: 34 }, () => service.hash('secret').then(() => (finished += 1)));
  const busy = (error: unknown) => error instanceof StatusReply && error.status === 503;
  await assert.rejects(service.hash('secret'), busy);
  await assert.rejects(service.verify('secret', null), StatusReply);
  assert.equal(finished, 0);
  await Promise.all(accepted);
  assert.equal(finished, 34);
  await service.hash('secret');
});
