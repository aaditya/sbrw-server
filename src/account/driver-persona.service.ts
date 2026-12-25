// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { randomInt32, wrapInt } from '../common/java-number.js';
import { StatusReply } from '../common/http.js';
import { localDate } from '../common/time.js';
import { Db, isDuplicateKey } from '../database/db.service.js';
import { isRare } from '../database/schemas/achievement-rank.js';
import type { Persona } from '../database/schemas/persona.js';
import type { XmlInput } from '../xml/xml.js';
import { AccountHooks } from './account-hooks.js';
import { ParameterService } from './parameter.service.js';
import { PresenceService } from './presence.service.js';

const MAX_PERSONAS = 3;
const MAX_LIST_IDS = 100;
const MAX_MOTTO_LENGTH = 255;

export function toProfileData(persona: Persona): XmlInput<'ProfileData'> {
  return {
    Name: persona.name,
    Cash: persona.cash,
    Boost: persona.boost,
    IconIndex: persona.iconIndex,
    PersonaId: persona._id,
    Level: persona.level,
  };
}

@Injectable()
export class DriverPersonaService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly parameters: ParameterService,
    private readonly presence: PresenceService,
    private readonly hooks: AccountHooks,
  ) {}

  /**
   * password: what the driver will use for the chat. stillAllowed is asked right before the chat account is made,
   * because a kick may have run by then. A failing step leaves no trace of the driver.
   */
  async createPersona(
    userId: number,
    name: string,
    iconIndex: number,
    password: string,
    stillAllowed: () => boolean,
  ): Promise<XmlInput<'ProfileData'>> {
    if ((await this.db.personas.countDocuments({ userId })) >= MAX_PERSONAS) {
      throw new EngineError(EngineErrorCode.MaximumNumberOfPersonasForUserReached, false);
    }
    if (iconIndex < 0 || iconIndex > this.parameters.getIntParam('MAX_ICON_INDEX', 26)) {
      throw new EngineError(EngineErrorCode.InvalidOperation, false);
    }
    const created = this.clock.now();
    let persona: Persona;
    try {
      persona = await this.db.insert(this.db.personas, {
        userId,
        name,
        iconIndex,
        cash: this.parameters.getIntParam('STARTING_CASH_AMOUNT'),
        level: this.parameters.getIntParam('STARTING_LEVEL_NUMBER'),
        created,
        firstLogin: created,
        lastLogin: created,
      });
    } catch (error) {
      // The unique index decides between two who take a name at once.
      if (isDuplicateKey(error)) {
        throw new EngineError(EngineErrorCode.DisplayNameDuplicate, true);
      }
      throw error;
    }
    try {
      await this.createThInformation(persona);
      await this.hooks.personaCreated(persona);
      if (!stillAllowed()) {
        throw new StatusReply(401);
      }
      await this.hooks.personaPassword(persona._id, password);
    } catch (error) {
      await this.removeRows(persona._id);
      throw error;
    }
    return toProfileData(persona);
  }

  async createThInformation(persona: Persona): Promise<void> {
    await this.db.treasureHunts.create({
      _id: persona._id,
      coinsCollected: 0,
      isStreakBroken: false,
      numCoins: this.parameters.getIntParam('TREASURE_HUNT_COINS', 15),
      seed: randomInt32(),
      streak: 1,
      thDate: localDate(this.clock.now()),
    });
  }

  /** The chat account is forgotten first and the driver goes last, so that a broken run can be repeated. */
  async deletePersona(personaId: number): Promise<void> {
    const persona = await this.requirePersona(personaId);
    await this.hooks.personaDeleted(personaId);
    await this.removeRows(personaId);
    await this.db.users.updateOne(
      { _id: persona.userId },
      [{ $set: { selectedPersonaIndex: { $max: [0, { $subtract: ['$selectedPersonaIndex', 1] }] } } }],
      { updatePipeline: true },
    );
  }

  async debitCash(personaId: number, amount: number): Promise<number | null> {
    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error('A debit must be a number of at least 0');
    }
    return this.changeCash(personaId, -amount, { cash: { $gte: amount } });
  }

  async creditCash(personaId: number, amount: number): Promise<number> {
    if (!Number.isFinite(amount)) {
      throw new Error('A credit must be a number');
    }
    const balance = await this.changeCash(personaId, amount, {});
    if (balance === null) {
      throw new Error(`No driver ${personaId}`);
    }
    return balance;
  }

  async getExpLevelPointsMap(): Promise<XmlInput<'ArrayOfInt'>> {
    const levels = await this.db.levelReps.find().sort({ _id: 1 }).lean();
    let rep = 0;
    return { int: levels.map((level) => (rep = wrapInt(rep + level.expPoint))) };
  }

  async getPersonaInfo(personaId: number): Promise<XmlInput<'ProfileData'>> {
    const persona = await this.requirePersona(personaId);
    return {
      ...toProfileData(persona),
      Badges: await this.getBadges(personaId),
      Motto: persona.motto ?? undefined,
      PercentToLevel: persona.percentToLevel,
      Rating: persona.rating,
      Rep: persona.rep,
      RepAtCurrentLevel: persona.repAtCurrentLevel,
      Score: persona.score,
    };
  }

  /** For each badge the highest rank that is finished, as far as there is one. */
  async getBadges(personaId: number): Promise<XmlInput<'ArrayOfBadgePacket'>> {
    const badges = await this.db.personaBadges.find({ personaId }).sort({ _id: 1 }).lean();
    const packets: NonNullable<XmlInput<'ArrayOfBadgePacket'>['BadgePacket']> = [];
    for (const badge of badges) {
      const achievement = await this.db.achievements
        .findOne({ badgeDefinitionId: badge.badgeDefinitionId }, { _id: 1 })
        .lean();
      if (!achievement) {
        continue;
      }
      const progress = await this.db.personaAchievements.findOne({ personaId, achievementId: achievement._id }).lean();
      const finished = (progress?.ranks ?? [])
        .filter((rank) => rank.state === 'Completed' || rank.state === 'RewardWaiting')
        .map((rank) => rank.achievementRankId);
      const highest = await this.db.achievementRanks
        .findOne({ _id: { $in: finished } })
        .sort({ rank: -1 })
        .lean();
      if (highest) {
        packets.push({
          AchievementRankId: highest._id,
          BadgeDefinitionId: badge.badgeDefinitionId,
          IsRare: isRare(highest),
          Rarity: highest.rarity ?? 0,
          SlotId: badge.slot,
        });
      }
    }
    return { BadgePacket: packets };
  }

  async getPersonaBase(persona: Persona): Promise<XmlInput<'PersonaBase'>> {
    return {
      Badges: await this.getBadges(persona._id),
      IconIndex: persona.iconIndex,
      Level: persona.level,
      Motto: persona.motto ?? undefined,
      Name: persona.name,
      Presence: this.presence.getPresence(persona._id),
      PersonaId: persona._id,
      Score: persona.score,
      UserId: persona.userId,
    };
  }

  /** Anyone may ask, so only the first 100 ids are read. The list ends at the first unknown one, as in Java. */
  async getPersonaBaseFromList(personaIds: number[]): Promise<XmlInput<'ArrayOfPersonaBase'>> {
    const list: NonNullable<XmlInput<'ArrayOfPersonaBase'>['PersonaBase']> = [];
    for (const personaId of personaIds.slice(0, MAX_LIST_IDS)) {
      const persona = await this.db.personas.findById(personaId).lean<Persona>();
      if (!persona) {
        break;
      }
      list.push(await this.getPersonaBase(persona));
    }
    return { PersonaBase: list };
  }

  async getPersonaPresenceByName(name: string | null): Promise<XmlInput<'PersonaPresence'>> {
    const persona = await this.findByName(name);
    if (!persona) {
      throw new EngineError(EngineErrorCode.PersonaNotFound, false);
    }
    return { personaId: persona._id, presence: this.presence.getPresence(persona._id), userId: persona.userId };
  }

  async updateStatusMessage(message: string | null, personaId: number): Promise<void> {
    // Cut by characters, not by code units, so that no pair is split.
    const motto = message === null ? null : Array.from(message).slice(0, MAX_MOTTO_LENGTH).join('');
    await this.db.personas.updateOne({ _id: personaId }, { $set: { motto } });
  }

  async reserveName(name: string | null): Promise<XmlInput<'ArrayOfString'>> {
    return { string: (await this.findByName(name)) ? ['NONE'] : [] };
  }

  /** Names are stored in upper case; MySQL compared them without case. */
  private async findByName(name: string | null): Promise<Persona | null> {
    return name === null ? null : this.db.personas.findOne({ name: name.toUpperCase() }).lean<Persona>();
  }

  private async requirePersona(personaId: number): Promise<Persona> {
    const persona = await this.db.personas.findById(personaId).lean<Persona>();
    if (!persona) {
      throw new Error(`No driver ${personaId}`);
    }
    return persona;
  }

  /** One update, so that two changes at once cannot lose money. null: no row passed the filter. */
  private async changeCash(personaId: number, delta: number, filter: object): Promise<number | null> {
    const persona = await this.requirePersona(personaId);
    const user = await this.db.users.findById(persona.userId).lean();
    if (!user) {
      throw new Error(`No user ${persona.userId}`);
    }
    const changed = await this.db.personas
      .findOneAndUpdate(
        { _id: personaId, ...filter },
        [{ $set: { cash: { $max: [0, { $min: [this.parameters.getMaxCash(user), { $add: ['$cash', delta] }] }] } } }],
        { updatePipeline: true, returnDocument: 'after', projection: { cash: 1 } },
      )
      .lean();
    return changed?.cash ?? null;
  }

  /** Everything Java's foreign keys would remove with the driver, then the driver. */
  private async removeRows(personaId: number): Promise<void> {
    const { db } = this;
    await db.cars.deleteMany({ personaId });
    await db.eventData.deleteMany({ personaId });
    await db.inventoryItems.deleteMany({ personaId });
    await db.inventories.deleteMany({ personaId });
    await db.newsArticles.deleteMany({ $or: [{ personaId }, { referencedPersonaId: personaId }] });
    await db.personaAchievements.deleteMany({ personaId });
    await db.personaBadges.deleteMany({ personaId });
    await db.socialRelationships.deleteMany({ remotePersonaId: personaId });
    await db.treasureHunts.deleteOne({ _id: personaId });
    await db.usedPowerups.deleteMany({ personaId });
    // Java would delete the bans the driver gave; they stay.
    await db.bans.updateMany({ bannedById: personaId }, { $set: { bannedById: null } });
    await db.personas.deleteOne({ _id: personaId });
  }
}
