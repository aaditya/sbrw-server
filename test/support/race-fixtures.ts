import type { Persona } from '../../src/database/schemas/persona.js';
import type { TestApp } from './test-app.js';

let count = 0;

/** A driver at level 10 with a car, as the reward examples of the plan have it. */
export async function insertRacer(server: TestApp, values: Partial<Persona> = {}) {
  const user = await server.signUp();
  const persona = await server.db.insert(server.db.personas, {
    userId: user.userId,
    name: `RACER${++count}`,
    level: 10,
    repAtCurrentLevel: 14_000,
    cash: 100,
    ...values,
  });
  const car = await server.db.insert(server.db.cars, { personaId: persona._id, durability: 100, heat: 1 });
  return { persona, car, user };
}

export async function setParameters(server: TestApp, values: Record<string, string>): Promise<void> {
  for (const [name, value] of Object.entries(values)) {
    await server.db.parameters.updateOne({ _id: name }, { $set: { value } }, { upsert: true });
  }
}
