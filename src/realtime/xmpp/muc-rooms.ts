import { parseJid } from './jid.js';
import type { Jid } from './jid.js';
import { stanzaError } from './stanza-error.js';
import type { StanzaErrorCondition } from './stanza-error.js';
import { child, element, textOf } from './xml-element.js';
import type { XmlElement } from './xml-element.js';

export const MAX_ROOMS_PER_SESSION = 20;
export const HISTORY_MESSAGES = 25;

const MUC_NS = 'http://jabber.org/protocol/muc';
const USER_NS = 'http://jabber.org/protocol/muc#user';
const OWNER_NS = 'http://jabber.org/protocol/muc#owner';

export interface Occupant {
  readonly personaId: number;
  readonly jid: string;
  send(stanza: XmlElement): void;
}

interface HistoryEntry {
  readonly nick: string;
  readonly time: number;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: readonly (XmlElement | string)[];
  readonly bodyLength: number;
}

interface Room {
  readonly name: string;
  configured: boolean;
  readonly ownerPersonaId: number | null;
  // By nick, in join order.
  readonly members: Map<string, Occupant>;
  readonly history: HistoryEntry[];
}

export class MucRooms {
  private readonly rooms = new Map<string, Room>();
  private readonly joined = new Map<Occupant, Set<Room>>();

  constructor(
    private readonly domain: string,
    private readonly now: () => number,
    private readonly deliver: (personaId: number, build: (jid: string) => XmlElement) => boolean,
  ) {}

  configure(names: readonly string[]): void {
    for (const name of names) {
      const room = this.rooms.get(name.toLowerCase()) ?? this.create(name.toLowerCase(), null);
      room.configured = true;
    }
  }

  handlePresence(from: Occupant, stanza: XmlElement, to: Jid): void {
    if (to.node === null) {
      return;
    }
    const room = this.rooms.get(to.node);
    const nick = room && this.nickOf(room, from);
    if (stanza.attrs.type === 'unavailable') {
      if (room && nick !== undefined) {
        this.leave(room, nick, true);
      }
      return;
    }
    if (stanza.attrs.type !== undefined) {
      return;
    }
    if (to.resource === null) {
      this.refuse(from, stanza, 'jid-malformed');
      return;
    }
    if (!room || nick === undefined) {
      this.join(from, stanza, to.node, to.resource);
    } else if (to.resource !== nick) {
      this.refuse(from, stanza, 'not-allowed');
    } else if (child(stanza, 'x', MUC_NS)) {
      this.welcome(room, nick, from, stanza);
    } else {
      this.relayStatus(room, nick, stanza);
    }
  }

  handleMessage(from: Occupant, stanza: XmlElement, to: Jid): void {
    const { type } = stanza.attrs;
    if (type === 'error' || to.node === null) {
      return;
    }
    const room = this.rooms.get(to.node);
    const nick = room && this.nickOf(room, from);
    if (to.resource !== null) {
      this.privateMessage(from, stanza, room, nick, to.resource);
    } else if (type === 'groupchat') {
      this.groupMessage(from, stanza, room, nick);
    } else {
      this.invitation(from, stanza, to.node, nick !== undefined);
    }
  }

  // False = not known here.
  handleIq(from: Occupant, stanza: XmlElement, to: Jid): boolean {
    const query = child(stanza, 'query', OWNER_NS);
    if (!query || to.node === null) {
      return false;
    }
    const room = this.rooms.get(to.node);
    if (!room) {
      this.refuse(from, stanza, 'item-not-found');
      return true;
    }
    if (room.ownerPersonaId !== from.personaId) {
      this.refuse(from, stanza, 'forbidden');
      return true;
    }
    const attrs = { type: 'result', id: stanza.attrs.id, from: this.address(room.name), to: from.jid };
    if (stanza.attrs.type === 'get') {
      const form = element('x', 'jabber:x:data', { type: 'form' });
      from.send(element('iq', undefined, attrs, [element('query', OWNER_NS, {}, [form])]));
      return true;
    }
    if (child(query, 'destroy')) {
      this.destroy(room);
    }
    from.send(element('iq', undefined, attrs));
    return true;
  }

  leaveAll(from: Occupant): void {
    for (const room of [...(this.joined.get(from) ?? [])]) {
      const nick = this.nickOf(room, from);
      if (nick !== undefined) {
        this.leave(room, nick, false);
      }
    }
  }

  configuredRooms(): string[] {
    return [...this.rooms.values()].filter((room) => room.configured).map((room) => room.name);
  }

  has(room: string): boolean {
    return this.rooms.has(room.toLowerCase());
  }

  occupantsOf(room: string): number[] {
    return [...(this.rooms.get(room.toLowerCase())?.members.values() ?? [])].map((o) => o.personaId);
  }

  groupOf(personaId: number): number[] {
    for (const room of this.rooms.values()) {
      if (room.name.includes('group.channel.')) {
        const ids = this.occupantsOf(room.name);
        if (ids.includes(personaId)) {
          return ids;
        }
      }
    }
    return [];
  }

