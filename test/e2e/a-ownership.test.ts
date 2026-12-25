import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PresenceService } from '../../src/account/presence.service.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

let server: TestApp;

before(async () => {
  server = await startTestApp({ areas: true, seed: false });
});
after(() => server.close());

test('another user\'s driver is refused on commerce, baskets and presence', async () => {
  const owner = await server.signUp();
  const stranger = await server.signUp();
  const { _id } = await server.db.insert(server.db.personas, { userId: owner.userId, name: `O${owner.userId}` });
  for (const [path, body] of [
    [`/personas/${_id}/commerce`, '<CommerceSessionTrans/>'],
    [`/personas/${_id}/baskets`, '<BasketTrans/>'],
    [`/DriverPersona/UpdatePersonaPresence?personaId=${_id}&presence=1`, undefined],
  ]) {
    const answer = await server.request('POST', path!, { headers: stranger.headers, body });
    assert.equal(answer.status, 503, path);
    assert.match(answer.body, /<ErrorCode>-773<\/ErrorCode>/, path);
  }
  assert.equal(server.app.get(PresenceService).getPresence(_id), 0);
});
