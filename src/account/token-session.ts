// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import type { User } from '../database/schemas/user.js';

export interface TokenSession {
  readonly securityToken: string;
  readonly userId: number;
  /** Read again from the database at the start of every @Secured() request. */
  user: User;
  readonly premium: boolean;
  readonly clientHostIp: string;
  expirationDate: Date;
  /** 0 = none */
  activePersonaId: number;
  activeLobbyId: number | null;
  eventSessionId: number | null;
  relayCryptoTicket: string | null;
  /** What the game shows the freeroam server, base64. */
  readonly freeroamTicket: string;
  readonly allowedPersonaIds: Set<number>;
}
