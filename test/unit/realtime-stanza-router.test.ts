import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { StanzaRouter } from '../../src/realtime/xmpp/stanza-router.js';
import type { StreamErrorCondition } from '../../src/realtime/xmpp/types.js';
import { element, serialize } from '../../src/realtime/xmpp/xml-element.js';
import type { XmlElement } from '../../src/realtime/xmpp/xml-element.js';

const AUTH = 'jabber:iq:auth';
const MUC = 'http://jabber.org/protocol/muc';
const INFO = 'http://jabber.org/protocol/disco#info';
const ITEMS = 'http://jabber.org/protocol/disco#items';
const STREAM_ID = '3c1f9a7be0123456789abcde';
const PASSWORD = '0123456789abcdef';
const DIGEST = '9eb90663b960d682b9466601fe629cce92ad8028';
const CONFERENCE = 'conference.127.0.0.1';
const FULL = 'sbrw.100@127.0.0.1/EA-Chat';

const text = (name: string, value: string, ns?: string) => element(name, ns, {}, [value]);
const iq = (type: string, id: string | undefined, child: XmlElement | null, to?: string) =>
  element('iq', undefined, { type, id, to }, child ? [child] : []);
const login = (fields: Record<string, string>, id = 'EA-Chat-2') =>
  iq('set', id, element('query', AUTH, {}, Object.entries(fields).map(([name, value]) => text(name, value, AUTH))));

function setup(clock = { now: 0 }) {
  const router = new StanzaRouter('127.0.0.1', () => clock.now);
  router.rooms.configure(['channel.EN__1']);
  router.setAccount(100, PASSWORD);
  router.setAccount(200, PASSWORD);

  function connect(log: string[] = []) {
    const connection = {
      streamId: STREAM_ID,
      sent: [] as string[],
      closed: [] as (StreamErrorCondition | undefined)[],
      jid: '',
      send(stanza: XmlElement) {
        this.sent.push(serialize(stanza));
        log.push(serialize(stanza));
      },
      close(error?: StreamErrorCondition) {
        this.closed.push(error);
        log.push(`close ${error}`);
        router.onClose(this);
      },
      markAuthenticated(jid: string) {
        this.jid = jid;
      },
      take() {
        return this.sent.splice(0);
      },
      give(stanza: XmlElement) {
        router.onStanza(this, stanza);
        return this.take();
      },
    };
    return connection;
  }
  function online(personaId: number, log?: string[]) {
    const connection = connect(log);
    const digest = createHash('sha1').update(STREAM_ID + PASSWORD).digest('hex');
    connection.give(login({ username: `sbrw.${personaId}`, digest, resource: 'EA-Chat' }));
    assert.equal(connection.jid, `sbrw.${personaId}@127.0.0.1/EA-Chat`);
    return connection;
  }
  const join = (connection: ReturnType<typeof connect>, personaId: number) =>
    connection.give(element('presence', undefined, { to: `channel.EN__1@${CONFERENCE}/sbrw.${personaId}` },
      [element('x', MUC)]));
  return { router, connect, online, join };
}

test('login by digest', () => {
  const t = setup();
  const c = t.connect();
  const fields = element('query', AUTH, {}, [text('username', 'sbrw.100', AUTH)]);
  assert.deepEqual(c.give(iq('get', 'EA-Chat-1', fields)), [
    '<iq type="result" id="EA-Chat-1"><query xmlns="jabber:iq:auth"><username>sbrw.100</username><password/>'
    + '<digest/><resource/></query></iq>',
  ]);
  assert.deepEqual(c.give(login({ username: 'sbrw.100', digest: DIGEST, resource: 'EA-Chat' })), [
    `<iq type="result" id="EA-Chat-2" to="${FULL}"/>`,
  ]);
  assert.equal(c.jid, FULL);
});

