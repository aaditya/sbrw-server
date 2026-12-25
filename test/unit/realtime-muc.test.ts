import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseJid } from '../../src/realtime/xmpp/jid.js';
import { MucRooms } from '../../src/realtime/xmpp/muc-rooms.js';
import { element, serialize } from '../../src/realtime/xmpp/xml-element.js';
import type { XmlElement } from '../../src/realtime/xmpp/xml-element.js';

const MUC = 'http://jabber.org/protocol/muc';
const USER = 'http://jabber.org/protocol/muc#user';
const OWNER = 'http://jabber.org/protocol/muc#owner';
const ROOM = 'channel.en__1@conference.127.0.0.1';

function setup() {
  const clock = { time: Date.parse('2026-12-25T11:42:00.000Z') };
  const people = new Map<number, ReturnType<typeof person>>();
  const rooms = new MucRooms('127.0.0.1', () => clock.time, (personaId, build) => {
    const target = people.get(personaId);
    target?.send(build(target.jid));
    return target !== undefined;
  });
  rooms.configure(['channel.EN__1']);

  function person(personaId: number) {
    const received: string[] = [];
    return {
      personaId,
      jid: `sbrw.${personaId}@127.0.0.1/EA-Chat`,
      received,
      send: (stanza: XmlElement) => {
        received.push(serialize(stanza));
      },
      take: () => received.splice(0),
    };
  }
  const add = (personaId: number) => {
    const made = person(personaId);
    people.set(personaId, made);
    return made;
  };
  type Person = ReturnType<typeof person>;

  const presence = (from: Person, to: string, attrs: Record<string, string> = {}, children: XmlElement[] = []) =>
    rooms.handlePresence(from, element('presence', undefined, { to, ...attrs }, children), parseJid(to)!);
  const join = (from: Person, room = 'channel.EN__1', history: Record<string, string> | null = null) => {
    const x = element('x', MUC, {}, history ? [element('history', MUC, history)] : []);
    presence(from, `${room}@conference.127.0.0.1/sbrw.${from.personaId}`, {}, [x]);
  };
  const message = (from: Person, to: string, attrs: Record<string, string>, children: XmlElement[]) =>
    rooms.handleMessage(from, element('message', undefined, { to, ...attrs }, children), parseJid(to)!);
  const say = (from: Person, text: string) =>
    message(from, 'channel.EN__1@conference.127.0.0.1', { type: 'groupchat' }, [
      element('body', undefined, {}, [text]),
    ]);
  const iq = (from: Person, to: string, type: string, children: XmlElement[]) =>
    rooms.handleIq(from, element('iq', undefined, { type, id: 'o1', to }, children), parseJid(to)!);
  return { rooms, clock, add, presence, join, message, say, iq };
}

const presenceFrom = (room: string, nick: number, to: number, item: string, extra = '', type = '') =>
  `<presence from="${room}/sbrw.${nick}" to="sbrw.${to}@127.0.0.1/EA-Chat"${type}>`
  + `<x xmlns="${USER}"><item ${item}/>${extra}</x></presence>`;
const PARTICIPANT = 'affiliation="none" role="participant"';
const OWNING = 'affiliation="owner" role="moderator"';
const SELF = '<status code="110"/>';

test('the second occupant and the first one get the three presences of a join', () => {
  const t = setup();
  const [first, second] = [t.add(200), t.add(100)];
  t.join(first);
  first.take();
  t.join(second);
  assert.deepEqual(second.take(), [
    presenceFrom(ROOM, 200, 100, PARTICIPANT),
    presenceFrom(ROOM, 100, 100, PARTICIPANT, SELF),
  ]);
  assert.deepEqual(first.take(), [presenceFrom(ROOM, 100, 200, PARTICIPANT)]);
});

test('a new room has an owner and goes away when empty; a configured one stays', () => {
  const t = setup();
  const [a, b] = [t.add(100), t.add(200)];
  const group = 'group.channel.7@conference.127.0.0.1';
  t.join(a, 'group.channel.7');
  assert.deepEqual(a.take(), [presenceFrom(group, 100, 100, OWNING, `${SELF}<status code="201"/>`)]);
  t.presence(a, `${group}/sbrw.100`, { type: 'unavailable' });
  assert.equal(t.rooms.has('group.channel.7'), false);
  a.take();
  t.join(b, 'group.channel.7');
  assert.deepEqual(b.take(), [presenceFrom(group, 200, 200, OWNING, `${SELF}<status code="201"/>`)]);

  t.join(a);
  assert.deepEqual(a.take(), [presenceFrom(ROOM, 100, 100, PARTICIPANT, SELF)]);
  t.rooms.leaveAll(a);
  assert.equal(t.rooms.has('channel.en__1'), true);
  assert.deepEqual(t.rooms.configuredRooms(), ['channel.en__1']);
});

