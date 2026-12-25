import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Controller, Delete, Get, Module, Post } from '@nestjs/common';
import mongoose from 'mongoose';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import {
  FormText,
  Html,
  Json,
  PathInt,
  QueryInt,
  QueryText,
  StatusReply,
  TextBody,
  Xml,
  XmlBody,
} from '../../src/common/http.js';
import type { ArrayOfInt } from '../../src/xml/schema.generated.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';
import { testMongoUri } from '../support/test-db.js';

@Controller('test')
class TestController {
  @Post('list')
  @Xml('ArrayOfInt')
  list(): ArrayOfInt {
    return { int: [1, 2] };
  }

  @Post('empty')
  @Xml()
  empty(): string {
    return '';
  }

  @Post('none')
  @Xml('ArrayOfInt')
  none(): null {
    return null;
  }

  @Post('body')
  @Xml('ArrayOfInt')
  body(@XmlBody('ArrayOfInt') body: ArrayOfInt): ArrayOfInt {
    return body;
  }

  @Get('number/:id')
  @Json()
  number(@QueryInt('x') x: number | null, @PathInt('id') id: number): object {
    return { x, id };
  }

  @Get('echo')
  @Html()
  echo(@QueryText('v') v: string | null, @QueryText('a') a: string | null): string {
    return `${v ?? a}`;
  }

  @Post('form')
  @Json()
  form(@FormText('name') name: string | null): object {
    return { name };
  }

  @Post('text')
  @Html()
  text(@TextBody() body: string): string {
    return body;
  }

  @Get('engine')
  @Xml()
  engine(): string {
    throw new EngineError(EngineErrorCode.DisplayNameDuplicate, false);
  }

  @Get('broken')
  @Xml()
  broken(): string {
    throw new Error('secret text');
  }

  @Get('status')
  @Xml()
  status(): string {
    throw new StatusReply(500, 'LoginStatusVO', { Description: 'no' });
  }

  @Delete('unauthorised')
  @Xml()
  unauthorised(): string {
    throw new StatusReply(401);
  }
}

@Module({ controllers: [TestController] })
class TestModule {}

let server: TestApp;
const logged: string[] = [];

before(async () => {
  server = await startTestApp({ extra: [TestModule], seed: false });
  server.app.useLogger({ log: () => {}, warn: () => {}, error: (...parts) => void logged.push(parts.join('\n')) });
});
after(() => server.close());

const origin = (): string => server.url.slice(0, -'/Engine.svc'.length);

test('Xml answers 200 also to a POST; an empty string is an empty body and null is 204', async () => {
  const list = await server.request('POST', '/test/list');
  assert.equal(list.status, 200);
  assert.equal(list.headers.get('content-type'), 'application/xml;charset=utf-8');
  assert.equal(list.body, '<ArrayOfInt><int>1</int><int>2</int></ArrayOfInt>');
  const empty = await server.request('POST', '/test/empty');
  assert.deepEqual([empty.status, empty.body, empty.headers.get('content-length')], [200, '', '0']);
  assert.equal((await server.request('POST', '/test/none')).status, 204);
});

test('bodies, query, path and form parameters arrive as their types', async () => {
  const xml = '<ArrayOfInt><int>7</int></ArrayOfInt>';
  assert.equal((await server.request('POST', '/test/body', { body: xml })).body, xml);
  const broken = await server.request('POST', '/test/body', { body: '<ArrayOfInt>' });
  assert.equal(broken.status, 503);
  assert.match(broken.body, /<ErrorCode>-500<\/ErrorCode>/);
  assert.equal((await server.request('GET', '/test/number/3?x=5')).body, '{"x":5,"id":3}');
  assert.equal((await server.request('GET', '/test/number/3')).body, '{"x":null,"id":3}');
  assert.equal((await server.request('GET', '/test/number/3?x=abc')).status, 404);
  assert.equal((await server.request('GET', '/test/number/abc')).status, 404);
  assert.equal((await server.request('GET', '/test/echo?a=1&a=2')).body, '1');
  assert.equal((await server.request('POST', '/test/form', { form: { name: 'a b' } })).body, '{"name":"a b"}');
  const urlencoded = { 'content-type': 'application/x-www-form-urlencoded' };
  assert.equal((await server.request('POST', '/test/text', { headers: urlencoded, body: xml })).body, xml);
});

test('errors become the Java answers, without messages or stack traces', async () => {
  const engine = await server.request('GET', '/test/engine');
  assert.equal(engine.status, 503);
  assert.equal(
    engine.body,
    '<EngineExceptionTrans><ErrorCode>-762</ErrorCode><InnerException><ErrorCode>-762</ErrorCode>' +
      '</InnerException></EngineExceptionTrans>',
  );
  const broken = await server.request('GET', '/test/broken?password=hunter2');
  assert.equal(broken.status, 503);
  assert.match(broken.body, /<ErrorCode>-500<\/ErrorCode>/);
  assert.equal(broken.body.includes('secret text'), false);
  const status = await server.request('GET', '/test/status');
  assert.deepEqual([status.status, status.body], [500, '<LoginStatusVO><Description>no</Description></LoginStatusVO>']);
  const unauthorised = await server.request('DELETE', '/test/unauthorised');
  assert.deepEqual([unauthorised.status, unauthorised.body], [401, '']);
});

test('the log of a failing request has its path but not its query', async () => {
  logged.length = 0;
  await server.request('GET', '/test/broken?password=hunter2');
  assert.match(logged.join('\n'), /GET \/Engine\.svc\/test\/broken/);
  assert.equal(logged.join('\n').includes('hunter2'), false);
});

