import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LoginLimitService } from '../../src/account/login-limit.service.js';
import { AppConfig, loadConfig } from '../../src/config/config.js';
import { FakeClock } from '../support/fake-clock.js';

const HOUR = 3_600_000;

function limits(env: Record<string, string> = {}) {
  const clock = new FakeClock();
  const config = new AppConfig(loadConfig({ MONGO_URI: 'mongodb://unused', ...env }));
  return { clock, service: new LoginLimitService(clock, config) };
}

/** Reserves and keeps, as a wrong password does. */
const fail = (service: LoginLimitService, email: string, ip: string, registeredFrom: string | null = null) =>
  service.reserve(email, ip, registeredFrom) !== null;

/** How many of the failed tries were taken. */
const failTimes = (...[service, times, email, ip, from]: [LoginLimitService, number, string, string, string?]) =>
  Array.from({ length: times }, () => fail(service, email, ip, from)).filter(Boolean).length;

test('a failed try counts for an hour from when it was made', async () => {
  const { clock, service } = limits();
  assert.equal(failTimes(service, 1, 'a@x.org', '192.0.2.1'), 1);
  await clock.advance(HOUR / 2);
  assert.equal(failTimes(service, 5, 'A@X.org', '192.0.2.1'), 4);
  await clock.advance(HOUR / 2 - 1);
  assert.equal(fail(service, 'a@x.org', '192.0.2.1'), false);
  await clock.advance(1);
  assert.equal(failTimes(service, 5, 'a@x.org', '192.0.2.1'), 1);
});

test('one address gets 20 failed tries over all accounts; IPv6 counts by /64, mapped IPv4 as IPv4', () => {
  const { service } = limits();
  for (let i = 0; i < 20; i += 1) {
    assert.equal(fail(service, `${i}@x.org`, `2001:db8:1:2::${i + 1}`), true);
  }
  assert.equal(fail(service, 'next@x.org', '2001:db8:1:2:ffff::9'), false);
  assert.equal(fail(service, 'next@x.org', '2001:db8:1:3::1'), true);

  for (let i = 0; i < 20; i += 1) {
    fail(service, `v4-${i}@x.org`, '::ffff:192.0.2.7');
  }
  assert.equal(fail(service, 'v4@x.org', '192.0.2.7'), false);
  // The refused try took nothing from the account.
  assert.equal(failTimes(service, 9, 'v4@x.org', '192.0.2.8'), 5);
});

test('MAX_CONNECTIONS_PER_IP=0 turns the address limit off, not the account limit', () => {
  const { service } = limits({ MAX_CONNECTIONS_PER_IP: '0' });
  for (let i = 0; i < 100; i += 1) {
    assert.equal(fail(service, `${i}@x.org`, '192.0.2.1'), true);
  }
  assert.equal(failTimes(service, 9, 'a@x.org', '192.0.2.1'), 5);
});

test('a given back try is free again, and a right password clears only the own allowance', () => {
  const { service } = limits();
  const email = 'a@x.org';
  service.reserve(email, '192.0.2.1', null)!.giveBack();
  assert.equal(failTimes(service, 4, email, '192.0.2.1'), 4);
  service.reserve(email, '192.0.2.1', null)!.succeed();
  assert.equal(failTimes(service, 2, email, '192.0.2.1'), 1);

  for (let i = 0; i < 4; i += 1) {
    fail(service, email, '192.0.2.9', '192.0.2.9');
  }
  service.reserve(email, '192.0.2.9', '192.0.2.9')!.succeed();
  assert.equal(failTimes(service, 9, email, '192.0.2.9'), 0);
  assert.equal(failTimes(service, 9, email, '192.0.2.9', '192.0.2.9'), 5);
  assert.equal(fail(service, email, '192.0.2.2'), false);
});

test('an address that logged in has its own allowance, and a reset clears every allowance', () => {
  const { service } = limits();
  const email = 'a@x.org';
  service.remember(email, '192.0.2.5');
  assert.equal(failTimes(service, 9, email, '198.51.100.1'), 5);
  assert.equal(failTimes(service, 9, email, '192.0.2.5'), 5);
  assert.equal(failTimes(service, 9, email, '192.0.2.6', '192.0.2.6'), 5);
  service.clear(email, '192.0.2.6');
  assert.equal(failTimes(service, 9, email, '198.51.100.2'), 5);
  assert.equal(failTimes(service, 9, email, '192.0.2.5'), 5);
  assert.equal(fail(service, email, '192.0.2.6', '192.0.2.6'), true);
});

test('a flood of made-up emails stays bounded, drops the longest untried first and never refuses a newcomer', () => {
  const { service } = limits({ MAX_CONNECTIONS_PER_IP: '0' });
  failTimes(service, 5, 'quiet@x.org', '192.0.2.1');
  for (let i = 0; i < 150_000; i += 1) {
    // Tried again before 100,000 others have come, so it is never the longest untried.
    if (i % 60_000 === 0) {
      fail(service, 'busy@x.org', '192.0.2.1');
    }
    fail(service, `${i}@x.org`, '192.0.2.1');
  }
  assert.equal(service.size, 100_000);
  assert.equal(failTimes(service, 9, 'busy@x.org', '192.0.2.2'), 2);
  assert.equal(failTimes(service, 9, 'quiet@x.org', '192.0.2.2'), 5);
  assert.equal(failTimes(service, 9, 'newcomer@x.org', '192.0.2.3'), 5);
});

test('expired entries are dropped', async () => {
  const { clock, service } = limits();
  for (let i = 0; i < 50; i += 1) {
    fail(service, `${i}@x.org`, `192.0.2.${i}`);
  }
  await clock.advance(HOUR);
  fail(service, 'a@x.org', '192.0.2.200');
  // One account and one address.
  assert.equal(service.size, 2);
});
