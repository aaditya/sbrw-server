// Where this server's data differs from the dump of the Java server. convert-seed.mjs applies it.
const DEALER = 'NFSW_NA_EP_PRESET_RIDES_ALL_Category';
const CASH_PER_BOOST = 100;
/** No car of the dealer needs a higher level. */
const MAX_CAR_LEVEL = 2;

/** Per finishing place: the chance that a performance part has 1, 2, 3, 4 and 5 stars. */
const PART_STARS = {
  performance_distribution_rank1: [0, 0.25, 0.3, 0.25, 0.2],
  performance_distribution_rank2: [0, 0.35, 0.3, 0.22, 0.13],
  performance_distribution_rank3: [0, 0.45, 0.3, 0.17, 0.08],
  performance_distribution_rank4: [0, 0.55, 0.28, 0.13, 0.04],
};

/** Changes the rows of products.json and basketDefinitions.json. */
export function changeShop(products, basketDefinitions) {
  // The McLaren F1 is a switched-off offer of one day in the dump.
  Object.assign(products.find((product) => product.productId === 'SRV-CAR56'), {
    enabled: true,
    categoryName: DEALER,
    durationMinute: 0,
    price: 7_000_000,
    resalePrice: 3_500_000,
    secondaryIcon: '',
  });

  for (const product of products) {
    if (product.categoryName === DEALER && product.productType === 'PRESETCAR') {
      product.level = Math.min(product.level, MAX_CAR_LEVEL);
    }
  }

  // Every cash car of the dealer is sold for boost as well, as a second product.
  const definitions = new Map(basketDefinitions.map((definition) => [definition._id, definition]));
  const cars = products
    .filter(({ categoryName, productType }) => categoryName === DEALER && productType === 'PRESETCAR')
    .filter(({ enabled, currency, price }) => enabled && currency === 'CASH' && price > 0)
    .sort((a, b) => a._id - b._id);
  let id = Math.max(...products.map((product) => product._id));
  for (const car of cars) {
    const productId = `${car.productId}-BOOST`;
    products.push({
      ...car,
      // Higher than every id of the dump: of a doubled hash the lowest id wins. The hash has to stay, because
      // the game knows the car by it and leaves out products with a hash it does not know.
      _id: ++id,
      productId,
      entitlementTag: `${car.entitlementTag}_BOOST`,
      currency: '_NS',
      price: Math.ceil(car.price / CASH_PER_BOOST),
      isDropable: false,
      dropWeight: 0,
    });
    basketDefinitions.push({ ...definitions.get(car.productId), _id: productId });
  }
}

/** New drivers start at level 1. Changes the rows of parameters.json. */
export function changeParameters(parameters) {
  parameters.find(({ _id }) => _id === 'STARTING_LEVEL_NUMBER').value = '1';
}

/** Makes good performance parts likelier. Changes the rows of rewardTables.json. */
export function changeRewards(rewardTables) {
  for (const { name, items } of rewardTables) {
    const stars = PART_STARS[name];
    if (stars) {
      items.forEach((item, index) => (item.dropWeight = stars[index]));
      continue;
    }
    // A race gives a part twice as often, but at most half the time, at the cost of its power-ups.
    const part = items.find((item) => item.script.includes("'performance_distribution_rank"));
    const powerups = items.find((item) => item.script.includes("'powerups_event'"));
    if (part && powerups) {
      const more = Math.max(0, Math.min(part.dropWeight, 0.5 - part.dropWeight, powerups.dropWeight));
      part.dropWeight = round(part.dropWeight + more);
      powerups.dropWeight = round(powerups.dropWeight - more);
    }
  }
}

function round(weight) {
  return Math.round(weight * 10_000) / 10_000;
}
