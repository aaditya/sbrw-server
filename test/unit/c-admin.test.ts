// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import type { BanService } from '../../src/account/ban.service.js';
import type { TokenSessionService } from '../../src/account/token-session.service.js';
import type { Db } from '../../src/database/db.service.js';
import type { XmppService } from '../../src/realtime/xmpp.service.js';
import { createSystemMessage } from '../../src/realtime/xmpp-chat.js';
import { lengthToSeconds, parseCommand } from '../../src/social/admin-command.js';
import { AdminService } from '../../src/social/admin.service.js';
import { FakeClock } from '../support/fake-clock.js';

const now = new Date('2026-01-01T00:00:00Z');

describe('parseCommand', () => {
  const cases: [string, string, string | null, string | null][] = [
    ['/ban 1d cheating a lot', 'BAN', '2026-01-02T00:00:00.000Z', 'cheating a lot'],
    ['/ban 1h30m', 'BAN', '2026-01-01T01:30:00.000Z', null],
    ['/ban cheating', 'BAN', null, 'cheating'],
    ['/ban', 'BAN', null, null],
    ['/ban ', 'BAN', null, null],
    ['/KICK', 'KICK', null, null],
    ['/unban', 'UNBAN', null, null],
    ['/hello', 'UNKNOWN', null, null],
  ];
  for (const [text, action, end, reason] of cases) {
    test(`'${text}'`, () => {
      const command = parseCommand(text, now);
      assert.deepEqual([command.action, command.timeEnd?.toISOString() ?? null, command.reason], [action, end, reason]);
    });
  }

  test('lengths', () => {
    assert.equal(lengthToSeconds('1d2h3m4s'), 93784);
    assert.equal(lengthToSeconds(''), 0);
    assert.equal(lengthToSeconds('0'), 0);
  });
});

describe('AdminService', () => {
  const personas = new Map([
    [1, { _id: 1, userId: 10 }],
    [2, { _id: 2, userId: 20 }],
    [3, { _id: 3, userId: 20 }],
  ]);
  let banned: boolean;
  let log: unknown[][];
  let admin: AdminService;

  const lean = <T>(value: T) => ({ lean: async () => value });

  beforeEach(() => {
    banned = false;
    log = [];
    const db = {
      personas: {
        findById: (id: number) => lean(personas.get(id) ?? null),
        find: ({ userId }: { userId: number }) => lean([...personas.values()].filter((row) => row.userId === userId)),
      },
      users: { findById: (id: number) => lean({ _id: id }) },
    } as unknown as Db;
    const bans = {
      isBanned: async () => banned,
      getUserBan: async () => (banned ? { _id: 5 } : null),
      banUser: async (user: { _id: number }, by: { _id: number }, reason: string | null, end: Date | null) =>
        void log.push(['banUser', user._id, by._id, reason, end]),
      expireBan: async (ban: { _id: number }) => void log.push(['expireBan', ban._id]),
    } as unknown as BanService;
    const sessions = {
      deleteByUserId: (id: number) => void log.push(['deleteByUserId', id]),
    } as unknown as TokenSessionService;
    const xmpp = {
      send: (message: string, personaId: number) => void log.push(['send', message, personaId]),
      removePersona: (personaId: number) => void log.push(['removePersona', personaId]),
    } as unknown as XmppService;
    admin = new AdminService(db, new FakeClock(now), sessions, bans, xmpp);
  });

  const said = (text: string) => ['send', createSystemMessage(text), 1];
  // S7: the kicked user's chat sessions of every driver end too.
  const kick = [
    ['send', '<NewsArticleTrans><ExpiryTime><', 2],
    ['deleteByUserId', 20],
    ['removePersona', 2],
    ['removePersona', 3],
  ];

  test('an unknown driver gets nothing', async () => {
    await admin.sendCommand(1, 99, '/kick');
    await admin.sendCommand(1, null, '/kick');
    assert.deepEqual(log, []);
  });

  test('ban', async () => {
    await admin.sendCommand(1, 2, '/ban 1d bad');
    assert.deepEqual(log, [
      ['banUser', 20, 1, 'bad', new Date('2026-01-02T00:00:00Z')],
      ...kick,
      said('Banned user!'),
    ]);
  });

  test('ban of a banned user', async () => {
    banned = true;
    await admin.sendCommand(1, 2, '/ban');
    assert.deepEqual(log, [said('User is already banned!')]);
  });

  test('kick', async () => {
    await admin.sendCommand(1, 2, '/kick');
    assert.deepEqual(log, [...kick, said('Kicked user!')]);
  });

  test('unban', async () => {
    await admin.sendCommand(1, 2, '/unban');
    banned = true;
    await admin.sendCommand(1, 2, '/unban');
    assert.deepEqual(log, [said('User is not banned!'), ['expireBan', 5], said('Unbanned user!')]);
  });

  test('an unknown command does nothing', async () => {
    await admin.sendCommand(1, 2, '/hello');
    assert.deepEqual(log, []);
  });
});
