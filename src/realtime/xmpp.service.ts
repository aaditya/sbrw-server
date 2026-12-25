import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AccountHooks } from '../account/account-hooks.js';
import type { XmlTypeName } from '../xml/schema.generated.js';
import { marshal } from '../xml/xml.js';
import type { XmlInput } from '../xml/xml.js';
import { createSystemMessage } from './xmpp-chat.js';
import { GAME_SUBJECT, StanzaRouter } from './xmpp/stanza-router.js';

/**
 * What the other areas send and ask: OpenFireSoapBoxCli and OpenFireRestApiCli. Nothing here throws for a persona
 * that is offline or a room that does not exist.
 */
@Injectable()
export class XmppService implements OnModuleInit {
  constructor(
    private readonly router: StanzaRouter,
    private readonly hooks: AccountHooks,
  ) {}

  onModuleInit(): void {
    this.hooks.onPersonaPassword(async (personaId, password) => this.registerPersona(personaId, password));
    this.hooks.onPersonaDeleted(async (personaId) => this.removePersona(personaId));
    this.hooks.onPasswordReset(async (personaId) => this.removePersona(personaId));
    this.hooks.countOnlineUsers(() => this.getTotalOnlineUsers());
  }

  /** False if the persona is not logged in. */
  sendToPersona<N extends XmlTypeName>(personaId: number, typeName: N, value: XmlInput<N>): boolean {
    return this.send(marshal(typeName, value), personaId);
  }

  /** The text as it is. False if the persona is not logged in. */
  send(message: string, personaId: number): boolean {
    return this.router.sendServerMessage(personaId, message);
  }

  /** How many occupants it reached. */
  sendToRoom<N extends XmlTypeName>(roomName: string, typeName: N, value: XmlInput<N>): number {
    return this.router.rooms.announce(roomName, GAME_SUBJECT, marshal(typeName, value));
  }

  /** A system chat line to everybody online. */
  sendChatAnnouncement(text: string): void {
    const message = createSystemMessage(text);
    for (const personaId of this.router.onlinePersonas()) {
      this.send(message, personaId);
    }
  }

  registerPersona(personaId: number, password: string): void {
    this.router.setAccount(personaId, password);
  }

  /** Forgets the account and ends its session. */
  removePersona(personaId: number): void {
    this.router.removeAccount(personaId);
  }

  getTotalOnlineUsers(): number {
    return this.router.onlineCount();
  }

  /** Everybody in the persona's group chat, the persona included; empty without a group. */
  getAllPersonaByGroup(personaId: number): number[] {
    return this.router.rooms.groupOf(personaId);
  }

  getAllOccupantsInRoom(roomName: string): number[] {
    return this.router.rooms.occupantsOf(roomName);
  }
}
