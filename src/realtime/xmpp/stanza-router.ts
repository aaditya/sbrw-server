import { createHash, randomBytes } from 'node:crypto';
import { safeEqual } from '../../common/safe-equal.js';
import { Logger } from '@nestjs/common';
import { forgedElementIn } from './body-guard.js';
import { formatJid, parseJid } from './jid.js';
import type { Jid } from './jid.js';
import { MucRooms } from './muc-rooms.js';
import type { Occupant } from './muc-rooms.js';
import { stanzaError } from './stanza-error.js';
import type { StanzaErrorCondition } from './stanza-error.js';
import type { ClientConnection, StanzaHandler } from './types.js';
import { child, element, escapeText, serialize, textOf } from './xml-element.js';
import type { XmlElement } from './xml-element.js';

export const GAME_SUBJECT = '1337733113377331';
export const MAX_FAILED_LOGINS = 5;
export const STANZA_BURST = 20;
export const STANZAS_PER_SECOND = 5;
export const MAX_BODY_CHARS = 8192;
export const MAX_DROPPED_STANZAS = 100;
// The stanza's own tag with its attributes, which are relayed and kept too. A game client's is far shorter.
export const MAX_TAG_CHARS = 1024;
// All children as they would be written: a body of MAX_BODY_CHARS with its own tags.
const MAX_CHILDREN_CHARS = MAX_BODY_CHARS + '<body></body>'.length;

const AUTH_NS = 'jabber:iq:auth';
const MUC_NS = 'http://jabber.org/protocol/muc';
const INFO_NS = 'http://jabber.org/protocol/disco#info';
const ITEMS_NS = 'http://jabber.org/protocol/disco#items';
// What an unknown persona's login is compared with, so that it takes as long as a wrong password.
const NO_PASSWORD = randomBytes(16).toString('hex');

interface Session extends Occupant {
  readonly connection: ClientConnection;
  // The stanzas it may send now, and when that was last worked out.
  allowance: number;
  refilledAt: number;
  dropped: number;
}

export class StanzaRouter implements StanzaHandler {
  readonly rooms: MucRooms;
  private readonly logger = new Logger('Xmpp');
  private readonly accounts = new Map<number, string>();
  private readonly byConnection = new Map<ClientConnection, Session>();
  private readonly byPersona = new Map<number, Session>();
  private readonly failures = new WeakMap<ClientConnection, number>();

  constructor(
    readonly domain: string,
    private readonly now: () => number,
  ) {
    this.rooms = new MucRooms(domain, now, (personaId, build) => {
      const session = this.byPersona.get(personaId);
      session?.send(build(session.jid));
      return session !== undefined;
    });
  }

  // A changed password does not end a running session, as with Openfire.
  setAccount(personaId: number, password: string): void {
    this.accounts.set(personaId, password);
  }

  removeAccount(personaId: number): void {
    this.accounts.delete(personaId);
    const session = this.byPersona.get(personaId);
    if (session) {
      this.drop(session);
      session.connection.close('not-authorized');
    }
  }

  onStanza(connection: ClientConnection, stanza: XmlElement): void {
    if (stanza.name !== 'iq' && stanza.name !== 'message' && stanza.name !== 'presence') {
      connection.close('unsupported-stanza-type');
      return;
    }
    const session = this.byConnection.get(connection);
    if (session && this.exceedsLimits(session, stanza)) {
      this.countDrop(session);
      return;
    }
    if (session && this.refusedAsForged(session, stanza)) {
      return;
    }
    if (stanza.name === 'iq') {
      this.iq(connection, session, stanza);
    } else if (!session) {
      connection.close('not-authorized');
    } else if (stanza.name === 'message') {
      this.message(session, stanza);
    } else {
      this.presence(session, stanza);
    }
  }

  onClose(connection: ClientConnection): void {
    const session = this.byConnection.get(connection);
    if (session) {
      this.drop(session);
    }
  }

  onlineCount(): number {
    return this.byPersona.size;
  }

  onlinePersonas(): number[] {
    return [...this.byPersona.keys()];
  }

