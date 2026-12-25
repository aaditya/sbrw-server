import { defineSchema, nullableNum, nullableText, numberId } from '../schema-options.js';

export interface ChatRoom {
  _id: number;
  longName: string | null;
  shortName: string | null;
  amount: number | null;
}

export const chatRoomSchema = defineSchema<ChatRoom>({
  _id: numberId,
  longName: nullableText,
  shortName: nullableText,
  amount: nullableNum,
});
