import { defineSchema, numberId, requiredNum } from '../schema-options.js';

export interface SocialRelationship {
  _id: number;
  userId: number;
  remoteUserId: number;
  remotePersonaId: number;
  status: number;
}

export const socialRelationshipSchema = defineSchema<SocialRelationship>(
  {
    _id: numberId,
    userId: requiredNum,
    remoteUserId: requiredNum,
    remotePersonaId: requiredNum,
    status: requiredNum,
  },
  [
    [{ userId: 1, status: 1 }],
    [{ remoteUserId: 1, status: 1 }],
    [{ userId: 1, remoteUserId: 1 }, { unique: true }],
    [{ remotePersonaId: 1 }],
  ],
);
