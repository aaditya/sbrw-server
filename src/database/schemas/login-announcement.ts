import { defineSchema, nullableText, numberId } from '../schema-options.js';

export interface LoginAnnouncement {
  _id: number;
  imageUrl: string | null;
  type: string | null;
  target: string | null;
  context: string | null;
  language: string | null;
}

export const loginAnnouncementSchema = defineSchema<LoginAnnouncement>(
  {
    _id: numberId,
    imageUrl: nullableText,
    type: nullableText,
    target: nullableText,
    context: nullableText,
    language: nullableText,
  },
  [[{ language: 1 }]],
);
