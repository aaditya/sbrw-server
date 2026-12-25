// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scriptView } from '../../src/achievements/script-view.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import type { EventSession } from '../../src/database/schemas/event-session.js';
import type { Lobby } from '../../src/race/lobby.store.js';
import { sessionView } from '../../src/race/script-views.js';

const session: EventSession = { _id: 7, eventId: 3, lobbyId: 1, nextLobbyId: null, started: 0, ended: null };

// The names the scripts of the seed use, as the achievement service hands them over.
const run = (script: string, lobby: Lobby | null) =>
  new ScriptingService().eval(script, {
    event: scriptView({ _id: 3, trackLength: 5 }),
    eventContext: scriptView({ arbitrationPacket: { Rank: 1, FractionCompleted: 1 } }),
    eventSession: scriptView(sessionView(session, lobby)),
  });

test('a script reads the Java names', () => {
  const script =
    'event.id == 3 && eventContext.arbitrationPacket.rank == 1 && !!eventSession.lobby' +
    ' && !eventSession.getLobby().getIsPrivate()';
  assert.equal(run(script, { id: 1, isPrivate: false } as Lobby), true);
  assert.equal(run(script, { id: 1, isPrivate: true } as Lobby), false);
  assert.equal(run(script, null), false);
  const distance = '(event.trackLength * eventContext.arbitrationPacket.fractionCompleted) * 1609.34';
  assert.equal(typeof run(distance, null), 'number');
});
