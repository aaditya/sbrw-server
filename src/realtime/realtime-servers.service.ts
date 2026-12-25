import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import type { TimerHandle } from '../common/clock.js';
import { StartupError } from '../common/startup-error.js';
import { AppConfig } from '../config/config.js';
import { Db } from '../database/db.service.js';
import { FreeroamWorld } from './freeroam/freeroam-world.js';
import { RaceRelay } from './race/race-relay.js';
import { RaceSessionRegistry } from './race/race-session-registry.js';
import { UdpEndpoint } from './udp/udp-endpoint.js';
import { StanzaRouter } from './xmpp/stanza-router.js';
import { loadTlsContext } from './xmpp/tls-context.js';
import { XmppListener } from './xmpp/xmpp-listener.js';

export const XMPP_SWEEP_MS = 5_000;
export const FREEROAM_SWEEP_MS = 1_000;
export const RACE_SWEEP_MS = 5_000;
export const REGISTRY_SWEEP_MS = 60_000;

/** The two UDP sockets, apart from the servers so that the world and the relay can be built before they open. */
@Injectable()
export class UdpOutlets {
  freeroam: UdpEndpoint | null = null;
  race: UdpEndpoint | null = null;
}

export interface RealtimePorts {
  xmpp: number;
  freeroam: number;
  race: number;
}

/** Starts and stops the XMPP, freeroam and race servers. */
@Injectable()
export class RealtimeServers implements OnApplicationBootstrap, OnApplicationShutdown {
  private listener: XmppListener | null = null;
  private listening: RealtimePorts | null = null;
  private timers: TimerHandle[] = [];

  constructor(
    private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly db: Db,
    private readonly router: StanzaRouter,
    private readonly world: FreeroamWorld,
    private readonly relay: RaceRelay,
    private readonly registry: RaceSessionRegistry,
    private readonly outlets: UdpOutlets,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.configureRooms();
    const now = (): number => this.clock.now().getTime();
    const secureContext = await loadTlsContext(this.config.dataDir, this.config.publicHost, now);
    this.listener = new XmppListener({ domain: this.router.domain, secureContext, handler: this.router, now });
    try {
      this.listening = {
        xmpp: await this.listenXmpp(this.listener),
        freeroam: await this.listenFreeroam(),
        race: await this.listenRace(),
      };
    } catch (error) {
      // What did open would keep the process alive.
      await this.close();
      throw error;
    }
    const { xmpp, freeroam, race } = this.listening;
    this.startSweeps(this.listener);
    new Logger('Realtime').log(`XMPP ${xmpp}, freeroam UDP ${freeroam}, race UDP ${race}`);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.close();
  }

  /** The ports really listened on. */
  ports(): RealtimePorts {
    if (!this.listening) {
      throw new Error('the realtime servers are not listening');
    }
    return this.listening;
  }

  private async configureRooms(): Promise<void> {
    const rows = await this.db.chatRooms.find().sort({ _id: 1 }).lean();
    const names = rows.flatMap(({ shortName, amount }) =>
      Array.from({ length: amount ?? 0 }, (_, index) => `channel.${shortName}__${index + 1}`));
    this.router.rooms.configure(names);
  }

  private async listenXmpp(listener: XmppListener): Promise<number> {
    try {
      return await listener.listen(this.config.xmppPort);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
        throw new StartupError(`XMPP port ${this.config.xmppPort} is already in use`);
      }
      throw error;
    }
  }

  private listenFreeroam(): Promise<number> {
    this.outlets.freeroam = new UdpEndpoint('freeroam', (data, from) => this.world.handle(data, from));
    return this.listenUdp(this.outlets.freeroam, this.config.freeroamPort);
  }

  private listenRace(): Promise<number> {
    this.outlets.race = new UdpEndpoint('race', (data, from) => this.relay.handle(data, from));
    return this.listenUdp(this.outlets.race, this.config.racePort);
  }

  private async listenUdp(endpoint: UdpEndpoint, port: number): Promise<number> {
    try {
      return await endpoint.listen(port);
    } catch (error) {
      // The message is one line that names the port.
      throw new StartupError((error as Error).message);
    }
  }

  private startSweeps(listener: XmppListener): void {
    this.timers = [
      this.clock.setInterval(() => listener.sweep(), XMPP_SWEEP_MS),
      this.clock.setInterval(() => this.world.sweep(), FREEROAM_SWEEP_MS),
      this.clock.setInterval(() => this.relay.sweep(), RACE_SWEEP_MS),
      this.clock.setInterval(() => this.registry.sweep(), REGISTRY_SWEEP_MS),
    ];
  }

  private async close(): Promise<void> {
    for (const timer of this.timers) {
      this.clock.clear(timer);
    }
    this.timers = [];
    await Promise.all([this.listener?.close(), this.outlets.freeroam?.close(), this.outlets.race?.close()]);
  }
}
