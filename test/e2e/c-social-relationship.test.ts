// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { DriverPersonaService } from '../../src/account/driver-persona.service.js';
import { PresenceService } from '../../src/account/presence.service.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import type { XmppService } from '../../src/realtime/xmpp.service.js';
import { SocialRelationshipService } from '../../src/social/social-relationship.service.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

interface Sent {
  personaId: number;
  typeName: string;
  value: any;
}

let server: TestApp;
let presence: PresenceService;
let social: SocialRelationshipService;
const sent: Sent[] = [];
let failSend = false;
let names = 0;
let ann: Persona;
let bob: Persona;
let cid: Persona;

before(async () => {
  server = await startTestApp();
  presence = server.app.get(PresenceService);
  const xmpp = {
    sendToPersona: (personaId: number, typeName: string, value: unknown) => {
      if (failSend) {
        throw new Error('no chat');
      }
      sent.push({ personaId, typeName, value });
      return true;
    },
  } as unknown as XmppService;
  social = new SocialRelationshipService(server.db, server.app.get(DriverPersonaService), presence, xmpp);
  social.onModuleInit();
});
after(() => server.close());

const driver = async (userId: number): Promise<Persona> =>
  server.db.insert(server.db.personas, { userId, name: `SOC${++names}`, iconIndex: 2, level: 3 });
const user = async (): Promise<Persona> => driver((await server.signUp()).userId);

beforeEach(async () => {
  [ann, bob, cid] = [await user(), await user(), await user()];
  sent.length = 0;
});

/** [userId, remoteUserId, status] of the pair's rows. */
const rows = async (a: Persona, b: Persona): Promise<number[][]> => {
  const ids = [a.userId, b.userId];
  const found = await server.db.socialRelationships.find({ userId: { $in: ids }, remoteUserId: { $in: ids } }).lean();
  return found.map((row) => [row.userId, row.remoteUserId, row.status]).sort((x, y) => x[0]! - y[0]!);
};
const pair = (a: Persona, statusA: number, b: Persona, statusB: number) =>
  [
    [a.userId, b.userId, statusA],
    [b.userId, a.userId, statusB],
  ].sort((x, y) => x[0]! - y[0]!);

const befriend = async (a: Persona, b: Persona) => {
  await social.addFriend(a._id, b.name);
  await social.resolveFriendsRequest(b._id, a._id, 1);
  sent.length = 0;
};

const engineError = (code: EngineErrorCode) => (error: unknown) =>
  error instanceof EngineError && error.code === code && !error.fatal;
const notResolvable = engineError(EngineErrorCode.SocialFriendRequestNotResolvable);

test('a friend request', async () => {
  const result = await social.addFriend(ann._id, bob.name.toLowerCase());
  assert.deepEqual(await rows(ann, bob), pair(ann, 3, bob, 0));
  assert.equal(result.result, 0);
  const friend = { originalName: 'test', socialNetwork: 0, iconIndex: 2, level: 3 };
  assert.deepEqual(result.persona, { ...friend, personaId: bob._id, name: bob.name, userId: bob.userId });
  assert.deepEqual(sent, [
    {
      personaId: bob._id,
      typeName: 'XMPP_FriendPersonaType',
      value: { ...friend, personaId: ann._id, name: ann.name, userId: ann.userId, presence: 3 },
    },
  ]);
});

test('requests that are refused', async () => {
  const other = await driver(ann.userId);
  assert.equal((await social.addFriend(ann._id, 'NOBODY')).result, 3);
  assert.equal((await social.addFriend(ann._id, null)).result, 3);
  assert.equal((await social.addFriend(ann._id, ann.name)).result, 1);
  assert.equal((await social.addFriend(ann._id, other.name)).result, 1);
  await social.addFriend(ann._id, bob.name);
  assert.equal((await social.addFriend(ann._id, bob.name)).result, 2);
  assert.equal((await social.addFriend(bob._id, ann.name)).result, 2);
  await social.blockPlayer(cid.userId, cid._id, ann._id);
  await assert.rejects(social.addFriend(ann._id, cid.name), notResolvable);
  await assert.rejects(social.addFriend(0, bob.name), engineError(EngineErrorCode.FailedSessionSecurityPolicy));
});

test('two who add each other at once make one pair of rows', async () => {
  const results = await Promise.all([social.addFriend(ann._id, bob.name), social.addFriend(bob._id, ann.name)]);
  assert.deepEqual(results.map((result) => result.result).sort(), [0, 2]);
  assert.equal((await rows(ann, bob)).length, 2);
});

