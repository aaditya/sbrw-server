// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { BuildInfo } from './build-info.js';
import { OnlineUsersService } from './online-users.service.js';
import { ParameterService } from './parameter.service.js';

/** Java's ServerInformationVO: the launcher reads these names. */
export interface ServerInformation {
  messageSrv: string | null;
  homePageUrl: string | null;
  facebookUrl: string | null;
  discordUrl: string | null;
  serverName: string | null;
  country: string | null;
  timezone: number;
  bannerUrl: string | null;
  adminList: string | null;
  ownerList: string | null;
  numberOfRegistered: number;
  secondsToShutDown: number;
  allowedCountries: string | null;
  activatedHolidaySceneryGroups: string[];
  disactivatedHolidaySceneryGroups: string[];
  onlineNumber: number;
  requireTicket: boolean;
  serverVersion: string;
}

/** Java's GetServerInformationBO. */
@Injectable()
export class ServerInformationService {
  constructor(
    private readonly onlineUsers: OnlineUsersService,
    private readonly parameters: ParameterService,
  ) {}

  getServerInformation(): ServerInformation {
    const stats = this.onlineUsers.getOnlineUsersStats();
    const text = (name: string): string | null => this.parameters.getStrParam(name);
    return {
      messageSrv: text('SERVER_INFO_MESSAGE'),
      homePageUrl: text('SERVER_INFO_HOMEPAGE_URL'),
      facebookUrl: text('SERVER_INFO_FACEBOOK_URL'),
      discordUrl: text('SERVER_INFO_DISCORD_URL'),
      serverName: text('SERVER_INFO_NAME'),
      country: text('SERVER_INFO_COUNTRY'),
      timezone: this.parameters.getIntParam('SERVER_INFO_TIMEZONE'),
      bannerUrl: text('SERVER_INFO_BANNER_URL'),
      adminList: text('SERVER_INFO_ADMINS'),
      ownerList: text('SERVER_INFO_OWNERS'),
      numberOfRegistered: stats?.numberOfRegistered ?? 0,
      secondsToShutDown: this.parameters.getIntParam('SERVER_INFO_SHUTDOWN_TIMER', 7200),
      allowedCountries: text('SERVER_INFO_ALLOWED_COUNTRIES'),
      activatedHolidaySceneryGroups: this.parameters.getStrListParam('SERVER_INFO_ENABLED_SCENERY'),
      disactivatedHolidaySceneryGroups: this.parameters.getStrListParam('SERVER_INFO_DISABLED_SCENERY'),
      onlineNumber: stats?.numberOfOnline ?? 0,
      requireTicket: text('TICKET_TOKEN') !== null,
      serverVersion: BuildInfo.version,
    };
  }
}
