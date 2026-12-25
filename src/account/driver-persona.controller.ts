// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get, Post } from '@nestjs/common';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { QueryInt, QueryText, Xml, XmlBody } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import type { PersonaIdArray, PersonaMotto } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { DriverPersonaService } from './driver-persona.service.js';
import { PresenceService } from './presence.service.js';
import { TokenSessionService } from './token-session.service.js';
import type { TokenSession } from './token-session.js';

const NAME_PATTERN = /^[A-Z0-9]{3,15}$/;

@Controller('DriverPersona')
export class DriverPersonaController {
  constructor(
    private readonly drivers: DriverPersonaService,
    private readonly sessions: TokenSessionService,
    private readonly presence: PresenceService,
  ) {}

  @Get('GetExpLevelPointsMap')
  @Secured()
  @Xml('ArrayOfInt')
  getExpLevelPointsMap(): Promise<XmlInput<'ArrayOfInt'>> {
    return this.drivers.getExpLevelPointsMap();
  }

  @Get('GetPersonaInfo')
  @Secured()
  @Xml('ProfileData')
  getPersonaInfo(@QueryInt('personaId') personaId: number | null): Promise<XmlInput<'ProfileData'>> {
    return this.drivers.getPersonaInfo(personaId ?? 0);
  }

  @Post('ReserveName')
  @Secured()
  @Xml('ArrayOfString')
  reserveName(@QueryText('name') name: string | null): Promise<XmlInput<'ArrayOfString'>> {
    return this.drivers.reserveName(name);
  }

  @Post('UnreserveName')
  @Secured()
  @Xml()
  unreserveName(): string {
    return '';
  }

  @Post('CreatePersona')
  @Secured()
  @Xml('ProfileData')
  async createPersona(
    @Session() session: TokenSession,
    @QueryText('name') name: string | null,
    @QueryInt('iconIndex') iconIndex: number | null,
  ): Promise<XmlInput<'ProfileData'>> {
    if (name === null || !NAME_PATTERN.test(name)) {
      throw new EngineError(EngineErrorCode.DisplayNameNotAllowed, true);
    }
    if ((await this.drivers.reserveName(name)).string?.length) {
      throw new EngineError(EngineErrorCode.DisplayNameDuplicate, true);
    }
    const password = session.securityToken.slice(0, 16);
    const stillAllowed = () => this.sessions.isCurrent(session);
    const profile = await this.drivers.createPersona(session.userId, name, iconIndex ?? 0, password, stillAllowed);
    session.allowedPersonaIds.add(profile.PersonaId!);
    return profile;
  }

  @Post('DeletePersona')
  @Secured()
  @Xml()
  async deletePersona(
    @Session() session: TokenSession,
    @QueryInt('personaId') personaId: number | null,
  ): Promise<string> {
    const id = personaId ?? 0;
    this.sessions.verifyPersonaOwnership(session, id);
    await this.drivers.deletePersona(id);
    session.allowedPersonaIds.delete(id);
    return '<long>0</long>';
  }

  @Post('GetPersonaBaseFromList')
  @Xml('ArrayOfPersonaBase')
  getPersonaBaseFromList(
    @XmlBody('PersonaIdArray') body: PersonaIdArray,
  ): Promise<XmlInput<'ArrayOfPersonaBase'>> {
    // A body without the list fails, as Java's does.
    return this.drivers.getPersonaBaseFromList(body.PersonaIds!.long);
  }

  @Post('UpdatePersonaPresence')
  @Secured()
  @Xml()
  updatePersonaPresence(
    @Session() session: TokenSession,
    @QueryInt('personaId') personaId: number | null,
    @QueryInt('presence') presence: number | null,
  ): string {
    const id = personaId ?? 0;
    this.sessions.verifyPersonaOwnership(session, id);
    this.presence.updatePresence(id, presence ?? 0);
    return '';
  }

  @Get('GetPersonaPresenceByName')
  @Secured()
  @Xml('PersonaPresence')
  getPersonaPresenceByName(@QueryText('displayName') name: string | null): Promise<XmlInput<'PersonaPresence'>> {
    return this.drivers.getPersonaPresenceByName(name);
  }

  @Post('UpdateStatusMessage')
  @Secured()
  @Xml('PersonaMotto')
  async updateStatusMessage(
    @Session() session: TokenSession,
    @XmlBody('PersonaMotto') motto: PersonaMotto,
  ): Promise<PersonaMotto> {
    this.sessions.verifyPersonaOwnership(session, motto.personaId);
    await this.drivers.updateStatusMessage(motto.message ?? null, motto.personaId);
    return motto;
  }
}
