import type { OnApplicationShutdown } from '@nestjs/common';
import type { Connection, Model, Schema } from 'mongoose';
import { achievementRankSchema } from './schemas/achievement-rank.js';
import type { AchievementRank } from './schemas/achievement-rank.js';
import { achievementRewardSchema } from './schemas/achievement-reward.js';
import type { AchievementReward } from './schemas/achievement-reward.js';
import { achievementSchema } from './schemas/achievement.js';
import type { Achievement } from './schemas/achievement.js';
import { amplifierSchema } from './schemas/amplifier.js';
import type { Amplifier } from './schemas/amplifier.js';
import { badgeDefinitionSchema } from './schemas/badge-definition.js';
import type { BadgeDefinition } from './schemas/badge-definition.js';
import { banSchema } from './schemas/ban.js';
import type { Ban } from './schemas/ban.js';
import { basketDefinitionSchema } from './schemas/basket-definition.js';
import type { BasketDefinition } from './schemas/basket-definition.js';
import { carClassesSchema } from './schemas/car-classes.js';
import type { CarClasses } from './schemas/car-classes.js';
import { carSchema } from './schemas/car.js';
import type { Car } from './schemas/car.js';
import { cardPackSchema } from './schemas/card-pack.js';
import type { CardPack } from './schemas/card-pack.js';
import { categorySchema } from './schemas/category.js';
import type { Category } from './schemas/category.js';
import { chatRoomSchema } from './schemas/chat-room.js';
import type { ChatRoom } from './schemas/chat-room.js';
import { eventDataSchema } from './schemas/event-data.js';
import type { EventData } from './schemas/event-data.js';
import { eventRewardSchema } from './schemas/event-reward.js';
import type { EventReward } from './schemas/event-reward.js';
import { eventSessionSchema } from './schemas/event-session.js';
import type { EventSession } from './schemas/event-session.js';
import { eventSchema } from './schemas/event.js';
import type { Event } from './schemas/event.js';
import { hardwareInfoSchema } from './schemas/hardware-info.js';
import type { HardwareInfo } from './schemas/hardware-info.js';
import { inventoryItemSchema } from './schemas/inventory-item.js';
import type { InventoryItem } from './schemas/inventory-item.js';
import { inventorySchema } from './schemas/inventory.js';
import type { Inventory } from './schemas/inventory.js';
import { inviteTicketSchema } from './schemas/invite-ticket.js';
import type { InviteTicket } from './schemas/invite-ticket.js';
import { levelRepSchema } from './schemas/level-rep.js';
import type { LevelRep } from './schemas/level-rep.js';
import { loginAnnouncementSchema } from './schemas/login-announcement.js';
import type { LoginAnnouncement } from './schemas/login-announcement.js';
import { newsArticleSchema } from './schemas/news-article.js';
import type { NewsArticle } from './schemas/news-article.js';
import { onlineUsersSchema } from './schemas/online-users.js';
import type { OnlineUsers } from './schemas/online-users.js';
import { parameterSchema } from './schemas/parameter.js';
import type { Parameter } from './schemas/parameter.js';
import { personaAchievementSchema } from './schemas/persona-achievement.js';
import type { PersonaAchievement } from './schemas/persona-achievement.js';
import { personaBadgeSchema } from './schemas/persona-badge.js';
import type { PersonaBadge } from './schemas/persona-badge.js';
import { personaSchema } from './schemas/persona.js';
import type { Persona } from './schemas/persona.js';
import { productSchema } from './schemas/product.js';
import type { Product } from './schemas/product.js';
import { recoveryPasswordSchema } from './schemas/recovery-password.js';
import type { RecoveryPassword } from './schemas/recovery-password.js';
import { reportSchema } from './schemas/report.js';
import type { Report } from './schemas/report.js';
import { rewardTableSchema } from './schemas/reward-table.js';
import type { RewardTable } from './schemas/reward-table.js';
import { socialRelationshipSchema } from './schemas/social-relationship.js';
import type { SocialRelationship } from './schemas/social-relationship.js';
import { treasureHuntConfigSchema } from './schemas/treasure-hunt-config.js';
import type { TreasureHuntConfig } from './schemas/treasure-hunt-config.js';
import { treasureHuntSchema } from './schemas/treasure-hunt.js';
import type { TreasureHunt } from './schemas/treasure-hunt.js';
import { usedPowerupSchema } from './schemas/used-powerup.js';
import type { UsedPowerup } from './schemas/used-powerup.js';
import { userSchema } from './schemas/user.js';
import type { User } from './schemas/user.js';
import { vinylProductSchema } from './schemas/vinyl-product.js';
import type { VinylProduct } from './schemas/vinyl-product.js';

export function isDuplicateKey(error: unknown): boolean {
  return (error as { code?: unknown } | null | undefined)?.code === 11000;
}

/** Collections whose number ids do not come from nextId. */
const OWN_IDS = new Set(['treasureHunts', 'levelReps', 'onlineUsers']);

interface Counter {
  _id: string;
  value: number;
}

