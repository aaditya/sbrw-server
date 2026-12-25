// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core

const DECKS = ['LD_CARD_SPECIAL_GOLD', 'LD_CARD_GOLD', 'LD_CARD_SILVER', 'LD_CARD_BRONZE'];

export const CardDecks = {
  forRank(rank: number): string {
    return DECKS[rank] ?? 'LD_CARD_BLUE';
  },
};