test('login by password, upper-case digest and a full username', () => {
  const accepted: Record<string, string>[] = [
    { username: 'sbrw.100', password: PASSWORD },
    { username: 'sbrw.100', digest: DIGEST.toUpperCase() },
    { username: ' SBRW.100@127.0.0.1 ', digest: DIGEST },
  ];
  for (const fields of accepted) {
    const c = setup().connect();
    c.give(login({ ...fields, resource: 'EA-Chat' }));
    assert.equal(c.jid, FULL, JSON.stringify(fields));
  }
});

test('logins that are refused', () => {
  const t = setup();
  const good = { username: 'sbrw.100', digest: DIGEST, resource: 'EA-Chat' };
  const refused: [Record<string, string>, string][] = [
    [{ ...good, digest: DIGEST.replace('9', '8') }, '401'],
    [{ ...good, username: 'sbrw.999' }, '401'],
    [{ ...good, username: 'sbrw.engine.engine' }, '401'],
    [{ ...good, username: 'sbrw.100@other' }, '401'],
    [{ username: 'sbrw.100', digest: DIGEST }, '406'],
    [{}, '403'],
  ];
  for (const [fields, code] of refused) {
    const c = t.connect();
    const reply = c.give(login(fields));
    assert.match(reply[0], new RegExp(`^<iq type="error" id="EA-Chat-2">.*<error code="${code}"`), code);
    assert.equal(c.jid, '');
  }
  const c = t.online(100);
  assert.match(c.give(login(good))[0], /<error code="405" type="cancel">/);
  const guesser = t.connect();
  for (let n = 0; n < 5; n += 1) {
    assert.deepEqual(guesser.closed, []);
    guesser.give(login({ ...good, digest: 'x' }));
  }
  assert.deepEqual(guesser.closed, ['policy-violation']);
});

test('a second login takes the place of the first', () => {
  const t = setup();
  const log: string[] = [];
  const watcher = t.online(200, log);
  t.join(watcher, 200);
  const first = t.online(100, log);
  t.join(first, 100);
  log.length = 0;
  const second = t.online(100, log);
  assert.deepEqual(first.closed, ['conflict']);
  assert.match(log[0], /type="unavailable"/);
  assert.equal(log[1], 'close conflict');
  assert.match(log[2], /^<iq type="result"/);
  t.router.onClose(first);
  assert.equal(t.router.onlineCount(), 2);
  assert.deepEqual(t.router.onlinePersonas().sort(), [100, 200]);
  assert.equal(t.router.sendServerMessage(100, 'x'), true);
  assert.equal(second.take().length, 1);
});

test('before login only the login is allowed', () => {
  const t = setup();
  const c = t.connect();
  assert.match(c.give(iq('get', 'a', element('ping', 'urn:xmpp:ping')))[0], /<error code="401" type="auth">/);
  c.give(element('message', undefined, { to: 'sbrw.100@127.0.0.1' }));
  assert.deepEqual(c.closed, ['not-authorized']);
});

