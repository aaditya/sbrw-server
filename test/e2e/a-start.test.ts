// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { AccountHooks } from '../../src/account/account-hooks.js';
import { SEED_FILES } from '../../src/database/seed.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';
import { testMongoUri } from '../support/test-db.js';

/** Every @Path of soapbox-race-core's api package, without its two catch-alls. These need a session. */
const SECURED = `
  GET /achievements/loadall
  GET /achievements/redeemreward
  GET /addfriendrequest
  PUT /badges/set
  GET /blockplayer
  GET /carclasses
  GET /catalog/productsInCategory
  GET /catalog/categories
  GET /crypto/relaycryptoticket/{personaId}
  GET /DriverPersona/GetExpLevelPointsMap
  GET /DriverPersona/GetPersonaInfo
  POST /DriverPersona/ReserveName
  POST /DriverPersona/UnreserveName
  POST /DriverPersona/CreatePersona
  POST /DriverPersona/DeletePersona
  POST /DriverPersona/UpdatePersonaPresence
  GET /DriverPersona/GetPersonaPresenceByName
  POST /DriverPersona/UpdateStatusMessage
  POST /event/abort
  PUT /event/launched
  POST /event/arbitration
  POST /event/bust
  GET /events/availableatlevel
  GET /events/gettreasurehunteventsession
  GET /events/notifycoincollected
  GET /events/accolades
  GET /events/instancedaccolades
  GET /getblockeduserlist
  GET /getblockersbyusers
  GET /getfriendlistfromuserid
  GET /getrebroadcasters
  GET /getregioninfo
  GET /getsocialnetworkinfo
  GET /getsocialsettings
  GET /getusersettings
  POST /Gifts/GetAndTriggerAvailableLevelGifts
  POST /heartbeat
  GET /logging/client
  GET /LoginAnnouncements
  PUT /matchmaking/joinqueueracenow
  PUT /matchmaking/joinqueueevent/{eventId}
  PUT /matchmaking/leavequeue
  PUT /matchmaking/leavelobby
  GET /matchmaking/launchevent/{eventId}
  PUT /matchmaking/makeprivatelobby/{eventId}
  PUT /matchmaking/acceptinvite
  PUT /matchmaking/declineinvite
  GET /NewsArticles
  POST /personas/{personaId}/commerce
  POST /personas/{personaId}/baskets
  GET /personas/{personaId}/carslots
  GET /personas/inventory/objects
  GET /personas/inventory/sell/{entitlementTag}
  POST /personas/{personaId}/cars
  GET /personas/{personaId}/cars
  GET /personas/{personaId}/cars/{carId}
  PUT /personas/{personaId}/cars
  GET /personas/{personaId}/defaultcar
  PUT /personas/{personaId}/defaultcar/{carId}
  POST /powerups/activated/{powerupHash}
  GET /removefriend
  POST /Reporting/SendHardwareInfo
  POST /Reporting/SendUserSettings
  GET /Reporting/SendMultiplayerConnect
  GET /Reporting/SendClientPingTime
  GET /Reporting/LoginAnnouncementClicked
  GET /resolvefriendsrequest
  GET /security/fraudConfig
  POST /security/generateWebToken
  GET /Session/GetChatInfo
  POST /Social/petition
  GET /systeminfo
  GET /unblockplayer
  POST /User/GetPermanentSession
  POST /User/SecureLoginPersona
  POST /User/SecureLogoutPersona
  POST /User/SecureLogout
`;

/** And these do not. */
const OPEN = `
  POST /CreateTicket
  GET /crypto/cryptoticket
  POST /DriverPersona/GetPersonaBaseFromList
  GET /GetFreeroamJson
  GET /GetServerInformation
  GET /Modding/GetModInfo
  POST /RecoveryPassword/resetPassword
  POST /RecoveryPassword/forgotPassword
  POST /ReloadAchievements
  POST /ReloadLoginAnnouncements
  POST /ReloadParameters
  POST /SendAnnouncement
  GET /User/authenticateUser
  GET /User/createUser
`;

const routes = (table: string): string[] => table.trim().split('\n').map((row) => row.trim());

let server: TestApp;

before(async () => {
  server = await startTestApp({ areas: true });
});
after(() => server.close());

/** The method and path of every route of the router, Nest's catch-alls left out. */
function registered(): Set<string> {
  const { router } = server.app.getHttpAdapter().getInstance() as {
    router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
  };
  return new Set(
    router.stack.flatMap(({ route }) =>
      route && !route.methods['_all']
        ? Object.keys(route.methods).map(
            (method) => `${method.toUpperCase()} ${route.path.replace('/Engine.svc', '').replace(/:(\w+)/g, '{$1}')}`,
          )
        : [],
    ),
  );
}

