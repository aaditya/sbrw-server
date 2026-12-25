// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core

/**
 * A draw by weight. A missing weight counts as 1/n. An item without a positive weight is never drawn, unless none
 * has one: then it is the first.
 */
export function pickWeighted<T>(
  items: readonly T[],
  weightOf: (item: T) => number | null,
  random: () => number = Math.random,
): T {
  if (items.length === 0) {
    throw new Error('Nothing to draw from');
  }
  const weighted = items
    .map((item) => ({ item, weight: weightOf(item) ?? 1 / items.length }))
    .filter(({ weight }) => weight > 0);
  let rest = random() * weighted.reduce((sum, { weight }) => sum + weight, 0);
  for (const { item, weight } of weighted) {
    rest -= weight;
    if (rest <= 0) {
      return item;
    }
  }
  // Rounding can leave a rest after the last one.
  return (weighted.at(-1)?.item ?? items[0]) as T;
}
