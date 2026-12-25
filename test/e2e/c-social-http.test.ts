// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import { XmppService } from '../../src/realtime/xmpp.service.js';
import { SocialModule } from '../../src/social/social.module.js';
import { unmarshal } from '../../src/xml/xml.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

const TOKEN = 'an-admin-token-of-length';

interface Player {
  persona: Persona;
  headers: { userId: string; securityToken: string };
}

let server: TestApp;
let names = 0;
const announced: string[] = [];

before(async () => {
  server = await startTestApp({ extra: [SocialModule], env: { ADMIN_TOKEN: TOKEN } });
  server.app.get(XmppService).sendChatAnnouncement = (text) => void announced.push(text);
});
after(() => server.close());

const player = async (): Promise<Player> => {
  const { userId, headers } = await server.signUp();
  const persona: Persona = await server.db.insert(server.db.personas, { userId, name: `HTTP${++names}` });
  const sessions = server.app.get(TokenSessionService);
  const session = sessions.findByUserId(userId)!;
  session.allowedPersonaIds.add(persona._id);
  sessions.setActivePersonaId(session, persona._id);
  return { persona, headers };
};
const get = (who: Player, path: string) => server.request('GET', path, { headers: who.headers });
const petition = (who: Player, query: string) =>
  server.request('POST', `/Social/petition?${query}`, { headers: who.headers });
const announce = (form: Record<string, string>) => server.request('POST', '/SendAnnouncement', { form });

const routes = [
  '/addfriendrequest',
  '/resolvefriendsrequest',
  '/removefriend',
  '/getfriendlistfromuserid',
  '/blockplayer',
  '/unblockplayer',
  '/getblockeduserlist',
  '/getblockersbyusers',
];

test('the friend routes need a session', async () => {
  for (const route of routes) {
    assert.equal((await server.request('GET', route)).status, 401, route);
  }
  assert.equal((await server.request('POST', '/Social/petition')).status, 401);
});

test('friends over HTTP', async () => {
  const [ann, bob] = [await player(), await player()];
  const added = await get(ann, `/addfriendrequest?displayName=${bob.persona.name}`);
  assert.equal(unmarshal('FriendResult', added.body).result, 0);
  const listed = await get(bob, '/getfriendlistfromuserid');
  assert.match(listed.body, /^<PersonaFriendsList>/);
  const accepted = await get(bob, `/resolvefriendsrequest?friendPersonaId=${ann.persona._id}&resolution=1`);
  assert.match(accepted.body, /^<PersonaBase>/);
  const removed = await get(ann, `/removefriend?friendPersonaId=${bob.persona._id}`);
  assert.equal(unmarshal('PersonaBase', removed.body).PersonaId, ann.persona._id);
});

test('a rejection answers 200 without a body', async () => {
  const [ann, bob] = [await player(), await player()];
  await get(ann, `/addfriendrequest?displayName=${bob.persona.name}`);
  const rejected = await get(bob, `/resolvefriendsrequest?friendPersonaId=${ann.persona._id}&resolution=0`);
  assert.deepEqual([rejected.status, rejected.body], [200, '']);
});

test('block and unblock over HTTP', async () => {
  const [ann, bob] = [await player(), await player()];
  assert.match((await get(ann, `/blockplayer?otherPersonaId=${bob.persona._id}`)).body, /^<PersonaBase>/);
  assert.match((await get(ann, '/getblockeduserlist')).body, /^<ArrayOfBasicBlockPlayerInfo>/);
  assert.match((await get(bob, '/getblockersbyusers')).body, new RegExp(`<long>${ann.headers.userId}</long>`));
  assert.equal((await get(ann, `/unblockplayer?otherPersonaId=${bob.persona._id}`)).status, 200);
  assert.equal((await get(ann, '/blockplayer?otherPersonaId=abc')).status, 404);
});

test('a petition is a report by the active driver (S13)', async () => {
  const [ann, bob] = [await player(), await player()];
  const query = `personaId=${bob.persona._id}&abuserPersonaId=${bob.persona._id}&petitionType=1&customCarID=2`;
  const answer = await petition(ann, `${query}&chatMinutes=3&description=%2Fkick`);
  assert.deepEqual([answer.status, answer.body], [200, '']);
  assert.equal(await server.db.reports.countDocuments({ personaId: bob.persona._id }), 0);
  const report = await server.db.reports.findOne({ personaId: ann.persona._id }).lean();
  assert.deepEqual(
    [report!.abuserPersonaId, report!.description, report!.chatMinutes, report!.hacksdetected],
    [bob.persona._id, '/kick', 3, 0],
  );
  await petition(bob, 'abuserPersonaId=1');
  const bare = await server.db.reports.findOne({ personaId: bob.persona._id }).lean();
  assert.equal(bare!.description, null);
});

test("an admin's command is run and not stored", async () => {
  const [admin, bob] = [await player(), await player()];
  await server.db.users.updateOne({ _id: Number(admin.headers.userId) }, { $set: { isAdmin: true } });
  await petition(admin, `abuserPersonaId=${bob.persona._id}&description=%2Fkick`);
  assert.equal(await server.db.reports.countDocuments({ personaId: admin.persona._id }), 0);
  assert.equal((await get(bob, '/getfriendlistfromuserid')).status, 401);
});

test('SendAnnouncement', async () => {
  const answer = async (form: Record<string, string>) => (await announce(form)).body;
  assert.equal(await answer({ message: 'hi' }), 'ERROR! invalid admin token');
  assert.equal(await answer({ message: 'hi', announcementAuth: 'wrong' }), 'ERROR! invalid admin token');
  assert.equal(announced.length, 0);
  const sent = await announce({ message: 'hi', announcementAuth: TOKEN });
  assert.equal(sent.body, 'SUCCESS! sent announcement');
  assert.match(sent.headers.get('content-type')!, /^text\/html/);
  assert.deepEqual(announced, ['hi']);
});

test('SendAnnouncement without ADMIN_TOKEN is refused', async () => {
  const bare = await startTestApp({ extra: [SocialModule] });
  try {
    const answer = await bare.request('POST', '/SendAnnouncement', { form: { message: 'hi', announcementAuth: 'x' } });
    assert.equal(answer.body, 'ERROR! no announcement token set in DB');
  } finally {
    await bare.close();
  }
});
