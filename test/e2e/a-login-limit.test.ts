import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { LoginService } from '../../src/account/login.service.js';
import { PasswordService } from '../../src/account/password.js';
import { RecoveryPasswordService } from '../../src/account/recovery-password.service.js';
import { StatusReply } from '../../src/common/http.js';
import { unmarshal } from '../../src/xml/xml.js';
import { FakeClock } from '../support/fake-clock.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

const HOUR = 3_600_000;
const sha1 = (text: string) => createHash('sha1').update(text).digest('hex');
const RIGHT = sha1('password');
const WRONG = sha1('wrong');
const LIMIT = 'LoginFailureLimitReached';
/** Where the accounts are registered from: the address of the HTTP requests here. */
const HOME = '127.0.0.1';

const clock = new FakeClock();
let server: TestApp;

before(async () => {
  server = await startTestApp({ seed: false, clock });
});
after(() => server.close());
// Every test starts with nothing counted: they all use one address.
beforeEach(() => clock.advance(HOUR));

const newEmail = () => `${randomUUID()}@example.org`;

async function account(): Promise<string> {
  const email = newEmail();
  const query = new URLSearchParams({ email, password: RIGHT });
  assert.equal((await server.request('GET', `/User/createUser?${query}`)).status, 200);
  return email;
}

const get = (email: string, password: string) =>
  server.request('GET', `/User/authenticateUser?${new URLSearchParams({ email, password })}`);

/** The Description, '' for a login. */
async function login(email: string, password = WRONG, ip = HOME): Promise<string | undefined> {
  return (await server.app.get(LoginService).login(email, password, ip)).Description;
}

async function failTimes(times: number, email: string, ip = HOME): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    assert.equal(await login(email, WRONG, ip), 'LOGIN ERROR');
  }
}

test('after 5 wrong tries the right password is refused, for an hour', async () => {
  const email = await account();
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await get(email, WRONG)).status, 500);
  }
  const refused = await get(email.toUpperCase(), RIGHT);
  assert.equal(refused.status, 500);
  assert.deepEqual(unmarshal('LoginStatusVO', refused.body), { UserId: 0, LoginToken: '', Description: LIMIT });
  await clock.advance(HOUR);
  assert.equal((await get(email, RIGHT)).status, 200);
});

test('a right password clears the tries, also of a locked user; empty fields are not counted', async () => {
  const email = await account();
  await failTimes(4, email);
  assert.equal(await login(email, RIGHT), '');
  await server.db.users.updateOne({ email }, { $set: { isLocked: true } });
  await failTimes(4, email);
  for (let i = 0; i < 6; i += 1) {
    assert.equal(await login(email, ''), 'LOGIN ERROR');
    assert.equal(await login(email, RIGHT), 'Account locked. Contact an administrator.');
  }
  await failTimes(5, email);
  assert.equal(await login(email, RIGHT), LIMIT);
});

test('20 wrong tries at once make 5 password checks', async (t) => {
  const email = await account();
  const verify = t.mock.method(server.app.get(PasswordService), 'verify');
  const answers = await Promise.all(Array.from({ length: 20 }, () => login(email)));
  assert.equal(verify.mock.callCount(), 5);
  assert.equal(answers.filter((answer) => answer === LIMIT).length, 15);
});

test('a try whose password check fails is not counted', async (t) => {
  const email = await account();
  const passwords = server.app.get(PasswordService);
  const verify = t.mock.method(passwords, 'verify', () => Promise.reject(new StatusReply(503)));
  for (let i = 0; i < 6; i += 1) {
    await assert.rejects(login(email), StatusReply);
  }
  verify.mock.restore();
  await failTimes(5, email);
});

test("a stranger's tries do not lock out an address that registered or logged in", async () => {
  const email = await account();
  assert.equal(await login(email, RIGHT, '192.0.2.20'), '');
  await failTimes(5, email, '198.51.100.1');
  assert.equal(await login(email, RIGHT, '198.51.100.2'), LIMIT);
  assert.equal(await login(email, RIGHT, HOME), '');
  assert.equal(await login(email, RIGHT, '192.0.2.20'), '');
});

test('an unknown email is counted and answered as a known one', async () => {
  const known = await account();
  const answers = async (email: string) => {
    const all: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const answer = await get(email, WRONG);
      all.push(`${answer.status} ${answer.body}`);
    }
    return all;
  };
  const unknown = await answers(newEmail());
  await clock.advance(HOUR);
  assert.deepEqual(await answers(known), unknown);
  assert.ok(unknown[5]!.includes(LIMIT));
});

test('a password reset clears all allowances of the account', async () => {
  const email = await account();
  await failTimes(5, email);
  await failTimes(5, email, '198.51.100.3');
  const userId = (await server.db.users.findOne({ email }).lean())!._id;
  const randomKey = randomUUID();
  const expirationDate = new Date(clock.now().getTime() + HOUR);
  await server.db.insert(server.db.recoveryPasswords, { userId, randomKey, expirationDate, isClose: false });
  const answer = await server.app.get(RecoveryPasswordService).resetPassword('new', randomKey);
  assert.equal(answer, 'Password changed!');
  await failTimes(4, email, '198.51.100.3');
  assert.equal(await login(email, sha1('new')), '');
});
