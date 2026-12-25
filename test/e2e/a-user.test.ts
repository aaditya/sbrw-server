import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { TestContext } from 'node:test';
import { AccountHooks } from '../../src/account/account-hooks.js';
import { BanService } from '../../src/account/ban.service.js';
import { DriverPersonaService } from '../../src/account/driver-persona.service.js';
import { OnlineUsersService } from '../../src/account/online-users.service.js';
import { ParameterService } from '../../src/account/parameter.service.js';
import { PresenceService } from '../../src/account/presence.service.js';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { UserService } from '../../src/account/user.service.js';
import { unmarshal } from '../../src/xml/xml.js';
import { FakeClock } from '../support/fake-clock.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

const clock = new FakeClock();
const loggedIn: number[] = [];
const loggedOut: number[] = [];
const passwords: [number, string][] = [];
let server: TestApp;

before(async () => {
  server = await startTestApp({ seed: false, clock });
  const hooks = server.app.get(AccountHooks);
  hooks.onPersonaLogin(async (persona) => void loggedIn.push(persona._id));
  hooks.onPersonaLogout(async (personaId) => void loggedOut.push(personaId));
  hooks.onPersonaPassword(async (personaId, password) => void passwords.push([personaId, password]));
});
after(() => server.close());

const sha1 = (text: string) => createHash('sha1').update(text).digest('hex');
const newEmail = () => `${randomUUID()}@example.org`;
const PASSWORD = sha1('password');

function register(email: string, options: { ticket?: string; headers?: Record<string, string> } = {}) {
  const query = new URLSearchParams({ email, password: PASSWORD });
  if (options.ticket !== undefined) {
    query.set('inviteTicket', options.ticket);
  }
  return server.request('GET', `/User/createUser?${query}`, { headers: options.headers });
}

function login(email: string, password = PASSWORD, headers?: Record<string, string>) {
  return server.request('GET', `/User/authenticateUser?${new URLSearchParams({ email, password })}`, { headers });
}

const status = (body: string) => unmarshal('LoginStatusVO', body);
const headersOf = (body: string) => ({ userId: String(status(body).UserId), securityToken: status(body).LoginToken! });
const userByEmail = (email: string) => server.db.users.findOne({ email: email.toLowerCase() }).lean();

async function setParameter(name: string, value: string | null): Promise<void> {
  await server.db.parameters.updateOne({ _id: name }, { $set: { value } }, { upsert: true });
  await server.app.get(ParameterService).loadParameters();
}

async function account() {
  const email = newEmail();
  const answer = await register(email);
  assert.equal(answer.status, 200, answer.body);
  const userId = status(answer.body).UserId!;
  return { email, userId, headers: headersOf(answer.body) };
}

const driver = (userId: number, name: string) => server.db.insert(server.db.personas, { userId, name });

const post = (path: string, headers: Record<string, string>, body?: string) =>
  server.request('POST', path, { headers, body });

test('createUser registers and logs in; the password is stored hashed', async () => {
  const email = `A-${randomUUID()}@Example.org`;
  const answer = await register(email);
  assert.equal(answer.status, 200, answer.body);
  assert.ok(status(answer.body).UserId! > 0);
  assert.ok(status(answer.body).LoginToken);
  const user = await userByEmail(email);
  assert.equal(user?.email, email.toLowerCase());
  assert.ok(!user.password.includes(PASSWORD));
  assert.equal(user.ipAddress, '127.0.0.1');

  const again = await register(email.toUpperCase());
  assert.equal(again.status, 500);
  assert.equal(status(again.body).Description, 'Registration Error: Registration limit reached for email!');
  const bad = await register('abc');
  assert.equal(bad.status, 500);
  assert.equal(status(bad.body).Description, 'Registration Error: Invalid Email Format!');
});

test('two registrations of one email at once: one succeeds', async () => {
  const email = newEmail();
  const answers = await Promise.all([register(email), register(email)]);
  assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 500]);
  assert.equal(await server.db.users.countDocuments({ email }), 1);
});

test('a wrong password or an unknown email is a LOGIN ERROR, and stores no hwid', async () => {
  const { email } = await account();
  const expected =
    '<LoginStatusVO><UserId>0</UserId><LoginToken></LoginToken><Description>LOGIN ERROR</Description></LoginStatusVO>';
  for (const answer of [await login(email, sha1('wrong'), { 'X-HWID': 'intruder' }), await login(newEmail())]) {
    assert.equal(answer.status, 500);
    assert.equal(answer.body, expected);
  }
  assert.equal((await userByEmail(email))?.hwid, null);
  assert.equal((await login(email.toUpperCase(), PASSWORD, { 'X-HWID': 'my machine' })).status, 200);
  assert.equal((await userByEmail(email))?.hwid, 'my machine');
});

