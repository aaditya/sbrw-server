// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { randomBytes, randomUUID } from 'node:crypto';
import { Controller, Get, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Clock } from '../common/clock.js';
import { Xml } from '../common/http.js';
import { Secured, Session, sessionOf } from '../common/secured.js';
import type { XmlInput } from '../xml/xml.js';
import { BuildInfo } from './build-info.js';
import { ParameterService } from './parameter.service.js';
import { getSceneryId, isValidScenery } from './scenery.js';
import { ServerInformationService } from './server-information.service.js';
import { TokenSessionService } from './token-session.service.js';
import type { TokenSession } from './token-session.js';

const EMPTY_SESSION_KEY = Buffer.alloc(16).toString('base64');
/** The ticket of Java, the same for everybody: the freeroam server answers its holder only sparingly. */
const COMMON_TICKET = Buffer.from([10, 11, 12, 13, ...Buffer.alloc(28)]).toString('base64');

/** CarClassHash, MinRating, MaxRating. */
const CAR_CLASSES = [
  [-2142411446, 750, 999],
  [-406473455, 500, 599],
  [-405837480, 600, 749],
  [415909161, 250, 399],
  [872416321, 0, 249],
  [1866825865, 400, 499],
] as const;

const ticketIv = (): string => randomBytes(16).toString('base64');

/** The small endpoints the game asks at start: one Java resource each. */
@Controller()
export class SystemController {
  constructor(
    private readonly clock: Clock,
    private readonly parameters: ParameterService,
    private readonly information: ServerInformationService,
    private readonly sessions: TokenSessionService,
  ) {}

  @Get('systeminfo')
  @Secured()
  @Xml('SystemInfo')
  systemInfo(): XmlInput<'SystemInfo'> {
    return {
      Branch: BuildInfo.unknown,
      ChangeList: BuildInfo.unknown,
      ClientVersion: '1614b',
      ClientVersionCheck: true,
      Deployed: BuildInfo.unknown,
      EntitlementsToDownload: true,
      ForcePermanentSession: true,
      JidPrepender: 'sbrw',
      LauncherServiceUrl: 'http://127.0.0.1',
      NucleusNamespace: 'sbrw-live',
      NucleusNamespaceWeb: 'sbr_web',
      PersonaCacheTimeout: 900,
      PortalDomain: this.parameters.getStrParam('PORTAL_DOMAIN', 'soapboxrace.world'),
      PortalStoreFailurePage: this.parameters.getStrParam('PORTAL_FAILURE_PAGE', 'soapboxrace.world/fail'),
      PortalTimeOut: '6000',
      ShardName: 'CORE',
      Time: this.clock.now(),
      Version: BuildInfo.unknown,
    };
  }

  @Get('security/fraudConfig')
  @Secured()
  @Xml('FraudConfig')
  fraudConfig(@Session() session: TokenSession): XmlInput<'FraudConfig'> {
    return {
      enabledBitField: 12,
      gameFileFreq: 1_000_000,
      moduleFreq: 360_000,
      startUpFreq: 1_000_000,
      userID: session.userId,
    };
  }

  @Post('security/generateWebToken')
  @Secured()
  @Xml()
  generateWebToken(): string {
    return `<string>${randomUUID()}</string>`;
  }

  @Get('crypto/relaycryptoticket/:personaId')
  @Secured()
  @Xml('UdpRelayCryptoTicket')
  relayCryptoTicket(@Session() session: TokenSession): XmlInput<'UdpRelayCryptoTicket'> {
    return {
      CryptoTicket: session.relayCryptoTicket ?? undefined,
      SessionKey: EMPTY_SESSION_KEY,
      TicketIv: ticketIv(),
    };
  }

  @Get('crypto/cryptoticket')
  @Xml('ClientServerCryptoTicket')
  cryptoTicket(@Req() request: Request): XmlInput<'ClientServerCryptoTicket'> {
    return { CryptoTicket: this.freeroamTicketOf(request), SessionKey: EMPTY_SESSION_KEY, TicketIv: ticketIv() };
  }

