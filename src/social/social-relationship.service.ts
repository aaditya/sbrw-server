// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { DriverPersonaService } from '../account/driver-persona.service.js';
import { PresenceService } from '../account/presence.service.js';
import type { PersonaPresenceUpdated } from '../account/presence.service.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { Db, isDuplicateKey } from '../database/db.service.js';
import type { Persona } from '../database/schemas/persona.js';
import type { SocialRelationship } from '../database/schemas/social-relationship.js';
import { XmppService } from '../realtime/xmpp.service.js';
import type { XmlInput } from '../xml/xml.js';

/** What a row says about its userId's list. */
const Status = { REQUEST_RECEIVED: 0, FRIENDS: 1, BLOCKED: 2, REQUEST_SENT: 3 } as const;

/** FriendResultStatus */
const Result = { SUCCESS: 0, CANNOT_ADD_SELF: 1, ALREADY_FRIENDS: 2, CANNOT_FIND_DRIVER: 3 } as const;

const PRESENCE_OFFLINE = 0;
const PRESENCE_PENDING = 3;

const notResolvable = () => new EngineError(EngineErrorCode.SocialFriendRequestNotResolvable, false);
const invalidPersona = () => new EngineError(EngineErrorCode.RemotePersonaIdInvalid, false);
const noSession = () => new EngineError(EngineErrorCode.FailedSessionSecurityPolicy, false);

/**
 * Friends and blocks. There is one row per side of a pair of users. Every write names the status it expects, so that
 * two requests at once cannot turn a block or an unanswered request into something else.
 */
@Injectable()
export class SocialRelationshipService implements OnModuleInit {
  private readonly logger = new Logger('Social');

  constructor(
    private readonly db: Db,
    private readonly drivers: DriverPersonaService,
    private readonly presence: PresenceService,
    private readonly xmpp: XmppService,
  ) {}

  onModuleInit(): void {
    this.presence.onUpdated((event) => this.tellPresence(event));
  }

  async getFriendsList(userId: number): Promise<XmlInput<'PersonaFriendsList'>> {
    const list: XmlInput<'FriendPersona'>[] = [];
    for (const row of await this.rowsOf(userId)) {
      if (row.status === Status.REQUEST_RECEIVED) {
        const sender = await this.findPersona(row.remotePersonaId);
        if (sender) {
          list.push({ ...friendPersona(sender), presence: PRESENCE_PENDING });
        }
      } else if (row.status === Status.FRIENDS) {
        for (const persona of await this.personasOf(row.remoteUserId)) {
          list.push({ ...friendPersona(persona), presence: this.presence.getPresence(persona._id) });
        }
      }
    }
    return { friendPersona: { FriendPersona: list } };
  }

  async getBlockedUserList(userId: number): Promise<XmlInput<'ArrayOfBasicBlockPlayerInfo'>> {
    const list: XmlInput<'BasicBlockPlayerInfo'>[] = [];
    for (const row of await this.rowsOf(userId)) {
      if (row.status === Status.BLOCKED) {
        for (const persona of await this.personasOf(row.remoteUserId)) {
          list.push({ personaId: persona._id, userId: row.remoteUserId });
        }
      }
    }
    return { BasicBlockPlayerInfo: list };
  }

  /** The users who have blocked the driver's user. */
  async getBlockersByUsers(personaId: number): Promise<XmlInput<'ArrayOfLong'>> {
    const persona = await this.findPersona(personaId);
    if (!persona) {
      throw invalidPersona();
    }
    const rows = await this.db.socialRelationships
      .find({ remoteUserId: persona.userId, status: Status.BLOCKED })
      .sort({ _id: 1 })
      .lean<SocialRelationship[]>();
    return { long: rows.map((row) => row.userId) };
  }