  // A server message to everybody in the room; answers how many it reached.
  announce(room: string, subject: string, body: string): number {
    const found = this.rooms.get(room.toLowerCase());
    if (!found) {
      return 0;
    }
    const from = `${this.address(found.name)}/sbrw.engine.engine`;
    const children = [element('subject', undefined, {}, [subject]), element('body', undefined, {}, [body])];
    for (const occupant of found.members.values()) {
      const attrs = { from, to: occupant.jid, type: 'groupchat', id: 'JN_1234567' };
      occupant.send(element('message', undefined, attrs, children));
    }
    return found.members.size;
  }

  private address(room: string): string {
    return `${room}@conference.${this.domain}`;
  }

  private create(name: string, ownerPersonaId: number | null): Room {
    const room: Room = { name, configured: false, ownerPersonaId, members: new Map(), history: [] };
    this.rooms.set(name, room);
    return room;
  }

  private nickOf(room: Room, occupant: Occupant): string | undefined {
    return [...room.members].find(([, member]) => member === occupant)?.[0];
  }

  private refuse(from: Occupant, stanza: XmlElement, condition: StanzaErrorCondition): void {
    from.send(stanzaError(stanza, from.jid, condition));
  }

  private join(from: Occupant, stanza: XmlElement, name: string, nick: string): void {
    const claimed = /\.(\d+)$/.exec(nick)?.[1];
    if (claimed !== undefined && Number(claimed) !== from.personaId) {
      this.refuse(from, stanza, 'forbidden');
      return;
    }
    const existing = this.rooms.get(name);
    if (existing?.members.has(nick)) {
      this.refuse(from, stanza, 'conflict');
      return;
    }
    const mine = this.joined.get(from) ?? new Set<Room>();
    if (mine.size >= MAX_ROOMS_PER_SESSION) {
      this.refuse(from, stanza, 'not-allowed');
      return;
    }
    const room = existing ?? this.create(name, from.personaId);
    room.members.set(nick, from);
    this.joined.set(from, mine.add(room));
    for (const occupant of room.members.values()) {
      if (occupant !== from) {
        occupant.send(this.presence(room, nick, occupant));
      }
    }
    this.welcome(room, nick, from, stanza, !existing);
  }

  // What a joiner gets: the others, itself, then the history.
  private welcome(room: Room, nick: string, to: Occupant, stanza: XmlElement, created = false): void {
    for (const [other, occupant] of room.members) {
      if (occupant !== to) {
        to.send(this.presence(room, other, to));
      }
    }
    to.send(this.presence(room, nick, to, { statuses: created ? ['110', '201'] : ['110'] }));
    this.sendHistory(room, to, child(child(stanza, 'x', MUC_NS) ?? stanza, 'history'));
  }

  private relayStatus(room: Room, nick: string, stanza: XmlElement): void {
    const children = stanza.children.filter((c) => typeof c !== 'string' && c.ns !== MUC_NS && c.ns !== USER_NS);
    const sender = room.members.get(nick);
    for (const occupant of room.members.values()) {
      const statuses = occupant === sender ? ['110'] : [];
      occupant.send(this.presence(room, nick, occupant, { statuses, children }));
    }
  }

  // The presence of the occupant called `nick`, as `to` sees it.
  private presence(
    room: Room,
    nick: string,
    to: Occupant,
    options: {
      statuses?: string[];
      children?: readonly (XmlElement | string)[];
      gone?: boolean;
      destroyed?: boolean;
    } = {},
  ): XmlElement {
    const owner = room.members.get(nick)?.personaId === room.ownerPersonaId;
    const item = element('item', USER_NS, {
      affiliation: owner ? 'owner' : 'none',
      role: options.gone ? 'none' : owner ? 'moderator' : 'participant',
    });
    const statuses = (options.statuses ?? []).map((code) => element('status', USER_NS, { code }));
    const destroy = options.destroyed ? [element('destroy', USER_NS)] : [];
    const attrs = {
      from: `${this.address(room.name)}/${nick}`,
      to: to.jid,
      type: options.gone ? 'unavailable' : undefined,
    };
    const x = element('x', USER_NS, {}, [item, ...statuses, ...destroy]);
    return element('presence', undefined, attrs, [...(options.children ?? []), x]);
  }

  private leave(room: Room, nick: string, tellLeaver: boolean): void {
    const leaver = room.members.get(nick);
    if (!leaver) {
      return;
    }
    for (const occupant of room.members.values()) {
      if (occupant !== leaver) {
        occupant.send(this.presence(room, nick, occupant, { gone: true }));
      } else if (tellLeaver) {
        occupant.send(this.presence(room, nick, occupant, { gone: true, statuses: ['110'] }));
      }
    }
    room.members.delete(nick);
    this.forget(room, leaver);
    if (room.members.size === 0 && !room.configured) {
      this.rooms.delete(room.name);
    }
  }

