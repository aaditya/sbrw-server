import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Server } from 'node:net';
import { test } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { Clock } from '../../src/common/clock.js';
import { limitConnectionsPerAddress } from '../../src/common/connection-limit.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import { doubleToString, floatToString, toInt, wrapInt } from '../../src/common/java-number.js';
import { safeEqual } from '../../src/common/safe-equal.js';
import { localDate, toTicks } from '../../src/common/time.js';
import { UserLock } from '../../src/common/user-lock.js';
import { FakeClock } from '../support/fake-clock.js';

test('int casts and wraps as Java does', () => {
  assert.deepEqual([toInt(3.99), toInt(-3.99), toInt(3e9), toInt(-3e9), toInt(NaN)], [3, -3, 2147483647, -2147483648, 0]);
  assert.equal(wrapInt(3e9), -1294967296);
});

test('floats and doubles are printed as Java prints them', () => {
  const floats: [number, string][] = [
    [0.64, '0.64'],
    [1, '1.0'],
    [12345678, '1.2345678E7'],
    [9999999, '9999999.0'],
    [0.0001, '1.0E-4'],
    [0.001, '0.001'],
    [0, '0.0'],
    [-0, '-0.0'],
    [NaN, 'NaN'],
    [Infinity, 'INF'],
    [-Infinity, '-INF'],
  ];
  for (const [value, text] of floats) {
    assert.equal(floatToString(value), text);
  }
  assert.equal(doubleToString(100000000), '1.0E8');
  assert.equal(doubleToString(0.1), '0.1');
});

test('ticks count whole seconds, the local date is YYYY-MM-DD', () => {
  assert.equal(toTicks(new Date(0)), 621355968000000000n);
  assert.equal(toTicks(new Date('2021-01-01T00:00:00.999Z')), 637450560000000000n);
  assert.equal(localDate(new Date(2021, 0, 5, 23, 59)), '2021-01-05');
});

test('safeEqual compares whole strings', () => {
  assert.equal(safeEqual('token', 'token'), true);
  assert.equal(safeEqual('token', 'token2'), false);
});

test('one user runs one task at a time, in order; others are not held up', async () => {
  const lock = new UserLock();
  const log: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const first = lock.run(1, async () => {
    log.push('first starts');
    await gate;
    log.push('first ends');
  });
  const second = lock.run(1, async () => {
    log.push('second runs');
  });
  await lock.run(2, async () => {
    log.push('other user runs');
  });
  release();
  await Promise.all([first, second]);
  assert.deepEqual(log, ['first starts', 'other user runs', 'first ends', 'second runs']);
});

test('a rejecting task passes its error on, frees the lock and leaves no entry', async () => {
  const lock = new UserLock();
  const failed = lock.run(1, async () => {
    throw new Error('boom');
  });
  const next = lock.run(1, async () => 'ran');
  await assert.rejects(failed, /boom/);
  assert.equal(await next, 'ran');
  await nextTurn();
  assert.equal(lock['tails'].size, 0);
});

test('the fake clock runs due timers in order at their own time', async () => {
  const clock = new FakeClock(new Date(0));
  const log: string[] = [];
  const at = (name: string) => () => {
    log.push(`${name}@${clock.now().getTime()}`);
  };
  clock.setTimeout(at('late'), 700);
  clock.setTimeout(at('early'), 300);
  clock.setInterval(at('every'), 400);
  const cleared = clock.setTimeout(at('cleared'), 500);
  clock.setTimeout(() => {
    throw new Error('expected by the test');
  }, 100);
  clock.clear(cleared);
  clock.clear(null);
  await clock.advance(1000);
  assert.deepEqual(log, ['early@300', 'every@400', 'late@700', 'every@800']);
  assert.equal(clock.now().getTime(), 1000);
});

test('the real clock clears pending timers at shutdown', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clock = new Clock();
  let ran = 0;
  clock.setTimeout(() => {
    ran += 1;
  }, 10);
  clock.setInterval(() => {
    ran += 1;
  }, 10);
  clock.onModuleDestroy();
  t.mock.timers.tick(100);
  assert.equal(ran, 0);
});

test('engine error codes are the Java ones', () => {
  assert.equal(EngineErrorCode.DisplayNameDuplicate, -762);
  assert.equal(EngineErrorCode.UnspecifiedError, -500);
  // Constants of EngineExceptionCode.java.
  assert.equal(Object.values(EngineErrorCode).filter((value) => typeof value === 'number').length, 192);
  const error = new EngineError(EngineErrorCode.PersonaNotFound, true);
  assert.deepEqual([error.code, error.fatal, error.message], [-771, true, 'PersonaNotFound']);
});

test('the 21st waiting request of one user is refused', async () => {
  const lock = new UserLock();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const running = lock.run(1, () => gate);
  const waiting = Array.from({ length: 20 }, () => lock.run(1, async () => 'ran'));
  await assert.rejects(lock.run(1, async () => 'ran'), { name: 'StatusReply', status: 503 });
  await lock.run(2, async () => {});
  release();
  await running;
  assert.deepEqual(await Promise.all(waiting), Array(20).fill('ran'));
  assert.equal(await lock.run(1, async () => 'ran again'), 'ran again');
});

test('one IPv6 /64 shares one limit', () => {
  const server = new EventEmitter();
  limitConnectionsPerAddress(server as Server, 1);
  const accepted = (remoteAddress: string): boolean => {
    let open = true;
    server.emit('connection', Object.assign(new EventEmitter(), { remoteAddress, destroy: () => (open = false) }));
    return open;
  };
  assert.equal(accepted('2001:db8:1:2::1'), true);
  assert.equal(accepted('2001:db8:1:2:ffff:ffff:ffff:ffff'), false);
  assert.equal(accepted('2001:db8:1:3::1'), true);
  // Zeros left out before the end of the first four groups.
  assert.equal(accepted('2001:db8::1'), true);
  assert.equal(accepted('2001:db8::5:0:0:0'), false);
  // IPv4 over an IPv6 socket is that IPv4 address, not one /64 for all of them.
  assert.equal(accepted('::ffff:192.0.2.1'), true);
  assert.equal(accepted('192.0.2.1'), false);
  assert.equal(accepted('::ffff:192.0.2.2'), true);
});
