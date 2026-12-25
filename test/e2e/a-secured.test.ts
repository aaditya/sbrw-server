import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { TestContext } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { Controller, Get, Module } from '@nestjs/common';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import type { TokenSession } from '../../src/account/token-session.js';
import { Html } from '../../src/common/http.js';
import { Secured, Session } from '../../src/common/secured.js';
import { UserLock } from '../../src/common/user-lock.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

/** A handler waits here until the test opens the gate. */
let gate = Promise.resolve();
const entered: number[] = [];

@Controller('test')
@Secured()
class TestController {
  @Get('who')
  @Html()
  who(@Session() session: TokenSession): string {
    return `${session.userId} ${session.user.isAdmin}`;
  }

  @Get('wait')
  @Html()
  async wait(@Session() session: TokenSession): Promise<string> {
    entered.push(session.userId);
    await gate;
    return 'done';
  }
}

@Module({ controllers: [TestController] })
class TestModule {}

let server: TestApp;

before(async () => {
  server = await startTestApp({ extra: [TestModule], seed: false });
});
after(() => server.close());

async function until(condition: () => boolean): Promise<void> {
  const limit = performance.now() + 5000;
  while (!condition()) {
    assert.ok(performance.now() < limit, 'the condition did not come true');
    await nextTurn();
  }
}

/** Closes the gate and counts the requests that have reached the user lock. */
function hold(t: TestContext) {
  let open!: () => void;
  gate = new Promise((resolve) => (open = resolve));
  entered.length = 0;
  const run = t.mock.method(server.app.get(UserLock), 'run');
  return { open, queued: () => run.mock.callCount() };
}

test('without both headers and a token of that user the answer is an empty 401', async () => {
  const { headers } = await server.signUp();
  const refused: Record<string, string>[] = [
    {},
    { userId: headers.userId },
    { securityToken: headers.securityToken },
    { ...headers, securityToken: '' },
    { ...headers, securityToken: 'wrong' },
    { ...headers, userId: 'abc' },
  ];
  for (const sent of refused) {
    const answer = await server.request('GET', '/test/who', { headers: sent });
    assert.deepEqual([answer.status, answer.body], [401, ''], JSON.stringify(sent));
  }
});

test('the session carries the user as the database has it now', async () => {
  const { userId, headers } = await server.signUp();
  assert.equal((await server.request('GET', '/test/who', { headers })).body, `${userId} false`);
  await server.db.users.updateOne({ _id: userId }, { isAdmin: true });
  assert.equal((await server.request('GET', '/test/who', { headers })).body, `${userId} true`);
  await server.db.users.deleteOne({ _id: userId });
  assert.equal((await server.request('GET', '/test/who', { headers })).status, 401);
});

test('requests of one user run one after another', async (t) => {
  const { userId, headers } = await server.signUp();
  const { open, queued } = hold(t);
  const answers = [1, 2].map(() => server.request('GET', '/test/wait', { headers }));
  await until(() => queued() === 2 && entered.length === 1);
  open();
  assert.deepEqual((await Promise.all(answers)).map((answer) => answer.body), ['done', 'done']);
  assert.deepEqual(entered, [userId, userId]);
});

test('requests of two users run together', async (t) => {
  const users = [await server.signUp(), await server.signUp()];
  const { open } = hold(t);
  const answers = users.map(({ headers }) => server.request('GET', '/test/wait', { headers }));
  await until(() => entered.length === 2);
  open();
  await Promise.all(answers);
});

test('a session closed while a request waits for the lock is refused', async (t) => {
  const { userId, headers } = await server.signUp();
  const { open, queued } = hold(t);
  const first = server.request('GET', '/test/wait', { headers });
  const second = server.request('GET', '/test/wait', { headers });
  await until(() => queued() === 2 && entered.length === 1);
  server.app.get(TokenSessionService).deleteByUserId(userId);
  open();
  assert.deepEqual((await Promise.all([first, second])).map((answer) => answer.status).sort(), [200, 401]);
  assert.equal(entered.length, 1);
});
