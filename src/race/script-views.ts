// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
// The achievement service's scriptView already answers the Java names (id, rank, getX, isX). The one thing a row
// does not have is the lobby of a session.
import type { EventSession } from '../database/schemas/event-session.js';
import type { Lobby } from './lobby.store.js';

export function sessionView(session: EventSession, lobby: Lobby | null): EventSession & { lobby: Lobby | null } {
  return { ...session, lobby };
}
