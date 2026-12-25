import { defineSchema, num, numberId, requiredNum } from '../schema-options.js';

export interface Inventory {
  _id: number;
  personaId: number;
  performancePartsCapacity: number;
  performancePartsUsedSlotCount: number;
  skillModPartsCapacity: number;
  skillModPartsUsedSlotCount: number;
  visualPartsCapacity: number;
  visualPartsUsedSlotCount: number;
}

export const inventorySchema = defineSchema<Inventory>(
  {
    _id: numberId,
    personaId: requiredNum,
    performancePartsCapacity: num,
    performancePartsUsedSlotCount: num,
    skillModPartsCapacity: num,
    skillModPartsUsedSlotCount: num,
    visualPartsCapacity: num,
    visualPartsUsedSlotCount: num,
  },
  [[{ personaId: 1 }, { unique: true }]],
);