test('a new login makes the old token invalid', async () => {
  const { email, headers } = await account();
  assert.equal((await post('/User/SecureLogout', headersOf((await login(email)).body))).status, 200);
  assert.equal((await post('/User/SecureLogout', headers)).status, 401);
});

test('a locked user and a banned machine cannot log in', async () => {
  const { email, userId } = await account();
  await server.db.users.updateOne({ _id: userId }, { $set: { isLocked: true } });
  assert.equal(status((await login(email)).body).Description, 'Account locked. Contact an administrator.');
  await server.db.users.updateOne({ _id: userId }, { $set: { isLocked: false, gameHardwareHash: `h${userId}` } });
  await server.db.insert(server.db.hardwareInfo, { hardwareHash: `h${userId}`, banned: true });
  const answer = await login(email);
  assert.equal(answer.status, 500);
  assert.equal(status(answer.body).Ban?.Reason, 'Your computer is banned from this server.');
});

test('a ban keeps the user and their machine out until it ends', async () => {
  const { email, userId } = await account();
  const hardwareHash = `ban${userId}`;
  await server.db.users.updateOne({ _id: userId }, { $set: { gameHardwareHash: hardwareHash } });
  await server.db.insert(server.db.hardwareInfo, { hardwareHash, userId });
  const bans = server.app.get(BanService);
  const user = (await userByEmail(email))!;
  const endsAt = new Date(clock.now().getTime() + 3_600_000);
  await bans.banUser(user, null, 'cheating', endsAt);
  const machine = () => server.db.hardwareInfo.findOne({ hardwareHash }).lean();
  assert.equal((await machine())?.banned, true);
  assert.equal(await bans.isBanned(user), true);

  await server.db.hardwareInfo.updateOne({ hardwareHash }, { $set: { banned: false } });
  const refused = status((await login(email)).body).Ban!;
  assert.equal(refused.Reason, 'cheating');
  const full = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'full' });
  assert.equal(refused.Expires, full.format(endsAt));
  await server.db.hardwareInfo.updateOne({ hardwareHash }, { $set: { banned: true } });

  await clock.advance(3_600_000 + 60_000);
  assert.equal((await machine())?.banned, false);
  assert.equal((await server.db.bans.findOne({ userId }).lean())?.active, false);
  assert.equal((await login(email)).status, 200);
});

test('with TICKET_TOKEN set a registration uses up one ticket', async () => {
  await setParameter('TICKET_TOKEN', 'on');
  const ticket = async () =>
    (await server.db.insert(server.db.inviteTickets, { ticket: `SBRW-${randomUUID()}` })).ticket!;
  const holder = async (name: string) => (await server.db.inviteTickets.findOne({ ticket: name }).lean())?.userId;
  const description = async (answer: ReturnType<typeof register>) => status((await answer).body).Description;

  assert.equal(await description(register(newEmail(), { ticket: 'nope' })), 'Registration Error: Invalid Ticket!');
  assert.equal(await description(register(newEmail())), 'Registration Error: Invalid Ticket!');
  const good = await ticket();
  const email = newEmail();
  const answer = await register(email, { ticket: good });
  assert.equal(answer.status, 200, answer.body);
  assert.equal(await holder(good), status(answer.body).UserId);
  assert.equal(
    await description(register(newEmail(), { ticket: good })),
    'Registration Error: Ticket already in use!',
  );

  const shared = await ticket();
  const both = await Promise.all([register(newEmail(), { ticket: shared }), register(newEmail(), { ticket: shared })]);
  assert.deepEqual(both.map((one) => one.status).sort(), [200, 500]);

  const free = await ticket();
  assert.equal((await register(email, { ticket: free })).status, 500);
  assert.equal(await holder(free), null);

  const contested = newEmail();
  const tickets = [await ticket(), await ticket()];
  const race = await Promise.all(tickets.map((name) => register(contested, { ticket: name })));
  assert.deepEqual(race.map((one) => one.status).sort(), [200, 500]);
  const holders = await Promise.all(tickets.map(holder));
  assert.equal(holders.filter((userId) => userId === null).length, 1);
  await setParameter('TICKET_TOKEN', null);
});

