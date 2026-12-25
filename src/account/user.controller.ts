// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { QueryInt, QueryText, StatusReply, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import { Db } from '../database/db.service.js';
import type { User } from '../database/schemas/user.js';
import type { LoginStatusVO } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { AccountHooks } from './account-hooks.js';
import { LauncherCheck } from './launcher-check.js';
import { LoginService } from './login.service.js';
import { OnlineUsersService } from './online-users.service.js';
import { ParameterService } from './parameter.service.js';
import { PresenceService } from './presence.service.js';
import { TokenSessionService } from './token-session.service.js';
import type { TokenSession } from './token-session.js';
import { UserService } from './user.service.js';

const MAX_HWID_LENGTH = 255;

// A server that listens on IPv6 as well sees an IPv4 address as ::ffff:1.2.3.4.
const remoteAddress = (request: Request): string =>
  (request.socket.remoteAddress ?? '').replace(/^::ffff:(?=\d+\.)/, '');

@Controller('User')
export class UserController {
  constructor(
    private readonly db: Db,
    private readonly users: UserService,
    private readonly logins: LoginService,
    private readonly sessions: TokenSessionService,
    private readonly onlineUsers: OnlineUsersService,
    private readonly parameters: ParameterService,
    private readonly presence: PresenceService,
    private readonly hooks: AccountHooks,
  ) {}

  @Post('GetPermanentSession')
  @Secured()
  @Xml('UserInfo')
  async getPermanentSession(
    @Session() session: TokenSession,
    @Req() request: Request,
  ): Promise<XmlInput<'UserInfo'>> {
    const online = this.onlineUsers.getOnlineUsersStats()?.numberOfOnline ?? 0;
    const maximum = this.parameters.getIntParam('MAX_ONLINE_PLAYERS', -1);
    if (maximum !== -1 && online >= maximum) {
      throw new EngineError(EngineErrorCode.MaximumUsersLoggedInHardCapReached, true);
    }
    const current = () => this.sessions.findByUserId(session.userId)?.securityToken;
    const securityToken = await this.sessions.createToken(
      session.user,
      remoteAddress(request),
      () => this.sessions.isCurrent(session),
    );
    const info = await this.users.getUserInfo(session.user);
    for (const persona of info.personas!.ProfileData!) {
      // A kick during the reads above has removed the chat accounts: they must not come back.
      if (current() !== securityToken) {
        throw new StatusReply(401);
      }
      await this.users.createXmppUser(persona.PersonaId!, securityToken.slice(0, 16));
    }
    return { ...info, user: { ...info.user, securityToken } };
  }

  @Post('SecureLoginPersona')
  @Secured()
  @Xml()
  async secureLoginPersona(
    @Session() session: TokenSession,
    @QueryInt('personaId') personaId: number | null,
  ): Promise<string> {
    const id = personaId ?? 0;
    this.sessions.setActivePersonaId(session, id);
    await this.users.secureLoginPersona(session.userId, id);
    return '';
  }

  @Post('SecureLogoutPersona')
  @Secured()
  @Xml()
  async secureLogoutPersona(
    @Session() session: TokenSession,
    @QueryInt('personaId') personaId: number | null,
  ): Promise<string> {
    if (personaId === session.activePersonaId) {
      this.presence.removePresence(session.activePersonaId);
      await this.hooks.personaLogout(session.activePersonaId);
    }
    this.sessions.setActivePersonaId(session, 0);
    return '';
  }

  @Post('SecureLogout')
  @Secured()
  @Xml()
  secureLogout(@Session() session: TokenSession): string {
    const { activePersonaId } = session;
    if (activePersonaId !== 0) {
      this.sessions.setActivePersonaId(session, 0);
      this.presence.removePresence(activePersonaId);
    }
    this.sessions.deleteByUserId(session.userId);
    return '';
  }

  @Get('authenticateUser')
  @UseGuards(LauncherCheck)
  @Xml('LoginStatusVO')
  async authenticateUser(
    @QueryText('email') email: string | null,
    @QueryText('password') password: string | null,
    @Req() request: Request,
  ): Promise<LoginStatusVO> {
    const status = await this.logins.login(email ?? '', password ?? '', remoteAddress(request));
    if (!status.UserId) {
      throw new StatusReply(500, 'LoginStatusVO', status);
    }
    await this.storeHwid(status.UserId, request);
    return status;
  }

  @Get('createUser')
  @UseGuards(LauncherCheck)
  @Xml('LoginStatusVO')
  async createUser(
    @QueryText('email') email: string | null,
    @QueryText('password') password: string | null,
    @QueryText('inviteTicket') ticket: string | null,
    @Req() request: Request,
  ): Promise<LoginStatusVO> {
    const ip = remoteAddress(request);
    const created = await this.users.createUserWithTicket(email ?? '', password ?? '', ip, ticket);
    if (!created.UserId) {
      throw new StatusReply(500, 'LoginStatusVO', created);
    }
    await this.storeHwid(created.UserId, request);
    // Without a password there is nothing to log in with.
    if (!password) {
      return { UserId: 0, LoginToken: '', Description: 'LOGIN ERROR' };
    }
    const user = await this.db.users.findById(created.UserId).lean<User>();
    return this.logins.startSession(user!, ip);
  }

  /** Only after a successful login or registration, or anyone could set the id of any email. */
  private async storeHwid(userId: number, request: Request): Promise<void> {
    const header = request.headers['x-hwid'];
    const hwid = typeof header === 'string' ? header.slice(0, MAX_HWID_LENGTH) : null;
    await this.db.users.updateOne({ _id: userId }, { $set: { hwid } });
  }
}
