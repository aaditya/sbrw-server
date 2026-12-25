import { Injectable } from '@nestjs/common';
import { StartupError } from '../common/startup-error.js';
import type { Persona } from '../database/schemas/persona.js';

type Task<A extends unknown[]> = (...args: A) => Promise<void>;

/** The tasks of one hook, awaited in the order they were registered. */
class Hook<A extends unknown[]> {
  readonly tasks: Task<A>[] = [];

  async run(...args: A): Promise<void> {
    for (const task of this.tasks) {
      await task(...args);
    }
  }
}

/** What the other areas do when something happens to a driver, so that account never imports them. */
@Injectable()
export class AccountHooks {
  private readonly created = new Hook<[Persona]>();
  private readonly login = new Hook<[Persona]>();
  private readonly logout = new Hook<[number]>();
  private readonly deleted = new Hook<[number]>();
  private readonly password = new Hook<[number, string]>();
  private readonly reset = new Hook<[number]>();
  private onlineSource: (() => number) | null = null;

  onPersonaCreated(task: Task<[Persona]>): void {
    this.created.tasks.push(task);
  }

  onPersonaLogin(task: Task<[Persona]>): void {
    this.login.tasks.push(task);
  }

  onPersonaLogout(task: Task<[number]>): void {
    this.logout.tasks.push(task);
  }

  onPersonaDeleted(task: Task<[number]>): void {
    this.deleted.tasks.push(task);
  }

  onPersonaPassword(task: Task<[number, string]>): void {
    this.password.tasks.push(task);
  }

  /** The owner of the driver has set a new password: whoever had the old one must be gone. */
  onPasswordReset(task: Task<[number]>): void {
    this.reset.tasks.push(task);
  }

  countOnlineUsers(source: () => number): void {
    this.onlineSource = source;
  }

  personaCreated(persona: Persona): Promise<void> {
    return this.created.run(persona);
  }

  personaLogin(persona: Persona): Promise<void> {
    return this.login.run(persona);
  }

  personaLogout(personaId: number): Promise<void> {
    return this.logout.run(personaId);
  }

  personaDeleted(personaId: number): Promise<void> {
    return this.deleted.run(personaId);
  }

  personaPassword(personaId: number, password: string): Promise<void> {
    return this.password.run(personaId, password);
  }

  passwordReset(personaId: number): Promise<void> {
    return this.reset.run(personaId);
  }

  onlineUsers(): number {
    return this.onlineSource?.() ?? 0;
  }

  /** For the whole server: a hook without a listener is an area that was not wired in. */
  assertComplete(): void {
    const missing = this.missing();
    if (missing.length > 0) {
      throw new StartupError(`Nothing listens to the account hooks: ${missing.join(', ')}`);
    }
  }

  /** The hooks nobody has registered for. */
  missing(): string[] {
    const registered = {
      onPersonaCreated: this.created.tasks.length > 0,
      onPersonaLogin: this.login.tasks.length > 0,
      onPersonaLogout: this.logout.tasks.length > 0,
      onPersonaDeleted: this.deleted.tasks.length > 0,
      onPersonaPassword: this.password.tasks.length > 0,
      onPasswordReset: this.reset.tasks.length > 0,
      countOnlineUsers: this.onlineSource !== null,
    };
    return Object.entries(registered)
      .filter(([, present]) => !present)
      .map(([name]) => name);
  }
}
