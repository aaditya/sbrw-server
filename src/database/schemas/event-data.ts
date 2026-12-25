import { bool, defineSchema, nullableNum, num, numberId } from '../schema-options.js';

export interface EventData {
  _id: number;
  eventId: number | null;
  personaId: number | null;
  eventSessionId: number | null;
  carClassHash: number | null;
  carRating: number | null;
  isLegit: boolean;
  eventModeId: number;
  alternateEventDurationInMilliseconds: number;
  bestLapDurationInMilliseconds: number;
  bustedCount: number;
  carId: number;
  copsDeployed: number;
  copsDisabled: number;
  copsRammed: number;
  costToState: number;
  distanceToFinish: number;
  eventDurationInMilliseconds: number;
  finishReason: number;
  fractionCompleted: number;
  hacksDetected: number;
  heat: number;
  infractions: number;
  longestJumpDurationInMilliseconds: number;
  numberOfCollisions: number;
  perfectStart: number;
  rank: number;
  roadBlocksDodged: number;
  serverTimeEnded: number;
  serverTimeInMilliseconds: number;
  serverTimeStarted: number;
  spikeStripsDodged: number;
  sumOfJumpsDurationInMilliseconds: number;
  topSpeed: number;
}

export const eventDataSchema = defineSchema<EventData>(
  {
    _id: numberId,
    eventId: nullableNum,
    personaId: nullableNum,
    eventSessionId: nullableNum,
    carClassHash: nullableNum,
    carRating: nullableNum,
    isLegit: bool,
    eventModeId: num,
    alternateEventDurationInMilliseconds: num,
    bestLapDurationInMilliseconds: num,
    bustedCount: num,
    carId: num,
    copsDeployed: num,
    copsDisabled: num,
    copsRammed: num,
    costToState: num,
    distanceToFinish: num,
    eventDurationInMilliseconds: num,
    finishReason: num,
    fractionCompleted: num,
    hacksDetected: num,
    heat: num,
    infractions: num,
    longestJumpDurationInMilliseconds: num,
    numberOfCollisions: num,
    perfectStart: num,
    rank: num,
    roadBlocksDodged: num,
    serverTimeEnded: num,
    serverTimeInMilliseconds: num,
    serverTimeStarted: num,
    spikeStripsDodged: num,
    sumOfJumpsDurationInMilliseconds: num,
    topSpeed: num,
  },
  [[{ eventSessionId: 1, personaId: 1 }, { unique: true }], [{ personaId: 1, eventModeId: 1 }]],
);
