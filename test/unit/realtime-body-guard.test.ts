import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isForged } from '../../src/realtime/xmpp/body-guard.js';

test('only the server may send server messages, and a sender only speaks as itself', () => {
  const cases: [string, boolean][] = [
    ['<LobbyInvite>', true],
    ["<x:LobbyInvite a='1'>", true],
    ['<NewsArticleTrans><ExpiryTime><', true],
    ['LobbyInvite', false],
    ['<LobbyInviteX>', false],
    ['<FromPersonaId> 100 </FromPersonaId>', false],
    ['<FromPersonaId>200</FromPersonaId>', true],
    ['<FromPersonaId><![CDATA[5]]></FromPersonaId>', true],
    ['<FromPersonaId>&#49;00</FromPersonaId>', true],
    ['<FromPersonaId>100<!---->5</FromPersonaId>', true],
    ['<FromPersonaId a=">100</FromPersonaId>">200</FromPersonaId>', true],
    ['<FromPersonaId/>', true],
    ['<a><FromPersonaId>100</FromPersonaId><FromPersonaId>200</FromPersonaId></a>', true],
  ];
  for (const [body, forged] of cases) {
    assert.equal(isForged(body, 100), forged, body);
  }
});
