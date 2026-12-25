import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { limitKey } from '../common/connection-limit.js';
import { AppConfig } from '../config/config.js';

const HOUR = 3_600_000;
const PER_ACCOUNT = 5;
const PER_ADDRESS = 20;
const MAX_KEYS = 100_000;
const MAX_KNOWN_ADDRESSES = 10;

/** A counted try: it stays counted unless it is given back. */
export interface Attempt {
  /** The password was not checked. */
  giveBack(): void;
  /** The password was right. */
  succeed(): void;
}

/**
 * The times of the failed tries of each key in the last hour, for at most MAX_KEYS keys, ordered by their last try. A
 * full table drops the longest untried key, and a new key is never turned away.
 */
class Failures {
  private readonly tries = new Map<string, number[]>();

  constructor(private readonly limit: number) {}

  get size(): number {
    return this.tries.size;
  }

  full(key: string, now: number): boolean {
    return this.live(key, now).length >= this.limit;
  }

  add(key: string, at: number): void {
    this.dropExpired(at);
    const tries = [...this.live(key, at), at];
    // Deleted first, so that setting it puts it at the end.
    this.tries.delete(key);
    if (this.tries.size >= MAX_KEYS) {
      const [oldest] = this.tries.keys();
      this.tries.delete(oldest!);
    }
    this.tries.set(key, tries);
  }

  /** Takes out one try of this time. */
  remove(key: string, at: number): void {
    const tries = this.tries.get(key);
    const index = tries?.indexOf(at) ?? -1;
    if (index < 0) {
      return;
    }
    tries!.splice(index, 1);
    if (tries!.length === 0) {
      this.tries.delete(key);
    }
  }

  clear(key: string): void {
    this.tries.delete(key);
  }

  private live(key: string, now: number): number[] {
    return this.tries.get(key)?.filter((at) => at > now - HOUR) ?? [];
  }

  /** Stops at the first key that is still live, so the cost does not grow with the table. */
  private dropExpired(now: number): void {
    for (const [key, tries] of this.tries) {
      if (tries.at(-1)! > now - HOUR) {
        break;
      }
      this.tries.delete(key);
    }
  }
}

/** Limits the failed logins per account and per address. All in memory: a restart forgets it. */
@Injectable()
export class LoginLimitService {
  private readonly accounts = new Failures(PER_ACCOUNT);
  private readonly addresses = new Failures(PER_ADDRESS);
  /** The addresses that logged in to an account since the start, the longest unused account first. */
  private readonly known = new Map<string, Set<string>>();

  constructor(
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  /** The number of keys with failed tries. */
  get size(): number {
    return this.accounts.size + this.addresses.size;
  }

  /**
   * Counts a try before its password is checked, so that tries at the same time cannot pass the limit. null: a limit is
   * reached. registeredFrom is null for an unknown account, which is otherwise counted as a known one is.
   */
  reserve(email: string, ip: string, registeredFrom: string | null): Attempt | null {
    const now = this.clock.now().getTime();
    const account = accountKey(email);
    const address = limitKey(ip);
    const own =
      this.known.get(account)?.has(address) === true ||
      (registeredFrom !== null && limitKey(registeredFrom) === address);
    const allowance = own ? `${account} ${address}` : account;
    // Behind a reverse proxy all players have one address: the setting that says so turns this off too.
    const byAddress = this.config.maxConnectionsPerIp > 0;
    if (this.accounts.full(allowance, now) || (byAddress && this.addresses.full(address, now))) {
      return null;
    }
    this.accounts.add(allowance, now);
    if (byAddress) {
      this.addresses.add(address, now);
    }
    const giveBack = (): void => {
      this.accounts.remove(allowance, now);
      this.addresses.remove(address, now);
    };
    return {
      giveBack,
      succeed: () => {
        giveBack();
        if (own) {
          this.accounts.clear(allowance);
        }
      },
    };
  }

  /** After a login: the address gets its own allowance for this account. */
  remember(email: string, ip: string): void {
    const account = accountKey(email);
    const address = limitKey(ip);
    const addresses = this.known.get(account) ?? new Set<string>();
    addresses.delete(address);
    addresses.add(address);
    if (addresses.size > MAX_KNOWN_ADDRESSES) {
      const [oldest] = addresses;
      addresses.delete(oldest!);
    }
    this.known.delete(account);
    this.known.set(account, addresses);
    if (this.known.size > MAX_KEYS) {
      const [oldest] = this.known.keys();
      this.known.delete(oldest!);
    }
  }

  /** Clears all allowances of the account. */
  clear(email: string, registeredFrom: string | null): void {
    const account = accountKey(email);
    const addresses = [...(this.known.get(account) ?? [])];
    if (registeredFrom !== null) {
      addresses.push(limitKey(registeredFrom));
    }
    this.accounts.clear(account);
    for (const address of addresses) {
      this.accounts.clear(`${account} ${address}`);
    }
  }
}

/** A hash, because anyone can send an email of any length. */
function accountKey(email: string): string {
  return createHash('sha256').update(email.toLowerCase()).digest('base64');
}
