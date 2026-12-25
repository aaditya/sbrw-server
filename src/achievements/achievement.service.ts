// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { AccountHooks } from '../account/account-hooks.js';
import { DriverPersonaService } from '../account/driver-persona.service.js';
import { Clock } from '../common/clock.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { Db } from '../database/db.service.js';
import { isRare } from '../database/schemas/achievement-rank.js';
import type { AchievementRank } from '../database/schemas/achievement-rank.js';
import type { Achievement } from '../database/schemas/achievement.js';
import type { BadgeDefinition } from '../database/schemas/badge-definition.js';
import type { PersonaAchievement } from '../database/schemas/persona-achievement.js';
import type { Persona } from '../database/schemas/persona.js';
import type { XmlInput } from '../xml/xml.js';
import type { AchievementProgressionContext } from './achievement-contexts.js';
import { AchievementTransaction } from './achievement-transaction.js';
import { scriptView } from './script-view.js';
import { ScriptingService } from './scripting.service.js';

const RARITY_INTERVAL_MS = 30 * 60_000;

type Listener = (personaId: number, message: XmlInput<'XMPP_ResponseTypeAchievementsAwarded'>) => unknown;

interface Definition {
  achievement: Achievement;
  /** In the order of their rank. */
  ranks: AchievementRank[];
}

/** A driver's row of one achievement; without _id while it is not stored. */
type Progress = Omit<PersonaAchievement, '_id'> & { _id?: number };

/** What one commit changes, in the order it happens. */
interface Commit {
  persona: Persona;
  score: number;
  progress: Map<number, Progress>;
  awarded: XmlInput<'AchievementAwarded'>[];
  progressed: XmlInput<'AchievementProgress'>[];
}