test('messages in a room and to one occupant', () => {
  const t = setup();
  const [a, b, outside] = [t.add(100), t.add(200), t.add(300)];
  t.join(a);
  t.join(b);
  a.take();
  b.take();
  const to = 'channel.EN__1@conference.127.0.0.1';
  const children = [element('subject', undefined, {}, ['123']), element('body', undefined, {}, ['<ChatBroadcast/>'])];
  t.message(a, to, { type: 'groupchat', id: 'm1' }, children);
  for (const who of [a, b]) {
    assert.deepEqual(who.take(), [
      `<message from="${ROOM}/sbrw.100" to="${who.jid}" type="groupchat" id="m1">`
      + '<subject>123</subject><body>&lt;ChatBroadcast/&gt;</body></message>',
    ]);
  }
  t.message(outside, to, { type: 'groupchat' }, children);
  assert.match(outside.take()[0], /type="error".*<error code="406" type="modify"><not-acceptable /);
  t.message(a, to, { type: 'groupchat' }, [children[0]]);
  assert.match(a.take()[0], /<error code="403" type="auth"><forbidden /);
  t.message(a, `${to}/sbrw.200`, { type: 'chat' }, [children[1]]);
  assert.deepEqual(a.take(), []);
  assert.deepEqual(b.take(), [
    `<message from="${ROOM}/sbrw.100" to="${b.jid}" type="chat"><body>&lt;ChatBroadcast/&gt;</body></message>`,
  ]);
  t.message(a, `${to}/sbrw.999`, { type: 'chat' }, [children[1]]);
  assert.match(a.take()[0], /<error code="404" type="cancel"><item-not-found /);
});

test('a joiner gets the history it asks for', () => {
  const t = setup();
  const talker = t.add(100);
  t.join(talker);
  for (let n = 1; n <= 26; n += 1) {
    t.say(talker, `m${n}`);
    t.clock.time += 1000;
  }
  let next = 200;
  const historyFor = (history: Record<string, string> | null) => {
    const joiner = t.add((next += 1));
    t.join(joiner, 'channel.EN__1', history);
    const bodies = joiner.take().filter((s) => s.startsWith('<message'));
    t.rooms.leaveAll(joiner);
    return bodies;
  };
  const all = historyFor(null);
  assert.equal(all.length, 25);
  assert.equal(all[0],
    `<message from="${ROOM}/sbrw.100" to="sbrw.201@127.0.0.1/EA-Chat" type="groupchat"><body>m2</body>`
    + `<delay xmlns="urn:xmpp:delay" from="${ROOM}" stamp="2026-12-25T11:42:01.000Z"/></message>`);
  assert.match(all[24], /<body>m26<\/body>/);
  assert.equal(historyFor({ maxstanzas: '0' }).length, 0);
  assert.equal(historyFor({ maxstanzas: '2' }).length, 2);
  assert.equal(historyFor({ maxchars: '0' }).length, 0);
  assert.equal(historyFor({ maxchars: '7' }).length, 2);
  assert.equal(historyFor({ seconds: '10' }).length, 10);
  assert.equal(historyFor({ since: '2026-12-25T11:42:24.000Z' }).length, 2);
});

test('joins that are refused', () => {
  const t = setup();
  const [a, b] = [t.add(100), t.add(200)];
  const room = 'channel.EN__1@conference.127.0.0.1';
  t.presence(a, room, { id: 'p1' });
  assert.match(a.take()[0], /type="error" id="p1">.*<error code="400" type="modify"><jid-malformed /);
  t.presence(a, `${room}/Racer`);
  assert.equal(a.take().length, 1);
  t.presence(b, `${room}/Racer`);
  assert.deepEqual(b.take(), [
    `<presence from="${ROOM}/Racer" to="${b.jid}" type="error"><x xmlns="${MUC}"/><error code="409" type="cancel">`
    + '<conflict xmlns="urn:ietf:params:xml:ns:xmpp-stanzas"/></error></presence>',
  ]);
  t.presence(a, `group.channel.1@conference.127.0.0.1/sbrw.200`);
  assert.match(a.take()[0], /<error code="403" type="auth"><forbidden /);
  assert.equal(t.rooms.has('group.channel.1'), false);
  t.presence(a, `${room}/Other`);
  assert.match(a.take()[0], /<error code="405" type="cancel"><not-allowed /);
  for (let n = 2; n <= 20; n += 1) {
    t.join(a, `room${n}`);
  }
  a.take();
  t.join(a, 'room21');
  assert.match(a.take()[0], /<error code="405" type="cancel"><not-allowed /);
  assert.equal(t.rooms.has('room21'), false);
});

test('a second join with the muc element repeats the list, without it the status is relayed', () => {
  const t = setup();
  const [a, b] = [t.add(100), t.add(200)];
  t.join(a);
  t.join(b);
  t.say(a, 'hi');
  a.take();
  b.take();
  t.join(b);
  assert.equal(b.take().length, 3);
  assert.deepEqual(a.take(), []);
  t.presence(b, `${ROOM}/sbrw.200`, {}, [element('show', undefined, {}, ['away'])]);
  assert.deepEqual(a.take(), [
    `<presence from="${ROOM}/sbrw.200" to="${a.jid}"><show>away</show>`
    + `<x xmlns="${USER}"><item ${PARTICIPANT}/></x></presence>`,
  ]);
  assert.match(b.take()[0], /<show>away<\/show>.*<status code="110"\/>/);
});

