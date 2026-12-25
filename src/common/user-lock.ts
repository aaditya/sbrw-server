import { Injectable } from '@nestjs/common';

const ignore = (): void => {};

/** Runs the tasks of one user one after another. It replaces the database locks of the Java server. Not re-entrant. */
@Injectable()
export class UserLock {
  private readonly tails = new Map<number, Promise<void>>();

  run<T>(userId: number, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(userId) ?? Promise.resolve();
    const result = previous.then(() => task());
    const tail: Promise<void> = result.then(ignore, ignore).then(() => {
      if (this.tails.get(userId) === tail) {
        this.tails.delete(userId);
      }
    });
    this.tails.set(userId, tail);
    return result;
  }
}
