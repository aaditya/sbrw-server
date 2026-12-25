import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StartupError } from '../../src/common/startup-error.js';
import { loadConfig } from '../../src/config/config.js';

const URI = 'mongodb://user:hunter2@127.0.0.1:27017/sbrw';

test('a missing MONGO_URI is a StartupError that names it', () => {
  assert.throws(
    () => loadConfig({}),
    (error: unknown) => error instanceof StartupError && error.message.includes('MONGO_URI'),
  );
});

test('only MONGO_URI gives the defaults, and empty text counts as unset', () => {
  const config = loadConfig({ MONGO_URI: URI, PORT: '', ADMIN_TOKEN: '' });
  assert.equal(config.mongoUri, URI);
  assert.deepEqual(
    [config.port, config.publicHost, config.xmppPort, config.freeroamPort, config.racePort],
    [8680, '127.0.0.1', 5222, 9999, 9998],
  );
  assert.deepEqual([config.adminToken, config.smtpUrl, config.mailFrom], [null, null, null]);
});

test('ports are whole numbers from 0 to 65535 and an error never shows MONGO_URI', () => {
  assert.equal(loadConfig({ MONGO_URI: URI, PORT: '0' }).port, 0);
  for (const port of ['abc', '70000', '-1', '1.5']) {
    assert.throws(
      () => loadConfig({ MONGO_URI: URI, PORT: port }),
      (error: unknown) =>
        error instanceof StartupError && error.message.includes('PORT') && !error.message.includes('hunter2'),
    );
  }
});

test('an ADMIN_TOKEN under 16 characters is refused at start, without quoting it', () => {
  const load = (ADMIN_TOKEN: string) => loadConfig({ MONGO_URI: URI, ADMIN_TOKEN });
  assert.equal(load('0123456789abcdef').adminToken, '0123456789abcdef');
  assert.throws(() => load('hunter2hunter2!'), (error: Error) => {
    assert.ok(error.message.includes('ADMIN_TOKEN') && !error.message.includes('hunter2'));
    return error.name === 'StartupError';
  });
});