test('every endpoint of the Java server exists, and asks for a session where it does', async () => {
  const known = registered();
  assert.deepEqual([...routes(SECURED), ...routes(OPEN)].filter((route) => !known.has(route)), []);
  for (const [table, secured] of [[SECURED, true], [OPEN, false]] as const) {
    for (const route of routes(table)) {
      const [method, path] = route.split(' ') as [string, string];
      const { status } = await server.request(method, path.replace(/\{\w+\}/g, '1'));
      assert.equal(status === 401, secured, `${route}: ${status}`);
    }
  }
});

test('what matches nothing, the two catch-alls of Java, answers an empty 200', async () => {
  for (const [method, path] of [['GET', '/nothing'], ['POST', '/a/b'], ['PUT', '/Reporting/anything']] as const) {
    const { status, body } = await server.request(method, path);
    assert.deepEqual([status, body], [200, ''], `${method} ${path}`);
  }
});

test('a hook without a listener stops the start and is named', () => {
  server.app.get(AccountHooks).assertComplete();
  const empty = new AccountHooks();
  empty.onPersonaCreated(async () => {});
  assert.throws(() => empty.assertComplete(), {
    name: 'StartupError',
    message: /onPersonaLogin, onPersonaLogout, onPersonaDeleted, onPersonaPassword, onPasswordReset, countOnlineUsers$/,
  });
});

/** The built program with nothing but the database and free ports, in an empty directory. */
async function startProgram(cwd: string, uri: string): Promise<{ child: ChildProcess; url: string }> {
  const main = fileURLToPath(new URL('../../src/main.js', import.meta.url));
  const env = { PATH: process.env['PATH'], MONGO_URI: uri, PORT: '0', XMPP_PORT: '0', FREEROAM_PORT: '0', RACE_PORT: '0' };
  const child = spawn(process.execPath, [main], { cwd, env });
  let out = '';
  const url = await new Promise<string>((resolve, reject) => {
    const giveUp = setTimeout(() => reject(new Error(`Did not listen: ${out}`)), 60_000);
    const read = (chunk: Buffer): void => {
      out += chunk.toString();
      const listening = /Listening on (http:\S+Engine\.svc)/.exec(out);
      if (listening) {
        clearTimeout(giveUp);
        resolve(listening[1]!);
      }
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.once('exit', (code) => {
      clearTimeout(giveUp);
      reject(new Error(`Ended with ${code}: ${out}`));
    });
  });
  return { child, url };
}

/** Ends within 5 seconds, or the test fails. */
async function stopProgram(child: ChildProcess): Promise<void> {
  const ended = once(child, 'exit', { signal: AbortSignal.timeout(5000) });
  child.kill('SIGTERM');
  try {
    await ended;
  } finally {
    child.kill('SIGKILL');
  }
}

/** The number of documents and a hash of them, for each seeded collection. */
async function seeded(uri: string): Promise<Record<string, [number, string]>> {
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const found: Record<string, [number, string]> = {};
    for (const { name } of await connection.db!.listCollections().toArray()) {
      const rows = await connection.db!.collection(name).find().sort({ _id: 1 }).toArray();
      found[name] = [rows.length, createHash('sha256').update(JSON.stringify(rows)).digest('hex')];
    }
    return found;
  } finally {
    await connection.close();
  }
}

test('npm start fills an empty database, and starts again on the filled one without changing it', async (t) => {
  const uri = testMongoUri();
  const cwd = await mkdtemp(join(tmpdir(), 'sbrw-start-'));
  let running: ChildProcess | undefined;
  t.after(async () => {
    running?.kill('SIGKILL');
    const connection = await mongoose.createConnection(uri).asPromise();
    await connection.dropDatabase();
    await connection.close();
    await rm(cwd, { recursive: true, force: true });
  });
  const run = async (): Promise<Record<string, [number, string]>> => {
    const { child, url } = await startProgram(cwd, uri);
    running = child;
    const information = await fetch(`${url}/GetServerInformation`);
    assert.equal(information.status, 200);
    assert.ok(((await information.json()) as { serverName?: string }).serverName);
    await stopProgram(child);
    return seeded(uri);
  };

  const first = await run();
  const second = await run();
  // Besides the seed there are only what the server notes about itself, such as who is online.
  assert.ok(Object.keys(first).length >= SEED_FILES.length);
  assert.ok(first['parameters']![0] > 0 && first['events']![0] > 0 && first['products']![0] > 0);
  const changing = new Set(['onlineusers']);
  for (const [name, content] of Object.entries(first)) {
    if (!changing.has(name.toLowerCase())) {
      assert.deepEqual(second[name], content, name);
    }
  }
});
