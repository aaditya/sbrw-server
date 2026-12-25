import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { TestContext } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { LoginAnnouncementService } from '../../src/account/login-announcement.service.js';
import { Mailer } from '../../src/account/mailer.js';
import { ParameterService } from '../../src/account/parameter.service.js';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { toTicks } from '../../src/common/time.js';
import { unmarshal } from '../../src/xml/xml.js';
import { FakeClock } from '../support/fake-clock.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

const TOKEN = 'the-admin-token-of-the-test';
const clock = new FakeClock();
let server: TestApp;

before(async () => {
  server = await startTestApp({ seed: false, clock, env: { ADMIN_TOKEN: TOKEN } });
  await setParameter('ANNOUNCEMENT_DOMAIN', 'http://i.imgur.com/');
});
after(() => server.close());

const sha1 = (text: string) => createHash('sha1').update(text).digest('hex');
const address = () => server.app.get(ParameterService).getStrParam('SERVER_ADDRESS')!;

async function setParameter(name: string, value: string | null): Promise<void> {
  await server.db.parameters.updateOne({ _id: name }, { $set: { value } }, { upsert: true });
  await server.app.get(ParameterService).loadParameters();
}

async function form(path: string, values: Record<string, string>): Promise<string> {
  const answer = await server.request('POST', path, { form: values });
  assert.equal(answer.status, 200, answer.body);
  assert.match(answer.headers.get('content-type')!, /^text\/html/);
  return answer.body;
}

const forgot = (email: string) => form('/RecoveryPassword/forgotPassword', { email });
const reset = (randomKey: string, password = 'new password', passwordconf = password) =>
  form('/RecoveryPassword/resetPassword', { password, passwordconf, randomKey });

/** Pages outside /Engine.svc */
const page = async (path: string) => {
  const answer = await fetch(new URL(path, server.url));
  return { status: answer.status, body: await answer.text(), type: answer.headers.get('content-type') };
};

async function register(): Promise<{ email: string; userId: number }> {
  const email = `${randomUUID()}@example.org`;
  const query = new URLSearchParams({ email, password: sha1('old password') });
  const answer = await server.request('GET', `/User/createUser?${query}`);
  return { email, userId: unmarshal('LoginStatusVO', answer.body).UserId! };
}

async function loginStatus(email: string, password: string): Promise<number> {
  const query = new URLSearchParams({ email, password: sha1(password) });
  return (await server.request('GET', `/User/authenticateUser?${query}`)).status;
}

interface Mail {
  to: string;
  subject: string;
  text: string;
  from: string | null;
}

function fakeMailer(t: TestContext, works = true, gate: Promise<void> = Promise.resolve()): Mail[] {
  const sent: Mail[] = [];
  t.mock.method(server.app.get(Mailer), 'send', async (to: string, subject: string, text: string) => {
    sent.push({ to, subject, text, from: server.app.get(Mailer).sender() });
    await gate;
    return works;
  });
  return sent;
}

const keyOf = (mail: Mail) => /randomKey=([0-9a-f]+)/.exec(mail.text)![1]!;

test('forgotPassword mails one link an hour', async (t) => {
  await setParameter('EMAIL_FROM', 'server@example.org');
  const sent = fakeMailer(t);
  const { email, userId } = await register();
  assert.equal(await forgot('nobody@example.org'), 'ERROR: Invalid email!');
  assert.equal(await forgot(email.toUpperCase()), `Link to reset password sent to: [${email}]`);
  assert.equal(sent.length, 1);
  const [mail] = sent as [Mail];
  assert.deepEqual([mail.to, mail.subject, mail.from], [email, 'Recovery Password Email', 'server@example.org']);
  assert.ok(mail.text.startsWith('Dear user,\n\nSomeone requested to recover forgotten password'));
  assert.ok(mail.text.includes(`${address()}/password?randomKey=${keyOf(mail)}\n\nThanks for playing!`));
  assert.equal(keyOf(mail).length, 64);
  assert.equal(
    await forgot(email),
    'ERROR: Recovery password link already sent, please check your spam mail box or try again in 1 hour.',
  );
  assert.equal(await server.db.recoveryPasswords.countDocuments({ userId }), 1);
});

test('a second request while the first mail is on its way gets the "already sent" text', async (t) => {
  let open!: () => void;
  const sent = fakeMailer(t, true, new Promise((resolve) => (open = resolve)));
  const { email } = await register();
  const first = forgot(email);
  const limit = performance.now() + 5000;
  while (sent.length === 0) {
    assert.ok(performance.now() < limit);
    await nextTurn();
  }
  assert.match(await forgot(email), /already sent/);
  open();
  assert.match(await first, /^Link to reset password sent to/);
  assert.equal(sent.length, 1);
});

