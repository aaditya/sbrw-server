import { Module } from '@nestjs/common';
import { TokenSessionService } from '../account/token-session.service.js';
import { Clock } from '../common/clock.js';
import { AppConfig } from '../config/config.js';
import { FreeroamWorld } from './freeroam/freeroam-world.js';
import { RaceRelay } from './race/race-relay.js';
import { RaceSessionRegistry } from './race/race-session-registry.js';
import { RealtimeServers, UdpOutlets } from './realtime-servers.service.js';
import { XmppService } from './xmpp.service.js';
import { StanzaRouter } from './xmpp/stanza-router.js';

const time = (clock: Clock) => (): number => clock.now().getTime();

@Module({
  providers: [
    {
      provide: StanzaRouter,
      inject: [AppConfig, Clock],
      // Addresses are compared in lower case.
      useFactory: (config: AppConfig, clock: Clock) =>
        new StanzaRouter(config.publicHost.toLowerCase(), time(clock)),
    },
    { provide: RaceSessionRegistry, inject: [Clock], useFactory: (c: Clock) => new RaceSessionRegistry(time(c)) },
    UdpOutlets,
    {
      provide: FreeroamWorld,
      inject: [Clock, UdpOutlets, TokenSessionService],
      useFactory: (clock: Clock, outlets: UdpOutlets, sessions: TokenSessionService) =>
        new FreeroamWorld({
          now: time(clock),
          send: (data, to) => outlets.freeroam?.send(data, to),
          isTicket: (ticket) => sessions.isFreeroamTicket(ticket),
        }),
    },
    {
      provide: RaceRelay,
      inject: [Clock, UdpOutlets, RaceSessionRegistry],
      useFactory: (clock: Clock, outlets: UdpOutlets, registry: RaceSessionRegistry) =>
        new RaceRelay({ now: time(clock), send: (data, to) => outlets.race?.send(data, to), registry }),
    },
    RealtimeServers,
    XmppService,
  ],
  exports: [XmppService, RaceSessionRegistry],
})
export class RealtimeModule {}
