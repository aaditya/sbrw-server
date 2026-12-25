import 'reflect-metadata';
import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { TokenSessionService } from './account/token-session.service.js';
import { AccountHooks } from './account/account-hooks.js';
import { AppModule } from './app.module.js';
import type { Clock } from './common/clock.js';
import { limitConnectionsPerAddress } from './common/connection-limit.js';
import { answerUnmatched, ErrorFilter } from './common/error.filter.js';
import { requestMiddleware } from './common/request.middleware.js';
import { ResponseInterceptor } from './common/response.interceptor.js';
import { sessionOf } from './common/secured.js';
import type { AppConfig } from './config/config.js';
import { checkDatabase } from './database/check-database.js';

const MAX_CONNECTIONS = 2_000;
const REQUEST_TIMEOUT_MS = 30_000;

/** The server, initialised but not yet listening. areas: see AppModule.register. */
export async function createApp(
  config: AppConfig,
  options: { extra?: Type[]; seed?: boolean; clock?: Clock; areas?: boolean } = {},
): Promise<NestExpressApplication> {
  // Before Nest: its database module would retry and print stack traces.
  await checkDatabase(config.mongoUri);
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config, options.extra, options), {
    bodyParser: false,
    abortOnError: false,
  });
  const http = app.getHttpServer();
  http.maxConnections = MAX_CONNECTIONS;
  if (config.maxConnectionsPerIp > 0) {
    limitConnectionsPerAddress(http, config.maxConnectionsPerIp);
  }
  // Both: Node swaps them when the headers may take longer than the whole request.
  http.headersTimeout = REQUEST_TIMEOUT_MS;
  http.requestTimeout = REQUEST_TIMEOUT_MS;
  app.disable('x-powered-by');
  app.set('etag', false);
  app.setGlobalPrefix('Engine.svc', { exclude: ['index.json', 'password', 'forgotPasswd'] });
  app.useGlobalFilters(new ErrorFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());
  const hasSession = (request: Request): boolean => {
    try {
      sessionOf(app.get(TokenSessionService), request);
      return true;
    } catch {
      return false;
    }
  };
  app.use(...requestMiddleware(hasSession));
  try {
    await app.init();
    if (options.areas !== false) {
      app.get(AccountHooks).assertComplete();
    }
  } catch (error) {
    // Timers, sockets and the database connection that did open would keep the process alive.
    await app.close();
    throw error;
  }
  // Nest handles unmatched paths below the prefix only; this takes the rest.
  app.use((request: Request, response: Response) => answerUnmatched(request, response));
  return app;
}
