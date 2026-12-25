import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { ParameterService } from '../../src/account/parameter.service.js';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { unmarshal } from '../../src/xml/xml.js';
import { FakeClock } from '../support/fake-clock.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

type SignedUp = Awaited<ReturnType<TestApp['signUp']>>;

const clock = new FakeClock();
let server: TestApp;
let user: SignedUp;

before(async () => {
  server = await startTestApp({ clock });
  user = await server.signUp();
});
after(() => server.close());

const SECURED = [
  ['GET', '/systeminfo'],
  ['GET', '/security/fraudConfig'],
  ['POST', '/security/generateWebToken'],
  ['GET', '/crypto/relaycryptoticket/100'],
  ['GET', '/getregioninfo'],
  ['GET', '/getrebroadcasters'],
  ['GET', '/getsocialsettings'],
  ['GET', '/getsocialnetworkinfo'],
  ['GET', '/getusersettings'],
  ['POST', '/heartbeat'],
  ['GET', '/logging/client'],
  ['GET', '/carclasses'],
  ['POST', '/Gifts/GetAndTriggerAvailableLevelGifts'],
  ['GET', '/Session/GetChatInfo'],
] as const;

async function ask(path: string, method = 'GET'): Promise<string> {
  const answer = await server.request(method, path, { headers: user.headers });
  assert.equal(answer.status, 200, `${path} ${answer.body}`);
  return answer.body;
}

async function setParameter(name: string, value: string | null): Promise<void> {
  await server.db.parameters.updateOne({ _id: name }, { $set: { value } }, { upsert: true });
  await server.app.get(ParameterService).loadParameters();
}

test('every secured endpoint refuses a stranger', async () => {
  for (const [method, path] of SECURED) {
    assert.equal((await server.request(method, path)).status, 401, path);
  }
});

test('the fixed answers', async () => {
  assert.equal(
    await ask('/getregioninfo'),
    '<RegionInfo><CountdownProposalInMilliseconds>3000</CountdownProposalInMilliseconds>' +
      '<DirectConnectTimeoutInMilliseconds>1000</DirectConnectTimeoutInMilliseconds>' +
      '<DropOutTimeInMilliseconds>15000</DropOutTimeInMilliseconds>' +
      '<EventLoadTimeoutInMilliseconds>30000</EventLoadTimeoutInMilliseconds>' +
      '<HeartbeatIntervalInMilliseconds>1000</HeartbeatIntervalInMilliseconds>' +
      '<UdpRelayBandwidthInBps>9600</UdpRelayBandwidthInBps>' +
      '<UdpRelayTimeoutInMilliseconds>60000</UdpRelayTimeoutInMilliseconds></RegionInfo>',
  );
  assert.equal(
    await ask('/heartbeat', 'POST'),
    '<HeartBeat><MetagameFlags>2</MetagameFlags><enabledBitField>0</enabledBitField></HeartBeat>',
  );
  assert.equal(
    await ask('/security/fraudConfig'),
    '<FraudConfig><enabledBitField>12</enabledBitField><gameFileFreq>1000000</gameFileFreq>' +
      `<moduleFreq>360000</moduleFreq><startUpFreq>1000000</startUpFreq><userID>${user.userId}</userID></FraudConfig>`,
  );
  assert.match(await ask('/security/generateWebToken', 'POST'), /^<string>[0-9a-f-]{36}<\/string>$/);
  assert.equal(await ask('/logging/client'), '<ClientConfigTrans/>');
  assert.equal(await ask('/Gifts/GetAndTriggerAvailableLevelGifts', 'POST'), '<ArrayOfLevelGiftDefinition/>');
  assert.equal(
    await ask('/getsocialnetworkinfo'),
    '<SocialNetworkInfo><facebookName>test</facebookName></SocialNetworkInfo>',
  );
  const social = unmarshal('SocialSettings', await ask('/getsocialsettings'));
  assert.deepEqual(social, {
    AppearOffline: false,
    DeclineGroupInvite: 0,
    DeclineIncommingFriendRequests: false,
    DeclinePrivateInvite: 0,
    HideOfflineFriends: false,
    ShowNewsOnSignIn: false,
    ShowOnlyPlayersInSameChatChannel: false,
  });
});

test('the car classes come in the order of Java', async () => {
  const classes = unmarshal('ArrayOfCarClass', await ask('/carclasses')).CarClass;
  assert.deepEqual(
    classes.map((entry) => [entry.CarClassHash, entry.MinRating, entry.MaxRating]),
    [
      [-2142411446, 750, 999],
      [-406473455, 500, 599],
      [-405837480, 600, 749],
      [415909161, 250, 399],
      [872416321, 0, 249],
      [1866825865, 400, 499],
    ],
  );
});

test('the addresses come from .env', async () => {
  assert.equal(
    await ask('/getrebroadcasters'),
    '<ArrayOfUdpRelayInfo><UdpRelayInfo><Host>127.0.0.1</Host><Port>0</Port></UdpRelayInfo></ArrayOfUdpRelayInfo>',
  );
  const chat = unmarshal('ChatServer', await ask('/Session/GetChatInfo'));
  assert.deepEqual([chat.ip, chat.port, chat.prefix], ['127.0.0.1', 0, 'sbrw']);
  assert.deepEqual(chat.Rooms?.chatRoom, [{ channelCount: 2, longName: 'TXT_CHAT_LANG_ENGLISH', shortName: 'EN' }]);
});

