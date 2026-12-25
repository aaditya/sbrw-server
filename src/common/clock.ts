import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';

export interface TimerHandle {
  readonly id: number;
}

type Task = () => void | Promise<void>;

@Injectable()
export class Clock implements OnModuleDestroy {
  private readonly logger = new Logger('Clock');
  private readonly active = new Set<number>();
  private readonly timeouts = new Map<number, NodeJS.Timeout>();
  private lastId = 0;

  now(): Date {
    return new Date();
  }

  setTimeout(task: Task, ms: number): TimerHandle {
    const id = this.newTimer();
    this.arm(id, ms, async () => {
      this.active.delete(id);
      await this.runSafely(task);
    });
    return { id };
  }

  /** The next run is scheduled when the last one has finished, so it never overlaps itself. */
  setInterval(task: Task, ms: number): TimerHandle {
    const id = this.newTimer();
    const fire = async (): Promise<void> => {
      await this.runSafely(task);
      if (this.active.has(id)) {
        this.arm(id, ms, fire);
      }
    };
    this.arm(id, ms, fire);
    return { id };
  }

  clear(handle: TimerHandle | null | undefined): void {
    if (handle) {
      this.active.delete(handle.id);
      this.disarm(handle.id);
    }
  }

  onModuleDestroy(): void {
    for (const id of this.active) {
      this.clear({ id });
    }
  }

  protected arm(id: number, ms: number, fire: () => Promise<void>): void {
    this.timeouts.set(
      id,
      setTimeout(() => {
        this.timeouts.delete(id);
        void fire();
      }, ms),
    );
  }

  protected disarm(id: number): void {
    clearTimeout(this.timeouts.get(id));
    this.timeouts.delete(id);
  }

  private newTimer(): number {
    this.lastId += 1;
    this.active.add(this.lastId);
    return this.lastId;
  }

  private async runSafely(task: Task): Promise<void> {
    try {
      await task();
    } catch (error) {
      this.logger.error('A timer task failed', error instanceof Error ? error.stack : String(error));
    }
  }
}