test('GetPermanentSession gives a new token and the drivers in order', async () => {
  const { userId, headers } = await account();
  const first = await driver(userId, `P${userId}A`);
  const second = await driver(userId, `P${userId}B`);
  passwords.length = 0;
  const answer = await post('/User/GetPermanentSession', headers);
  assert.equal(answer.status, 200, answer.body);
  const info = unmarshal('UserInfo', answer.body);
  assert.deepEqual(info.personas?.ProfileData.map((profile) => profile.PersonaId), [first._id, second._id]);
  assert.equal(info.user?.userId, userId);
  const securityToken = info.user.securityToken!;
  assert.notEqual(securityToken, headers.securityToken);
  assert.deepEqual(passwords, [
    [first._id, securityToken.slice(0, 16)],
    [second._id, securityToken.slice(0, 16)],
  ]);
  assert.equal((await post('/User/SecureLogout', headers)).status, 401);

  await setParameter('MAX_ONLINE_PLAYERS', '0');
  const full = await post('/User/GetPermanentSession', { userId: String(userId), securityToken });
  assert.equal(full.status, 503);
  assert.ok(full.body.includes('<ErrorCode>-521</ErrorCode>'), full.body);
  await setParameter('MAX_ONLINE_PLAYERS', null);
});

test('a driver logs in and out; SecureLogout closes the session', async () => {
  const { userId, headers } = await account();
  await driver(userId, `Q${userId}A`);
  const second = await driver(userId, `Q${userId}B`);
  const fresh = unmarshal('UserInfo', (await post('/User/GetPermanentSession', headers)).body);
  const own = { userId: String(userId), securityToken: fresh.user!.securityToken! };
  const sessions = server.app.get(TokenSessionService);
  const presence = server.app.get(PresenceService);

  assert.equal((await post(`/User/SecureLoginPersona?personaId=${second._id}`, own)).body, '');
  assert.ok(loggedIn.includes(second._id));
  assert.equal(sessions.findByUserId(userId)?.activePersonaId, second._id);
  assert.equal((await server.db.users.findById(userId).lean())?.selectedPersonaIndex, 1);
  const stored = await server.db.personas.findById(second._id).lean();
  assert.deepEqual([stored?.firstLogin, stored?.lastLogin], [clock.now(), clock.now()]);

  const foreign = await driver(userId + 100_000, `Q${userId}C`);
  assert.equal((await post(`/User/SecureLoginPersona?personaId=${foreign._id}`, own)).status, 503);

  presence.updatePresence(second._id, 1);
  await post(`/User/SecureLogoutPersona?personaId=${second._id}`, own);
  assert.equal(presence.getPresence(second._id), 0);
  assert.ok(loggedOut.includes(second._id));
  assert.equal(sessions.findByUserId(userId)?.activePersonaId, 0);

  await post(`/User/SecureLoginPersona?personaId=${second._id}`, own);
  presence.updatePresence(second._id, 1);
  await post('/User/SecureLogout', own);
  assert.equal(presence.getPresence(second._id), 0);
  assert.equal(sessions.findByUserId(userId), null);
});

const hardware = (vendor: string, userId: number) =>
  `<HardwareInfo><availableMem>${userId}</availableMem><cpuid0>${vendor}</cpuid0><userID>999999</userID></HardwareInfo>`;

test('SendHardwareInfo stores the machine of the session user, and another vendor closes the session', async () => {
  const first = await account();
  const second = await account();
  assert.equal((await post('/Reporting/SendHardwareInfo', first.headers, hardware('GenuineIntel', 1))).status, 200);
  const hash = (await server.db.users.findById(first.userId).lean())!.gameHardwareHash!;
  assert.match(hash, /^[0-9a-f]{40}$/);
  const owner = async () => (await server.db.hardwareInfo.find({ hardwareHash: hash }).lean()).map((row) => row.userId);
  assert.deepEqual(await owner(), [first.userId]);
  await post('/Reporting/SendHardwareInfo', second.headers, hardware('GenuineIntel', 2));
  assert.deepEqual(await owner(), [second.userId]);

  await post('/Reporting/SendHardwareInfo', second.headers, hardware('Other', 3));
  assert.equal((await post('/User/SecureLogout', second.headers)).status, 401);
});

test('the other reporting calls answer empty', async () => {
  const { headers } = await account();
  for (const [method, path] of [
    ['POST', 'SendUserSettings'],
    ['GET', 'SendMultiplayerConnect'],
    ['GET', 'SendClientPingTime'],
    ['GET', 'LoginAnnouncementClicked'],
  ]) {
    const answer = await server.request(method!, `/Reporting/${path}`, { headers });
    assert.deepEqual([answer.status, answer.body], [200, ''], path);
    assert.equal((await server.request(method!, `/Reporting/${path}`)).status, 401, path);
  }
});

