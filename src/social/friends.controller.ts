// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get } from '@nestjs/common';
import { QueryInt, QueryText, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import type { TokenSession } from '../account/token-session.js';
import { marshal } from '../xml/xml.js';
import type { XmlInput } from '../xml/xml.js';
import { SocialRelationshipService } from './social-relationship.service.js';

@Controller()
export class FriendsController {
  constructor(private readonly relationships: SocialRelationshipService) {}

  @Get('addfriendrequest')
  @Secured()
  @Xml('FriendResult')
  addFriend(
    @Session() session: TokenSession,
    @QueryText('displayName') displayName: string | null,
  ): Promise<XmlInput<'FriendResult'>> {
    return this.relationships.addFriend(session.activePersonaId, displayName);
  }

  // Marshalled here: a rejection answers 200 with an empty body, where @Xml with a type would answer 204.
  @Get('resolvefriendsrequest')
  @Secured()
  @Xml()
  async resolveFriendsRequest(
    @Session() session: TokenSession,
    @QueryInt('friendPersonaId') friendPersonaId: number | null,
    @QueryInt('resolution') resolution: number | null,
  ): Promise<string> {
    // Java's parameter is an int: without it, the request is rejected.
    const friend = await this.relationships.resolveFriendsRequest(
      session.activePersonaId,
      friendPersonaId,
      resolution ?? 0,
    );
    return marshal('PersonaBase', friend);
  }

  @Get('removefriend')
  @Secured()
  @Xml('PersonaBase')
  removeFriend(
    @Session() session: TokenSession,
    @QueryInt('friendPersonaId') friendPersonaId: number | null,
  ): Promise<XmlInput<'PersonaBase'>> {
    return this.relationships.removeFriend(session.activePersonaId, friendPersonaId);
  }

  @Get('getfriendlistfromuserid')
  @Secured()
  @Xml('PersonaFriendsList')
  getFriendsList(@Session() session: TokenSession): Promise<XmlInput<'PersonaFriendsList'>> {
    return this.relationships.getFriendsList(session.userId);
  }

  @Get('blockplayer')
  @Secured()
  @Xml('PersonaBase')
  blockPlayer(
    @Session() session: TokenSession,
    @QueryInt('otherPersonaId') otherPersonaId: number | null,
  ): Promise<XmlInput<'PersonaBase'>> {
    return this.relationships.blockPlayer(session.userId, session.activePersonaId, otherPersonaId);
  }

  @Get('unblockplayer')
  @Secured()
  @Xml('PersonaBase')
  unblockPlayer(
    @Session() session: TokenSession,
    @QueryInt('otherPersonaId') otherPersonaId: number | null,
  ): Promise<XmlInput<'PersonaBase'>> {
    return this.relationships.unblockPlayer(session.userId, otherPersonaId);
  }

  @Get('getblockeduserlist')
  @Secured()
  @Xml('ArrayOfBasicBlockPlayerInfo')
  getBlockedUserList(@Session() session: TokenSession): Promise<XmlInput<'ArrayOfBasicBlockPlayerInfo'>> {
    return this.relationships.getBlockedUserList(session.userId);
  }

  @Get('getblockersbyusers')
  @Secured()
  @Xml('ArrayOfLong')
  getBlockersByUsers(@Session() session: TokenSession): Promise<XmlInput<'ArrayOfLong'>> {
    return this.relationships.getBlockersByUsers(session.activePersonaId);
  }
}
