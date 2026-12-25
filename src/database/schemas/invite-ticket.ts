import { defineSchema, nullableNum, nullableText, numberId } from '../schema-options.js';

export interface InviteTicket {
  _id: number;
  ticket: string | null;
  discordName: string | null;
  userId: number | null;
}

export const inviteTicketSchema = defineSchema<InviteTicket>(
  { _id: numberId, ticket: nullableText, discordName: nullableText, userId: nullableNum },
  [[{ ticket: 1 }], [{ discordName: 1 }]],
);
