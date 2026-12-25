import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { marshal, unmarshal, XmlError } from '../../src/xml/xml.js';

test('lists are written item by item, an empty one not at all', () => {
  assert.equal(marshal('ArrayOfInt', { int: [150, 668] }), '<ArrayOfInt><int>150</int><int>668</int></ArrayOfInt>');
  assert.equal(marshal('ArrayOfString', { string: [] }), '<ArrayOfString/>');
});

test('an empty wrapped list keeps its wrapper, a missing one is left out', () => {
  assert.equal(marshal('BadgeBundle', { Badges: [] }), '<BadgeBundle><Badges/></BadgeBundle>');
  assert.equal(marshal('BadgeBundle', {}), '<BadgeBundle/>');
  assert.equal(marshal('BadgeBundle', { Badges: null as never }), '<BadgeBundle/>');
});

test('missing primitives are written as 0, missing objects are left out', () => {
  assert.equal(
    marshal('ProfileData', { PersonaId: 100, Name: 'ABC', Cash: 350000, Level: 60 }),
    '<ProfileData><Boost>0.0</Boost><Cash>350000.0</Cash><IconIndex>0</IconIndex><Level>60</Level><Name>ABC</Name>' +
      '<PercentToLevel>0.0</PercentToLevel><PersonaId>100</PersonaId><Rating>0.0</Rating><Rep>0.0</Rep>' +
      '<RepAtCurrentLevel>0</RepAtCurrentLevel><Score>0</Score></ProfileData>',
  );
});

test('attributes and elements get the Java defaults', () => {
  assert.equal(
    marshal('XMPP_ResponseTypeLobbyInvite', { LobbyInvite: { EventId: 5, InvitedByPersonaId: 100, LobbyInviteId: 9 } }),
    '<response status="1" ticket="0"><LobbyInvite><EventId>5</EventId>' +
      '<InviteLifetimeInMilliseconds>10000</InviteLifetimeInMilliseconds><InvitedByPersonaId>100</InvitedByPersonaId>' +
      '<IsPrivate>false</IsPrivate><LobbyInviteId>9</LobbyInviteId></LobbyInvite></response>',
  );
});

test('the fields of the base class come first', () => {
  assert.equal(
    marshal('LobbyEntrantAdded', { LobbyId: 7, PersonaId: 100, State: 'InLobby' }),
    '<LobbyEntrantAdded><GridIndex>0</GridIndex><Heat>0.0</Heat><Level>0</Level><PersonaId>100</PersonaId>' +
      '<State>InLobby</State><LobbyId>7</LobbyId></LobbyEntrantAdded>',
  );
});

test('wrapped lists have their wrapper and item names', () => {
  const awarded = marshal('AchievementsAwarded', { Badges: [{ SlotId: 1 }] });
  assert.match(awarded, /<Badges><Badge>.*<SlotId>1<\/SlotId>.*<\/Badge><\/Badges>/);
  assert.equal(awarded.includes('<Achievements>'), false);
  const bundle = marshal('BadgeBundle', { Badges: [{ SlotId: 1 }, { SlotId: 2 }] });
  assert.equal(unmarshal('BadgeBundle', bundle).Badges.length, 2);
});

test('root names come from the annotations, null is the empty string', () => {
  assert.match(marshal('ChatServer', {}), /^<chatServer>/);
  assert.match(marshal('UserSettings', {}), /^<User_Settings>/);
  assert.equal(marshal('UserInfo', null), '');
  assert.equal(marshal('ClientConfigTrans', {}), '<ClientConfigTrans/>');
});

test('text is escaped and characters XML forbids are dropped', () => {
  assert.equal(
    marshal('ArrayOfString', { string: ['a<b>&"c\u0001\r', ''] }),
    '<ArrayOfString><string>a&lt;b&gt;&amp;"c&#13;</string><string></string></ArrayOfString>',
  );
});