@Injectable()
export class AchievementService implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger('Achievements');
  private readonly listeners: Listener[] = [];
  private definitions: Definition[] = [];
  private badges = new Map<number, BadgeDefinition>();

  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly hooks: AccountHooks,
    private readonly scripting: ScriptingService,
    private readonly drivers: DriverPersonaService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.hooks.onPersonaLogin((persona) => {
      const transaction = this.createTransaction(persona._id);
      transaction.add('LOGIN', { persona });
      return this.commitTransaction(persona, transaction);
    });
    await this.loadData();
  }

  onApplicationBootstrap(): void {
    this.clock.setInterval(() => this.updateRankRarities(), RARITY_INTERVAL_MS);
  }

  async loadData(): Promise<void> {
    const achievements = await this.db.achievements.find().sort({ _id: 1 }).lean<Achievement[]>();
    const ranks = await this.db.achievementRanks.find().sort({ rank: 1 }).lean<AchievementRank[]>();
    const badges = await this.db.badgeDefinitions.find().sort({ _id: 1 }).lean<BadgeDefinition[]>();
    this.definitions = achievements.map((achievement) => ({
      achievement,
      ranks: ranks.filter((rank) => rank.achievementId === achievement._id),
    }));
    this.badges = new Map(badges.map((badge) => [badge._id, badge]));
  }

  /** The share of all drivers that have reached each rank. */
  async updateRankRarities(): Promise<void> {
    const personas = await this.db.personas.countDocuments();
    if (personas === 0) {
      return;
    }
    const counts = await this.db.personaAchievements.aggregate<{ _id: number; count: number }>([
      { $unwind: '$ranks' },
      { $match: { 'ranks.achievedOn': { $ne: null } } },
      { $group: { _id: '$ranks.achievementRankId', count: { $sum: 1 } } },
    ]);
    const byRank = new Map(counts.map(({ _id, count }) => [_id, count]));
    const ranks = this.definitions.flatMap((definition) => definition.ranks);
    for (const rank of ranks) {
      rank.rarity = Math.fround((byRank.get(rank._id) ?? 0) / personas);
    }
    if (ranks.length > 0) {
      await this.db.achievementRanks.bulkWrite(
        ranks.map(({ _id, rarity }) => ({ updateOne: { filter: { _id }, update: { $set: { rarity } } } })),
      );
    }
  }

  createTransaction(personaId: number): AchievementTransaction {
    return new AchievementTransaction(personaId);
  }

  /** Writes the progress and the score, and tells the listeners. Of the driver's row only the score is written. */
  async commitTransaction(persona: Persona, transaction: AchievementTransaction): Promise<void> {
    // Marked first, so that a second commit cannot run beside this one.
    transaction.markCommitted();
    const rows = await this.db.personaAchievements.find({ personaId: persona._id }).lean<PersonaAchievement[]>();
    const commit: Commit = {
      persona,
      score: persona.score,
      progress: new Map(rows.map((row) => [row.achievementId, row])),
      awarded: [],
      progressed: [],
    };
    for (const [category, entries] of transaction.entries) {
      for (const parameters of entries) {
        await this.updateAchievements(commit, category, parameters);
      }
    }
    transaction.clear();

    const delta = commit.score - persona.score;
    if (delta !== 0) {
      await this.db.personas.updateOne({ _id: persona._id }, { $inc: { score: delta } });
      persona.score = commit.score;
    }
    const badges = await this.drivers.getBadges(persona._id);
    const message: XmlInput<'XMPP_ResponseTypeAchievementsAwarded'> = {
      AchievementsAwarded: {
        Achievements: commit.awarded,
        Badges: badges.BadgePacket ?? [],
        PersonaId: persona._id,
        Progressed: commit.progressed,
        Score: commit.score,
      },
    };
    for (const listener of this.listeners) {
      // What was earned is stored by now; the request that earned it must not fail over telling someone.
      try {
        await listener(persona._id, message);
      } catch (error) {
        this.logger.error(`A listener for the achievements of driver ${persona._id} failed`, stackOf(error));
      }
    }
  }

  /** For callers that have already done what cannot be undone. */
  async commitTransactionSafely(persona: Persona, transaction: AchievementTransaction): Promise<void> {
    try {
      await this.commitTransaction(persona, transaction);
    } catch (error) {
      this.logger.error(`Achievements of driver ${persona._id} were not committed`, stackOf(error));
    }
  }

  onAwarded(listener: Listener): void {
    this.listeners.push(listener);
  }

  async loadAll(personaId: number): Promise<XmlInput<'AchievementsPacket'>> {
    if (personaId === 0) {
      throw new EngineError(EngineErrorCode.FailedSessionSecurityPolicy, true);
    }
    const rows = await this.db.personaAchievements.find({ personaId }).lean<PersonaAchievement[]>();
    const progress = new Map(rows.map((row) => [row.achievementId, row]));
    return {
      PersonaId: personaId,
      Badges: {
        BadgeDefinitionPacket: [...this.badges.values()].map((badge) => ({
          Background: badge.background ?? undefined,
          BadgeDefinitionId: badge._id,
          Border: badge.border ?? undefined,
          Description: badge.description ?? undefined,
          Icon: badge.icon ?? undefined,
          Name: badge.name ?? undefined,
        })),
      },
      Definitions: {
        AchievementDefinitionPacket: this.definitions.map((definition) =>
          definitionPacket(definition, progress.get(definition.achievement._id)),
        ),
      },
    };
  }

  /** One entry of a transaction against the achievements of its category, as AchievementBO.updateAchievements. */
  private async updateAchievements(
    commit: Commit,
    category: string,
    parameters: Record<string, unknown>,
  ): Promise<void> {
    const { persona } = commit;
    const originalScore = commit.score;
    // One context for all scripts of the entry.
    const bindings: Record<string, unknown> = Object.fromEntries(
      Object.entries({
        ...parameters,
        persona: { ...persona, personaId: persona._id, score: originalScore },
      }).map(([name, value]) => [name, scriptView(value)]),
    );
    for (const definition of this.definitions) {
      const { achievement } = definition;
      if (achievement.category !== category || !achievement.autoUpdate || !achievement.updateTrigger?.trim()) {
        continue;
      }
      const progress: Progress = commit.progress.get(achievement._id) ?? {
        personaId: persona._id,
        achievementId: achievement._id,
        canProgress: true,
        currentValue: 0,
        ranks: [],
      };
      bindings['personaAchievement'] = scriptView(progress);
      let value: number | null;
      try {
        if (this.scripting.eval(achievement.updateTrigger, bindings) !== true) {
          continue;
        }
        value = this.evalValue(achievement, progress, bindings);
      } catch (error) {
        // Failing the request would not undo what was already paid, so only this achievement is skipped.
        this.logger.error(`A script of achievement ${achievement._id} failed`, stackOf(error));
        continue;
      }
      const changed = value !== null && this.advance(commit, definition, progress, value);
      if (changed || progress._id === undefined) {
        await this.save(progress);
        commit.progress.set(achievement._id, progress);
      }
    }
    // New points can complete further achievements. This ends, because a rank gives its points once.
    if (commit.score !== originalScore) {
      const progression: AchievementProgressionContext = {
        cash: 0,
        rep: 0,
        level: persona.level,
        score: commit.score,
        treasureStreak: 0,
        levelChanged: false,
        scoreChanged: true,
        treasureStreakChanged: false,
        inEvent: false,
      };
      await this.updateAchievements(commit, 'PROGRESSION', { progression });
    }
  }

  /** Null: there is nothing to add. */
  private evalValue(achievement: Achievement, progress: Progress, bindings: Record<string, unknown>): number | null {
    if (!progress.canProgress || !achievement.updateValue?.trim()) {
      return null;
    }
    const raw = this.scripting.eval(achievement.updateValue, bindings);
    if (typeof raw !== 'number') {
      return 0;
    }
    if (Number.isNaN(raw)) {
      throw new Error(`The value is NaN: ${achievement.updateValue}`);
    }
    return Math.floor(raw + 0.5);
  }

  /** Moves the ranks on and adds their points to the score. False: the achievement has no ranks. */
  private advance(commit: Commit, definition: Definition, progress: Progress, value: number): boolean {
    const { achievement, ranks } = definition;
    if (ranks.length === 0) {
      return false;
    }
    const max = Math.max(...ranks.map((rank) => rank.thresholdValue ?? 0));
    const current = progress.currentValue ?? 0;
    const next = Math.max(0, Math.min(max, achievement.shouldOverwriteProgress ? value : current + value));
    const report = () => commit.progressed.push({ AchievementDefinitionId: achievement._id, CurrentValue: next });

    if (next === 0) {
      report();
    } else {
      let previous: Progress['ranks'][number] | undefined;
      for (const rank of ranks) {
        const state = stateOf(progress, rank._id);
        const before = previous;
        previous = state;
        if (state.state === 'Completed' || state.state === 'RewardWaiting') {
          continue;
        }
        const threshold = rank.thresholdValue ?? 0;
        if (next >= threshold && next !== current) {
          state.state = 'RewardWaiting';
          state.achievedOn = this.clock.now();
          commit.score += rank.points ?? 0;
          commit.awarded.push(this.awardedPacket(achievement, rank, state.achievedOn));
        } else if (before?.state === 'InProgress') {
          state.state = 'Locked';
          break;
        } else if (next > 0 && next !== current && next < threshold) {
          state.state = 'InProgress';
          report();
          break;
        }
      }
    }
    progress.currentValue = next;
    progress.canProgress = next < max;
    return true;
  }

  private awardedPacket(achievement: Achievement, rank: AchievementRank, achievedOn: Date) {
    const badge = this.badges.get(achievement.badgeDefinitionId);
    return {
      AchievedOn: formatAchievedOn(achievedOn),
      Clip: 'AchievementFlasherBase',
      ClipLengthInSeconds: 5,
      Description: badge?.description ?? undefined,
      Icon: badge?.icon ?? undefined,
      Name: badge?.name ?? undefined,
      AchievementDefinitionId: achievement._id,
      AchievementRankId: rank._id,
      IsRare: isRare(rank),
      Points: rank.points ?? 0,
      Rarity: rank.rarity ?? 0,
    };
  }

  private async save(progress: Progress): Promise<void> {
    const { _id, canProgress, currentValue, ranks } = progress;
    if (_id === undefined) {
      progress._id = (await this.db.insert(this.db.personaAchievements, progress))._id;
    } else {
      await this.db.personaAchievements.updateOne({ _id }, { $set: { canProgress, currentValue, ranks } });
    }
  }
}

