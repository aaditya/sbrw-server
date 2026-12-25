import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { AccountHooks } from '../../src/account/account-hooks.js';
import { createSystemMessage } from '../../src/realtime/xmpp-chat.js';
import { XmppService } from '../../src/realtime/xmpp.service.js';
import { StanzaRouter } from '../../src/realtime/xmpp/stanza-router.js';
import { element, textOf, child } from '../../src/realtime/xmpp/xml-element.js';
import type { XmlElement } from '../../src/realtime/xmpp/xml-element.js';
import { marshal } from '../../src/xml/xml.js';

const PASSWORD = '0123456789abcdef';
const STREAM_ID = '3c1f9a7be0123456789abcde';

function setup() {
  const router = new StanzaRouter('127.0.0.1', () => 0);
  const hooks = new AccountHooks();
  const service = new XmppService(router, hooks);
  service.onModuleInit();

  // A logged-in client that keeps what it receives.
  async function online(personaId: number) {
    await hooks.personaPassword(personaId, PASSWORD);
    const received: XmlElement[] = [];
    const closed: (string | undefined)[] = [];
    const connection = {
      streamId: STREAM_ID,
      send: (stanza: XmlElement) => void received.push(stanza),
      close: (error?: string) => void closed.push(error),
      markAuthenticated: () => {},
    };
    const digest = createHash('sha1').update(STREAM_ID + PASSWORD).digest('hex');
    const fields = Object.entries({ username: `sbrw.${personaId}`, digest, resource: 'EA-Chat' })
      .map(([name, value]) => element(name, 'jabber:iq:auth', {}, [value]));
    router.onStanza(connection, element('iq', undefined, { type: 'set', id: 'a' },
      [element('query', 'jabber:iq:auth', {}, fields)]));
    received.length = 0;
    const join = (room: string): void => {
      router.onStanza(connection, element('presence', undefined,
        { to: `${room}@conference.127.0.0.1/sbrw.${personaId}` }, [element('x', 'http://jabber.org/protocol/muc')]));
      received.length = 0;
    };
    const bodies = (): string[] => received.splice(0).map((stanza) => textOf(child(stanza, 'body')));
    return { received, closed, join, bodies };
  }
  return { router, hooks, service, online };
}

test('the system message is the Java text, with the message escaped', () => {
  assert.equal(createSystemMessage('Banned user!'),
    "<response status='1' ticket='0'>\n<ChatBroadcast>\n<ChatBlob>\n<FromName>System</FromName>\n"
    + '<FromPersonaId>0</FromPersonaId>\n<FromUserId>0</FromUserId>\n<Message>Banned user!</Message>\n'
    + '<ToId>0</ToId>\n<Type>2</Type>\n</ChatBlob>\n</ChatBroadcast>\n</response>');
  assert.match(createSystemMessage('a<b&c'), /<Message>a&lt;b&amp;c<\/Message>/);
});

test('messages of the server reach a persona, a room or everybody', async () => {
  const { service, online } = setup();
  const [a, b] = [await online(100), await online(200)];
  const timedOut = { EventTimedOut: { EventSessionId: 7 } };
  assert.equal(service.sendToPersona(100, 'XMPP_ResponseTypeEventTimedOut', timedOut), true);
  assert.deepEqual(a.bodies(), [marshal('XMPP_ResponseTypeEventTimedOut', timedOut)]);
  assert.equal(service.send('<NewsArticleTrans><ExpiryTime><', 100), true);
  assert.deepEqual(a.bodies(), ['<NewsArticleTrans><ExpiryTime><']);
  assert.equal(service.send('x', 300), false);
  service.sendChatAnnouncement('hello');
  assert.deepEqual(a.bodies(), [createSystemMessage('hello')]);
  assert.deepEqual(b.bodies(), [createSystemMessage('hello')]);

  a.join('group.channel.7');
  b.join('group.channel.7');
  a.received.length = 0;
  assert.equal(service.sendToRoom('Group.Channel.7', 'XMPP_ResponseTypeEventTimedOut', timedOut), 2);
  assert.deepEqual(b.bodies(), [marshal('XMPP_ResponseTypeEventTimedOut', timedOut)]);
  assert.equal(service.sendToRoom('nowhere', 'XMPP_ResponseTypeEventTimedOut', timedOut), 0);
  assert.deepEqual(service.getAllPersonaByGroup(100), [100, 200]);
  assert.deepEqual(service.getAllOccupantsInRoom('group.channel.7'), [100, 200]);
  assert.deepEqual(service.getAllPersonaByGroup(300), []);
});

test('the account hooks register and remove chat accounts and count who is online', async () => {
  const { service, hooks, online } = setup();
  const a = await online(100);
  assert.equal(service.getTotalOnlineUsers(), 1);
  assert.equal(hooks.onlineUsers(), 1);
  await hooks.personaDeleted(100);
  assert.deepEqual(a.closed, ['not-authorized']);
  assert.equal(hooks.onlineUsers(), 0);
});
