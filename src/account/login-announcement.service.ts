// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Db } from '../database/db.service.js';
import type { LoginAnnouncementContext, LoginAnnouncementType } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { ParameterService } from './parameter.service.js';

/** The language is the client's to choose, so the cache has a limit. */
const MAX_CACHED = 100;

@Injectable()
export class LoginAnnouncementService {
  private readonly cache = new Map<string, XmlInput<'LoginAnnouncementsDefinition'>>();

  constructor(
    private readonly db: Db,
    private readonly parameters: ParameterService,
  ) {}

  resetCachedAnnouncements(): void {
    this.cache.clear();
  }

  cacheSize(): number {
    return this.cache.size;
  }

  /** The rows without a language and those of this one, compared without case as MySQL does. */
  async getLoginAnnouncements(language: string | null): Promise<XmlInput<'LoginAnnouncementsDefinition'>> {
    const key = language?.toUpperCase() ?? '';
    const cached = this.cache.get(key);
    if (cached) {
      return cached;
    }
    const rows = await this.db.loginAnnouncements.find().sort({ _id: 1 }).lean();
    const wanted = rows.filter(
      (row) => row.language === null || (language !== null && row.language.toUpperCase() === key),
    );
    const definition: XmlInput<'LoginAnnouncementsDefinition'> = {
      Announcements: {
        LoginAnnouncementDefinition: wanted.map((row) => ({
          Context: (row.context ?? undefined) as LoginAnnouncementContext | undefined,
          Id: row._id,
          ImageChecksum: -1,
          ImageUrl: row.imageUrl ?? undefined,
          Type: (row.type ?? undefined) as LoginAnnouncementType | undefined,
          Target: row.target ?? undefined,
        })),
      },
      ImagesPath: this.parameters.getStrParam('ANNOUNCEMENT_DOMAIN') ?? undefined,
    };
    if (this.cache.size >= MAX_CACHED) {
      this.cache.delete(this.cache.keys().next().value!);
    }
    this.cache.set(key, definition);
    return definition;
  }
}