  async addFriend(activePersonaId: number, displayName: string | null): Promise<XmlInput<'FriendResult'>> {
    const sender = await this.findPersona(activePersonaId);
    // Names are stored in upper case.
    const target =
      displayName === null
        ? null
        : await this.db.personas.findOne({ name: displayName.toUpperCase() }).lean<Persona>();
    if (!sender) {
      throw noSession();
    }
    if (!target) {
      return { result: Result.CANNOT_FIND_DRIVER };
    }
    // Another driver of the own account too: both rows would be of the same pair.
    if (target.userId === sender.userId) {
      return { result: Result.CANNOT_ADD_SELF };
    }
    const mine = await this.row(sender.userId, target.userId);
    if (mine && mine.status !== Status.REQUEST_SENT) {
      return { result: Result.ALREADY_FRIENDS };
    }
    const theirs = await this.row(target.userId, sender.userId);
    if (theirs?.status === Status.BLOCKED) {
      throw notResolvable();
    }
    if (theirs) {
      return { result: Result.ALREADY_FRIENDS };
    }
    if (mine) {
      // A request whose other side went away with a deleted driver.
      await this.delete(sender.userId, target.userId, Status.REQUEST_SENT);
    }
    if (!(await this.insertRequest(sender, target))) {
      return { result: Result.ALREADY_FRIENDS };
    }
    this.xmpp.sendToPersona(target._id, 'XMPP_FriendPersonaType', {
      ...friendPersona(sender),
      presence: PRESENCE_PENDING,
    });
    return { result: Result.SUCCESS, persona: friendPersona(target) };
  }

  /** Only who received a request can answer it. null: rejected. */
  async resolveFriendsRequest(
    activePersonaId: number,
    friendPersonaId: number | null,
    resolution: number | null,
  ): Promise<XmlInput<'PersonaBase'> | null> {
    if (!activePersonaId) {
      throw noSession();
    }
    const persona = await this.findPersona(activePersonaId);
    const friend = await this.findPersona(friendPersonaId);
    if (!persona || !friend) {
      throw invalidPersona();
    }
    const mine = await this.row(persona.userId, friend.userId);
    const theirs = await this.row(friend.userId, persona.userId);
    if (mine?.status !== Status.REQUEST_RECEIVED || theirs?.status !== Status.REQUEST_SENT) {
      throw notResolvable();
    }
    switch (resolution) {
      case 0:
        await this.delete(persona.userId, friend.userId, Status.REQUEST_RECEIVED);
        await this.delete(friend.userId, persona.userId, Status.REQUEST_SENT);
        await this.sendPresence(persona, PRESENCE_OFFLINE, friend._id);
        return null;
      case 1:
        if (!(await this.accept(persona.userId, friend.userId, Status.REQUEST_RECEIVED))) {
          throw notResolvable();
        }
        if (!(await this.accept(friend.userId, persona.userId, Status.REQUEST_SENT))) {
          await this.delete(persona.userId, friend.userId, Status.FRIENDS);
          throw notResolvable();
        }
        await this.sendPresence(persona, this.presence.getPresence(persona._id), friend._id);
        return this.drivers.getPersonaBase(friend);
      default:
        throw notResolvable();
    }
  }

  async removeFriend(activePersonaId: number, friendPersonaId: number | null): Promise<XmlInput<'PersonaBase'>> {
    const persona = await this.findPersona(activePersonaId);
    if (!persona) {
      throw noSession();
    }
    const friend = await this.findPersona(friendPersonaId);
    if (!friend) {
      throw invalidPersona();
    }
    const mine = await this.row(persona.userId, friend.userId);
    const theirs = await this.row(friend.userId, persona.userId);
    if (!mine || !theirs || mine.status === Status.BLOCKED || theirs.status === Status.BLOCKED) {
      throw notResolvable();
    }
    const notBlocked = { $ne: Status.BLOCKED };
    await this.delete(persona.userId, friend.userId, notBlocked);
    await this.delete(friend.userId, persona.userId, notBlocked);
    return this.drivers.getPersonaBase(persona);
  }

  async blockPlayer(
    userId: number,
    activePersonaId: number,
    otherPersonaId: number | null,
  ): Promise<XmlInput<'PersonaBase'>> {
    const persona = await this.findPersona(activePersonaId);
    if (!persona) {
      throw noSession();
    }
    const other = await this.findPersona(otherPersonaId);
    if (!other) {
      throw invalidPersona();
    }
    await this.block(userId, other);
    // A block of theirs stays: it protects them, also after this one is lifted.
    if (await this.delete(other.userId, userId, { $ne: Status.BLOCKED })) {
      await this.sendPresence(persona, PRESENCE_OFFLINE, other._id);
    }
    return this.drivers.getPersonaBase(other);
  }