test('leaving tells the occupants; a lost connection tells only the others', () => {
  const t = setup();
  const [a, b] = [t.add(100), t.add(200)];
  t.join(a);
  t.join(b);
  a.take();
  b.take();
  const gone = 'affiliation="none" role="none"';
  const type = ' type="unavailable"';
  t.presence(b, `${ROOM}/sbrw.200`, { type: 'unavailable' });
  assert.deepEqual(a.take(), [presenceFrom(ROOM, 200, 100, gone, '', type)]);
  assert.deepEqual(b.take(), [presenceFrom(ROOM, 200, 200, gone, SELF, type)]);
  t.join(b);
  a.take();
  b.take();
  t.rooms.leaveAll(b);
  assert.deepEqual(a.take(), [presenceFrom(ROOM, 200, 100, gone, '', type)]);
  assert.deepEqual(b.take(), []);
});

test('the owner configures and destroys a room, invitations reach the invited', () => {
  const t = setup();
  const [a, b] = [t.add(100), t.add(200)];
  const group = 'group.channel.7@conference.127.0.0.1';
  t.join(a, 'group.channel.7');
  a.take();
  const query = (child?: XmlElement) => [element('query', OWNER, {}, child ? [child] : [])];
  assert.equal(t.iq(a, group, 'get', query()), true);
  assert.deepEqual(a.take(), [
    `<iq type="result" id="o1" from="${group}" to="${a.jid}"><query xmlns="${OWNER}">`
    + '<x xmlns="jabber:x:data" type="form"/></query></iq>',
  ]);
  t.iq(a, group, 'set', query(element('x', 'jabber:x:data', { type: 'submit' })));
  assert.deepEqual(a.take(), [`<iq type="result" id="o1" from="${group}" to="${a.jid}"/>`]);
  t.iq(b, group, 'get', query());
  assert.match(b.take()[0], /<error code="403" type="auth">/);
  assert.equal(t.iq(a, group, 'get', [element('query', 'jabber:iq:version')]), false);

  const invite = (name: string, to: string) =>
    [element('x', USER, {}, [element(name, USER, { to }, [element('reason', USER, {}, ['come'])])])];
  t.message(a, group, {}, invite('invite', 'sbrw.200@127.0.0.1'));
  assert.deepEqual(b.take(), [
    `<message from="${group}" to="${b.jid}"><x xmlns="${USER}"><invite from="${a.jid}"><reason>come</reason>`
    + `</invite></x><x xmlns="jabber:x:conference" jid="${group}"/></message>`,
  ]);
  t.message(b, group, {}, invite('decline', 'sbrw.100@127.0.0.1'));
  assert.deepEqual(a.take(), [
    `<message from="${group}" to="${a.jid}"><x xmlns="${USER}"><decline from="${b.jid}"><reason>come</reason>`
    + '</decline></x></message>',
  ]);
  t.message(b, group, {}, invite('invite', 'sbrw.100@127.0.0.1'));
  assert.match(b.take()[0], /<error code="406" type="modify">/);
  assert.deepEqual(a.take(), []);

  t.join(b, 'group.channel.7');
  a.take();
  b.take();
  t.iq(a, group, 'set', query(element('destroy', OWNER)));
  const destroyed = (nick: number, item: string) =>
    presenceFrom(group, nick, nick, item, '<destroy/>', ' type="unavailable"');
  assert.deepEqual(b.take(), [destroyed(200, 'affiliation="none" role="none"')]);
  assert.deepEqual(a.take(), [
    destroyed(100, 'affiliation="owner" role="none"'),
    `<iq type="result" id="o1" from="${group}" to="${a.jid}"/>`,
  ]);
  assert.equal(t.rooms.has('group.channel.7'), false);
});

test('groups, occupants and announcements', () => {
  const t = setup();
  const [a, b] = [t.add(100), t.add(200)];
  t.join(a);
  assert.deepEqual(t.rooms.groupOf(100), []);
  t.join(a, 'group.channel.7');
  t.join(b, 'group.channel.7');
  assert.deepEqual(t.rooms.groupOf(100), [100, 200]);
  assert.deepEqual(t.rooms.occupantsOf('CHANNEL.en__1'), [100]);
  a.take();
  assert.equal(t.rooms.announce('channel.EN__1', '1337733113377331', '<a/>'), 1);
  assert.deepEqual(a.take(), [
    `<message from="${ROOM}/sbrw.engine.engine" to="${a.jid}" type="groupchat" id="JN_1234567">`
    + '<subject>1337733113377331</subject><body>&lt;a/&gt;</body></message>',
  ]);
  assert.equal(t.rooms.announce('nowhere', 's', 'b'), 0);
  t.join(b);
  assert.equal(b.take().filter((s) => s.startsWith('<message')).length, 0);
});