test('the crypto tickets', async () => {
  const ticket = async () => {
    const answer = await server.request('GET', '/crypto/cryptoticket');
    assert.equal(answer.status, 200);
    return unmarshal('ClientServerCryptoTicket', answer.body);
  };
  const [first, second] = [await ticket(), await ticket()];
  const bytes = Buffer.from(first.CryptoTicket!, 'base64');
  assert.equal(bytes.length, 32);
  assert.deepEqual([...bytes.subarray(0, 5)], [10, 11, 12, 13, 0]);
  assert.equal(first.SessionKey, 'AAAAAAAAAAAAAAAAAAAAAA==');
  assert.equal(Buffer.from(first.TicketIv!, 'base64').length, 16);
  assert.notEqual(first.TicketIv, second.TicketIv);
  assert.equal(first.CryptoTicket, second.CryptoTicket);

  const own = async (headers: Record<string, string>) => {
    const answer = await server.request('GET', '/crypto/cryptoticket', { headers });
    return unmarshal('ClientServerCryptoTicket', answer.body).CryptoTicket!;
  };
  const mine = await own(user.headers);
  assert.deepEqual([...Buffer.from(mine, 'base64').subarray(0, 4)], [10, 11, 12, 13]);
  assert.equal(Buffer.from(mine, 'base64').length, 32);
  assert.equal(await own(user.headers), mine);
  assert.equal(await own({ ...user.headers, securityToken: 'wrong' }), first.CryptoTicket);

  const sessions = server.app.get(TokenSessionService);
  sessions.setRelayCryptoTicket(sessions.findByUserId(user.userId)!, 'the ticket');
  const relay = unmarshal('UdpRelayCryptoTicket', await ask('/crypto/relaycryptoticket/100'));
  assert.equal(relay.CryptoTicket, 'the ticket');
});

test('the user settings', async () => {
  const settings = unmarshal('UserSettings', await ask('/getusersettings'));
  assert.deepEqual(settings.activatedHolidaySceneryGroups?.string, ['SCENERY_GROUP_NORMAL']);
  assert.deepEqual(settings.activeHolidayIds?.long, [0]);
  assert.deepEqual(settings.disactivatedHolidaySceneryGroups?.string, ['SCENERY_GROUP_NORMAL_DISABLE']);
  assert.deepEqual(
    [settings.maxLevel, settings.userId, settings.CarCacheAgeLimit, settings.MaxCarCacheSize],
    [60, user.userId, 600, 250],
  );

  await setParameter('SERVER_INFO_ENABLED_SCENERY', 'SCENERY_GROUP_CHRISTMAS;NOT_ONE');
  const holiday = unmarshal('UserSettings', await ask('/getusersettings'));
  assert.deepEqual(holiday.activatedHolidaySceneryGroups?.string, ['SCENERY_GROUP_CHRISTMAS']);
  assert.deepEqual(holiday.activeHolidayIds?.long, [3, 0]);
  await setParameter('SERVER_INFO_ENABLED_SCENERY', 'SCENERY_GROUP_NORMAL');
});

test('systeminfo', async () => {
  const info = unmarshal('SystemInfo', await ask('/systeminfo'));
  assert.equal(info.ClientVersion, '1614b');
  assert.equal(info.JidPrepender, 'sbrw');
  assert.equal(info.PortalDomain, 'sbrw.io');
  assert.equal(info.PersonaCacheTimeout, 900);
  assert.deepEqual(info.Time, clock.now());
});

test('GetServerInformation is open and has every property', async () => {
  await clock.advance(60_000);
  const answer = await server.request('GET', '/GetServerInformation');
  assert.equal(answer.status, 200);
  assert.match(answer.headers.get('content-type')!, /^application\/json/);
  const info = JSON.parse(answer.body) as Record<string, unknown>;
  assert.deepEqual(Object.keys(info), [
    'messageSrv',
    'homePageUrl',
    'facebookUrl',
    'discordUrl',
    'serverName',
    'country',
    'timezone',
    'bannerUrl',
    'adminList',
    'ownerList',
    'numberOfRegistered',
    'secondsToShutDown',
    'allowedCountries',
    'activatedHolidaySceneryGroups',
    'disactivatedHolidaySceneryGroups',
    'onlineNumber',
    'requireTicket',
    'serverVersion',
  ]);
  assert.equal(info['serverName'], 'Dev Server');
  assert.equal(info['homePageUrl'], null);
  assert.equal(info['requireTicket'], false);
  assert.equal(info['numberOfRegistered'], 1);
  assert.equal(info['secondsToShutDown'], 9999999);
  assert.equal(info['serverVersion'], '2.0.0');
});

test('GetFreeroamJson sends the file named in the parameter, else 404', async () => {
  const get = () => server.request('GET', '/GetFreeroamJson');
  await setParameter('FREEROAM_JSON_PATH', null);
  assert.equal((await get()).status, 404);
  const file = join(tmpdir(), `sbrw-freeroam-${createHash('sha1').update(server.url).digest('hex')}.json`);
  await setParameter('FREEROAM_JSON_PATH', file);
  assert.equal((await get()).status, 404);
  await writeFile(file, '{ "zones": [] }');
  const answer = await get();
  await rm(file);
  assert.deepEqual([answer.status, answer.body], [200, '{ "zones": [] }']);
  assert.match(answer.headers.get('content-type')!, /^application\/json/);
});
