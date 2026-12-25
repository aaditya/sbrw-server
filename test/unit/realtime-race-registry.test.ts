import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RaceSessionRegistry } from '../../src/realtime/race/race-session-registry.js';

const fixedRandom = (size: number): Buffer => Buffer.from(Array.from({ length: size }, (_, i) => i));
const MINUTE = 60_000;

function setup() {
  const clock = { now: 1_700_000_000_000 };
  const registry = new RaceSessionRegistry(() => clock.now, fixedRandom);
  const tickets = registry.createSession(7, [100, 200]);
  const ticket = Buffer.from(tickets.get(100)!, 'base64');
  return { clock, registry, tickets, ticket };
}

test('the tickets have the layout of the race server', () => {
  const { tickets } = setup();
  assert.equal(tickets.get(100), 'AAoLDA0AAAAHAgAAAGQAAQIDBAUGBwgJCgsMDQ4PAAAAAAAAAAAAAAAAAAAAAAAA');
  const second = Buffer.from(tickets.get(200)!, 'base64');
  assert.equal(second.subarray(0, 14).toString('hex'), '010a0b0c0d0000000702000000c8');
});

test('only an unchanged ticket of a known session is accepted', () => {
  const { registry, ticket } = setup();
  assert.deepEqual(registry.authenticate(ticket), { sessionId: 7, personaId: 100, gridIndex: 0, racers: 2 });
  // Grid index, fixed bytes, session, racer count, persona, random part.
  for (const offset of [0, 1, 8, 9, 13, 20]) {
    const changed = Buffer.from(ticket);
    changed[offset]! ^= 1;
    assert.equal(registry.authenticate(changed), null, `byte ${offset}`);
  }
  assert.equal(registry.authenticate(ticket.subarray(0, 47)), null);
});

test('a session is forgotten five minutes after its last use', () => {
  const unused = setup();
  unused.clock.now += 5 * MINUTE;
  unused.registry.sweep();
  assert.equal(unused.registry.authenticate(unused.ticket), null);

  const kept = setup();
  kept.clock.now += 4 * MINUTE;
  kept.registry.keepAlive(7);
  kept.clock.now += 4 * MINUTE;
  kept.registry.sweep();
  assert.ok(kept.registry.authenticate(kept.ticket));
});

test('fewer than 2 or more than 8 racers is a mistake of the caller', () => {
  const { registry } = setup();
  assert.throws(() => registry.createSession(8, [1]), RangeError);
  assert.throws(() => registry.createSession(8, [1, 2, 3, 4, 5, 6, 7, 8, 9]), RangeError);
});
