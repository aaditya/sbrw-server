import { bool, defineSchema, nullableText, num, numberId, text } from '../schema-options.js';

export interface Event {
  _id: number;
  eventModeId: number;
  minLevel: number;
  maxLevel: number;
  carClassHash: number;
  minCarClassRating: number;
  maxCarClassRating: number;
  maxPlayers: number;
  rewardsTimeLimit: number;
  legitTime: number;
  trackLength: number;
  lobbyCountdownTime: number;
  dnfTimerTime: number;
  isEnabled: boolean;
  isLocked: boolean;
  isRotationEnabled: boolean;
  isRaceAgainEnabled: boolean;
  isDnfEnabled: boolean;
  name: string | null;
  singleplayerRewardConfigId: string;
  multiplayerRewardConfigId: string;
  privateRewardConfigId: string;
}

export const eventSchema = defineSchema<Event>(
  {
    _id: numberId,
    eventModeId: num,
    minLevel: num,
    maxLevel: num,
    carClassHash: num,
    minCarClassRating: num,
    maxCarClassRating: num,
    maxPlayers: num,
    rewardsTimeLimit: num,
    legitTime: num,
    trackLength: num,
    lobbyCountdownTime: { type: Number, default: 60000 },
    dnfTimerTime: { type: Number, default: 60000 },
    isEnabled: bool,
    isLocked: bool,
    isRotationEnabled: bool,
    isRaceAgainEnabled: bool,
    isDnfEnabled: bool,
    name: nullableText,
    singleplayerRewardConfigId: text,
    multiplayerRewardConfigId: text,
    privateRewardConfigId: text,
  },
  [[{ isEnabled: 1, minLevel: 1, maxLevel: 1 }], [{ isRotationEnabled: 1 }]],
);