  async unblockPlayer(userId: number, otherPersonaId: number | null): Promise<XmlInput<'PersonaBase'>> {
    const other = await this.findPersona(otherPersonaId);
    if (!other) {
      throw invalidPersona();
    }
    if (!(await this.delete(userId, other.userId, Status.BLOCKED))) {
      throw notResolvable();
    }
    return this.drivers.getPersonaBase(other);
  }

  /** False: the pair already has rows. */
  private async insertRequest(sender: Persona, target: Persona): Promise<boolean> {
    const rows = [
      {
        userId: target.userId,
        remoteUserId: sender.userId,
        remotePersonaId: sender._id,
        status: Status.REQUEST_RECEIVED,
      },
      { userId: sender.userId, remoteUserId: target.userId, remotePersonaId: target._id, status: Status.REQUEST_SENT },
    ];
    // In one order for both sides, so that two who add each other at once collide on the first row.
    rows.sort((a, b) => a.userId - b.userId);
    let first: number | null = null;
    for (const row of rows) {
      try {
        const stored: SocialRelationship = await this.db.insert(this.db.socialRelationships, row);
        first ??= stored._id;
      } catch (error) {
        if (!isDuplicateKey(error)) {
          throw error;
        }
        if (first !== null) {
          await this.db.socialRelationships.deleteOne({ _id: first });
        }
        return false;
      }
    }
    return true;
  }

  private async block(userId: number, other: Persona): Promise<void> {
    const filter = { userId, remoteUserId: other.userId };
    const update = { $set: { status: Status.BLOCKED } };
    if ((await this.db.socialRelationships.updateOne(filter, update)).matchedCount > 0) {
      return;
    }
    try {
      await this.db.insert(this.db.socialRelationships, {
        ...filter,
        remotePersonaId: other._id,
        status: Status.BLOCKED,
      });
    } catch (error) {
      if (!isDuplicateKey(error)) {
        throw error;
      }
      // A request arrived in between.
      await this.db.socialRelationships.updateOne(filter, update);
    }
  }

  private async accept(userId: number, remoteUserId: number, status: number): Promise<boolean> {
    const result = await this.db.socialRelationships.updateOne(
      { userId, remoteUserId, status },
      { $set: { status: Status.FRIENDS } },
    );
    return result.matchedCount > 0;
  }

  private async delete(userId: number, remoteUserId: number, status: number | { $ne: number }): Promise<boolean> {
    const result = await this.db.socialRelationships.deleteOne({ userId, remoteUserId, status });
    return result.deletedCount > 0;
  }

  private row(userId: number, remoteUserId: number): Promise<SocialRelationship | null> {
    return this.db.socialRelationships.findOne({ userId, remoteUserId }).lean<SocialRelationship>().exec();
  }

  private rowsOf(userId: number): Promise<SocialRelationship[]> {
    return this.db.socialRelationships.find({ userId }).sort({ _id: 1 }).lean<SocialRelationship[]>().exec();
  }

  private findPersona(personaId: number | null): Promise<Persona | null> {
    return this.db.personas.findById(personaId).lean<Persona>().exec();
  }

  private personasOf(userId: number): Promise<Persona[]> {
    return this.db.personas.find({ userId }).sort({ _id: 1 }).lean<Persona[]>().exec();
  }

  private async sendPresence(persona: Persona, presence: number, targetPersonaId: number): Promise<void> {
    const base = await this.drivers.getPersonaBase(persona);
    this.xmpp.sendToPersona(targetPersonaId, 'XMPP_ResponseTypePersonaBase', {
      PersonaBase: { ...base, Presence: presence },
    });
  }

  /** Everybody in the list hears it, blocked players included, as in Java. */
  private async tellPresence({ personaId, presence }: PersonaPresenceUpdated): Promise<void> {
    try {
      const persona = await this.findPersona(personaId);
      if (!persona) {
        return;
      }
      for (const row of await this.rowsOf(persona.userId)) {
        await this.sendPresence(persona, presence, row.remotePersonaId);
      }
    } catch (error) {
      this.logger.error(`The presence of driver ${personaId} was not sent`, (error as Error).stack);
    }
  }
}

/** The names are lower case in the XML. */
function friendPersona(persona: Persona): XmlInput<'FriendPersona'> {
  return {
    iconIndex: persona.iconIndex,
    level: persona.level,
    name: persona.name,
    originalName: 'test',
    personaId: persona._id,
    socialNetwork: 0,
    userId: persona.userId,
  };
}
