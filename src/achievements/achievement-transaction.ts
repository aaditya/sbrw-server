// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core

/** What happened to one driver, collected per achievement category until it is committed. */
export class AchievementTransaction {
  readonly entries = new Map<string, Record<string, unknown>[]>();
  private committed = false;

  constructor(readonly personaId: number) {}

  get isCommitted(): boolean {
    return this.committed;
  }

  add(category: string, parameters: Record<string, unknown>): void {
    if (this.committed) {
      throw new Error('add() is not permitted for committed transactions.');
    }
    const entries = this.entries.get(category);
    if (entries) {
      entries.push(parameters);
    } else {
      this.entries.set(category, [parameters]);
    }
  }

  markCommitted(): void {
    if (this.committed) {
      throw new Error('Attempted to commit the same transaction more than once!');
    }
    this.committed = true;
  }

  clear(): void {
    if (!this.committed) {
      throw new Error('Non-committed transactions cannot be cleared');
    }
    this.entries.clear();
  }
}