test('an unmatched path under Engine.svc is an empty 200, anything else an empty 404', async () => {
  for (const method of ['GET', 'POST', 'PUT']) {
    const answer = await server.request(method, '/nothing/here');
    assert.deepEqual([answer.status, answer.body], [200, ''], method);
  }
  for (const answer of [
    await server.request('DELETE', '/nothing/here'),
    await fetch(`${origin()}/elsewhere`).then(async (r) => ({ status: r.status, body: await r.text() })),
  ]) {
    assert.deepEqual([answer.status, answer.body], [404, '']);
  }
});

test('doubled slashes are one, but not in the query', async () => {
  const response = await fetch(`${origin()}//Engine.svc//test///echo?v=a//b`);
  assert.equal(await response.text(), 'a//b');
});

test('every answer closes the connection and tells nothing about the server', async () => {
  for (const path of ['/test/echo', '/test/broken', '/nothing']) {
    const { headers } = await server.request('GET', path);
    assert.equal(headers.get('connection'), 'close');
    assert.equal(headers.get('x-powered-by'), null);
    assert.equal(headers.get('etag'), null);
  }
});

test('long answers are gzipped for a client that takes it; gzipped requests are understood', async () => {
  const long = 'x'.repeat(2000);
  const zipped = await server.request('POST', '/test/text', { headers: { 'accept-encoding': 'gzip' }, body: long });
  assert.equal(zipped.headers.get('content-encoding'), 'gzip');
  assert.equal(zipped.body, long);
  const plain = await server.request('POST', '/test/text', { headers: { 'accept-encoding': 'identity' }, body: long });
  assert.equal(plain.headers.get('content-encoding'), null);
  const short = await server.request('POST', '/test/text', { headers: { 'accept-encoding': 'gzip' }, body: 'x' });
  assert.equal(short.headers.get('content-encoding'), null);
  const response = await fetch(`${server.url}/test/text`, {
    method: 'POST',
    headers: { 'content-encoding': 'gzip', 'content-type': 'text/xml' },
    body: gzipSync('<a/>'),
  });
  assert.equal(await response.text(), '<a/>');
});

test('connections and the time to send a request are limited', () => {
  const http = server.app.getHttpServer();
  assert.deepEqual([http.maxConnections, http.requestTimeout, http.headersTimeout], [2000, 30_000, 30_000]);
});

test('too large a body is 413', async () => {
  const text = await server.request('POST', '/test/text', { body: 'x'.repeat(1024 * 1024 + 1) });
  assert.deepEqual([text.status, text.body], [413, '']);
  const form = await server.request('POST', '/test/form', { form: { name: 'x'.repeat(1024 * 1024) } });
  assert.deepEqual([form.status, form.body], [413, '']);
});

test('a body the game labels as a form has the same limit as any other', async () => {
  const body = `<a>${'x'.repeat(100 * 1024)}</a>`;
  const headers = { 'content-type': 'application/x-www-form-urlencoded', 'accept-encoding': 'identity' };
  const answer = await server.request('POST', '/test/text', { headers, body });
  assert.equal(answer.status, 200);
  assert.equal(answer.body, body);
});

/** The built server in an empty directory, so that no .env is found. */
async function run(env: Record<string, string>, whenListening?: 'stop') {
  const cwd = await mkdtemp(join(tmpdir(), 'sbrw-main-'));
  const main = fileURLToPath(new URL('../../src/main.js', import.meta.url));
  const freePorts = { XMPP_PORT: '0', FREEROAM_PORT: '0', RACE_PORT: '0' };
  const child = spawn(process.execPath, [main], { cwd, env: { PATH: process.env['PATH'], ...freePorts, ...env } });
  let out = '';
  let err = '';
  let stopped = 0;
  child.stdout.on('data', (chunk) => {
    out += chunk;
    if (whenListening && !stopped && out.includes('Listening on')) {
      stopped = performance.now();
      child.kill('SIGTERM');
    }
  });
  child.stderr.on('data', (chunk) => (err += chunk));
  const giveUp = setTimeout(() => child.kill('SIGKILL'), 30_000);
  const [code, signal] = await new Promise<[number | null, string | null]>((resolve) =>
    child.on('close', (...result) => resolve(result as [number | null, string | null])),
  );
  clearTimeout(giveUp);
  await rm(cwd, { recursive: true });
  const lines = (text: string): string[] => text.split('\n').filter(Boolean);
  return { code, signal, out: lines(out), err: lines(err), stopping: performance.now() - stopped };
}

test('a missing or unreachable database is one line and exit code 1', async () => {
  const missing = await run({});
  assert.deepEqual([missing.code, missing.out.length, missing.err.length], [1, 0, 1]);
  assert.match(missing.err[0]!, /MONGO_URI/);
  const unreachable = await run({ MONGO_URI: 'mongodb://user:hunter2@127.0.0.1:1/x' });
  assert.deepEqual([unreachable.code, unreachable.out.length, unreachable.err.length], [1, 0, 1]);
  assert.equal(unreachable.err[0]!.includes('hunter2'), false);
});

test('the server starts, stops on SIGTERM, and names a port in use', async () => {
  const uri = testMongoUri();
  const blocker = createServer().listen(0);
  try {
    const port = (blocker.address() as AddressInfo).port;
    const taken = await run({ MONGO_URI: uri, PORT: String(port) });
    assert.equal(taken.code, 1);
    assert.deepEqual(taken.err, [`Port ${port} is already in use`]);

    const normal = await run({ MONGO_URI: uri, PORT: '0' }, 'stop');
    assert.equal(normal.signal, 'SIGTERM');
    assert.ok(normal.stopping < 5000);
    assert.deepEqual(normal.err, []);
  } finally {
    blocker.close();
    const connection = await mongoose.createConnection(uri).asPromise();
    await connection.dropDatabase();
    await connection.close();
  }
});
