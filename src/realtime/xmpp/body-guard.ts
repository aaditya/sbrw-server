// The client acts on the XML in a message body whoever sent it, so "a client speaks only as itself" is checked
// in the body too.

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

export function isForged(body: string, personaId: number): boolean {
  return forgedElement(body, personaId) !== null;
}
