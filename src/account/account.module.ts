import { Global, Module } from '@nestjs/common';
import { AccountHooks } from './account-hooks.js';
import { DriverPersonaController } from './driver-persona.controller.js';
import { DriverPersonaService } from './driver-persona.service.js';
import { ParameterService } from './parameter.service.js';
import { PersonaService } from './persona.service.js';
import { PresenceService } from './presence.service.js';
import { TokenSessionService } from './token-session.service.js';

const SERVICES = [
  AccountHooks,
  DriverPersonaService,
  ParameterService,
  PersonaService,
  PresenceService,
  TokenSessionService,
];

@Global()
@Module({ controllers: [DriverPersonaController], providers: SERVICES, exports: SERVICES })
export class AccountModule {}
