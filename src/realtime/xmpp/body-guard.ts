// The client acts on the XML in a message body whoever sent it, so "a client speaks only as itself" is checked
// in the body too.

import { textOf } from './xml-element.js';
import type { XmlElement } from './xml-element.js';

const PREFIX = '(?:[^\\s<>/:]+:)?';
// Only the server sends these (jaxb/xmpp, AdminBO.sendKick).
const SERVER_ONLY = new RegExp(`<${PREFIX}(LobbyInvite|LobbyLaunched|LobbyEntrantAdded|LobbyEntrantRemoved|`
  + 'RouteEntrantResult|DragEntrantResult|TeamEscapeEntrantResult|EventTimingOut|EventTimedOut|PowerupActivated|'
  + 'AchievementsAwarded|PersonaBase|FriendPersona|NewsArticleTrans)(?=[\\s/>])');
const SENDER = new RegExp(`<${PREFIX}FromPersonaId(?=[\\s/>])`, 'g');
// The rest of a plain FromPersonaId element: well-formed attributes, text only, then its end.
const SENDER_CONTENT = new RegExp(
  `(?:\\s+[^\\s=/>]+\\s*=\\s*(?:"[^"<]*"|'[^'<]*'))*\\s*>([^<]*)</${PREFIX}FromPersonaId\\s*>`, 'y');

// The name of the element that makes this body a forgery, or null.
export function forgedElement(body: string, personaId: number): string | null {
  const serverOnly = SERVER_ONLY.exec(body);
  if (serverOnly) {
    return serverOnly[1];
  }
  for (const opening of body.matchAll(SENDER)) {
    SENDER_CONTENT.lastIndex = opening.index + opening[0].length;
    if (SENDER_CONTENT.exec(body)?.[1].trim() !== String(personaId)) {
      return 'FromPersonaId';
    }
  }
  return null;
}

// The same check over every element of a stanza: its name, and its decoded text both with and without that of
// its descendants, because a client may read either.
export function forgedElementIn(node: XmlElement, personaId: number): string | null {
  if (node.name === 'FromPersonaId' && node.children.some((c) => typeof c !== 'string')) {
    return node.name;
  }
  for (const text of new Set([textOf(node), deepText(node)])) {
    const forged = forgedElement(`<${node.name}>${text}</${node.name}>`, personaId);
    if (forged) {
      return forged;
    }
  }
  for (const part of node.children) {
    const forged = typeof part === 'string' ? null : forgedElementIn(part, personaId);
    if (forged) {
      return forged;
    }
  }
  return null;
}

function deepText(node: XmlElement): string {
  return node.children.map((c) => (typeof c === 'string' ? c : deepText(c))).join('');
}

export function isForged(body: string, personaId: number): boolean {
  return forgedElement(body, personaId) !== null;
}