test('what the server answers after login', () => {
  const t = setup();
  const c = t.online(100);
  const ok = (id: string, body = '', from = '') => {
    const start = `<iq type="result" id="${id}"${from && ` from="${from}"`} to="${FULL}"`;
    return [body ? `${start}>${body}</iq>` : `${start}/>`];
  };
  const session = 'urn:ietf:params:xml:ns:xmpp-session';
  const bind = 'urn:ietf:params:xml:ns:xmpp-bind';
  assert.deepEqual(c.give(iq('set', 's', element('session', session))), ok('s'));
  const bound = `<bind xmlns="${bind}"><jid>${FULL}</jid></bind>`;
  assert.deepEqual(c.give(iq('set', 'b', element('bind', bind))), ok('b', bound));
  const roster = element('query', 'jabber:iq:roster');
  assert.deepEqual(c.give(iq('get', 'r', roster)), ok('r', '<query xmlns="jabber:iq:roster"/>'));
  assert.deepEqual(c.give(iq('get', 'p1', element('ping', 'urn:xmpp:ping'))), ok('p1'));
  assert.deepEqual(c.give(iq('get', 'd1', element('query', INFO), '127.0.0.1')), ok('d1',
    `<query xmlns="${INFO}"><identity category="server" type="im" name="SBRW"/><feature var="${INFO}"/>`
    + `<feature var="${ITEMS}"/><feature var="urn:xmpp:ping"/></query>`, '127.0.0.1'));
  assert.deepEqual(c.give(iq('get', 'd2', element('query', ITEMS), '127.0.0.1')), ok('d2',
    `<query xmlns="${ITEMS}"><item jid="${CONFERENCE}" name="Public Chatrooms"/></query>`, '127.0.0.1'));
  assert.deepEqual(c.give(iq('get', 'd3', element('query', INFO), CONFERENCE)), ok('d3',
    `<query xmlns="${INFO}"><identity category="conference" type="text" name="Public Chatrooms"/>`
    + `<feature var="${MUC}"/><feature var="${INFO}"/><feature var="${ITEMS}"/></query>`, CONFERENCE));
  assert.deepEqual(c.give(iq('get', 'd4', element('query', ITEMS), CONFERENCE)), ok('d4',
    `<query xmlns="${ITEMS}"><item jid="channel.en__1@${CONFERENCE}" name="channel.en__1"/></query>`, CONFERENCE));
  const room = `channel.en__1@${CONFERENCE}`;
  assert.deepEqual(c.give(iq('get', 'd5', element('query', INFO), room)), ok('d5',
    `<query xmlns="${INFO}"><identity category="conference" type="text" name="channel.en__1"/>`
    + `<feature var="${MUC}"/></query>`, room));
  assert.match(c.give(iq('get', 'd6', element('query', INFO), `nowhere@${CONFERENCE}`))[0], /<error code="404"/);
  assert.deepEqual(c.give(iq('get', 'u', element('query', 'jabber:iq:version'))), [
    `<iq type="error" id="u" to="${FULL}"><query xmlns="jabber:iq:version"/><error code="503" type="cancel">`
    + '<service-unavailable xmlns="urn:ietf:params:xml:ns:xmpp-stanzas"/></error></iq>',
  ]);
  assert.match(c.give(iq('get', undefined, element('ping', 'urn:xmpp:ping')))[0], /<error code="400" type="modify">/);
  assert.deepEqual(c.give(iq('result', 'ping-1', null)), []);
  c.give(element('foo'));
  assert.deepEqual(c.closed, ['unsupported-stanza-type']);
});

test('private messages carry the true sender', () => {
  const t = setup();
  const [a, b] = [t.online(100), t.online(200)];
  const message = (to: string, body: string) =>
    element('message', undefined, { from: 'sbrw.999@127.0.0.1', to, type: 'chat', id: 'm' }, [text('body', body)]);
  assert.deepEqual(a.give(message('sbrw.200@127.0.0.1', 'hi')), []);
  assert.deepEqual(b.take(), [
    `<message from="${FULL}" to="sbrw.200@127.0.0.1" type="chat" id="m"><body>hi</body></message>`,
  ]);
  assert.deepEqual(a.give(message('sbrw.300@127.0.0.1', 'hi')), []);
  assert.match(a.give(iq('get', 'q', element('ping', 'urn:xmpp:ping'), 'sbrw.300@127.0.0.1'))[0], /<error code="503"/);
});

test('rooms are reached through the conference domain and left on close', () => {
  const t = setup();
  const [a, b] = [t.online(100), t.online(200)];
  t.join(a, 100);
  t.join(b, 200);
  a.take();
  const say = element('message', undefined, { to: `channel.EN__1@${CONFERENCE}`, type: 'groupchat' },
    [text('body', 'hi')]);
  assert.equal(b.give(say).length, 1);
  assert.equal(a.take().length, 1);
  b.give(element('presence', undefined, { type: 'unavailable' }));
  assert.deepEqual(t.router.rooms.occupantsOf('channel.en__1'), [100]);
  t.router.onClose(a);
  assert.deepEqual(t.router.rooms.occupantsOf('channel.en__1'), []);
});

