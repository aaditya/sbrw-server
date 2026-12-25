// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { ParameterService } from '../account/parameter.service.js';
import { Db } from '../database/db.service.js';
import type { Persona } from '../database/schemas/persona.js';
import type { User } from '../database/schemas/user.js';

@Injectable()
export class WalletService {
  constructor(
    private readonly db: Db,
    private readonly parameters: ParameterService,
  ) {}

  /**
   * Adds to cash and boost in one atomic update; negative amounts are debits. Null: a debit is not covered (or
   * there is no such driver) and nothing changed. Cash gained stops at the user's maximum.
   */
  async change(personaId: number, { cash = 0, boost = 0 }: { cash?: number; boost?: number }): Promise<Persona | null> {
    if (!Number.isFinite(cash) || !Number.isFinite(boost)) {
      throw new Error(`Not an amount of money: cash ${cash}, boost ${boost}`);
    }
    let newCash: object = { $add: ['$cash', cash] };
    if (cash > 0) {
      const max = await this.maxCash(personaId);
      // A balance already above the maximum is never lowered by a gain.
      newCash = { $max: ['$cash', { $min: [max, newCash] }] };
    }
    return this.db.personas
      .findOneAndUpdate(
        {
          _id: personaId,
          ...(cash < 0 && { cash: { $gte: -cash } }),
          ...(boost < 0 && { boost: { $gte: -boost } }),
        },
        [{ $set: { cash: newCash, boost: { $add: ['$boost', boost] } } }],
        { returnDocument: 'after', updatePipeline: true },
      )
      .lean<Persona>();
  }

  /** Gives back what a debit took, also to a balance above the maximum, which a gain would not restore. */
  async refund(personaId: number, { cash = 0, boost = 0 }: { cash?: number; boost?: number }): Promise<void> {
    await this.db.personas.updateOne({ _id: personaId }, { $inc: { cash, boost } });
  }

  private async maxCash(personaId: number): Promise<number> {
    const persona = await this.db.personas.findById(personaId, { userId: 1 }).lean<Persona>();
    const user = persona && (await this.db.users.findById(persona.userId).lean<User>());
    // Without a user the update below finds no driver or the free maximum applies.
    return this.parameters.getMaxCash(user ?? ({ premium: false } as User));
  }
}
