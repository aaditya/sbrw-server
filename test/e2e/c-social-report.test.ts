// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { SocialService } from '../../src/social/social.service.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

let server: TestApp;
let social: SocialService;

before(async () => {
  server = await startTestApp();
  social = new SocialService(server.db);
});
after(() => server.close());

const stored = async (personaId: number | null) => {
  const rows = await server.db.reports.find({ personaId }, { _id: 0, __v: 0 }).lean();
  return rows.map((row) => ({ ...row }));
};

test('a report is one row', async () => {
  await social.sendReport(1, 2, 3, 'text', 4, 5, 6);
  assert.deepEqual(await stored(1), [
    {
      personaId: 1,
      abuserPersonaId: 2,
      petitionType: 3,
      description: 'text',
      customCarID: 4,
      chatMinutes: 5,
      hacksdetected: 6,
    },
  ]);
});

test('what is not given is null', async () => {
  await social.sendReport(null, null, null, null, null, null, null);
  const [row] = await stored(null);
  assert.deepEqual(Object.values(row!), [null, null, null, null, null, null, null]);
});

test('the description is cut to 255 characters (S3)', async () => {
  await social.sendReport(7, 2, 3, `${'a'.repeat(254)}\u{1f600}bbb`, null, null, 0);
  const [row] = await stored(7);
  assert.equal(row!.description, `${'a'.repeat(254)}\u{1f600}`);
});