test('a forged game message is not delivered', () => {
  const t = setup();
  const [a, b] = [t.online(100), t.online(200)];
  t.join(a, 100);
  t.join(b, 200);
  a.take();
  b.take();
  const forged = [text('body', '<LobbyInvite/>')];
  const nested = [element('body', undefined, {}, [element('LobbyInvite')])];
  for (const [to, type, children] of [
    [`channel.EN__1@${CONFERENCE}`, 'groupchat', forged],
    [`channel.EN__1@${CONFERENCE}/sbrw.200`, 'chat', forged],
    ['sbrw.200@127.0.0.1', 'chat', forged],
    ['sbrw.200@127.0.0.1', 'chat', [text('body', 'hi'), ...forged]],
    ['sbrw.200@127.0.0.1', 'chat', nested],
  ] as const) {
    const reply = a.give(element('message', undefined, { to, type }, children));
    assert.match(reply[0], /^<message .*type="error"><error code="403" type="auth">/, to);
    assert.deepEqual(b.take(), [], to);
  }
});

test('server messages and removed accounts', () => {
  const t = setup();
  const c = t.online(100);
  assert.equal(t.router.sendServerMessage(100, '<a/>'), true);
  assert.deepEqual(c.take(), [
    '<message from="sbrw.engine.engine@127.0.0.1/EA_Chat" to="sbrw.100@127.0.0.1" id="JN_1234567">'
    + '<subject>1337733113377331</subject><body>&lt;a/&gt;</body></message>',
  ]);
  assert.equal(t.router.sendServerMessage(200, '<a/>'), false);
  t.router.removeAccount(100);
  assert.deepEqual(c.closed, ['not-authorized']);
  assert.equal(t.router.onlineCount(), 0);
  const again = t.connect();
  assert.match(again.give(login({ username: 'sbrw.100', digest: DIGEST, resource: 'EA-Chat' }))[0], /code="401"/);
});

test('every element of a relayed stanza is guarded, and a second body is refused', () => {
  const t = setup();
  const [a, b] = [t.online(100), t.online(200)];
  t.join(a, 100);
  t.join(b, 200);
  a.take();
  b.take();
  const body = text('body', 'hi');
  const invite = '<LobbyInvite/>';
  const hidden = [
    [body, body],
    [body, element('body', 'urn:other', {}, ['there'])],
    [body, text('subject', invite)],
    [body, element('x', 'urn:other', {}, [element('LobbyInvite')])],
    [body, element('x', 'urn:other', {}, [element('y', 'urn:other', {}, [invite])])],
    [body, element('FromPersonaId', 'urn:other', {}, ['200'])],
    [element('body', undefined, {}, ['<Lobby', element('i'), 'Invite/>'])],
    [element('body', undefined, {}, ['<Lobby', text('i', 'Invite/>')])],
  ];
  for (const [index, children] of hidden.entries()) {
    for (const to of ['sbrw.200@127.0.0.1', `channel.EN__1@${CONFERENCE}`]) {
      const type = to.includes('@conference') ? 'groupchat' : 'chat';
      const reply = a.give(element('message', undefined, { to, type }, children));
      assert.match(reply[0] ?? '', /<error code="403" type="auth">/, `${index} ${to}`);
      assert.deepEqual(b.take(), [], `${index} ${to}`);
    }
  }
  const status = text('status', invite);
  for (const to of ['sbrw.200@127.0.0.1', `channel.EN__1@${CONFERENCE}/sbrw.100`]) {
    assert.match(a.give(element('presence', undefined, { to }, [status]))[0] ?? '', /code="403"/, to);
    assert.deepEqual(b.take(), [], to);
  }
  const query = element('query', 'urn:other', {}, [invite]);
  assert.match(a.give(iq('get', 'q', query, 'sbrw.200@127.0.0.1'))[0] ?? '', /code="403"/);
  assert.deepEqual(b.take(), []);
});