  // False if the persona is not logged in.
  sendServerMessage(personaId: number, body: string): boolean {
    const session = this.byPersona.get(personaId);
    if (!session) {
      return false;
    }
    const attrs = {
      from: `sbrw.engine.engine@${this.domain}/EA_Chat`,
      to: `sbrw.${personaId}@${this.domain}`,
      id: 'JN_1234567',
    };
    const children = [element('subject', undefined, {}, [GAME_SUBJECT]), element('body', undefined, {}, [body])];
    session.send(element('message', undefined, attrs, children));
    return true;
  }

  private exceedsLimits(session: Session, stanza: XmlElement): boolean {
    const now = this.now();
    const refill = ((now - session.refilledAt) / 1000) * STANZAS_PER_SECOND;
    session.allowance = Math.min(STANZA_BURST, session.allowance + refill);
    session.refilledAt = now;
    if (session.allowance < 1) {
      return true;
    }
    session.allowance -= 1;
    // Every child is relayed and kept in the history, not only the body.
    const tag = serialize(element(stanza.name, stanza.ns, stanza.attrs));
    return tag.length > MAX_TAG_CHARS || contentLength(stanza) > MAX_CHILDREN_CHARS;
  }

  // A sender that keeps flooding is closed.
  private countDrop(session: Session): void {
    session.dropped += 1;
    if (session.dropped === MAX_DROPPED_STANZAS) {
      this.logger.warn(`Closed persona ${session.personaId}: too many stanzas dropped`);
      session.connection.close('policy-violation');
    }
  }

  // Checked before anything can be relayed. A second body is refused: which one the client reads is unknown.
  private refusedAsForged(session: Session, stanza: XmlElement): boolean {
    const bodies = stanza.children.filter((c) => typeof c !== 'string' && c.name === 'body');
    const forged = bodies.length > 1 ? 'second body' : forgedElementIn(stanza, session.personaId);
    if (!forged) {
      return false;
    }
    this.logger.warn(`Refused a forged stanza (${forged}) of persona ${session.personaId}`);
    // An error or a result is never answered.
    if (stanza.attrs.type !== 'error' && stanza.attrs.type !== 'result') {
      session.send(stanzaError(stanza, session.jid, 'forbidden'));
    }
    return true;
  }

  private drop(session: Session): void {
    this.byConnection.delete(session.connection);
    this.byPersona.delete(session.personaId);
    this.rooms.leaveAll(session);
  }

  private iq(connection: ClientConnection, session: Session | undefined, stanza: XmlElement): void {
    const { type, id, to } = stanza.attrs;
    const refuse = (condition: StanzaErrorCondition) =>
      connection.send(stanzaError(stanza, session?.jid, condition));
    if (id === undefined || !['get', 'set', 'result', 'error'].includes(type)) {
      refuse('bad-request');
      return;
    }
    const auth = child(stanza, 'query', AUTH_NS);
    if (!session) {
      if (type === 'result' || type === 'error') {
        return;
      }
      if (!auth) {
        refuse('not-authorized');
      } else if (type === 'get') {
        connection.send(this.loginFields(stanza, auth, undefined));
      } else {
        this.login(connection, stanza, auth);
      }
      return;
    }
    const target = to === undefined ? null : parseJid(to);
    if (to !== undefined && !target) {
      refuse('jid-malformed');
    } else if (target && target.domain === `conference.${this.domain}`) {
      this.conferenceIq(session, stanza, target);
    } else if (target && !this.isServer(session, target)) {
      this.relayIq(session, stanza, target);
    } else if (type === 'get' || type === 'set') {
      this.serverIq(session, stanza, auth);
    }
  }

  // An address without a node, or the sender's own bare address, is for the server itself.
  private isServer(session: Session, target: Jid): boolean {
    const own = target.node === `sbrw.${session.personaId}` && target.resource === null;
    return target.domain === this.domain && (target.node === null || own);
  }

  private sessionAt(target: Jid): Session | undefined {
    const personaId = /^sbrw\.(\d{1,15})$/.exec(target.node ?? '')?.[1];
    return target.domain === this.domain && personaId !== undefined
      ? this.byPersona.get(Number(personaId))
      : undefined;
  }

