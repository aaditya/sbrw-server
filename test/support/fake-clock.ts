import { Clock } from '../../src/common/clock.js';

interface Pending {
  readonly due: number;
  readonly fire: () => Promise<void>;
}

/** Time stands still until the test calls advance(). */
export class FakeClock extends Clock {
  private readonly pending = new Map<number, Pending>();
  private current: number;

  constructor(start: Date = new Date('2026-01-15T12:00:00.000Z')) {
    super();
    this.current = start.getTime();
  }

  override now(): Date {
    return new Date(this.current);
  }

  /** Runs the timers that fall due, in order of time, awaiting each. */
  async advance(ms: number): Promise<void> {
    const target = this.current + ms;
    for (;;) {
      const next = [...this.pending].sort(([, a], [, b]) => a.due - b.due)[0];
      if (next === undefined || next[1].due > target) {
        break;
      }
      const [id, timer] = next;
      this.pending.delete(id);
      this.current = timer.due;
      await timer.fire();
    }
    this.current = target;
  }

  protected override arm(id: number, ms: number, fire: () => Promise<void>): void {
    this.pending.set(id, { due: this.current + ms, fire });
  }

  protected override disarm(id: number): void {
    this.pending.delete(id);
  }
}
