// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import type { Event } from '../../src/database/schemas/event.js';
import { OPEN_CLASS_HASH } from '../../src/race/event-mode.js';
import { LobbyStore, lobbyCountdownMs } from '../../src/race/lobby.store.js';
import type { Lobby } from '../../src/race/lobby.store.js';
import { FakeClock } from '../support/fake-clock.js';

const SIX_HOURS = 6 * 60 * 60 * 1000;

let clock: FakeClock;
let store: LobbyStore;
let lastId = 0;

beforeEach(() => {
  clock = new FakeClock();
  store = new LobbyStore(clock);
  lastId = 0;
});

function event(values: Partial<Event> = {}): Event {
  const defaults = { _id: 1, carClassHash: 5, minLevel: 10, maxLevel: 20, maxPlayers: 2, lobbyCountdownTime: 60000 };
  return { ...defaults, ...values } as Event;
}

interface Options {
  event?: Event;
  isPrivate?: boolean;
  age?: number;
  entrants?: number[];
}

function open(options: Options = {}): Lobby {
  lastId += 1;
  const lobby: Lobby = {
    id: lastId,
    event: options.event ?? event(),
    isPrivate: options.isPrivate ?? false,
    personaId: 100,
    startedTime: new Date(clock.now().getTime() - (options.age ?? 0)),
    entrants: (options.entrants ?? []).map((personaId, gridIndex) => ({
      personaId,
      userId: personaId,
      level: 10,
      gridIndex,
    })),
  };
  store.add(lobby);
  return lobby;
}

describe('lobby countdown', () => {
  test('is measured from the second the lobby started in', () => {
    const lobby = { startedTime: new Date(1000700), event: event() } as Lobby;

    // 60000 - (1010700 - 1000000)
    assert.equal(lobbyCountdownMs(lobby, new Date(1010700)), 49300);
  });
});

describe('lobby store', () => {
  test('finds a lobby by id', () => {
    const lobby = open();

    assert.equal(store.find(lobby.id), lobby);
    assert.equal(store.find(99), null);
    assert.equal(store.find(null), null);
  });

  test('open lobbies are at most 35 seconds old, of the class, within the level and not full', () => {
    const fits = open({ age: 35000 });
    open({ age: 36000 });
    open({ event: event({ carClassHash: 6 }) });
    open({ event: event({ minLevel: 16 }) });
    open({ event: event({ maxLevel: 14 }) });
    open({ entrants: [1, 2] });
    const openClass = open({ event: event({ carClassHash: OPEN_CLASS_HASH }) });
    const isPrivate = open({ isPrivate: true });

    assert.deepEqual(store.findAllOpen(5, 15), [fits, openClass, isPrivate]);
  });

  test('the level limits are included', () => {
    const lobby = open();

    assert.deepEqual(store.findAllOpen(5, 10), [lobby]);
    assert.deepEqual(store.findAllOpen(5, 20), [lobby]);
    assert.deepEqual(store.findAllOpen(5, 9), []);
    assert.deepEqual(store.findAllOpen(5, 21), []);
  });

  test('lobbies of a started event are public, not full and still counting down', () => {
    const fits = open({ age: 60000, entrants: [1] });
    open({ age: 60001 });
    open({ isPrivate: true });
    open({ entrants: [1, 2] });
    open({ event: event({ _id: 2 }) });

    assert.deepEqual(store.findByEventStarted(event()), [fits]);
  });

  test('finds the lobbies a driver has entered', () => {
    const first = open({ entrants: [1, 2] });
    open({ entrants: [3] });
    const third = open({ entrants: [2] });

    assert.deepEqual(store.findByEntrant(2), [first, third]);
  });

  test('adding a lobby drops those older than 6 hours', async () => {
    const old = open();
    await clock.advance(SIX_HOURS);
    open();
    assert.equal(store.find(old.id), old);

    await clock.advance(1);
    open();
    assert.equal(store.find(old.id), null);
  });
});

describe('who may report on an event session (S2)', () => {
  test('only the drivers written for that session', () => {
    store.admitToEventSession(7, [1, 2]);
    store.admitToEventSession(8, [3]);

    assert.equal(store.isInEventSession(7, 1), true);
    assert.equal(store.isInEventSession(7, 3), false);
    assert.equal(store.isInEventSession(9, 1), false);
    assert.equal(store.isInEventSession(null, 1), false);
  });

  test('a second write for a session adds to it', () => {
    store.admitToEventSession(7, [1]);
    store.admitToEventSession(7, [2]);

    assert.equal(store.isInEventSession(7, 1), true);
    assert.equal(store.isInEventSession(7, 2), true);
  });

  test('for 6 hours from the first write, however often it is written', async () => {
    store.admitToEventSession(7, [1]);
    await clock.advance(SIX_HOURS);
    store.admitToEventSession(7, [2]);
    assert.equal(store.isInEventSession(7, 1), true);

    await clock.advance(1);
    assert.equal(store.isInEventSession(7, 1), false);
    assert.equal(store.isInEventSession(7, 2), false);
  });
});