  private destroy(room: Room): void {
    for (const [nick, occupant] of room.members) {
      occupant.send(this.presence(room, nick, occupant, { gone: true, destroyed: true }));
      this.forget(room, occupant);
    }
    room.members.clear();
    this.rooms.delete(room.name);
  }

  private forget(room: Room, occupant: Occupant): void {
    const mine = this.joined.get(occupant);
    mine?.delete(room);
    if (mine?.size === 0) {
      this.joined.delete(occupant);
    }
  }

  private privateMessage(
    from: Occupant,
    stanza: XmlElement,
    room: Room | undefined,
    nick: string | undefined,
    toNick: string,
  ): void {
    if (stanza.attrs.type === 'groupchat') {
      this.refuse(from, stanza, 'bad-request');
      return;
    }
    if (!room || nick === undefined) {
      this.refuse(from, stanza, 'not-acceptable');
      return;
    }
    const target = room.members.get(toNick);
    if (!target) {
      this.refuse(from, stanza, 'item-not-found');
      return;
    }
    target.send(this.relayed(stanza.attrs, stanza.children, `${this.address(room.name)}/${nick}`, target.jid));
  }

  private groupMessage(from: Occupant, stanza: XmlElement, room: Room | undefined, nick: string | undefined): void {
    if (!room || nick === undefined) {
      this.refuse(from, stanza, 'not-acceptable');
      return;
    }
    const body = child(stanza, 'body');
    if (!body && child(stanza, 'subject')) {
      this.refuse(from, stanza, 'forbidden');
      return;
    }
    const sender = `${this.address(room.name)}/${nick}`;
    for (const occupant of room.members.values()) {
      occupant.send(this.relayed(stanza.attrs, stanza.children, sender, occupant.jid));
    }
    if (body) {
      const { attrs, children } = stanza;
      room.history.push({ nick, time: this.now(), attrs, children, bodyLength: textOf(body).length });
      if (room.history.length > HISTORY_MESSAGES) {
        room.history.shift();
      }
    }
  }

  private relayed(
    original: Readonly<Record<string, string>>,
    children: readonly (XmlElement | string)[],
    from: string,
    to: string,
  ): XmlElement {
    const attrs = { from, to, type: original.type, id: original.id, 'xml:lang': original['xml:lang'] };
    return element('message', undefined, attrs, children);
  }

  private sendHistory(room: Room, to: Occupant, wanted: XmlElement | undefined): void {
    const limit = (name: string) => {
      const value = Number.parseInt(wanted?.attrs[name] ?? '', 10);
      return value >= 0 ? value : undefined;
    };
    const seconds = limit('seconds');
    const since = Date.parse(wanted?.attrs.since ?? '');
    const oldest = Math.max(
      seconds === undefined ? -Infinity : this.now() - seconds * 1000,
      Number.isNaN(since) ? -Infinity : since,
    );
    let entries = room.history.filter((entry) => entry.time >= oldest);
    const maxStanzas = limit('maxstanzas');
    if (maxStanzas !== undefined) {
      entries = entries.slice(Math.max(entries.length - maxStanzas, 0));
    }
    const maxChars = limit('maxchars');
    if (maxChars !== undefined) {
      let first = entries.length;
      let characters = 0;
      while (maxChars > 0 && first > 0 && characters + entries[first - 1].bodyLength <= maxChars) {
        first -= 1;
        characters += entries[first].bodyLength;
      }
      entries = entries.slice(first);
    }
    const address = this.address(room.name);
    for (const entry of entries) {
      const delay = element('delay', 'urn:xmpp:delay', { from: address, stamp: new Date(entry.time).toISOString() });
      to.send(this.relayed(entry.attrs, [...entry.children, delay], `${address}/${entry.nick}`, to.jid));
    }
  }

  // XEP-0045 mediated invitations and their refusals.
  private invitation(from: Occupant, stanza: XmlElement, name: string, inside: boolean): void {
    const x = child(stanza, 'x', USER_NS);
    const invite = x && child(x, 'invite');
    const notice = invite ?? (x && child(x, 'decline'));
    if (!notice) {
      return;
    }
    if (invite && !inside) {
      this.refuse(from, stanza, 'not-acceptable');
      return;
    }
    const target = parseJid(notice.attrs.to ?? '');
    const personaId = /^sbrw\.(\d{1,15})$/.exec(target?.node ?? '')?.[1];
    if (target?.domain !== this.domain || personaId === undefined) {
      return;
    }
    const room = this.address(name);
    const passed = element(notice.name, USER_NS, { from: from.jid }, notice.children);
    const extra = invite ? [element('x', 'jabber:x:conference', { jid: room })] : [];
    this.deliver(Number(personaId), (jid) =>
      element('message', undefined, { from: room, to: jid }, [element('x', USER_NS, {}, [passed]), ...extra]));
  }
}
