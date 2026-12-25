// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import type { IncomingHttpHeaders } from 'node:http';
import { Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { StatusReply } from '../common/http.js';
import { ParameterService } from './parameter.service.js';

const REFUSAL =
  "You're using the wrong launcher, please update to the latest one:\n\n" +
  '    SBRW Launcher: https://git.io/Download_NFSW\n' +
  '    Electron Launcher: https://launcher.sparkserver.eu/';

export function compareVersions(first: string, second: string): number {
  const parts = (version: string): number[] =>
    version.split('.').map((part) => {
      if (!/^[+-]?\d+$/.test(part)) {
        throw new Error('Not a version');
      }
      return Number(part);
    });
  const a = parts(first);
  const b = parts(second);
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    if (a[i] !== b[i]) {
      return Math.sign(a[i]! - b[i]!);
    }
  }
  return Math.sign(a.length - b.length);
}

/** setting: the JSON of the lowest version of each launcher. What cannot be read refuses. */
export function isLauncherAllowed(headers: IncomingHttpHeaders, enabled: boolean, setting: string | null): boolean {
  if (!enabled || setting === null) {
    return true;
  }
  try {
    const lowest = JSON.parse(setting) as Record<string, unknown>;
    const atLeast = (version: string | undefined, launcher: string): boolean => {
      const minimum = lowest[launcher];
      return typeof minimum === 'string' && version !== undefined && compareVersions(version, minimum) >= 0;
    };
    const sbrw = headers['x-useragent'];
    if (typeof sbrw === 'string') {
      const version = sbrw.split(' ')[1];
      if (sbrw.startsWith('LegacyLauncher')) {
        return atLeast(version, 'legacy');
      }
      return sbrw.startsWith('GameLauncherReborn') && atLeast(version, 'sbrw');
    }
    const electron = headers['user-agent'];
    return electron !== undefined && atLeast(electron.split('/')[1], 'electron');
  } catch {
    return false;
  }
}

/** Java's LaunchFilter, without its storing of the hardware id: that waits for a successful login. */
@Injectable()
export class LauncherCheck implements CanActivate {
  constructor(private readonly parameters: ParameterService) {}

  canActivate(context: ExecutionContext): boolean {
    const { headers } = context.switchToHttp().getRequest<Request>();
    const enabled = this.parameters.getBoolParam('ENABLE_WHITELISTED_LAUNCHERS_ONLY');
    const setting = this.parameters.getStrParam('WHITELISTED_LAUNCHERS_ONLY');
    if (!isLauncherAllowed(headers, enabled, setting)) {
      throw new StatusReply(401, 'LoginStatusVO', { UserId: 0, LoginToken: '', Description: REFUSAL });
    }
    return true;
  }
}
