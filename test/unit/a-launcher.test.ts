import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareVersions, isLauncherAllowed } from '../../src/account/launcher-check.js';

const SETTING = JSON.stringify({ sbrw: '2.1.1', legacy: '1.0.0', electron: '2.0' });
const sbrw = (agent: string) => ({ 'x-useragent': agent });
const allowed = (headers: Record<string, string>) => isLauncherAllowed(headers, true, SETTING);

test('versions are compared part by part, then by length', () => {
  assert.equal(compareVersions('1.2', '1.2.1'), -1);
  assert.equal(compareVersions('2.0', '1.9'), 1);
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0);
  assert.throws(() => compareVersions('1.x', '1.0'));
});

test('everything passes while the check is off or has no setting', () => {
  assert.equal(isLauncherAllowed({}, false, SETTING), true);
  assert.equal(isLauncherAllowed({}, true, null), true);
});

test('the launcher and its version decide', () => {
  assert.equal(allowed(sbrw('GameLauncherReborn 2.1.0')), false);
  assert.equal(allowed(sbrw('GameLauncherReborn 2.1.1')), true);
  assert.equal(allowed(sbrw('LegacyLauncher 1.0.0')), true);
  assert.equal(allowed(sbrw('LegacyLauncher 0.9')), false);
  assert.equal(allowed(sbrw('OtherLauncher 9.9')), false);
  assert.equal(allowed({ 'user-agent': 'x/1.0' }), false);
  assert.equal(allowed({ 'user-agent': 'x/2.0' }), true);
  assert.equal(allowed({}), false);
});

test('a malformed header or setting refuses', () => {
  assert.equal(allowed(sbrw('GameLauncherReborn')), false);
  assert.equal(allowed({ 'user-agent': 'node' }), false);
  assert.equal(isLauncherAllowed(sbrw('GameLauncherReborn 2.1.1'), true, 'not json'), false);
  assert.equal(isLauncherAllowed(sbrw('GameLauncherReborn 2.1.1'), true, '{}'), false);
});
