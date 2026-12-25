import { Injectable } from '@nestjs/common';
import { StatusReply } from './http.js';

export const MAX_WAITING_PER_USER = 20;

const ignore = (): void => {};

/** Runs the tasks of one user one after another. It replaces the database locks of the Java server. Not re-entrant. */
@Injectable()
export class UserLock {
  private readonly tails = new Map<number, Promise<void>>();
  /** The task that runs and those that wait for it. */
  private readonly held = new Map<number, number>();

  run<T>(userId: number, task: () => Promise<T>): Promise<T> {
    const held = this.held.get(userId) ?? 0;
    if (held > MAX_WAITING_PER_USER) {
      return Promise.reject(new StatusReply(503));
    }
    this.held.set(userId, held + 1);
    const previous = this.tails.get(userId) ?? Promise.resolve();
    const result = previous.then(() => task());
    const tail: Promise<void> = result.then(ignore, ignore).then(() => {
      const left = this.held.get(userId)! - 1;
      if (left > 0) {
        this.held.set(userId, left);
        return;
      }
      this.held.delete(userId);
      this.tails.delete(userId);
    });
    this.tails.set(userId, tail);
    return result;
  }
}
