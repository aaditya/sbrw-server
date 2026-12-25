// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get } from '@nestjs/common';
import { ParameterService } from '../account/parameter.service.js';
import { PersonaService } from '../account/persona.service.js';
import type { TokenSession } from '../account/token-session.js';
import { QueryInt, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import type { Event } from '../database/schemas/event.js';
import { marshal } from '../xml/xml.js';
import type { XmlInput } from '../xml/xml.js';
import { OPEN_CLASS_HASH } from './event-mode.js';
import { EventService } from './event.service.js';
import { EventsService } from './events.service.js';

@Controller('events')
export class EventsController {
  constructor(
    private readonly events: EventService,
    private readonly treasureHunts: EventsService,
    private readonly parameters: ParameterService,
    private readonly personas: PersonaService,
  ) {}

  @Get('availableatlevel')
  @Secured()
  @Xml('EventsPacket')
  async availableAtLevel(@Session() session: TokenSession): Promise<XmlInput<'EventsPacket'>> {
    const car = await this.personas.getDefaultCarEntity(session.activePersonaId);
    if (!car) {
      throw new Error(`Driver ${session.activePersonaId} has no car`);
    }
    const events = await this.events.availableAtLevel(session.activePersonaId);
    return {
      Events: { EventDefinition: events.map((event) => eventDefinition(event, car.carClassHash)) },
    };
  }

  @Get('gettreasurehunteventsession')
  @Secured()
  @Xml('TreasureHuntEventSession')
  async getTreasureHuntEventSession(
    @Session() session: TokenSession,
  ): Promise<XmlInput<'TreasureHuntEventSession'>> {
    return this.parameters.getBoolParam('ENABLE_TREASURE_HUNT')
      ? this.treasureHunts.getTreasureHuntEventSession(session.activePersonaId)
      : {};
  }

  @Get('notifycoincollected')
  @Secured()
  @Xml()
  async notifyCoinCollected(@Session() session: TokenSession, @QueryInt('coins') coins: number | null): Promise<string> {
    return marshal('Accolades', await this.treasureHunts.notifyCoinCollected(session.activePersonaId, coins));
  }

  @Get('accolades')
  @Secured()
  @Xml('Accolades')
  accolades(@Session() session: TokenSession): Promise<XmlInput<'Accolades'>> {
    return this.treasureHunts.accolades(session.activePersonaId, false);
  }

  @Get('instancedaccolades')
  @Secured()
  @Xml()
  instancedAccolades(): string {
    return '';
  }
}

/** The constants are those of Events.java: the game takes the rest from its own files. */
function eventDefinition(event: Event, carClassHash: number): XmlInput<'EventDefinition'> {
  const otherClass = event.carClassHash !== OPEN_CLASS_HASH && event.carClassHash !== carClassHash;
  return {
    CarClassHash: event.carClassHash,
    Coins: 0,
    EngagePoint: { X: 0, Y: 0, Z: 0 },
    EventId: event._id,
    EventLocalization: 953953223,
    EventModeDescriptionLocalization: 1204604434,
    EventModeIcon: 'GameModeIcon_Sprint',
    EventModeId: event.eventModeId,
    EventModeLocalization: -1152300457,
    IsEnabled: event.isEnabled,
    IsLocked: event.isLocked || otherClass,
    Laps: 0,
    Length: 0,
    MaxClassRating: event.maxCarClassRating,
    MaxEntrants: 2,
    MaxLevel: event.maxLevel,
    MinClassRating: event.minCarClassRating,
    MinEntrants: 2,
    MinLevel: event.minLevel,
    RegionLocalization: 0,
    RewardModes: { int: [] },
    TimeLimit: 0,
    TrackLayoutMap: 'nothing',
    TrackLocalization: -491522157,
  };
}
