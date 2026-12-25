// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { toTicks } from '../common/time.js';
import { Db } from '../database/db.service.js';
import { NewsArticleFilters, NewsArticleType } from '../database/schemas/news-article.js';
import type { XmlInput } from '../xml/xml.js';

const TYPES: ReadonlyMap<string, number> = new Map(Object.entries(NewsArticleType));
const FILTERS: ReadonlyMap<string, number> = new Map(Object.entries(NewsArticleFilters));

/** Java's NewsArticleBO. */
@Injectable()
export class NewsArticleService {
  constructor(private readonly db: Db) {}

  /** Those of the driver and those of no driver. */
  async getNewsArticles(personaId: number): Promise<XmlInput<'ArrayOfNewsArticleTrans'>> {
    const rows = await this.db.newsArticles
      .find({ $or: [{ personaId }, { personaId: null }] })
      .sort({ _id: 1 })
      .lean();
    return {
      NewsArticleTrans: rows.map((row) => ({
        NewsId: row._id,
        PersonaId: personaId,
        Timestamp: toTicks(row.timestamp),
        Parameters: row.parameters ?? undefined,
        Sticky: row.sticky,
        Type: TYPES.get(row.type ?? '') ?? 0,
        ShortText_HALId: row.shortHALId ?? undefined,
        LongText_HALId: row.longHALId ?? undefined,
        Filters: FILTERS.get(row.filters ?? '') ?? 0,
        IconType: row.iconType,
      })),
    };
  }
}
