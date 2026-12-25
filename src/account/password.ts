import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { StatusReply } from '../common/http.js';

const PREFIX = 'scrypt$16384$8$1$';
const OPTIONS = { N: 16384, r: 8, p: 1 };
const SALT_BYTES = 16;
const HASH_BYTES = 64;
const MAX_RUNNING = 2;
const MAX_WAITING = 32;

/** scrypt is heavy and anyone can ask for it, so only two run at once and a short queue waits. */
@Injectable()
export class PasswordService {
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const hash = await this.derive(password, salt);
    return `${PREFIX}${salt.toString('base64')}$${hash.toString('base64')}`;
  }

  /** stored null: an unknown user. The hash is computed all the same, so that the time tells nothing. */
  async verify(password: string, stored: string | null): Promise<boolean> {
    const [salt, hash] = stored?.startsWith(PREFIX) ? stored.slice(PREFIX.length).split('$') : [];
    const expected = Buffer.from(hash ?? '', 'base64');
    const actual = await this.derive(password, Buffer.from(salt ?? '', 'base64'));
    return expected.length === HASH_BYTES && timingSafeEqual(actual, expected);
  }

  private async derive(password: string, salt: Buffer): Promise<Buffer> {
    await this.acquire();
    try {
      return await new Promise<Buffer>((resolve, reject) => {
        scrypt(password, salt, HASH_BYTES, OPTIONS, (error, key) => (error ? reject(error) : resolve(key)));
      });
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.running < MAX_RUNNING) {
      this.running += 1;
      return Promise.resolve();
    }
    if (this.waiting.length >= MAX_WAITING) {
      return Promise.reject(new StatusReply(503));
    }
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  /** The slot goes straight to the next in line. */
  private release(): void {
    const next = this.waiting.shift();
    if (next) {
      next();
    } else {
      this.running -= 1;
    }
  }
}
