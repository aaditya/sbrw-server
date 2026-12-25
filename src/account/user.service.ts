// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Db, isDuplicateKey } from '../database/db.service.js';
import type { Persona } from '../database/schemas/persona.js';
import type { User } from '../database/schemas/user.js';
import type { LoginStatusVO } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { AccountHooks } from './account-hooks.js';
import { ParameterService } from './parameter.service.js';
import { PasswordService } from './password.js';

const EMAIL_PATTERN =
  /^[^\s@"(),:;<>[\]\\.]+(\.[^\s@"(),:;<>[\]\\.]+)*@([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
const MAX_EMAIL_LENGTH = 254;

const INVALID_EMAIL = 'Registration Error: Invalid Email Format!';
const INVALID_TICKET = 'Registration Error: Invalid Ticket!';
const TICKET_USED = 'Registration Error: Ticket already in use!';
const EMAIL_TAKEN = 'Registration Error: Registration limit reached for email!';

const refused = (description: string): LoginStatusVO => ({ UserId: 0, LoginToken: '', Description: description });

@Injectable()
export class UserService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly parameters: ParameterService,
    private readonly passwords: PasswordService,
    private readonly hooks: AccountHooks,
  ) {}

  createXmppUser(personaId: number, password: string): Promise<void> {
    return this.hooks.personaPassword(personaId, password);
  }

  /** With TICKET_TOKEN set, a registration uses up one invite ticket. */
  async createUserWithTicket(
    email: string,
    password: string,
    ip: string,
    ticket: string | null,
  ): Promise<LoginStatusVO> {
    if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
      return refused(INVALID_EMAIL);
    }
    const ticketToken = this.parameters.getStrParam('TICKET_TOKEN');
    const needsTicket = ticketToken !== null && ticketToken !== 'null';
    let ticketId: number | null = null;
    if (needsTicket) {
      const row = ticket ? await this.db.inviteTickets.findOne({ ticket }).lean() : null;
      if (!row) {
        return refused(INVALID_TICKET);
      }
      if (row.userId !== null) {
        return refused(TICKET_USED);
      }
      ticketId = row._id;
    }
    const address = email.toLowerCase();
    if (await this.db.users.exists({ email: address })) {
      return refused(EMAIL_TAKEN);
    }
    const hash = await this.passwords.hash(password);
    const userId = await this.db.nextId('users');
    if (ticketId !== null) {
      // One conditional update decides between two who use a ticket at once.
      const claim = await this.db.inviteTickets.updateOne({ _id: ticketId, userId: null }, { $set: { userId } });
      if (claim.modifiedCount === 0) {
        return refused(TICKET_USED);
      }
    }
    try {
      const now = this.clock.now();
      await this.db.users.create({
        _id: userId,
        email: address,
        password: hash,
        ipAddress: ip,
        created: now,
        lastLogin: now,
      });
    } catch (error) {
      if (ticketId !== null) {
        await this.db.inviteTickets.updateOne({ _id: ticketId, userId }, { $set: { userId: null } });
      }
      if (isDuplicateKey(error)) {
        return refused(EMAIL_TAKEN);
      }
      throw error;
    }
    return { UserId: userId, LoginToken: '' };
  }

  async secureLoginPersona(userId: number, personaId: number): Promise<void> {
    const persona = await this.db.personas.findById(personaId).lean<Persona>();
    if (!persona || persona.userId !== userId) {
      return;
    }
    const now = this.clock.now();
    const login = { firstLogin: persona.firstLogin ?? now, lastLogin: now };
    await this.db.personas.updateOne({ _id: personaId }, { $set: login });
    await this.hooks.personaLogin({ ...persona, ...login });
    const own = await this.personasOf(userId);
    const index = own.findIndex((other) => other._id === personaId);
    await this.db.users.updateOne({ _id: userId }, { $set: { selectedPersonaIndex: index } });
  }

  async getUserInfo(user: User): Promise<XmlInput<'UserInfo'>> {
    const personas = await this.personasOf(user._id);
    return {
      defaultPersonaIdx: user.selectedPersonaIndex,
      personas: {
        ProfileData: personas.map((persona) => ({
          Name: persona.name,
          Cash: persona.cash,
          IconIndex: persona.iconIndex,
          PersonaId: persona._id,
          Level: persona.level,
          Boost: persona.boost,
        })),
      },
      user: { userId: user._id },
    };
  }

  private personasOf(userId: number): Promise<Persona[]> {
    return this.db.personas.find({ userId }).sort({ _id: 1 }).lean<Persona[]>().exec();
  }
}