test('only the receiver can accept', async () => {
  await social.addFriend(ann._id, bob.name);
  presence.updatePresence(bob._id, 1);
  await setTimeout(50);
  sent.length = 0;
  await assert.rejects(social.resolveFriendsRequest(ann._id, bob._id, 1), notResolvable);
  await assert.rejects(social.resolveFriendsRequest(ann._id, bob._id, 0), notResolvable);
  await assert.rejects(social.resolveFriendsRequest(bob._id, ann._id, 2), notResolvable);
  assert.deepEqual(await rows(ann, bob), pair(ann, 3, bob, 0));
  assert.equal(sent.length, 0);

  const answer = await social.resolveFriendsRequest(bob._id, ann._id, 1);
  assert.equal(answer!.PersonaId, ann._id);
  assert.deepEqual(await rows(ann, bob), pair(ann, 1, bob, 1));
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.personaId, ann._id);
  assert.equal(sent[0]!.typeName, 'XMPP_ResponseTypePersonaBase');
  assert.equal(sent[0]!.value.PersonaBase.PersonaId, bob._id);
  assert.equal(sent[0]!.value.PersonaBase.Presence, 1);
  presence.removePresence(bob._id);
});

test('a blocked request cannot be accepted', async () => {
  await social.addFriend(ann._id, bob.name);
  await social.blockPlayer(bob.userId, bob._id, ann._id);
  await assert.rejects(social.resolveFriendsRequest(bob._id, ann._id, 1), notResolvable);
  await assert.rejects(social.resolveFriendsRequest(ann._id, bob._id, 1), notResolvable);
  assert.deepEqual(await rows(ann, bob), [[bob.userId, ann.userId, 2]]);
});

test('reject', async () => {
  await social.addFriend(ann._id, bob.name);
  sent.length = 0;
  assert.equal(await social.resolveFriendsRequest(bob._id, ann._id, 0), null);
  assert.deepEqual(await rows(ann, bob), []);
  assert.equal(sent[0]!.personaId, ann._id);
  assert.equal(sent[0]!.value.PersonaBase.Presence, 0);
});

test('remove', async () => {
  await assert.rejects(social.removeFriend(ann._id, bob._id), notResolvable);
  await befriend(ann, bob);
  assert.equal((await social.removeFriend(ann._id, bob._id))!.PersonaId, ann._id);
  assert.deepEqual(await rows(ann, bob), []);
  await social.blockPlayer(bob.userId, bob._id, ann._id);
  await assert.rejects(social.removeFriend(ann._id, bob._id), notResolvable);
  await assert.rejects(social.removeFriend(bob._id, ann._id), notResolvable);
  assert.deepEqual(await rows(ann, bob), [[bob.userId, ann.userId, 2]]);
});

test('block and unblock', async () => {
  await befriend(ann, bob);
  assert.equal((await social.blockPlayer(ann.userId, ann._id, bob._id)).PersonaId, bob._id);
  assert.deepEqual(await rows(ann, bob), [[ann.userId, bob.userId, 2]]);
  assert.equal(sent[0]!.personaId, bob._id);
  assert.equal(sent[0]!.value.PersonaBase.Presence, 0);

  // Blocking someone who blocked you leaves their block, and they hear nothing.
  sent.length = 0;
  await social.blockPlayer(bob.userId, bob._id, ann._id);
  assert.deepEqual(await rows(ann, bob), pair(ann, 2, bob, 2));
  assert.equal(sent.length, 0);

  await social.unblockPlayer(bob.userId, ann._id);
  assert.deepEqual(await rows(ann, bob), [[ann.userId, bob.userId, 2]]);
  await assert.rejects(social.unblockPlayer(bob.userId, ann._id), notResolvable);
});

test('the lists', async () => {
  const annsOther = await driver(ann.userId);
  const cidsOther = await driver(cid.userId);
  await social.addFriend(ann._id, bob.name);
  await befriend(cid, bob);
  presence.updatePresence(cid._id, 2);

  const friends = (await social.getFriendsList(bob.userId)).friendPersona!.FriendPersona!;
  assert.deepEqual(
    friends.map((friend) => [friend.personaId, friend.presence]),
    [
      [ann._id, 3],
      [cid._id, 2],
      [cidsOther._id, 0],
    ],
  );
  assert.deepEqual((await social.getFriendsList(ann.userId)).friendPersona!.FriendPersona, []);
  presence.removePresence(cid._id);

  await social.blockPlayer(bob.userId, bob._id, ann._id);
  assert.deepEqual((await social.getBlockedUserList(bob.userId)).BasicBlockPlayerInfo, [
    { personaId: ann._id, userId: ann.userId },
    { personaId: annsOther._id, userId: ann.userId },
  ]);
  assert.deepEqual((await social.getBlockersByUsers(ann._id)).long, [bob.userId]);
  await assert.rejects(social.getBlockersByUsers(0), engineError(EngineErrorCode.RemotePersonaIdInvalid));
});

/** Waits for a listener that nobody awaits. */
const until = async (condition: () => boolean) => {
  for (let i = 0; i < 200 && !condition(); i++) {
    await setTimeout(10);
  }
  assert.ok(condition());
};

test('a presence update reaches the drivers of the rows', async () => {
  await befriend(ann, bob);
  await befriend(ann, cid);
  presence.updatePresence(ann._id, 1);
  await until(() => sent.length === 2);
  assert.deepEqual(sent.map((message) => message.personaId).sort(), [bob._id, cid._id].sort());
  assert.ok(sent.every((message) => message.value.PersonaBase.Presence === 1));

  failSend = true;
  presence.removePresence(ann._id);
  await setTimeout(100);
  failSend = false;
});
