// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { AccountHooks } from '../../src/account/account-hooks.js';
import { PresenceService } from '../../src/account/presence.service.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import { OPEN_CLASS_HASH } from '../../src/race/event-mode.js';
import { MatchmakingService } from '../../src/race/matchmaking.service.js';

let presence: PresenceService;
let hooks: AccountHooks;
let queue: MatchmakingService;

beforeEach(() => {
  presence = new PresenceService();
  hooks = new AccountHooks();
  queue = new MatchmakingService(presence, hooks);
  queue.onModuleInit();
  queue.addPlayerToQueue(1, 5);
  queue.addPlayerToQueue(2, 6);
  queue.addPlayerToQueue(3, 5);
});

describe('matchmaking queue', () => {
  test('the first of the class comes first, and an open event takes anyone', () => {
    assert.equal(queue.getPlayerFromQueue(5), 1);
    assert.equal(queue.getPlayerFromQueue(6), 2);
    assert.equal(queue.getPlayerFromQueue(9), -1);
    assert.equal(queue.getPlayerFromQueue(OPEN_CLASS_HASH), 1);
    assert.deepEqual(queue.getPlayersFromQueue(5), [1, 3]);
    assert.deepEqual(queue.getPlayersFromQueue(OPEN_CLASS_HASH), [1, 2, 3]);
    assert.deepEqual(queue.getPlayersFromQueue(9), []);
  });

  test('adding again replaces the class and keeps the place; a removed player is gone', () => {
    queue.addPlayerToQueue(1, 6);
    assert.deepEqual(queue.getPlayersFromQueue(6), [1, 2]);

    queue.removePlayerFromQueue(1);
    assert.deepEqual(queue.getPlayersFromQueue(6), [2]);
  });

  test('ignored events are kept per player until they are reset', () => {
    queue.ignoreEvent(1, 7);
    assert.equal(queue.isEventIgnored(1, 7), true);
    assert.equal(queue.isEventIgnored(1, 8), false);
    assert.equal(queue.isEventIgnored(2, 7), false);

    queue.resetIgnoredEvents(1);
    assert.equal(queue.isEventIgnored(1, 7), false);
  });

  test('a presence update takes the player out of the queue', async () => {
    presence.updatePresence(1, 2);
    await setImmediate();

    assert.deepEqual(queue.getPlayersFromQueue(OPEN_CLASS_HASH), [2, 3]);
  });

  test('login and logout take the player out of the queue and keep the ignored events', async () => {
    queue.ignoreEvent(1, 7);

    await hooks.personaLogin({ _id: 1 } as Persona);
    await hooks.personaLogout(2);

    assert.deepEqual(queue.getPlayersFromQueue(OPEN_CLASS_HASH), [3]);
    assert.equal(queue.isEventIgnored(1, 7), true);
  });

  test('a deleted driver leaves the queue and loses the ignored events', async () => {
    queue.ignoreEvent(1, 7);

    await hooks.personaDeleted(1);

    assert.deepEqual(queue.getPlayersFromQueue(OPEN_CLASS_HASH), [2, 3]);
    assert.equal(queue.isEventIgnored(1, 7), false);
  });
});