test('a refused launcher gets 401 with the Java text', async () => {
  await setParameter('ENABLE_WHITELISTED_LAUNCHERS_ONLY', 'true');
  await setParameter('WHITELISTED_LAUNCHERS_ONLY', '{"sbrw":"2.1.1","legacy":"1.0","electron":"1.0"}');
  const refused = await login(newEmail(), PASSWORD, { 'X-UserAgent': 'GameLauncherReborn 2.1.0' });
  assert.equal(refused.status, 401);
  assert.ok(status(refused.body).Description?.startsWith("You're using the wrong launcher"));
  assert.equal((await register(newEmail(), { headers: { 'X-UserAgent': 'GameLauncherReborn 2.1.1' } })).status, 200);
  await setParameter('ENABLE_WHITELISTED_LAUNCHERS_ONLY', 'false');
});

test('online users are counted every minute', async () => {
  const users = await server.db.users.countDocuments();
  await clock.advance(60_000);
  const stats = server.app.get(OnlineUsersService).getOnlineUsersStats();
  assert.equal(stats?.numberOfRegistered, users);
  assert.equal(stats.numberOfOnline, 0);
});

/** Holds the next read of this user's drivers, as a slow database would. */
function holdDriverRead(t: TestContext) {
  let release!: () => void;
  let arrived!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const reached = new Promise<void>((resolve) => (arrived = resolve));
  const find = server.db.personas.find.bind(server.db.personas);
  const mocked = t.mock.method(server.db.personas, 'find', (...args: Parameters<typeof find>) => {
    mocked.mock.restore();
    return {
      lean: async () => {
        arrived();
        await gate;
        return find(...args).lean();
      },
    };
  });
  return { reached, release };
}

/** As the /ban command of an admin does it. */
async function ban(email: string): Promise<void> {
  const user = (await userByEmail(email))!;
  await server.app.get(BanService).banUser(user, null, 'cheating', null);
  server.app.get(TokenSessionService).deleteByUserId(user._id);
}

test('a ban during GetPermanentSession leaves no session', async (t) => {
  const { email, userId, headers } = await account();
  const held = holdDriverRead(t);
  const answer = post('/User/GetPermanentSession', headers);
  await held.reached;
  await ban(email);
  held.release();
  assert.equal((await answer).status, 401);
  assert.equal(server.app.get(TokenSessionService).findByUserId(userId), null);
});

test('a ban during a login leaves no session', async (t) => {
  const { email, userId, headers } = await account();
  await post('/User/SecureLogout', headers);
  const held = holdDriverRead(t);
  const answer = login(email);
  await held.reached;
  await ban(email);
  held.release();
  assert.equal((await answer).status, 401);
  assert.equal(server.app.get(TokenSessionService).findByUserId(userId), null);
});

test('a ban after GetPermanentSession stored the session leaves no chat account', async (t) => {
  const { email, userId, headers } = await account();
  await driver(userId, `R${userId}A`);
  const users = server.app.get(UserService);
  const getUserInfo = users.getUserInfo.bind(users);
  t.mock.method(users, 'getUserInfo', async (...args: Parameters<typeof getUserInfo>) => {
    await ban(email);
    return getUserInfo(...args);
  });
  passwords.length = 0;
  assert.equal((await post('/User/GetPermanentSession', headers)).status, 401);
  assert.deepEqual(passwords, []);
});

test('a ban during CreatePersona leaves no chat account', async (t) => {
  await setParameter('STARTING_CASH_AMOUNT', '1000');
  await setParameter('STARTING_LEVEL_NUMBER', '1');
  const { email, userId, headers } = await account();
  const drivers = server.app.get(DriverPersonaService);
  const createThInformation = drivers.createThInformation.bind(drivers);
  t.mock.method(drivers, 'createThInformation', async (...args: Parameters<typeof createThInformation>) => {
    await ban(email);
    return createThInformation(...args);
  });
  passwords.length = 0;
  const answer = await post(`/DriverPersona/CreatePersona?name=C${userId}A&iconIndex=0`, headers);
  assert.equal(answer.status, 401, answer.body);
  assert.deepEqual(passwords, []);
  assert.equal(await server.db.personas.countDocuments({ userId }), 0);
});
