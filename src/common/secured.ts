// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { applyDecorators, createParamDecorator, Injectable, UseGuards, UseInterceptors } from '@nestjs/common';
import type { CallHandler, CanActivate, ExecutionContext, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { from, lastValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { TokenSessionService } from '../account/token-session.service.js';
import type { TokenSession } from '../account/token-session.js';
import { Db } from '../database/db.service.js';
import { StatusReply } from './http.js';
import { UserLock } from './user-lock.js';

type SecuredRequest = Request & { tokenSession?: TokenSession };

const securedRequest = (context: ExecutionContext): SecuredRequest => context.switchToHttp().getRequest();

/** The session of the request's userId and securityToken headers; 401 without one. */
export function sessionOf(sessions: TokenSessionService, request: Request): TokenSession {
  const { userid, securitytoken } = request.headers;
  if (typeof userid !== 'string' || typeof securitytoken !== 'string' || !/^\d+$/.test(userid) || !securitytoken) {
    throw new StatusReply(401);
  }
  return sessions.validateToken(Number(userid), securitytoken);
}

/** Refuses a stranger before the lock, so that nobody can queue on someone else's. */
@Injectable()
class SessionGuard implements CanActivate {
  constructor(private readonly sessions: TokenSessionService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = securedRequest(context);
    request.tokenSession = sessionOf(this.sessions, request);
    return true;
  }
}

/** Runs the requests of one user one after another. */
@Injectable()
class UserLockInterceptor implements NestInterceptor {
  constructor(
    private readonly sessions: TokenSessionService,
    private readonly lock: UserLock,
    private readonly db: Db,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = securedRequest(context);
    const { userId, securityToken } = request.tokenSession!;
    return from(
      this.lock.run(userId, async () => {
        // The session may have been replaced or closed while this request waited.
        const session = this.sessions.validateToken(userId, securityToken);
        const user = await this.db.users.findById(userId).lean();
        if (!user) {
          throw new StatusReply(401);
        }
        session.user = user;
        return lastValueFrom(next.handle());
      }),
    );
  }
}

/** Checks the userId and securityToken headers, and holds the user's lock while the handler runs. */
export function Secured(): MethodDecorator & ClassDecorator {
  return applyDecorators(UseGuards(SessionGuard), UseInterceptors(UserLockInterceptor));
}

const session = createParamDecorator((_: unknown, context) => securedRequest(context).tokenSession);

/** The TokenSession of the request; only with @Secured(). */
export const Session: () => ParameterDecorator = () => session();