/** One model per collection. Model and collection are named like the property. */
export class Db implements OnApplicationShutdown {
  readonly users: Model<User>;
  readonly personas: Model<Persona>;
  readonly cars: Model<Car>;
  readonly products: Model<Product>;
  readonly vinylProducts: Model<VinylProduct>;
  readonly categories: Model<Category>;
  readonly basketDefinitions: Model<BasketDefinition>;
  readonly carClasses: Model<CarClasses>;
  readonly amplifiers: Model<Amplifier>;
  readonly cardPacks: Model<CardPack>;
  readonly rewardTables: Model<RewardTable>;
  readonly inventories: Model<Inventory>;
  readonly inventoryItems: Model<InventoryItem>;
  readonly achievements: Model<Achievement>;
  readonly achievementRanks: Model<AchievementRank>;
  readonly achievementRewards: Model<AchievementReward>;
  readonly badgeDefinitions: Model<BadgeDefinition>;
  readonly personaAchievements: Model<PersonaAchievement>;
  readonly personaBadges: Model<PersonaBadge>;
  readonly events: Model<Event>;
  readonly eventRewards: Model<EventReward>;
  readonly eventSessions: Model<EventSession>;
  readonly eventData: Model<EventData>;
  readonly usedPowerups: Model<UsedPowerup>;
  readonly treasureHunts: Model<TreasureHunt>;
  readonly treasureHuntConfigs: Model<TreasureHuntConfig>;
  readonly levelReps: Model<LevelRep>;
  readonly socialRelationships: Model<SocialRelationship>;
  readonly reports: Model<Report>;
  readonly chatRooms: Model<ChatRoom>;
  readonly newsArticles: Model<NewsArticle>;
  readonly loginAnnouncements: Model<LoginAnnouncement>;
  readonly parameters: Model<Parameter>;
  readonly bans: Model<Ban>;
  readonly hardwareInfo: Model<HardwareInfo>;
  readonly inviteTickets: Model<InviteTicket>;
  readonly recoveryPasswords: Model<RecoveryPassword>;
  readonly onlineUsers: Model<OnlineUsers>;

  private readonly models: Model<any>[] = [];

  constructor(readonly connection: Connection) {
    const model = <T>(name: string, schema: Schema<T>): Model<T> => {
      const built = connection.model<T>(name, schema, name);
      this.models.push(built);
      return built;
    };
    this.users = model('users', userSchema);
    this.personas = model('personas', personaSchema);
    this.cars = model('cars', carSchema);
    this.products = model('products', productSchema);
    this.vinylProducts = model('vinylProducts', vinylProductSchema);
    this.categories = model('categories', categorySchema);
    this.basketDefinitions = model('basketDefinitions', basketDefinitionSchema);
    this.carClasses = model('carClasses', carClassesSchema);
    this.amplifiers = model('amplifiers', amplifierSchema);
    this.cardPacks = model('cardPacks', cardPackSchema);
    this.rewardTables = model('rewardTables', rewardTableSchema);
    this.inventories = model('inventories', inventorySchema);
    this.inventoryItems = model('inventoryItems', inventoryItemSchema);
    this.achievements = model('achievements', achievementSchema);
    this.achievementRanks = model('achievementRanks', achievementRankSchema);
    this.achievementRewards = model('achievementRewards', achievementRewardSchema);
    this.badgeDefinitions = model('badgeDefinitions', badgeDefinitionSchema);
    this.personaAchievements = model('personaAchievements', personaAchievementSchema);
    this.personaBadges = model('personaBadges', personaBadgeSchema);
    this.events = model('events', eventSchema);
    this.eventRewards = model('eventRewards', eventRewardSchema);
    this.eventSessions = model('eventSessions', eventSessionSchema);
    this.eventData = model('eventData', eventDataSchema);
    this.usedPowerups = model('usedPowerups', usedPowerupSchema);
    this.treasureHunts = model('treasureHunts', treasureHuntSchema);
    this.treasureHuntConfigs = model('treasureHuntConfigs', treasureHuntConfigSchema);
    this.levelReps = model('levelReps', levelRepSchema);
    this.socialRelationships = model('socialRelationships', socialRelationshipSchema);
    this.reports = model('reports', reportSchema);
    this.chatRooms = model('chatRooms', chatRoomSchema);
    this.newsArticles = model('newsArticles', newsArticleSchema);
    this.loginAnnouncements = model('loginAnnouncements', loginAnnouncementSchema);
    this.parameters = model('parameters', parameterSchema);
    this.bans = model('bans', banSchema);
    this.hardwareInfo = model('hardwareInfo', hardwareInfoSchema);
    this.inviteTickets = model('inviteTickets', inviteTicketSchema);
    this.recoveryPasswords = model('recoveryPasswords', recoveryPasswordSchema);
    this.onlineUsers = model('onlineUsers', onlineUsersSchema);
  }

  /** name is the property name on Db, or 'lobbies'. */
  async nextId(name: string): Promise<number> {
    const counter = await this.counters().findOneAndUpdate(
      { _id: name },
      { $inc: { value: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    return counter!.value;
  }

  async insert<T extends { _id: number }>(model: Model<T>, values: Partial<Omit<T, '_id'>>): Promise<T> {
    const _id = await this.nextId(model.modelName);
    const document = await model.create({ ...values, _id } as never);
    return (document as unknown as { toObject(): T }).toObject();
  }

  /** Creates the indexes, fills the database if asked to, then moves the counters past the ids in it. */
  async prepare(seed?: (db: Db) => Promise<void>): Promise<void> {
    for (const model of this.models) {
      await model.createCollection();
      await model.createIndexes();
    }
    await seed?.(this);
    await this.raiseCounters();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.connection.close();
  }

  private counters() {
    return this.connection.db!.collection<Counter>('counters');
  }

  private async raiseCounters(): Promise<void> {
    for (const model of this.models) {
      const name = model.modelName;
      if (OWN_IDS.has(name) || model.schema.path('_id').instance !== 'Number') {
        continue;
      }
      const last = await model.findOne({}, { _id: 1 }).sort({ _id: -1 }).lean<{ _id: number }>();
      // MySQL starts the drivers at 100.
      const floor = Math.max(last?._id ?? 0, name === 'personas' ? 99 : 0);
      if (floor > 0) {
        await this.counters().updateOne({ _id: name }, { $max: { value: floor } }, { upsert: true });
      }
    }
  }
}