test('a session has 20 stanzas at once, refilled at 5 a second, and is closed after 100 drops', () => {
  const clock = { now: 0 };
  const t = setup(clock);
  const c = t.online(100);
  const ping = iq('get', 'p', element('ping', 'urn:xmpp:ping'));
  const answered = (count: number) => Array.from({ length: count }, () => c.give(ping).length)
    .reduce((sum, replies) => sum + replies, 0);
  assert.equal(answered(25), 20);
  clock.now += 1000;
  assert.equal(answered(10), 5);
  // Never more than 20 are saved up.
  clock.now += 60_000;
  assert.equal(answered(30), 20);
  // 20 stanzas have been dropped so far.
  assert.equal(answered(79), 0);
  assert.deepEqual(c.closed, []);
  assert.equal(answered(1), 0);
  assert.deepEqual(c.closed, ['policy-violation']);
  assert.equal(t.router.onlineCount(), 0);
});

test('a body of more than 8192 characters is not relayed', () => {
  const t = setup();
  const [a, b] = [t.online(100), t.online(200)];
  const say = (...children: (XmlElement | string)[]) => a.give(element('message', undefined,
    { to: 'sbrw.200@127.0.0.1', type: 'chat' }, [element('body', undefined, {}, children)]));
  say('a'.repeat(8192));
  assert.equal(b.take().length, 1);
  assert.deepEqual(say('a'.repeat(8193)), []);
  assert.deepEqual(say('a'.repeat(8000), element('x', undefined, { a: 'a'.repeat(200) })), []);
  assert.deepEqual(b.take(), []);
});

test('a stanza with a short body and a long sibling is dropped and never enters the history', () => {
  const t = setup();
  const [a, b] = [t.online(100), t.online(200)];
  t.join(a, 100);
  t.join(b, 200);
  a.take();
  b.take();
  const say = (sibling: XmlElement) => a.give(element('message', undefined,
    { to: `channel.EN__1@${CONFERENCE}`, type: 'groupchat' }, [text('body', 'hi'), sibling]));
  const long = 'a'.repeat(8192);
  for (const sibling of [text('subject', long), element('x', 'urn:other', {}, [text('y', long)]),
    element('x', 'urn:other', { a: long })]) {
    assert.deepEqual(say(sibling), [], sibling.name);
    assert.deepEqual(b.take(), [], sibling.name);
  }
  t.router.setAccount(300, PASSWORD);
  const late = t.online(300);
  assert.ok(t.join(late, 300).every((stanza) => !stanza.includes('<body>')));
});

test('counts text beside the body as it is written', () => {
  const t = setup();
  const [a, b] = [t.online(100), t.online(200)];
  t.join(a, 100);
  t.join(b, 200);
  a.take();
  b.take();
  // 8,180 characters unescaped, five times as many on the wire.
  const message = element('message', undefined, { to: `channel.EN__1@${CONFERENCE}`, type: 'groupchat' },
    [text('body', 'hi'), '&'.repeat(8180)]);
  assert.deepEqual(a.give(message), []);
  assert.deepEqual(b.take(), []);
});

test('long attributes of the stanza itself are dropped and never enter the history', () => {
  const t = setup();
  const [a, b] = [t.online(100), t.online(200)];
  t.join(a, 100);
  t.join(b, 200);
  a.take();
  b.take();
  const long = 'a'.repeat(2000);
  for (const attrs of [{ id: long }, { 'xml:lang': long }]) {
    for (const [to, type] of [[`channel.EN__1@${CONFERENCE}`, 'groupchat'], ['sbrw.200@127.0.0.1', 'chat']]) {
      assert.deepEqual(a.give(element('message', undefined, { to, type, ...attrs }, [text('body', 'hi')])), []);
      assert.deepEqual(b.take(), [], `${type} ${Object.keys(attrs)}`);
    }
  }
  t.router.setAccount(300, PASSWORD);
  const late = t.online(300);
  assert.ok(t.join(late, 300).every((stanza) => !stanza.includes('<body>')));
});
