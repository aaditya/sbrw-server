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

interface Try {
  readonly at: number;
}

/** A counted try: it stays counted unless it is given back. */
export interface Attempt {
  /** The password was not checked. */
  giveBack(): void;
  /** The password was right. */
  succeed(): void;
}

/**
 * The failed tries of each key in the last hour, for at most MAX_KEYS keys. A full table drops the key with the fewest
 * tries, so a flood of new keys does not push out those that are near their limit, and a new key is never turned away.
 */
class Failures {
  private readonly tries = new Map<string, Try[]>();
  /** The keys by their number of tries, each set roughly with the longest untouched first. */
  private readonly byCount: Set<string>[];

  constructor(private readonly limit: number) {
    this.byCount = Array.from({ length: limit + 1 }, () => new Set<string>());
  }

  get size(): number {
    return this.tries.size;
  }

  full(key: string, now: number): boolean {
    const all = this.tries.get(key) ?? [];
    const live = all.filter((one) => one.at > now - HOUR);
    if (live.length < all.length) {
      this.put(key, all.length, live);
    }
    return live.length >= this.limit;
  }

  add(key: string, added: Try): void {
    this.dropExpired(added.at);
    const all = this.tries.get(key) ?? [];
    if (all.length === 0 && this.tries.size >= MAX_KEYS) {
      this.evict();
    }
    this.put(key, all.length, [...all, added]);
  }

  remove(key: string, removed: Try): void {
    const all = this.tries.get(key);
    if (all?.includes(removed)) {
      this.put(key, all.length, all.filter((one) => one !== removed));
    }
  }

  clear(key: string): void {
    this.put(key, this.tries.get(key)?.length ?? 0, []);
  }

  private put(key: string, countBefore: number, tries: Try[]): void {
    this.byCount[countBefore]!.delete(key);
    if (tries.length === 0) {
      this.tries.delete(key);
      return;
    }
    this.tries.set(key, tries);
    this.byCount[tries.length]!.add(key);
  }

  /** Looks only at the oldest of each count, so the cost does not grow with the table. */
  private dropExpired(now: number): void {
    for (const keys of this.byCount) {
      for (const key of keys) {
        if (this.tries.get(key)!.at(-1)!.at > now - HOUR) {
          break;
        }
        this.clear(key);
      }
    }
  }

  private evict(): void {
    const [oldest] = this.byCount.find((keys) => keys.size > 0)!;
    this.clear(oldest!);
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
    const counted: Try = { at: now };
    this.accounts.add(allowance, counted);
    if (byAddress) {
      this.addresses.add(address, counted);
    }
    const giveBack = (): void => {
      this.accounts.remove(allowance, counted);
      this.addresses.remove(address, counted);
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
