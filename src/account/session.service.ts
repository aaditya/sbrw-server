// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Db } from '../database/db.service.js';
import type { XmlInput } from '../xml/xml.js';

/** Java's SessionBO. */
@Injectable()
export class SessionService {
  constructor(private readonly db: Db) {}

  async getAllChatRoom(): Promise<XmlInput<'ArrayOfChatRoom'>> {
    const rooms = await this.db.chatRooms.find().sort({ _id: 1 }).lean();
    return {
      chatRoom: rooms.map((room) => ({
        channelCount: room.amount ?? 0,
        longName: room.longName ?? undefined,
        shortName: room.shortName ?? undefined,
      })),
    };
  }
}