test('a mail that cannot be sent leaves no row', async (t) => {
  const { email, userId } = await register();
  // No SMTP_URL is set here, so the real mailer cannot send.
  assert.equal(await forgot(email), "ERROR: Can't send email!");
  fakeMailer(t, false);
  assert.equal(await forgot(email), "ERROR: Can't send email!");
  assert.equal(await server.db.recoveryPasswords.countDocuments({ userId }), 0);
});

test('resetPassword changes the password once and closes the session', async (t) => {
  const sent = fakeMailer(t);
  const { email, userId } = await register();
  await forgot(email);
  const key = keyOf(sent[0]!);
  assert.equal(await reset(key, ''), 'ERROR: empty values!');
  assert.equal(await reset('', 'a'), 'ERROR: empty values!');
  assert.equal(await reset(key, 'a', 'b'), 'ERROR: Passwords not match!');
  assert.equal(await reset('0'.repeat(64)), 'ERROR: invalid randomKey!');
  assert.ok(server.app.get(TokenSessionService).findByUserId(userId));

  const answers = await Promise.all([reset(key), reset(key)]);
  assert.deepEqual(answers.sort(), ['ERROR: randomKey expired', 'Password changed!']);
  assert.equal(server.app.get(TokenSessionService).findByUserId(userId), null);
  assert.equal(await loginStatus(email, 'old password'), 500);
  assert.equal(await loginStatus(email, 'new password'), 200);
  assert.equal(await reset(key), 'ERROR: randomKey expired');
});

test('a login with the old password that a reset overtakes gets no session', async (t) => {
  const sent = fakeMailer(t);
  const { email, userId } = await register();
  await forgot(email);
  let release!: () => void;
  let arrived!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const reached = new Promise<void>((resolve) => (arrived = resolve));
  // The login holds the row with the old password while the reset runs.
  const findOne = server.db.users.findOne.bind(server.db.users);
  const mocked = t.mock.method(server.db.users, 'findOne', (...args: Parameters<typeof findOne>) => {
    mocked.mock.restore();
    return {
      lean: async () => {
        const user = await findOne(...args).lean();
        arrived();
        await gate;
        return user;
      },
    };
  });
  const login = loginStatus(email, 'old password');
  await reached;
  assert.equal(await reset(keyOf(sent[0]!)), 'Password changed!');
  release();
  assert.equal(await login, 401);
  assert.equal(server.app.get(TokenSessionService).findByUserId(userId), null);
});

test('a key is good for one hour', async (t) => {
  const sent = fakeMailer(t);
  const { email } = await register();
  await forgot(email);
  await clock.advance(3_600_001);
  assert.equal(await reset(keyOf(sent[0]!)), 'ERROR: randomKey expired');
});

test('the two pages post to the recovery endpoints and escape the key', async () => {
  const password = await page('/password?randomKey=%22%3E%3Cscript%3E');
  assert.equal(password.status, 200);
  assert.match(password.type!, /^text\/html/);
  assert.ok(password.body.includes('action="Engine.svc/RecoveryPassword/resetPassword"'));
  assert.ok(password.body.includes('name="randomKey" value="&quot;&gt;&lt;script&gt;"'));
  assert.ok(!password.body.includes('<script>'));
  const forgotten = await page('/forgotPasswd');
  assert.ok(forgotten.body.includes('action="Engine.svc/RecoveryPassword/forgotPassword"'));
});

test('without ADMIN_TOKEN the admin endpoints refuse', async () => {
  const open = await startTestApp({ seed: false });
  const post = async (path: string) => (await open.request('POST', path, { form: {} })).body;
  assert.equal(await post('/ReloadParameters'), 'ERROR! no admin token set in DB');
  assert.equal(await post('/ReloadLoginAnnouncements'), 'ERROR! no admin token set in DB');
  assert.equal(await post('/CreateTicket'), 'ERROR! invalid admin token!');
  await open.close();
});

