# Area B pieces

- Item: `design: garage`. Plan: `/root/orch/plans/area-b.md` (section numbers below are the plan's). Rulings: `docs/design.md`; `/root/orch/plans/area-b.rulings.md` if it exists wins over the plan.
- Worktree `/home/user/wt/b`, branch `area-b`, base `claude/project-thread-40dvv4`. A's contract: `/root/orch/plans/contracts-a.md`; compare every A name when built.
- Before P1: A's foundation (A P1 to P6) is merged into `area-b`. Before P3: also A's P7 (cash). P2's script engine part needs nothing.
- Order: **P1, P2** -> **P3, P4, P5, P6** -> **P7, P9** -> **P8** -> **P10, P11** -> **P12**. Pieces in one group may run side by side.
- `tsc -p .` compiles the whole tree. Two builders in one worktree can trip over each other's half-written files; give each its own worktree or rerun.
- Every new source file starts with the header naming soapbox-race-core (GPL-3.0). Money is never compared outside `WalletService`.
- Unit tests build services by hand or test pure functions. e2e tests use `startTestApp({ seed: false, extra: [TestModule] })`, where `TestModule` is a small `@Module` in the test file listing just the providers needed, and `app.app.get(Service, { strict: false })`.
- `JAVA` = `/home/user/soapbox-race-core/src/main/java/com/soapboxrace/core`.
- Checks: `U(name)` = `cd /home/user/wt/b && /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/unit/<name>.test.js'`; `E(name)` = `cd /home/user/wt/b && TEST_MONGO_URI=mongodb://127.0.0.1:27117 /root/orch/bin/heavy.sh bash -c 'npx tsc -p . && node --test dist/test/e2e/<name>.test.js'`.

### P1 Pure helpers and test fixtures
files (exclusive): `src/garage/list-differences.ts`, `src/garage/pick-weighted.ts`, `src/garage/owned-car-converter.ts`, `test/support/garage-fixtures.ts`, `test/unit/garage-helpers.test.ts`
depends on: none (A P2, P3)
parallel: yes, beside P2
test first: `garage-helpers`
- differences: `[1,2]` to `[2,3]` with `===`: kept `[2]`, added `[3]`, removed `[1]`; first `[1]`, second `[1,1]`: nothing added; `VisualPartTrans` with the same `PartHash` and another `SlotHash` count as equal; paints that differ only in `Var` do not; a vinyl that differs only in `ScaleX` does not.
- `pickWeighted(['a','b','c'], w => ({a:1,b:0,c:3})[w], () => 0.5)` = `c` (4 * 0.5 = 2; 2 - 1 = 1; 1 - 0 = 1; 1 - 3 < 0). `random` 0 -> `a`. Null weights count as 1/n: `['a','b']`, both null, 0.75 -> `b`. All weights 0 -> the first. Random 0.9999999 with weights 0.1, 0.2 -> the last positive one. Empty list throws.
- `entity2Trans` of a car with one of each part: every field under its XML name (`TranX` from `tranx`, `IsFixed`), `CustomCar.Id` = car id, `ExpirationDate` left out when null. `trans2Entity` keeps the target's `ownershipType` (2.2 no. 8). Round trip of the parts gives equal arrays. Missing `Paints` gives `[]`.
do:
```ts
export function getDifferences<T>(first: readonly T[], second: readonly T[], equals: (a: T, b: T) => boolean): { kept: T[]; added: T[]; removed: T[] };
export const samePaint, sameVinyl, samePerformancePart, sameSkillModPart, sameVisualPart;   // visual: PartHash only; the rest: every field
export function pickWeighted<T>(items: readonly T[], weightOf: (item: T) => number | null, random: () => number = Math.random): T;
export function entity2Trans(car: Car): XmlInput<'OwnedCarTrans'>;
export function trans2Entity(trans: OwnedCarTrans, car: Partial<Car>): void;
export function details2NewEntity(trans: CustomCarTrans, car: Partial<Car>): void;   // the five part arrays
```
Fixtures: `insertPersona(db, values?)` (user and persona row; defaults cash 100000, boost 0, level 1), `insertProduct(db, values)`, `insertCar(db, personaId, values?)`.
check: U(garage-helpers)
done when: the check passes.

### P2 Script engine, bean views, contexts, transaction
files (exclusive): `src/achievements/scripting.service.ts`, `src/achievements/script-view.ts`, `src/achievements/achievement-contexts.ts`, `src/achievements/achievement-transaction.ts`, `test/unit/achievements-scripting.test.ts`
depends on: none (types from A P2, P3)
parallel: yes, beside P1
test first: `achievements-scripting`
- engine: `1 + a` with `{a: 2}` = 3; a syntax error, `missing.x` and `while (true) {}` (inside 1 s) throw; two scripts on one bindings object both see a changed binding; two bindings objects share nothing; `typeof process` = `undefined`; the same source is compiled once.
- view: `{ _id: 232 }`: `x.id == 232`; `{ Rank: 1 }`: `x.rank == 1`, `x.getRank() == 1`; `{ isPrivate: false }`: `getIsPrivate()`, `isPrivate`, `x.private` all false; nested `eventSession.getLobby().getIsPrivate()`; `lobby: null` -> `!!x.lobby` false; `getExpirationDate() == null` for null and for a missing field; an object's own function works and keeps `this`; assignment leaves the target unchanged; `Date` comes out as a `Date`.
- the real triggers, copied from 2.1: achievement 1 is true for mode 4, rank 1, class -405837480, public lobby; false for a private lobby, for no lobby, for rank 2. 67 is false for event 232; its value with current 3 is 4 for rank 1 and 0 for rank 2. 13 with trackLength 2.5 and fraction 1 = 4023.35.
- contexts: `commerceTypeVal` 0 for a car, 1 for a bundle; `typeVal` SKILLS 0, PERF 1, VINYLS 2, AFTERMARKET 3, PAINT 4; parts with rarity 3, 4, null: `countPerfPartsWithRating(3)` = 1, `(3, false)` = 2; `...AndType(3, 'PPART_ENGINE')` ignores case; `getPaintsAdded()` on a PERF context throws.
- transaction: add after commit throws; commit twice throws; clear before commit throws.
do: plan 3.3. `scriptView<T>(value: T): T`. `AchievementCommerceContext { commerceType, commerceTypeVal, carClassesEntity, productEntity }`; class `AchievementCustomizationContext` with the four count methods, `exact = true` by default (JAVA/bo/util); interfaces `AchievementEventContext { eventMode, eventModeInt, arbitrationPacket, eventSessionEntity }`, `AchievementProgressionContext { cash, rep, level, score, treasureStreak, levelChanged, scoreChanged, treasureStreakChanged, inEvent }`, `AchievementInventoryContext { inventoryItemEntity, event, eventVal }` (ADDED 0, QUANTITY_DECREASED 1, QUANTITY_INCREASED 2). `AchievementTransaction`: `personaId`, `entries: Map<string, Record<string, unknown>[]>`, `add`, `isCommitted`, `markCommitted`, `clear`.
check: U(achievements-scripting)
done when: the check passes.

### P3 Inventory
files (exclusive): `src/garage/inventory.service.ts`, `test/e2e/garage-inventory.test.ts`
depends on: P1 (A P7)
parallel: yes, beside P4, P5, P6
test first: `garage-inventory`
- `createInventory` with `STARTING_INVENTORY_ITEMS` `P0|15;AMP|1` and slots 100/150/200: two rows, `remainingUseCount` 15 and 1, the amplifier (10080 minutes) expires 7 days after `clock.now()`; `P0` without a count -> `EngineError(UnspecifiedError)`; `getInventory` twice creates one.
- add: perf part raises the used slots to 1; capacity 1 and used 1 -> `NotEnoughSpace` and no row; the same with `ignoreLimits` works; two adds at once on the last slot: one succeeds; unknown product -> `NoSuchEntitlementExists`; quantity -2 -> `EntitlementInvalidCount`; -1 takes `useCount`; resale 2500 with multiplier 0.5 -> 1250.
- stack: 15 + 15 = 30 in one row; 10 parallel stack adds of 1 all count.
- `decreaseItemCount` by hash, tag and row; at 0 the row goes and the slot is given back; missing tag -> `NoSuchEntitlementExists`.
- `removeItem`: all -> row gone, cash + `resellPrice` once; two at once pay once; 5 of 15 -> 10 left, no cash; 0 and 16 of 15 -> `EntitlementInvalidCount`; unknown tag -> `EntitlementNoSuchGroup`.
- `convertItemToItemTrans`: hash -537557654 -> `StringHash` `0xDFF5856A` (4294967296 - 537557654 = 3757409642); `VirtualItemType` lower case; date `YYYY-MM-DDTHH:mm:ss` in local time.
- job: after `advance(60000)` an expired row is gone, one without a date stays.
do: port `JAVA/bo/InventoryBO.java` with the signatures of 3.7 and the writes of 3.5. Also `takeItem(item: InventoryItem, quantity: number): Promise<void>`: removes without paying, used by `removeItem`, `decreaseItemCount` and P9. Slot fields by product type in one small table. `canInventoryHold(inventory, product)` stays a pure check on the row it gets; `addInventoryItem` decides with the conditional `$inc`. Copy `entitlementTag`, `hash`, `productType` into the row. `onModuleInit`: `accountHooks.onPersonaCreated(p => createInventory(p))`; `onApplicationBootstrap`: `clock.setInterval(deleteExpired, 60_000)`.
check: E(garage-inventory)
done when: the check passes.

### P4 Cars: class, damage, slots
files (exclusive): `src/garage/performance.service.ts`, `src/garage/car-damage.service.ts`, `src/garage/car-slot.service.ts`, `test/e2e/garage-cars.test.ts`
depends on: P1 (A P7)
parallel: yes, beside P3, P5, P6
test first: `garage-cars`, with the `car_classes` rows `200sx` and `scirocco` copied into the test
- class: the seven numbers of plan 3.6; an unknown physics hash changes nothing; an unknown part counts 0; one query for all parts.
- damage: 100 -> 95 in mode 4, 98 in mode 19; 3 -> 0 recalculates without parts (scirocco with the 2/2/0 part: 229 -> 213) and back to 100 with them (229); `ENABLE_CAR_DAMAGE` false, insurance in the inventory, another persona's car, a missing car -> 100 and no write.
- slots: `getPersonasCar` in `_id` order; a car with `carClassHash` 0 is recalculated and saved; `getDefaultCar` without cars = `{}`; job: an expired rental is gone after `advance(60000)`, a car without a date stays.
do: port `PerformanceBO`, `CarDamageBO`, `CarSlotBO`; signatures 3.7; `calcNewCarClass(car: Car, ignoreParts = car.durability === 0): Promise<void>` fills the row, the caller saves; every arithmetic step in `Math.fround`, the final parts through `toInt`. `updateDurability` does one `updateOne` with durability, and class and rating when they changed. The insurance check reads `db.inventoryItems` by `personaId` and `entitlementTag` `INSURANCE_AMPLIFIER`.
check: E(garage-cars)
done when: the check passes.

### P5 Products, drops, wallet
files (exclusive): `src/garage/product.service.ts`, `src/garage/drop.service.ts`, `src/garage/wallet.service.ts`, `test/e2e/garage-products.test.ts`, `test/e2e/garage-wallet.test.ts`
depends on: P1 (A P7)
parallel: yes, beside P3, P4, P6
test first:
- `garage-products`: `productsInCategory('store_powerups', 'powerup', id)` finds `STORE_POWERUPS`/`POWERUP`; level 1 does not see `minLevel` 2; a disabled one is never seen; a premium one only by a premium user; persona 0 = level 1, not premium. `getProductTransList`: nested `BundleItems` two levels deep, no `CategoryId`. `getCategories`: `Id` is the text of `id`, vinyls grouped under their category, without `Description`. `findByTraits({ type: 'visualpart' })` finds `VISUALPART`; undefined traits are ignored; disabled products are included, as Java. `findByHash` of a doubled hash gives the lowest `_id`. `getRandomDrop`: only droppable, enabled, weight > 0; none -> error. Lucky draw: hash 1 -> `VirtualItem` `c4ca4238a0b923820dcc509a6f75849b`, `WasSold` false.
- `garage-wallet`: 100 - 60 = 40; - 41 = null and still 40; 20 parallel - 10 on 100: ten succeed; + above the maximum stops there; + on a balance already above it leaves it; cash -10 and boost -1 with boost 0 = null and both unchanged; `NaN` throws.
do: `ProductService`: `findByProductId`, `findByEntitlementTag`, `findByHash` (`Promise<Product | null>`, sorted by `_id`), `findByTraits({ category, type, subType, rating })`, `productsInCategory`, `getProductTransList`, `getRandomDrop`, `getCategories(personaId): Promise<XmlInput<'ArrayOfCategoryTrans'>>`. Collation as in 2.2 no. 1. `DropService` ports `DropBO` (md5 from `node:crypto`). `WalletService.change` as in 3.5; it reads the user's maximum only for a positive cash change.
check: E(garage-products), E(garage-wallet)
done when: both pass.

### P6 Achievements
files (exclusive): `src/achievements/achievement.service.ts`, `test/e2e/achievements-commit.test.ts`, `test/e2e/achievements-packet.test.ts`
depends on: P1 (fixtures), P2 (A P7)
parallel: yes, beside P3, P4, P5
test first:
- `achievements-commit`, with the achievement and rank rows of 1, 15, 19, 20, 61 copied in: worked examples 1 and 2 of 3.4 (scores +4, 21 and 1; rank states exact); a rank already `RewardWaiting` gives no points again; the same win twice from 4: 5 then 6, points once; a private lobby changes nothing and writes no row; a trigger with a syntax error and a value of `NaN` are skipped, the others still count; `cash` of the persona changed between read and commit survives; `onAwarded` is called once per commit, also without progress, and its text for example 1 holds `AchievementDefinitionId` 1, `AchievementRankId` 1, `Points` 4, `Clip` `AchievementFlasherBase`; a second commit throws; `commitTransactionSafely` with a failing database call resolves.
- all 60 seeded triggers and values (`startTestApp({ seed: true })`) run on typical bindings without an error.
- `achievements-packet`: rank 1 `InProgress` and others `Locked` without progress; stored states and `AchievedOn` `2026-01-02T03:04:05` for 15:04:05; `0001-01-01T00:00:00` when not achieved; persona 0 -> `FailedSessionSecurityPolicy`. Rarity: 4 personas, 1 with the rank -> 0.25 after `advance(1_800_000)`, in the database and in `loadAll`; no personas -> no write. LOGIN hook commits a `LOGIN` entry.
do: port `JAVA/bo/AchievementBO.java` without `redeemReward`: `loadData`, `updateRankRarities`, `createTransaction`, `commitTransaction`, `commitTransactionSafely`, `loadAll`, `onAwarded`; rules in 3.4. Ranks sorted by `rank`; a persona's rank is found by `achievementRankId`. `loadData` runs in `onModuleInit` and must tolerate empty collections. Set `Clip`, `ClipLengthInSeconds` 5 by hand (Java field defaults). A comment says why the clock is 12-hour.
check: E(achievements-commit), E(achievements-packet)
done when: both pass.

### P7 Giving a car, amplifiers
files (exclusive): `src/garage/car-grant.service.ts`, `test/e2e/garage-car-grant.test.ts`
depends on: P3, P4, P6
parallel: yes, beside P9
test first: `garage-car-grant`, with the basket definition of `SRV-SCAR0` copied in
- `addCar`: name `scirocco`, 6 paints, rating 213, durability 100, heat 1, `resalePrice` of the product (62500), `ownershipType` `CustomizedCar`, `expirationDate` null; a COMMERCE entry with `commerceTypeVal` 0 is committed only if the car class exists.
- rental (1440 minutes): without a normal car -> `MissingRequiredEntitlements` and no row; with one: `RentalCar`, expires in a day, insurance added once, and a car with durability 0 is repaired **and** has its full rating again.
- `assertCarGrantable`: no basket definition, unreadable XML -> error.
- `canAddAmplifier` false when the tag is owned.
do: `assertCarGrantable(product, personaId): Promise<void>`, `addCar(product, persona): Promise<Car>`, `canAddAmplifier(personaId, tag): Promise<boolean>`, `addAmplifier(persona, product): Promise<void>`, from `JAVA/bo/BasketBO.java` (`addCar`, `getCar`, amplifiers). Compute class and rating before the insert, so the car is written once. Achievements through `commitTransactionSafely` (3.5).
check: E(garage-car-grant)
done when: the check passes.

### P8 Item rewards
files (exclusive): `src/garage/item-reward.ts`, `src/garage/item-reward.service.ts`, `test/e2e/garage-item-reward.test.ts`
depends on: P1, P2, P3, P5, P7
parallel: yes (nothing else is left to run beside it but P9)
test first: `garage-item-reward`
- each generator method of 2.1 once, on small data; `quantity(-2)` throws; `randomSelection` of two builders calls `build` on exactly one of them (count the calls); a weighted table with weights 0 and 1 always gives the second; `getCardPack` of an empty pack -> empty multi; an unknown tag, table or pack -> `EngineError(LuckyDrawCouldNotDrawProduct)` from `getRewards`; an empty table -> `LuckyDrawContextNotFoundOrEmpty` from `build()`.
- grant: cash 5000 -> +5000; a visual part goes in although the inventory is full; `rewardQuantityProduct('runflattires', 10)` stacks; a preset car arrives; a multi keeps the order; other product types are ignored.
- `rollRewards` changes nothing in the database; a rental for a persona without a normal car fails there.
- `convertRewards`: `LB_CASH,5000` with hash -429893590; `TITLE x10`, and plain `TITLE` for -1; order cash, items, cars; lists already in the result are kept.
- **the whole seed**: every script of `achievementRewards`, `cardPacks` and `rewardTables` rolls once without error for a persona that owns a normal car, except rewards 178, 180, 181 and table item 5251, which must fail.
do: port `ItemRewardBO` and `bo/util/ItemReward*.java`; builders lazy as in 3.3; `scriptToItem` accepts an `ItemRewardBase` or a `RewardBuilder`. Public: `getGenerator`, `rollRewards(persona, script): Promise<ItemRewardBase>` (evaluate, build, check that everything can be granted), `grantRewards(persona, reward): Promise<RewardedItemsContainer>`, `getRewards` = both, `convertRewards`. All draws use `pickWeighted` or `Math.random`. Any failure while rolling is logged with the script and becomes `LuckyDrawCouldNotDrawProduct`, fatal.
check: E(garage-item-reward)
done when: the check passes.

### P9 Commerce (customising the car)
files (exclusive): `src/garage/commerce.service.ts`, `test/e2e/garage-commerce.test.ts`
depends on: P1, P3, P4, P5, P6
parallel: yes, beside P7 and P8
test first: `garage-commerce`; persona with 100000 cash and a scirocco; part `SRV-PERF-2EB805EA` (hash 783812074, 16000, resale 4000, 2/2/0)
- add the part: cash 84000, rating 229; remove it: 88000, rating 213; wallets `CASH` and `BOOST` in the answer, `InvalidBasket` empty, `Status` `Success`.
- the part is in the inventory and not in the basket: used up, no money; also in the basket: paid, inventory untouched; two of the same part added with one in the inventory: one used, one paid.
- 15000 cash: `Fail_InsufficientFunds`, the current car in the answer, **inventory and entitlements unchanged**; unknown hash: `Fail_InvalidBasket`, nothing changed.
- vinyl `ScaleX` 3277 is stored as 0; a vinyl costs its price and removing one pays nothing; a boost product takes boost only.
- entitlements: the whole stack pays `resellPrice`; part of it pays nothing; more than there is -> `EntitlementInvalidCount`, nothing changed; the sale's money can pay for the part.
- a failing car write: money and inventory as before.
- achievements: paints and perf parts together commit one `CUSTOMIZATION` entry of type PAINT; no change commits none.
do: port `JAVA/bo/CommerceBO.java` in the order of 3.5: `doCommerce(trans: CommerceSessionTrans, personaId: number): Promise<XmlInput<'CommerceSessionResultTrans'>>`. A private pure `plan` gives `{ cash, boost, taken: { item, quantity }[] } | 'invalid'`, counting down copies of the item rows so nothing is used twice. Products and vinyls are fetched with one query each. `(int)` of each price through `toInt`. Read the inventory rows with `personaId`; take them with `inventoryService.takeItem`.
check: E(garage-commerce)
done when: the check passes.

### P10 Basket (buying and selling)
files (exclusive): `src/garage/basket.service.ts`, `test/e2e/garage-basket.test.ts`
depends on: P5, P7, P8
parallel: yes, beside P11
test first: `garage-basket`
- car 125000 of 350000 -> 225000, `curCarIndex` = number of cars - 1, `PurchasedCars` has it; limit reached -> `Fail_InsufficientCarSlots`; too little cash -> `Fail_InsufficientFunds`; a rental without a normal car -> `Fail_MaxStackOrRentalLimit`; disabled, or premium for a normal user -> `Fail_InsufficientFunds`; no money moved in any of these.
- a grant that throws -> the money is back and the call rejects.
- powerup 12000: 15 -> 30 in the stack; `ENABLE_ECONOMY` false -> `Fail_InsufficientFunds`.
- repair at 95 costs 750, at 100 costs 0; without enough cash nothing is repaired.
- amplifier owned -> `Fail_MaxAllowedPurchasesForThisProduct`; insurance repairs all cars; boost is charged for `_NS`; an unknown currency -> `UnspecifiedError`.
- streak: `isStreakBroken` false after 48000.
- bundle: five items for one price; one broken script -> error, no debit, no item; a BUNDLE entry with `commerceTypeVal` 1 is committed.
- sell: +62500 and the car is gone; the last normal car -> false; a rental -> false; another persona's car -> `CarNotOwnedByDriver`; twice at once pays once; `curCarIndex` 2 -> 1, and 0 -> number of cars - 1.
do: port the rest of `JAVA/bo/BasketBO.java`: `findProduct`, `repairCar`, `buyPowerups`, `buyCar(product, persona, session, result)`, `buyBundle`, `reviveTreasureHunt`, `buyAmplifier(persona, productId)`, `sellCar(session, personaId, serialNumber): Promise<boolean>`, `removeCar(persona, serialNumber)`. One private `purchase(persona, product, price, grant): Promise<CommerceResultStatus>` holds check, debit, grant and refund for all of them.
check: E(garage-basket)
done when: the check passes.

### P11 Redeeming, achievement and badge endpoints
files (exclusive): `src/achievements/achievement-reward.service.ts`, `src/achievements/achievements.controller.ts`, `src/achievements/badges.controller.ts`, `src/achievements/reload-achievements.controller.ts`, `test/e2e/achievements-endpoints.test.ts`
depends on: P6, P8
parallel: yes, beside P10
test first: `achievements-endpoints`
- redeem with `generator.cashReward(100000)`: `Status` `Success`, `AchievementRankId`, one `CASH` wallet with the new balance, state `Completed`; a second call and a locked or unknown rank -> 503 and no money; two at once pay once; a broken script leaves `RewardWaiting`; a grant that throws puts `RewardWaiting` back.
- `loadall` and `badges/set` without an active persona -> 503 with the code of `FailedSessionSecurityPolicy`; `badges/set` stores slot 1 and answers empty; no session -> 401.
- reload: without `ADMIN_TOKEN` `ERROR! no admin token set in DB`; wrong `ERROR! invalid admin token`; right `SUCCESS! reloaded achievements data`, and a changed `progressText` shows up in `loadall`.
do: `AchievementRewardService.redeemReward(personaId, achievementRankId): Promise<XmlInput<'AchievementRewards'>>` as in 3.4; controllers from `JAVA/api/{Achievements,Badges,ReloadAchievements}.java`, routes 3.2. Compare the token with `safeEqual` against `getStrParam('ADMIN_AUTH')`.
check: E(achievements-endpoints)
done when: the check passes.

### P12 Garage endpoints, modules, the whole flow
files (exclusive): `src/garage/catalog.controller.ts`, `src/garage/personas.controller.ts`, `src/garage/car-classes.controller.ts`, `src/garage/gifts.controller.ts`, `src/garage/garage.module.ts`, `src/achievements/achievements.module.ts`, `test/e2e/garage-flow.test.ts`
depends on: P1 to P11; D's `XmppService` (compare when built)
parallel: no
test first: `garage-flow`, with `startTestApp({ seed: true, extra: [GarageModule, AchievementsModule] })`, a driver made with `DriverPersona/CreatePersona` and `User/SecureLoginPersona` (level 60, cash 350000):
1. `inventory/objects`: 11 items (10 power-ups with 15, insurance 1).
2. basket `SRV-SCAR0` -> `Success`, 225000; the persona's score in the database is 21.
3. basket `SRV-POWERUP0` -> 213000, stack 30.
4. commerce adds the part of P9 -> 197000, rating 229; removes it -> 201000, rating 213.
5. basket `SRV-SCAR1` -> 101000; `carslots` lists 2 cars, `DefaultOwnedCarIndex` 1, `OwnedCarSlotsCount` 251, one product `SRV-GARAGESLOT`.
6. sell the first car -> 163500, the answer is the other car.
7. basket `SRV-CARDPACK-BRONZE` -> 5 results; cash = 113500 + the sum of the `LB_CASH,n` titles.
8. redeem rank 301 (Volkswagen, first car) works once, then 503.
Also: basket `-1` and `SRV-GARAGESLOT` -> `Fail_InsufficientFunds`; an unknown product -> `Fail_InvalidBasket`; another user's persona in the path -> 503 for `commerce`, `baskets`, `carslots`, POST and PUT `cars`, PUT `defaultcar`; `personas/abc/cars` -> 404; `catalog/categories` has 54 categories; `catalog/productsInCategory?categoryName=STORE_POWERUPS&clientProductType=POWERUP` has 10 products (12 rows, 2 disabled); `inventory/sell/:tag` answers empty; no session -> 401.
do: port `JAVA/api/{Catalog,Personas}.java`; routes 3.2; the starting values of the basket answer as in `Personas.baskets` (an empty `InventoryItemTrans`, `CommerceItems`, `InvalidBasket`), wallets read **after** the purchase from the database. A product type without a case -> `Fail_InvalidBasket`. `CarClasses` and `Gifts` only if the orchestrator has not ruled that A keeps them (plan, open point 2). `GarageModule` and `AchievementsModule` export all their services and import each other through `forwardRef`. `AchievementsModule` imports `RealtimeModule` and registers in `onModuleInit`: `achievementService.onAwarded((id, message) => xmpp.sendToPersona(id, 'XMPP_ResponseTypeAchievementsAwarded', message))`. If area D is not in the branch yet, leave those lines out and say so in the report.
check: E(garage-flow), then the closing checks: `cd /home/user/wt/b && /root/orch/bin/heavy.sh npm run build`, then all `dist/test/unit/{garage,achievements}-*.test.js` and `dist/test/e2e/{garage,achievements}-*.test.js`
done when: all pass, and the report lists what still waits for D.
