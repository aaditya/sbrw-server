import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import mongoose from 'mongoose';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { createApp } from '../../src/bootstrap.js';
import type { Clock } from '../../src/common/clock.js';
import { AppConfig, loadConfig } from '../../src/config/config.js';
import { Db } from '../../src/database/db.service.js';
import { testMongoUri } from './test-db.js';

export interface TestApp {
  app: NestExpressApplication;
  db: Db;
  /** Ends in /Engine.svc */
  url: string;
  request(
    method: string,
    path: string,
    options?: { headers?: Record<string, string>; body?: string; form?: Record<string, string> },
  ): Promise<{ status: number; body: string; headers: Headers }>;
  /** A user row and a session, made directly. */
  signUp(email?: string): Promise<{ userId: number; headers: { userId: string; securityToken: string } }>;
  /** Stops the server and drops the database. */
  close(): Promise<void>;
}

/**
 * A server on a random database and any free port: account and the modules of extra, or everything with areas.
 */
export async function startTestApp(
  options: { extra?: Type[]; seed?: boolean; clock?: Clock; env?: Record<string, string>; areas?: boolean } = {},
): Promise<TestApp> {
  const uri = testMongoUri();
  const dataDir = await mkdtemp(join(tmpdir(), 'sbrw-test-'));
  const ports = { PORT: '0', XMPP_PORT: '0', FREEROAM_PORT: '0', RACE_PORT: '0' };
  const config = new AppConfig({ ...loadConfig({ MONGO_URI: uri, ...ports, ...options.env }), dataDir });
  const app = await createApp(config, { areas: false, ...options });
  await app.listen(0);
  const url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/Engine.svc`;
  const db = app.get(Db);
  return {
    app,
    db,
    url,
    request: async (method, path, { headers, body, form } = {}) => {
      const response = await fetch(url + path, {
        method,
        headers,
        body: form ? new URLSearchParams(form) : body,
      });
      return { status: response.status, body: await response.text(), headers: response.headers };
    },
    signUp: async (email = `${randomUUID()}@example.org`) => {
      const user = await db.insert(db.users, { email, password: 'no password', created: new Date() });
      const securityToken = await app.get(TokenSessionService).createToken(user, '127.0.0.1');
      return { userId: user._id, headers: { userId: String(user._id), securityToken } };
    },
    close: async () => {
      await app.close();
      const connection = await mongoose.createConnection(uri).asPromise();
      await connection.dropDatabase();
      await connection.close();
      await rm(dataDir, { recursive: true, force: true });
    },
  };
}
