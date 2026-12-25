import { defineSchema, num, numberId } from '../schema-options.js';

export interface OnlineUsers {
  /** Unix seconds: never taken from nextId. */
  _id: number;
  numberOfOnline: number;
  numberOfRegistered: number;
}

export const onlineUsersSchema = defineSchema<OnlineUsers>({
  _id: numberId,
  numberOfOnline: num,
  numberOfRegistered: num,
});