  private relayIq(session: Session, stanza: XmlElement, target: Jid): void {
    const receiver = this.sessionAt(target);
    const { type, id } = stanza.attrs;
    if (receiver) {
      const attrs = { type, id, from: session.jid, to: formatJid(target) };
      receiver.send(element('iq', undefined, attrs, stanza.children));
    } else if (type === 'get' || type === 'set') {
      session.send(stanzaError(stanza, session.jid, 'service-unavailable'));
    }
  }

  private result(session: Session, stanza: XmlElement, children: XmlElement[] = []): void {
    const { id, to } = stanza.attrs;
    const target = to === undefined ? null : parseJid(to);
    const attrs = { type: 'result', id, from: target ? formatJid(target) : undefined, to: session.jid };
    session.send(element('iq', undefined, attrs, children));
  }

  private serverIq(session: Session, stanza: XmlElement, auth: XmlElement | undefined): void {
    const get = stanza.attrs.type === 'get';
    const sessionNs = 'urn:ietf:params:xml:ns:xmpp-session';
    const bindNs = 'urn:ietf:params:xml:ns:xmpp-bind';
    if (auth && get) {
      session.send(this.loginFields(stanza, auth, session.jid));
    } else if (auth) {
      session.send(stanzaError(stanza, session.jid, 'not-allowed'));
    } else if (!get && child(stanza, 'session', sessionNs)) {
      this.result(session, stanza);
    } else if (!get && child(stanza, 'bind', bindNs)) {
      // The requested resource is ignored: the login chose it already.
      const jid = element('jid', bindNs, {}, [session.jid]);
      this.result(session, stanza, [element('bind', bindNs, {}, [jid])]);
    } else if (get && child(stanza, 'query', 'jabber:iq:roster')) {
      this.result(session, stanza, [element('query', 'jabber:iq:roster')]);
    } else if (get && child(stanza, 'ping', 'urn:xmpp:ping')) {
      this.result(session, stanza);
    } else if (get && child(stanza, 'query', INFO_NS)) {
      this.result(session, stanza,
        [discoInfo('server', 'im', 'SBRW', [INFO_NS, ITEMS_NS, 'urn:xmpp:ping'])]);
    } else if (get && child(stanza, 'query', ITEMS_NS)) {
      const conference = { jid: `conference.${this.domain}`, name: 'Public Chatrooms' };
      this.result(session, stanza, [element('query', ITEMS_NS, {}, [element('item', ITEMS_NS, conference)])]);
    } else {
      session.send(stanzaError(stanza, session.jid, 'service-unavailable'));
    }
  }

  private conferenceIq(session: Session, stanza: XmlElement, target: Jid): void {
    const { type } = stanza.attrs;
    if (type !== 'get' && type !== 'set') {
      return;
    }
    const info = type === 'get' && child(stanza, 'query', INFO_NS);
    if (info && target.node === null) {
      this.result(session, stanza,
        [discoInfo('conference', 'text', 'Public Chatrooms', [MUC_NS, INFO_NS, ITEMS_NS])]);
    } else if (info && target.node !== null && this.rooms.has(target.node)) {
      this.result(session, stanza, [discoInfo('conference', 'text', target.node, [MUC_NS])]);
    } else if (info) {
      session.send(stanzaError(stanza, session.jid, 'item-not-found'));
    } else if (type === 'get' && target.node === null && child(stanza, 'query', ITEMS_NS)) {
      const items = this.rooms.configuredRooms().map((name) =>
        element('item', ITEMS_NS, { jid: `${name}@conference.${this.domain}`, name }));
      this.result(session, stanza, [element('query', ITEMS_NS, {}, items)]);
    } else if (!this.rooms.handleIq(session, stanza, target)) {
      session.send(stanzaError(stanza, session.jid, 'service-unavailable'));
    }
  }

  private loginFields(stanza: XmlElement, auth: XmlElement, to: string | undefined): XmlElement {
    const username = textOf(child(auth, 'username'));
    const fields = [
      element('username', AUTH_NS, {}, username ? [username] : []),
      element('password', AUTH_NS),
      element('digest', AUTH_NS),
      element('resource', AUTH_NS),
    ];
    const attrs = { type: 'result', id: stanza.attrs.id, to };
    return element('iq', undefined, attrs, [element('query', AUTH_NS, {}, fields)]);
  }