  /** The endpoint is open, as in Java, so a request without a login is not refused. */
  private freeroamTicketOf(request: Request): string {
    try {
      return sessionOf(this.sessions, request).freeroamTicket;
    } catch {
      return COMMON_TICKET;
    }
  }

  @Get('getregioninfo')
  @Secured()
  @Xml('RegionInfo')
  getRegionInfo(): XmlInput<'RegionInfo'> {
    return {
      CountdownProposalInMilliseconds: 3000,
      DirectConnectTimeoutInMilliseconds: 1000,
      DropOutTimeInMilliseconds: 15_000,
      EventLoadTimeoutInMilliseconds: 30_000,
      HeartbeatIntervalInMilliseconds: 1000,
      UdpRelayBandwidthInBps: 9600,
      UdpRelayTimeoutInMilliseconds: 60_000,
    };
  }

  @Get('getrebroadcasters')
  @Secured()
  @Xml('ArrayOfUdpRelayInfo')
  getRebroadcasters(): XmlInput<'ArrayOfUdpRelayInfo'> {
    const relay = {
      Host: this.parameters.getStrParam('UDP_FREEROAM_IP') ?? undefined,
      Port: this.parameters.getIntParam('UDP_FREEROAM_PORT'),
    };
    return { UdpRelayInfo: [relay] };
  }

  @Get('getsocialsettings')
  @Secured()
  @Xml('SocialSettings')
  getSocialSettings(): XmlInput<'SocialSettings'> {
    // Everything off is what marshal writes for what is left out.
    return {};
  }

  @Get('getsocialnetworkinfo')
  @Secured()
  @Xml('SocialNetworkInfo')
  getSocialNetworkInfo(): XmlInput<'SocialNetworkInfo'> {
    return { facebookName: 'test' };
  }

  @Get('getusersettings')
  @Secured()
  @Xml('UserSettings')
  getUserSettings(@Session() session: TokenSession): XmlInput<'UserSettings'> {
    const { activatedHolidaySceneryGroups: activated, disactivatedHolidaySceneryGroups: disactivated } =
      this.information.getServerInformation();
    return {
      CarCacheAgeLimit: 600,
      IsRaceNowEnabled: true,
      MaxCarCacheSize: 250,
      MinRaceNowLevel: 2,
      VoipAvailable: false,
      activatedHolidaySceneryGroups: { string: activated.filter(isValidScenery) },
      activeHolidayIds: { long: activated.map(getSceneryId) },
      disactivatedHolidaySceneryGroups: {
        string: disactivated.filter((name) => isValidScenery(name.replace('_DISABLE', ''))),
      },
      firstTimeLogin: false,
      maxLevel: this.parameters.getMaxLevel(session.user),
      starterPackApplied: false,
      userId: session.userId,
    };
  }

  @Post('heartbeat')
  @Secured()
  @Xml('HeartBeat')
  heartbeat(): XmlInput<'HeartBeat'> {
    return { MetagameFlags: 2, enabledBitField: 0 };
  }

  @Get('logging/client')
  @Secured()
  @Xml()
  loggingClient(): string {
    return '<ClientConfigTrans/>';
  }

  @Get('carclasses')
  @Secured()
  @Xml('ArrayOfCarClass')
  carClasses(): XmlInput<'ArrayOfCarClass'> {
    const classes = CAR_CLASSES.map(([CarClassHash, MinRating, MaxRating]) => ({ CarClassHash, MaxRating, MinRating }));
    return { CarClass: classes };
  }

  @Post('Gifts/GetAndTriggerAvailableLevelGifts')
  @Secured()
  @Xml('ArrayOfLevelGiftDefinition')
  getAndTriggerAvailableLevelGifts(): XmlInput<'ArrayOfLevelGiftDefinition'> {
    return {};
  }
}
