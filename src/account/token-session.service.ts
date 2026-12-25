// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { randomBytes, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { StatusReply } from '../common/http.js';
import { Db } from '../database/db.service.js';
import type { User } from '../database/schemas/user.js';
import { ParameterService } from './parameter.service.js';
import type { TokenSession } from './token-session.js';

/** 0a0b0c0d as in Java, whose other 28 bytes are zero; 16 of them are random here. */
function makeFreeroamTicket(): string {
  return Buffer.concat([Buffer.from([10, 11, 12, 13]), randomBytes(16), Buffer.alloc(12)]).toString('base64');
}

/** Sessions live in memory, one per user. */
@Injectable()
export class TokenSessionService {
  private readonly byToken = new Map<string, TokenSession>();
  private readonly tokenByUser = new Map<number, string>();
  private readonly byFreeroamTicket = new Map<string, TokenSession>();
  /** When each user's session was last taken away, by a logout, a kick or a password reset. */
  private readonly revocations = new Map<number, number>();
  private revocationCount = 0;

  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly parameters: ParameterService,
  ) {}

  /**
   * stillAllowed is asked after the last read, because a kick may have run while it was under way. Who checks a ban
   * before the call passes watchRevocations() from before that check.
   */
  async createToken(
    user: User,
    clientHostName: string,
    stillAllowed = this.watchRevocations(user._id),
  ): Promise<string> {
    const personas = await this.db.personas.find({ userId: user._id }, { _id: 1 }).lean();
    const minutes = this.parameters.getIntParam('SESSION_LENGTH_MINUTES', 130);
    const securityToken = randomUUID();
    if (!stillAllowed()) {
      throw new StatusReply(401);
    }
    this.replace(user._id);
    const session: TokenSession = {
      securityToken,
      userId: user._id,
      user,
      premium: user.premium,
      clientHostIp: clientHostName,
      expirationDate: new Date(this.clock.now().getTime() + minutes * 60_000),
      activePersonaId: 0,
      activeLobbyId: null,
      eventSessionId: null,
      relayCryptoTicket: null,
      freeroamTicket: makeFreeroamTicket(),
      allowedPersonaIds: new Set(personas.map((persona) => persona._id)),
    };
    this.byToken.set(securityToken, session);
    this.byFreeroamTicket.set(session.freeroamTicket, session);
    this.tokenByUser.set(user._id, securityToken);
    return securityToken;
  }

  validateToken(userId: number, securityToken: string): TokenSession {
    const session = this.byToken.get(securityToken);
    if (!session || session.userId !== userId) {
      throw new StatusReply(401);
    }
    if (this.clock.now() > session.expirationDate) {
      this.deleteByUserId(userId);
      throw new StatusReply(401);
    }
    return session;
  }

  findByUserId(userId: number): TokenSession | null {
    const token = this.tokenByUser.get(userId);
    return (token === undefined ? undefined : this.byToken.get(token)) ?? null;
  }

  /** Whether this is the freeroam ticket of someone who is logged in. */
  isFreeroamTicket(ticket: string): boolean {
    const session = this.byFreeroamTicket.get(ticket);
    return session !== undefined && this.clock.now() <= session.expirationDate;
  }

  /** False once the session was taken away or replaced. */
  isCurrent(session: TokenSession): boolean {
    return this.findByUserId(session.userId)?.securityToken === session.securityToken;
  }

  /** For a watch that has to start before the user is known: take it first, then pass it to watchRevocations(). */
  revocationMark(): number {
    return this.revocationCount;
  }

  /** Answers whether no session of this user has been taken away since this call, or since the mark. */
  watchRevocations(userId: number, since = this.revocationMark()): () => boolean {
    return () => (this.revocations.get(userId) ?? 0) <= since;
  }

  deleteByUserId(userId: number): void {
    this.revocations.set(userId, ++this.revocationCount);
    this.replace(userId);
  }

  private replace(userId: number): void {
    const token = this.tokenByUser.get(userId);
    if (token !== undefined) {
      this.byFreeroamTicket.delete(this.byToken.get(token)!.freeroamTicket);
      this.tokenByUser.delete(userId);
      this.byToken.delete(token);
    }
  }

  verifyPersonaOwnership(session: TokenSession, personaId: number): void {
    if (!session.allowedPersonaIds.has(personaId)) {
      throw new EngineError(EngineErrorCode.RemotePersonaDoesNotBelongToUser, true);
    }
  }

  setActivePersonaId(session: TokenSession, personaId: number): void {
    if (personaId !== 0) {
      this.verifyPersonaOwnership(session, personaId);
    }
    session.activePersonaId = personaId;
  }

  setActiveLobbyId(session: TokenSession, lobbyId: number | null): void {
    session.activeLobbyId = lobbyId;
  }

  setEventSessionId(session: TokenSession, eventSessionId: number | null): void {
    session.eventSessionId = eventSessionId;
  }

  setRelayCryptoTicket(session: TokenSession, ticket: string | null): void {
    session.relayCryptoTicket = ticket;
  }
}
