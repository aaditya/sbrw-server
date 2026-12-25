import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Logger } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { ErrorFilter } from '../../src/common/error.filter.js';

test('a duplicate email is not logged', (t) => {
  const logged = t.mock.method(Logger.prototype, 'error', () => {});
  const request = { originalUrl: '/Engine.svc/User/createUser?email=driver%40example.org', headers: {} };
  const response = { status: () => response, setHeader: () => {}, end: () => {} };
  const host = { switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }) };
  const message = 'E11000 duplicate key error collection: sbrw.users index: email_1 dup key: '
    + '{ email: "driver@example.org" }';
  new ErrorFilter().catch(Object.assign(new Error(message), { code: 11000 }), host as unknown as ArgumentsHost);
  assert.equal(logged.mock.callCount(), 1);
  const line = logged.mock.calls[0].arguments.join(' ');
  assert.match(line, /email_1/);
  assert.doesNotMatch(line, /example\.org/);
});
