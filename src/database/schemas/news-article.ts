import { defineSchema, nullableNum, nullableText, num, numberId, requiredDate } from '../schema-options.js';

/** Java's NewsArticleType: name to the number the client gets. */
export const NewsArticleType = {
  NullNews: 0,
  FriendRequestReceived: 1,
  FriendLeveledUp: 2,
  TopSpeedEclipsed: 3,
  LongestPursuitEclipsed: 4,
  TotalCostToStateEclipsed: 5,
  WelcomeMessage: 6,
  AutoRejectedFriendRequest: 7,
  DynamicNews: 9,
  RareItemWonLuckyDraw: 10,
  RareItemWonCardPack: 11,
  RepAmplifierExpiring: 12,
  RepAmplifierExpired: 13,
  CashAmplifierExpiring: 14,
  CashAmplifierExpired: 15,
  CarRentalExpired: 16,
  CarInsuranceExpiring: 17,
  CarInsuranceExpired: 18,
  UnopenedGift: 19,
  RareItemWonStreak: 20,
  StreakMilestone: 21,
  CarClassChanged: 22,
  ReferralBoostGiftAwarded: 23,
} as const;

/** Java's NewsArticleFilters: name to its mask. */
export const NewsArticleFilters = {
  None: 0,
  Me: 1,
  Friends: 2,
  System: 4,
  Item_Count: 6,
  Crew: 8,
  All: 2147483647,
} as const;

export interface NewsArticle {
  _id: number;
  personaId: number | null;
  referencedPersonaId: number | null;
  type: string | null;
  filters: string | null;
  parameters: string | null;
  shortHALId: string | null;
  longHALId: string | null;
  iconType: number;
  sticky: number;
  timestamp: Date;
}

export const newsArticleSchema = defineSchema<NewsArticle>(
  {
    _id: numberId,
    personaId: nullableNum,
    referencedPersonaId: nullableNum,
    type: nullableText,
    filters: nullableText,
    parameters: nullableText,
    shortHALId: nullableText,
    longHALId: nullableText,
    iconType: num,
    sticky: num,
    timestamp: requiredDate,
  },
  [[{ personaId: 1 }], [{ referencedPersonaId: 1 }]],
);
