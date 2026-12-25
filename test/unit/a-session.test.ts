import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import { AccountHooks } from '../../src/account/account-hooks.js';
import { ParameterService } from '../../src/account/parameter.service.js';
import { PresenceService } from '../../src/account/presence.service.js';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { EngineErrorCode } from '../../src/common/engine-error.js';
import { StatusReply } from '../../src/common/http.js';
import { loadConfig } from '../../src/config/config.js';
import type { Db } from '../../src/database/db.service.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import type { User } from '../../src/database/schemas/user.js';
import { FakeClock } from '../support/fake-clock.js';

Logger.overrideLogger(false);

const found = <T>(rows: T[]) => ({ find: () => ({ lean: async () => rows }) });

async function parameterService(rows: Record<string, string | null>, env: Record<string, string> = {}) {
  const db = { parameters: found(Object.entries(rows).map(([_id, value]) => ({ _id, value }))) };
  const service = new ParameterService(db as unknown as Db, loadConfig({ MONGO_URI: 'mongodb://x', ...env }));
  await service.loadParameters();
  return service;
}

const user = (values: Partial<User>): User => ({ _id: 1, premium: false, ...values }) as User;

test('parameters are read as Java reads them', async () => {
  const parameters = await parameterService({
    BAD: '12x',
    EMPTY: '',
    ON: 'TRUE',
    LIST: 'a;b;',
    FLOAT: '0.1',
    MAX_PLAYER_CASH_FREE: '5',
    MAX_PLAYER_CASH_PREMIUM: '7',
    NOTHING: null,
  });
  assert.throws(() => parameters.getIntParam('MISSING'), /MISSING/);
  assert.throws(() => parameters.getIntParam('BAD'), /BAD/);
  assert.throws(() => parameters.getFloatParam('MISSING'), /MISSING/);
  assert.equal(parameters.getIntParam('MISSING', 3), 3);
  assert.equal(parameters.getIntParam('EMPTY', 3), 3);
  assert.equal(parameters.getStrParam('EMPTY', 'x'), 'x');
  assert.equal(parameters.getStrParam('NOTHING'), null);
  assert.deepEqual([parameters.getBoolParam('ON'), parameters.getBoolParam('MISSING')], [true, false]);
  assert.deepEqual(parameters.getStrListParam('LIST'), ['a', 'b']);
  assert.deepEqual(parameters.getStrListParam('EMPTY'), []);
  assert.equal(parameters.getFloatParam('FLOAT'), Math.fround(0.1));
  assert.equal(parameters.getMaxCash(user({})), 5);
  assert.equal(parameters.getMaxCash(user({ premium: true })), 7);
  assert.equal(parameters.getMaxLevel(user({})), 60);
  assert.equal(parameters.getCarLimit(user({})), 200);
});

test('.env wins over the database, which wins over the modding defaults', async () => {
  const parameters = await parameterService({ XMPP_IP: '10.0.0.1', ADMIN_AUTH: 'from-the-database' });
  assert.equal(parameters.getStrParam('XMPP_IP'), '127.0.0.1');
  assert.equal(parameters.getStrParam('ADMIN_AUTH'), null);
  assert.equal(parameters.getStrParam('SERVER_ADDRESS'), 'http://127.0.0.1:8680');
  assert.equal(parameters.getStrParam('MODDING_BASE_PATH'), 'http://127.0.0.1:8680');
  assert.equal(parameters.getBoolParam('MODDING_ENABLED'), true);
  assert.equal(parameters.getBoolParam('ENABLE_REDIS'), true);
  const set = await parameterService({ MODDING_ENABLED: 'false' }, { ADMIN_TOKEN: 'sixteen-or-more!', PUBLIC_HOST: 'host' });
  assert.equal(set.getBoolParam('MODDING_ENABLED'), false);
  assert.equal(set.getStrParam('ANNOUNCEMENT_AUTH'), 'sixteen-or-more!');
  assert.equal(set.getStrParam('UDP_RACE_IP'), 'host');
});

async function sessions() {
  const clock = new FakeClock();
  const db = { personas: found([{ _id: 100 }]) };
  const service = new TokenSessionService(db as unknown as Db, clock, await parameterService({}));
  return { clock, service };
}

const unauthorised = (error: unknown): boolean => error instanceof StatusReply && error.status === 401;

test('a token is valid for its own user until exactly the end of the session', async () => {
  const { clock, service } = await sessions();
  const token = await service.createToken(user({}), 'host');
  assert.throws(() => service.validateToken(2, token), unauthorised);
  await clock.advance(130 * 60_000);
  assert.equal(service.validateToken(1, token).userId, 1);
  await clock.advance(1);
  assert.throws(() => service.validateToken(1, token), unauthorised);
  assert.equal(service.findByUserId(1), null);
});

test('a user has one session: the newest', async () => {
  const { service } = await sessions();
  const old = await service.createToken(user({}), 'host');
  const token = await service.createToken(user({}), 'host');
  assert.throws(() => service.validateToken(1, old), unauthorised);
  assert.equal(service.findByUserId(1)?.securityToken, token);
  service.deleteByUserId(1);
  assert.throws(() => service.validateToken(1, token), unauthorised);
});

test('only the drivers of the user can be used', async () => {
  const { service } = await sessions();
  const session = service.validateToken(1, await service.createToken(user({}), 'host'));
  service.setActivePersonaId(session, 100);
  assert.throws(() => service.setActivePersonaId(session, 101), {
    code: EngineErrorCode.RemotePersonaDoesNotBelongToUser,
    fatal: true,
  });
  assert.equal(session.activePersonaId, 100);
  service.setActivePersonaId(session, 0);
  assert.equal(session.activePersonaId, 0);
});

test('presence listeners hear changes only, and their failures stay their own', async () => {
  const presence = new PresenceService();
  const heard: number[] = [];
  presence.onUpdated((event) => {
    heard.push(event.presence);
  });
  presence.onUpdated(async () => {
    throw new Error('listener');
  });
  presence.updatePresence(100, 1);
  presence.updatePresence(100, 1);
  presence.updatePresence(0, 1);
  assert.equal(presence.getPresence(100), 1);
  presence.removePresence(100);
  assert.equal(presence.getPresence(100), 0);
  await nextTurn();
  assert.deepEqual(heard, [1, 0]);
});

test('hooks run in order and are awaited; the first failure stops the rest', async () => {
  const hooks = new AccountHooks();
  assert.equal(hooks.onlineUsers(), 0);
  assert.deepEqual(hooks.missing(), [
    'onPersonaCreated',
    'onPersonaLogin',
    'onPersonaLogout',
    'onPersonaDeleted',
    'onPersonaPassword',
    'onPasswordReset',
    'countOnlineUsers',
  ]);
  const ran: string[] = [];
  hooks.onPersonaCreated(async () => {
    await nextTurn();
    ran.push('first');
  });
  hooks.onPersonaCreated(async () => {
    ran.push('second');
    throw new Error('second failed');
  });
  hooks.onPersonaCreated(async () => {
    ran.push('third');
  });
  await assert.rejects(hooks.personaCreated({} as Persona), /second failed/);
  assert.deepEqual(ran, ['first', 'second']);
  hooks.countOnlineUsers(() => 4);
  assert.equal(hooks.onlineUsers(), 4);
  assert.equal(hooks.missing().includes('onPersonaCreated'), false);
});
