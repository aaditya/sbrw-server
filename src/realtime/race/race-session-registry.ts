import { randomBytes, timingSafeEqual } from 'node:crypto';

// Ticket: grid index, 0a0b0c0d, session id, racer count, persona id, 16 random bytes, 18 zero bytes.
const TICKET_BYTES = 48;
const MARKER = Buffer.from([0x0a, 0x0b, 0x0c, 0x0d]);
const RANDOM_OFFSET = 14;
const RANDOM_BYTES = 16;

export const MIN_RACERS = 2;
export const MAX_RACERS = 8;
export const SESSION_LIFETIME_MS = 5 * 60_000;

export interface RaceTicket {
  sessionId: number;
  personaId: number;
  gridIndex: number;
  racers: number;
}

interface Session {
  readonly entrants: readonly { personaId: number; random: Buffer }[];
  lastUsed: number;
}

export class RaceSessionRegistry {
  // Keyed by the session id as the ticket carries it: 32 bits.
  private readonly sessions = new Map<number, Session>();

  constructor(
    private readonly now: () => number,
    private readonly random: (size: number) => Buffer = randomBytes,
  ) {}

  createSession(eventSessionId: number, personaIdsInGridOrder: readonly number[]): Map<number, string> {
    const racers = personaIdsInGridOrder.length;
    if (racers < MIN_RACERS || racers > MAX_RACERS) {
      throw new RangeError(`a race has ${MIN_RACERS} to ${MAX_RACERS} racers, not ${racers}`);
    }
    const tickets = new Map<number, string>();
    const entrants = personaIdsInGridOrder.map((personaId, gridIndex) => {
      const random = Buffer.from(this.random(RANDOM_BYTES));
      const ticket = Buffer.alloc(TICKET_BYTES);
      ticket[0] = gridIndex;
      MARKER.copy(ticket, 1);
      ticket.writeUInt32BE(eventSessionId >>> 0, 5);
      ticket[9] = racers;
      ticket.writeUInt32BE(personaId >>> 0, 10);
      random.copy(ticket, RANDOM_OFFSET);
      tickets.set(personaId, ticket.toString('base64'));
      return { personaId, random };
    });
    this.sessions.set(eventSessionId >>> 0, { entrants, lastUsed: this.now() });
    return tickets;
  }

  authenticate(ticket: Buffer): RaceTicket | null {
    if (ticket.length !== TICKET_BYTES || !ticket.subarray(1, 5).equals(MARKER)) {
      return null;
    }
    const sessionId = ticket.readUInt32BE(5);
    const session = this.sessions.get(sessionId);
    const gridIndex = ticket[0]!;
    const entrant = session?.entrants[gridIndex];
    if (!session || !entrant) {
      return null;
    }
    const racers = session.entrants.length;
    const random = ticket.subarray(RANDOM_OFFSET, RANDOM_OFFSET + RANDOM_BYTES);
    if (
      ticket[9] !== racers ||
      ticket.readUInt32BE(10) !== entrant.personaId >>> 0 ||
      !timingSafeEqual(random, entrant.random)
    ) {
      return null;
    }
    session.lastUsed = this.now();
    return { sessionId, personaId: entrant.personaId, gridIndex, racers };
  }

  keepAlive(sessionId: number): void {
    const session = this.sessions.get(sessionId >>> 0);
    if (session) {
      session.lastUsed = this.now();
    }
  }

  sweep(): void {
    const now = this.now();
    for (const [sessionId, session] of this.sessions) {
      if (now - session.lastUsed >= SESSION_LIFETIME_MS) {
        this.sessions.delete(sessionId);
      }
    }
  }
}
