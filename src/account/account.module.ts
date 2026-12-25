import { Global, Module } from '@nestjs/common';
import { AccountHooks } from './account-hooks.js';
import { ParameterService } from './parameter.service.js';
import { PresenceService } from './presence.service.js';
import { TokenSessionService } from './token-session.service.js';

const SERVICES = [AccountHooks, ParameterService, PresenceService, TokenSessionService];

@Global()
@Module({ providers: SERVICES, exports: SERVICES })
export class AccountModule {}
