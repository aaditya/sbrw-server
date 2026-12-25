// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get } from '@nestjs/common';
import { Json, QueryText, StatusReply, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import type { XmlInput } from '../xml/xml.js';
import { LoginAnnouncementService } from './login-announcement.service.js';
import { ModdingService } from './modding.service.js';
import type { ModInfo } from './modding.service.js';
import { NewsArticleService } from './news-article.service.js';
import type { TokenSession } from './token-session.js';

@Controller()
export class ContentController {
  constructor(
    private readonly announcements: LoginAnnouncementService,
    private readonly news: NewsArticleService,
    private readonly modding: ModdingService,
  ) {}

  @Get('LoginAnnouncements')
  @Secured()
  @Xml('LoginAnnouncementsDefinition')
  getLoginAnnouncements(
    @QueryText('language') language: string | null,
  ): Promise<XmlInput<'LoginAnnouncementsDefinition'>> {
    return this.announcements.getLoginAnnouncements(language);
  }

  @Get('NewsArticles')
  @Secured()
  @Xml('ArrayOfNewsArticleTrans')
  getNewsArticles(@Session() session: TokenSession): Promise<XmlInput<'ArrayOfNewsArticleTrans'>> {
    return this.news.getNewsArticles(session.activePersonaId);
  }

  @Get('Modding/GetModInfo')
  @Json()
  getModInfo(): ModInfo {
    const info = this.modding.getModInfo();
    if (info === null) {
      throw new StatusReply(404);
    }
    return info;
  }
}
