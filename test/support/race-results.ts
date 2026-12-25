import { mock } from 'node:test';
import { ParameterService } from '../../src/account/parameter.service.js';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import type { TokenSession } from '../../src/account/token-session.js';
import type { Event } from '../../src/database/schemas/event.js';
import type { EventSession } from '../../src/database/schemas/event-session.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import { EventService } from '../../src/race/event.service.js';
import { LobbyStore } from '../../src/race/lobby.store.js';
import { LobbyService } from '../../src/race/lobby.service.js';
import { XmppService } from '../../src/realtime/xmpp.service.js';
import { FakeClock } from './fake-clock.js';
import { insertRacer, setParameters } from './race-fixtures.js';
import { RaceTestModule } from './race-test-module.js';
import { startTestApp } from './test-app.js';

export interface Sent {
  personaId: number;
  typeName: string;
  value: any;
}

export interface Racer {
  persona: Persona;
  carId: number;
  login: TokenSession;
}

/** The server with the race services, a fake clock and a record of what XMPP was given to send. */
export async function startRaceServer() {
  const clock = new FakeClock();
  const server = await startTestApp({ extra: [RaceTestModule], clock });
  const get = <T>(type: abstract new (...args: never[]) => T) => server.app.get<T>(type, { strict: false });
  await setParameters(server, { ENABLE_DROP_ITEM: 'false' });
  await get(ParameterService).loadParameters();
  const sent: Sent[] = [];
  mock.method(get(XmppService), 'sendToPersona', (personaId: number, typeName: string, value: unknown) => {
    sent.push({ personaId, typeName, value });
    return true;
  });
  let events = 1_000;

  /** A copy of a seed event that takes any car and any time. */
  const event = async (seedId: number, values: Partial<Event> = {}): Promise<Event> => {
    const seeded = await server.db.events.findById(seedId).lean<Event>().orFail();
    const _id = ++events;
    const row = { ...seeded, _id, isEnabled: true, carClassHash: 607077938, legitTime: 0, ...values };
    await server.db.events.create(row);
    return row;
  };

  const racer = async (): Promise<Racer> => {
    const { persona, car, user } = await insertRacer(server);
    const login = get(TokenSessionService).findByUserId(user.userId)!;
    login.activePersonaId = persona._id;
    return { persona, carId: car._id, login };
  };

  /** As after the countdown of a lobby: a session with these drivers, each of whom has launched. */
  const launch = async (eventRow: Event, racers: Racer[], isPrivate: boolean | null = false) => {
    const lobby =
      isPrivate === null
        ? null
        : await get(LobbyService).createLobby(racers[0]!.persona._id, eventRow._id, eventRow.carClassHash, isPrivate);
    const session = await server.db.insert<EventSession>(server.db.eventSessions, {
      eventId: eventRow._id,
      lobbyId: lobby?.id ?? null,
      started: clock.now().getTime(),
    });
    get(LobbyStore).admitToEventSession(session._id, racers.map(({ persona }) => persona._id));
    for (const { login } of racers) {
      await get(EventService).createEventDataSession(login, session._id);
    }
    // Longer than the minimum race time of any event the tests use.
    await clock.advance(620_000);
    sent.length = 0;
    const context = (await get(EventService).findEventSessionById(session._id))!;
    return { context, lobby };
  };

  return { server, clock, get, sent, event, racer, launch };
}

export type RaceServer = Awaited<ReturnType<typeof startRaceServer>>;