test('ticks are written in full, dates as ISO text', () => {
  const text = marshal('NewsArticleTrans', { Timestamp: 637450560000000000n, ExpiryTime: new Date('2021-01-01Z') });
  assert.match(text, /<Timestamp>637450560000000000<\/Timestamp>/);
  assert.match(text, /<ExpiryTime>2021-01-01T00:00:00.000Z<\/ExpiryTime>/);
  assert.equal(unmarshal('NewsArticleTrans', text).Timestamp, 637450560000000000n);
  assert.equal(unmarshal('NewsArticleTrans', '<NewsArticleTrans/>').Timestamp, 0n);
});

test('unmarshal ignores namespaces, prefixes and unknown elements', () => {
  assert.deepEqual(
    unmarshal(
      'PersonaIdArray',
      '<a:PersonaIdArray xmlns:a="x"><a:Odd><a:PersonaIds/></a:Odd><a:PersonaIds>' +
        '<b:long xmlns:b="y">100</b:long></a:PersonaIds></a:PersonaIdArray>',
    ),
    { PersonaIds: { long: [100] } },
  );
});

test('unmarshal fills primitives and lists, not objects', () => {
  assert.deepEqual(unmarshal('BadgeBundle', '<BadgeBundle/>'), { Badges: [] });
  const profile = unmarshal('ProfileData', '<ProfileData><Level>x</Level></ProfileData>');
  assert.equal(profile.Level, 0);
  assert.equal(profile.Cash, 0);
  assert.equal(profile.Badges, undefined);
  assert.equal('Name' in profile, false);
  const invite = unmarshal('XMPP_LobbyInviteType', '<LobbyInvite><IsPrivate>1</IsPrivate></LobbyInvite>');
  assert.equal(invite.IsPrivate, true);
  assert.equal(invite.InviteLifetimeInMilliseconds, 10000);
  assert.equal(unmarshal('LobbyEntrantInfo', '<a><State>Nowhere</State></a>').State, undefined);
});

test('unmarshal gives undefined for an empty date or number element', () => {
  const car = unmarshal('OwnedCarTrans', '<OwnedCarTrans><ExpirationDate/><Heat></Heat><Id/></OwnedCarTrans>');
  assert.equal(car.ExpirationDate, undefined);
  assert.equal(car.Heat, undefined);
  assert.equal(car.Id, undefined);
  assert.equal(car.Durability, 0);
  assert.deepEqual(unmarshal('ArrayOfInt', '<ArrayOfInt><int/><int>2</int></ArrayOfInt>').int, [2]);
});

test('int and short wrap as Java does', () => {
  assert.equal(unmarshal('CarClass', '<CarClass><CarClassHash>3000000000</CarClassHash></CarClass>').CarClassHash, -1294967296);
  assert.equal(unmarshal('CarClass', '<CarClass><MaxRating>40000</MaxRating></CarClass>').MaxRating, -25536);
});

test('DOCTYPE, broken, empty and too deep documents are refused', () => {
  const nested = (depth: number): string => `${'<a>'.repeat(depth)}${'</a>'.repeat(depth)}`;
  for (const text of ['<!DOCTYPE a><ArrayOfInt/>', '<ArrayOfInt><int></ArrayOfInt>', '', 'text', nested(33)]) {
    assert.throws(() => unmarshal('ArrayOfInt', text), XmlError);
  }
  assert.deepEqual(unmarshal('ArrayOfInt', nested(32)), { int: [] });
});

test('a car of the seed survives unmarshal, marshal, unmarshal unchanged', () => {
  const xml = readFileSync(new URL('../../../test/fixtures/basket-owned-car.xml', import.meta.url), 'utf8').trim();
  const car = unmarshal('OwnedCarTrans', xml);
  assert.equal(car.CustomCar?.BaseCar, -1750743496);
  assert.equal(car.CustomCar?.Paints?.CustomPaintTrans.length, 6);
  assert.deepEqual(unmarshal('OwnedCarTrans', marshal('OwnedCarTrans', car)), car);
});

test('element names that every object has are unknown elements like any other', () => {
  const xml =
    '<PersonaIdArray><constructor/><__proto__><toString/></__proto__><PersonaIds>' +
    '<hasOwnProperty/><long>100</long></PersonaIds></PersonaIdArray>';
  assert.deepEqual(unmarshal('PersonaIdArray', xml), { PersonaIds: { long: [100] } });
});
