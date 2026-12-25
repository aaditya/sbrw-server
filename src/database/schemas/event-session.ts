import { defineSchema, nullableNum, numberId, requiredNum } from '../schema-options.js';

export interface EventSession {
  _id: number;
  eventId: number;
  /** Lobbies live in memory; their ids come from db.nextId('lobbies'). */
  lobbyId: number | null;
  nextLobbyId: number | null;
  started: number | null;
  ended: number | null;
}

export const eventSessionSchema = defineSchema<EventSession>({
  _id: numberId,
  eventId: requiredNum,
  lobbyId: nullableNum,
  nextLobbyId: nullableNum,
  started: nullableNum,
  ended: nullableNum,
});
