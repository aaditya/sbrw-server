import type { XmlElement } from './xml-element.js';

export type StreamErrorCondition =
  | 'conflict'
  | 'connection-timeout'
  | 'invalid-namespace'
  | 'not-authorized'
  | 'not-well-formed'
  | 'policy-violation'
  | 'restricted-xml'
  | 'system-shutdown'
  | 'unsupported-stanza-type';

export interface ClientConnection {
  readonly streamId: string;
  send(stanza: XmlElement): void;
  close(error?: StreamErrorCondition): void;
  markAuthenticated(fullJid: string): void;
}

export interface StanzaHandler {
  onStanza(connection: ClientConnection, stanza: XmlElement): void;
  onClose(connection: ClientConnection): void;
}
