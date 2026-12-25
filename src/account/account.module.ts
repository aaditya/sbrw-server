import { Global, Module } from '@nestjs/common';
import { AccountHooks } from './account-hooks.js';
import { AdminController } from './admin.controller.js';
import { BanService } from './ban.service.js';
import { ContentController } from './content.controller.js';
import { DriverPersonaController } from './driver-persona.controller.js';
import { DriverPersonaService } from './driver-persona.service.js';
import { HardwareInfoService } from './hardware-info.service.js';
import { InviteTicketService } from './invite-ticket.service.js';
import { LoginAnnouncementService } from './login-announcement.service.js';
import { LoginLimitService } from './login-limit.service.js';
import { LoginService } from './login.service.js';
import { Mailer } from './mailer.js';
import { ModdingService } from './modding.service.js';
import { NewsArticleService } from './news-article.service.js';
import { OnlineUsersService } from './online-users.service.js';
import { PagesController } from './pages.controller.js';
import { ParameterService } from './parameter.service.js';
import { PasswordService } from './password.js';
import { PersonaService } from './persona.service.js';
import { PresenceService } from './presence.service.js';
import { RecoveryPasswordController } from './recovery-password.controller.js';
import { RecoveryPasswordService } from './recovery-password.service.js';
import { ReportingController } from './reporting.controller.js';
import { ServerInformationController } from './server-information.controller.js';
import { ServerInformationService } from './server-information.service.js';
import { SessionController } from './session.controller.js';
import { SessionService } from './session.service.js';
import { SystemController } from './system.controller.js';
import { TokenSessionService } from './token-session.service.js';
import { UserController } from './user.controller.js';
import { UserService } from './user.service.js';

const SERVICES = [
  AccountHooks,
  BanService,
  DriverPersonaService,
  HardwareInfoService,
  InviteTicketService,
  LoginAnnouncementService,
  LoginLimitService,
  LoginService,
  Mailer,
  ModdingService,
  NewsArticleService,
  OnlineUsersService,
  ParameterService,
  PasswordService,
  PersonaService,
  PresenceService,
  RecoveryPasswordService,
  ServerInformationService,
  SessionService,
  TokenSessionService,
  UserService,
];

@Global()
@Module({
  controllers: [
    AdminController,
    ContentController,
    DriverPersonaController,
    PagesController,
    RecoveryPasswordController,
    ReportingController,
    ServerInformationController,
    SessionController,
    SystemController,
    UserController,
  ],
  providers: SERVICES,
  exports: SERVICES,
})
export class AccountModule {}
