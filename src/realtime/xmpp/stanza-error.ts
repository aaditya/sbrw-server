import { formatJid, parseJid } from './jid.js';
import { element } from './xml-element.js';
import type { XmlElement } from './xml-element.js';

const CONDITIONS = {
  'bad-request': ['400', 'modify'],
  'jid-malformed': ['400', 'modify'],
  'not-authorized': ['401', 'auth'],
  forbidden: ['403', 'auth'],
  'item-not-found': ['404', 'cancel'],
  'not-allowed': ['405', 'cancel'],
  'not-acceptable': ['406', 'modify'],
  conflict: ['409', 'cancel'],
  'service-unavailable': ['503', 'cancel'],
} as const;

export type StanzaErrorCondition = keyof typeof CONDITIONS;

const STANZA_NS = 'urn:ietf:params:xml:ns:xmpp-stanzas';

// The answer comes from whom the request was sent to; `to` is left out before login.
export function stanzaError(request: XmlElement, to: string | undefined, condition: StanzaErrorCondition): XmlElement {
  const [code, type] = CONDITIONS[condition];
  const error = element('error', undefined, { code, type }, [element(condition, STANZA_NS)]);
  const target = request.attrs.to;
  const parsed = target === undefined ? null : parseJid(target);
  const from = parsed ? formatJid(parsed) : target;
  const { id } = request.attrs;
  if (request.name === 'iq') {
    const copied = request.children.filter((c) => typeof c !== 'string').slice(0, 1);
    return element('iq', undefined, { type: 'error', id, from, to }, [...copied, error]);
  }
  const children = request.name === 'presence' ? [element('x', 'http://jabber.org/protocol/muc'), error] : [error];
  return element(request.name, undefined, { from, to, type: 'error', id }, children);
}