  private login(connection: ClientConnection, stanza: XmlElement, auth: XmlElement): void {
    const refuse = (condition: StanzaErrorCondition) =>
      connection.send(stanzaError(stanza, undefined, condition));
    if (!auth.children.some((c) => typeof c !== 'string')) {
      refuse('forbidden');
      return;
    }
    const resource = textOf(child(auth, 'resource'));
    if (!resource) {
      refuse('not-acceptable');
      return;
    }
    const personaId = this.authenticate(connection.streamId, auth);
    if (personaId === null) {
      refuse('not-authorized');
      const failed = (this.failures.get(connection) ?? 0) + 1;
      this.failures.set(connection, failed);
      if (failed >= MAX_FAILED_LOGINS) {
        connection.close('policy-violation');
      }
      return;
    }
    // One session per persona: the older one goes.
    const previous = this.byPersona.get(personaId);
    if (previous) {
      this.drop(previous);
      previous.connection.close('conflict');
    }
    const jid = `sbrw.${personaId}@${this.domain}/${resource}`;
    const session: Session = {
      connection,
      personaId,
      jid,
      send: (sent) => connection.send(sent),
      allowance: STANZA_BURST,
      refilledAt: this.now(),
      dropped: 0,
    };
    this.byConnection.set(connection, session);
    this.byPersona.set(personaId, session);
    connection.markAuthenticated(jid);
    connection.send(element('iq', undefined, { type: 'result', id: stanza.attrs.id, to: jid }));
  }

  // The persona id of a correct login, else null.
  private authenticate(streamId: string, auth: XmlElement): number | null {
    const [name, host, ...rest] = textOf(child(auth, 'username')).trim().toLowerCase().split('@');
    const ours = rest.length === 0 && (host === undefined || host === this.domain);
    const digits = ours ? /^sbrw\.(\d{1,15})$/.exec(name)?.[1] : undefined;
    const password = digits === undefined ? undefined : this.accounts.get(Number(digits));
    const expected = password ?? NO_PASSWORD;
    const plain = child(auth, 'password');
    const matches = plain
      ? safeEqual(textOf(plain), expected)
      : safeEqual(textOf(child(auth, 'digest')).toLowerCase(), sha1(streamId + expected).toString('hex'));
    return matches && password !== undefined ? Number(digits) : null;
  }

  private message(session: Session, stanza: XmlElement): void {
    const target = parseJid(stanza.attrs.to ?? '');
    if (!target) {
      return;
    }
    if (target.domain === `conference.${this.domain}`) {
      this.rooms.handleMessage(session, stanza, target);
      return;
    }
    // A message for somebody who is offline is dropped.
    this.sessionAt(target)?.send(this.relayed(session, stanza, target));
  }

  private presence(session: Session, stanza: XmlElement): void {
    const { to, type } = stanza.attrs;
    const target = to === undefined ? null : parseJid(to);
    if (to === undefined || (target && this.isServer(session, target))) {
      if (type === 'unavailable') {
        this.rooms.leaveAll(session);
      }
    } else if (target?.domain === `conference.${this.domain}`) {
      this.rooms.handlePresence(session, stanza, target);
    } else if (target) {
      this.sessionAt(target)?.send(this.relayed(session, stanza, target));
    }
  }

  // The sender's own `from` is always replaced.
  private relayed(session: Session, stanza: XmlElement, target: Jid): XmlElement {
    const { type, id } = stanza.attrs;
    const attrs = { from: session.jid, to: formatJid(target), type, id, 'xml:lang': stanza.attrs['xml:lang'] };
    return element(stanza.name, undefined, attrs, stanza.children);
  }
}

// Both text and markup as they would be written: an escaped character is several on the wire.
function contentLength(node: XmlElement): number {
  return node.children.reduce((sum, c) => sum + (typeof c === 'string' ? escapeText(c) : serialize(c)).length, 0);
}

function discoInfo(category: string, type: string, name: string, features: string[]): XmlElement {
  const identity = element('identity', INFO_NS, { category, type, name });
  const listed = features.map((feature) => element('feature', INFO_NS, { var: feature }));
  return element('query', INFO_NS, {}, [identity, ...listed]);
}

function sha1(text: string): Buffer {
  return createHash('sha1').update(text).digest();
}
