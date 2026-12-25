import { resolve } from 'node:path';
import { StartupError } from '../common/startup-error.js';

const MIN_ADMIN_TOKEN_LENGTH = 16;

export class AppConfig {
  readonly mongoUri: string;
  /** 0 = any free port (tests), for every port here. */
  readonly port: number;
  readonly publicHost: string;
  readonly xmppPort: number;
  readonly freeroamPort: number;
  readonly racePort: number;
  /** HTTP connections one address may have open at once; 0 = no limit. */
  readonly maxConnectionsPerIp: number;
  readonly adminToken: string | null;
  readonly smtpUrl: string | null;
  readonly mailFrom: string | null;
  /** Absolute path of ./data, created by whoever writes in it. */
  readonly dataDir: string;

  constructor(values: AppConfig) {
    this.mongoUri = values.mongoUri;
    this.port = values.port;
    this.publicHost = values.publicHost;
    this.xmppPort = values.xmppPort;
    this.freeroamPort = values.freeroamPort;
    this.racePort = values.racePort;
    this.maxConnectionsPerIp = values.maxConnectionsPerIp;
    this.adminToken = values.adminToken;
    this.smtpUrl = values.smtpUrl;
    this.mailFrom = values.mailFrom;
    this.dataDir = values.dataDir;
  }
}

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const text = (name: string): string | null => env[name] || null;
  const port = (name: string, fallback: number): number => {
    const value = text(name);
    if (value === null) {
      return fallback;
    }
    if (!/^\d+$/.test(value) || Number(value) > 65535) {
      throw new StartupError(`${name} must be a port number from 0 to 65535`);
    }
    return Number(value);
  };

  const count = (name: string, fallback: number): number => {
    const value = text(name);
    if (value === null) {
      return fallback;
    }
    if (!/^\d+$/.test(value)) {
      throw new StartupError(`${name} must be a whole number, 0 or more`);
    }
    return Number(value);
  };

  const mongoUri = text('MONGO_URI');
  if (mongoUri === null) {
    throw new StartupError('MONGO_URI is not set: put it in .env, for example MONGO_URI=mongodb://127.0.0.1:27017/sbrw');
  }
  const adminToken = text('ADMIN_TOKEN');
  // Anyone can send guesses, so a short token is as good as none.
  if (adminToken !== null && adminToken.length < MIN_ADMIN_TOKEN_LENGTH) {
    throw new StartupError(`ADMIN_TOKEN must have at least ${MIN_ADMIN_TOKEN_LENGTH} characters`);
  }
  const publicHost = text('PUBLIC_HOST') ?? '127.0.0.1';
  // It is put into URLs and sent to the game, which takes no IPv6 address.
  if (/[/:\s]/.test(publicHost)) {
    throw new StartupError('PUBLIC_HOST must be a host name or IPv4 address, without http://, port or path');
  }
  return new AppConfig({
    mongoUri,
    port: port('PORT', 8680),
    publicHost,
    xmppPort: port('XMPP_PORT', 5222),
    freeroamPort: port('FREEROAM_PORT', 9999),
    racePort: port('RACE_PORT', 9998),
    maxConnectionsPerIp: count('MAX_CONNECTIONS_PER_IP', 50),
    adminToken,
    smtpUrl: text('SMTP_URL'),
    mailFrom: text('MAIL_FROM'),
    dataDir: resolve('data'),
  });
}