test('the admin token reloads parameters and makes tickets', async () => {
  const wrong = { adminAuth: 'wrong', ticketAuth: 'wrong', discordName: 'someone' };
  assert.equal(await form('/ReloadParameters', wrong), 'ERROR! invalid admin token');
  assert.equal(await form('/ReloadLoginAnnouncements', wrong), 'ERROR! invalid admin token');
  assert.equal(await form('/CreateTicket', wrong), 'ERROR! invalid admin token!');

  await server.db.parameters.updateOne({ _id: 'PORTAL_DOMAIN' }, { $set: { value: 'new' } }, { upsert: true });
  assert.equal(await form('/ReloadParameters', { adminAuth: TOKEN }), 'SUCCESS! reloaded parameters');
  assert.equal(server.app.get(ParameterService).getStrParam('PORTAL_DOMAIN'), 'new');

  const ticket = () => form('/CreateTicket', { ticketAuth: TOKEN, discordName: '<b>me' });
  const first = await ticket();
  assert.match(first, /^Discord Name: \[&lt;b&gt;me\] with ticket: <strong>SBRW-[0-9a-f]{16}<\/strong>$/);
  assert.equal(await ticket(), first);
});

test('login announcements by language, cached until reloaded', async () => {
  const { headers } = await server.signUp();
  const add = (language: string | null) =>
    server.db.insert(server.db.loginAnnouncements, {
      language,
      imageUrl: `${language}.jpg`,
      type: 'ImageOnly',
      context: 'NotApplicable',
    });
  await add(null);
  await add('EN');
  await add('DE');
  const ask = async (query: string) => {
    const answer = await server.request('GET', `/LoginAnnouncements${query}`, { headers });
    assert.equal(answer.status, 200, answer.body);
    return unmarshal('LoginAnnouncementsDefinition', answer.body);
  };
  const urls = async (query: string) =>
    (await ask(query)).Announcements!.LoginAnnouncementDefinition.map((one) => one.ImageUrl);
  const english = await ask('?language=EN');
  assert.equal(english.ImagesPath, 'http://i.imgur.com/');
  assert.equal(english.Announcements!.LoginAnnouncementDefinition[0]!.ImageChecksum, -1);
  assert.deepEqual(await urls('?language=EN'), ['null.jpg', 'EN.jpg']);
  assert.deepEqual(await urls(''), ['null.jpg']);

  await add('EN');
  assert.equal((await urls('?language=EN')).length, 2);
  await form('/ReloadLoginAnnouncements', { adminAuth: TOKEN });
  assert.equal((await urls('?language=EN')).length, 3);

  const announcements = server.app.get(LoginAnnouncementService);
  for (let i = 0; i < 1000; i += 1) {
    await announcements.getLoginAnnouncements(`L${i}`);
  }
  assert.ok(announcements.cacheSize() <= 100, String(announcements.cacheSize()));
});

test('NewsArticles of the active driver and of everyone', async () => {
  const user = await server.signUp();
  const sessions = server.app.get(TokenSessionService);
  const session = sessions.findByUserId(user.userId)!;
  session.allowedPersonaIds.add(500).add(501);
  sessions.setActivePersonaId(session, 500);
  const timestamp = new Date('2021-01-01T00:00:00.999Z');
  const add = (personaId: number | null) =>
    server.db.insert(server.db.newsArticles, {
      personaId,
      type: 'FriendLeveledUp',
      filters: 'Friends',
      parameters: 'p',
      shortHALId: 's',
      longHALId: 'l',
      iconType: 3,
      sticky: 1,
      timestamp,
    });
  const own = await add(500);
  const everyone = await add(null);
  await add(501);
  const answer = await server.request('GET', '/NewsArticles', { headers: user.headers });
  const articles = unmarshal('ArrayOfNewsArticleTrans', answer.body).NewsArticleTrans;
  assert.deepEqual(articles.map((article) => article.NewsId), [own._id, everyone._id]);
  assert.deepEqual(articles[0], {
    Filters: 2,
    IconType: 3,
    LongText_HALId: 'l',
    NewsId: own._id,
    Parameters: 'p',
    PersonaId: 500,
    ShortText_HALId: 's',
    Sticky: 1,
    Timestamp: toTicks(timestamp),
    Type: 2,
  });
});

test('modding serves an empty mod list', async () => {
  const info = () => server.request('GET', '/Modding/GetModInfo');
  assert.equal((await info()).body, `{"basePath":"${address()}","serverID":"sbrw-server","features":[]}`);
  await setParameter('MODDING_ENABLED', 'false');
  assert.equal((await info()).status, 404);
  await setParameter('MODDING_ENABLED', 'true');

  const index = await page('/index.json');
  assert.equal(index.status, 200);
  assert.match(index.type!, /^application\/json/);
  const body = JSON.parse(index.body) as { built_at: string; entries: unknown[] };
  assert.deepEqual(body.entries, []);
  assert.equal(new Date(body.built_at).toISOString(), body.built_at);
});
