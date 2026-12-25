// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { EngineError, EngineErrorCode } from '../common/engine-error.js';

/** The car class hash of an event that takes any car. */
export const OPEN_CLASS_HASH = 607077938;

const EVENT_MODES = [
  { name: 'SPRINT', id: 9 },
  { name: 'CIRCUIT', id: 4 },
  { name: 'DRAG', id: 19 },
  { name: 'PURSUIT_SP', id: 12 },
  { name: 'PURSUIT_MP', id: 24 },
  { name: 'MEETINGPLACE', id: 22 },
] as const;

export type EventMode = (typeof EVENT_MODES)[number];

export function eventModeFromId(id: number): EventMode {
  const mode = EVENT_MODES.find((candidate) => candidate.id === id);
  if (mode === undefined) {
    throw new EngineError(EngineErrorCode.UnspecifiedError, true, `Invalid eventModeId: ${id}`);
  }
  return mode;
}