/** The driver's state of a rank, added as Locked if there is none. */
function stateOf(progress: Progress, achievementRankId: number): Progress['ranks'][number] {
  let state = progress.ranks.find((entry) => entry.achievementRankId === achievementRankId);
  if (!state) {
    state = { achievementRankId, state: 'Locked', achievedOn: null };
    progress.ranks.push(state);
  }
  return state;
}

function definitionPacket(
  { achievement, ranks }: Definition,
  progress: PersonaAchievement | undefined,
): XmlInput<'AchievementDefinitionPacket'> {
  return {
    AchievementDefinitionId: achievement._id,
    BadgeDefinitionId: achievement.badgeDefinitionId,
    CanProgress: progress?.canProgress ?? true,
    CurrentValue: progress?.currentValue ?? 0,
    IsVisible: achievement.visible ?? false,
    ProgressText: achievement.progressText ?? undefined,
    StatConversion: achievement.statConversion ?? undefined,
    AchievementRanks: {
      AchievementRankPacket: ranks.map((rank) => {
        const state = progress?.ranks.find((entry) => entry.achievementRankId === rank._id);
        return {
          AchievedOn: state?.achievedOn ? formatAchievedOn(state.achievedOn) : '0001-01-01T00:00:00',
          AchievementRankId: rank._id,
          IsRare: isRare(rank),
          Points: rank.points ?? 0,
          Rank: rank.rank ?? 0,
          Rarity: rank.rarity ?? 0,
          RewardDescription: rank.rewardDescription ?? undefined,
          RewardType: rank.rewardType ?? undefined,
          RewardVisualStyle: rank.rewardVisualStyle ?? undefined,
          // The game ignores updates unless the first rank starts in progress.
          State: state?.state ?? (rank.rank === 1 ? 'InProgress' : 'Locked'),
          ThresholdValue: rank.thresholdValue ?? 0,
        };
      }),
    },
  };
}

/**
 * The server's local time as Java's 'yyyy-MM-dd'T'hh:mm:ss': hh is the 12-hour clock, without AM or PM. That is
 * what the game is sent by the Java server, so it is kept.
 */
function formatAchievedOn(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}` +
    `T${two(date.getHours() % 12 || 12)}:${two(date.getMinutes())}:${two(date.getSeconds())}`
  );
}

function stackOf(error: unknown): string {
  // Errors of a script come from another realm, so instanceof Error does not see them.
  return (error as Error | undefined)?.stack ?? String(error);
}
