# Area B: garage and achievements

Item `design: garage`, worktree `/home/user/wt/b`, branch `area-b`, base `claude/project-thread-40dvv4`. Java paths are relative to `/home/user/soapbox-race-core/src/main/java/com/soapboxrace/core`. `A§n` = section n of `/root/orch/plans/contracts-a.md`. Seed = `/home/user/setting-up-sbrw/Files/MySQL scripts/3. Data.sql`; every count below comes from parsing that file.

## 1. Authorities (`/home/user/sbrw-server/docs/design.md`)
- Criterion 3: "Every HTTP endpoint of the Java server exists under `/Engine.svc` (also with doubled slashes) with the same method, path, auth, XML/JSON output, status codes and effects." B's part: section 3.2.
- Criterion 4: "A simulated client can register, log in, create a driver, buy a car, customise it, join an event with a second client, finish it and receive rewards, friends, chat and achievements." B's part: buy, customise, item rewards, achievements.
- Layout: `src/garage/` "Product, Basket, Commerce, Inventory, Car, CarSlot, CarDamage, Performance, Drop, ItemReward, catalog, `Personas` endpoints"; `src/achievements/` "Achievement, AchievementTransaction, contexts, scripting, badges".
- Ruling: "cash is changed with one conditional atomic update (`cash >= cost`), clamped as in Java; order is check, debit, grant; if a grant fails the debit is given back and the request fails. No MongoDB transactions".
- Ruling: "Scripts from the database ... run through `node:vm` with only the documented variables and a time limit; they belong to the operator, so this is protection from mistakes, not a sandbox. Nashorn getters become plain properties."
- Contracts 1 to 9. "Where this file is silent, do what the Java code does."

## 2. Facts

### 2.1 Every variable and property the seed's scripts use
**Achievements** (67 rows; 60 have scripts, 7 have NULL category and scripts: 14, 17, 18, 21, 22, 23, 62). All are `autoUpdate`; `shouldOverwriteProgress`: 19, 20, 65, 67, 68.

| Category | Rows | Variable | Properties and methods used |
|---|---|---|---|
| EVENT | 1-13, 63, 67, 68 | `event` | `id`, `eventModeId`, `carClassHash`, `trackLength` |
| | | `eventContext.arbitrationPacket` | `rank`, `finishReason`, `costToState`, `copsDisabled`, `roadBlocksDodged`, `sumOfJumpsDurationInMilliseconds`, `fractionCompleted` |
| | | `eventSession` | `lobby`, **`getLobby().getIsPrivate()`** (methods) |
| | | `personaAchievement` | `currentValue` |
| COMMERCE | 15, 24-61 | `commerceCtx` | `commerceTypeVal`, `carClassesEntity.manufactor` |
| | | `ownedCar` | **`getExpirationDate()`** (method) |
| PROGRESSION | 16, 19, 20, 64, 65 | `progression` | `cash`, `level`, `score`, `treasureStreak`, `treasureStreakChanged` |
| | | `personaAchievement` | `currentValue` |

Java also binds, and no seed script uses: `persona` (all categories), `eventData`, `car` (EVENT), `ctx` (CUSTOMIZATION, INVENTORY), and the categories LOGIN, INVENTORY, CUSTOMIZATION. They must exist for operators' own scripts.

**Rewards** (143 `achievement_reward`, 405 `card_pack_item`, 1288 `reward_table_item`). One variable, `generator`. Calls: `weightedRandomTableItem` 1299, `randomDrop([..])` 178, `rewardQuantityProduct(tag, n)` 144, `cashReward(n)` 78, `generateSingleItem(tag)` 50, `findRandomRatedItemByProdType(type, n)` 33, `findRandomRatedItem(subType, n)` 29, `findWeightedRandomItemByProdType(type)` 26, `getCardPack(tag)` 15, `randomSelection([rewards])` 2. Not used by the seed but public in Java: `cash`, `random`, `product`, `table` (area C uses `table`), `findRandomItemByProdType`, `multiItems`, `multipleRewards`, `randomTableItem`.

### 2.2 What the data forces on the code
1. **MySQL compares text without case, MongoDB does not.** Scripts say `'visualpart'`, `'performancepart'`, `'skillmodpart'`; the products say `VISUALPART` ... With an exact match 59 scripts find nothing (26 `findWeightedRandomItemByProdType`, 33 `findRandomRatedItemByProdType`). So `findByTraits` and `productsInCategory` use the collation `{ locale: 'en', strength: 2 }`. All tags and table names in scripts match exactly.
2. Broken in the seed itself: rewards 178, 180, 181 have the script `e` (no achievement rank points at them), and `reward_table_item` 5251 is two calls glued together, a syntax error (table `skillmods_explore_5star`, referenced by nothing). Harmless; the data is not changed.
3. 17 product hashes and 19 entitlement tags occur twice (paint for body and wheel, gift versions). Java takes the first row: always sort by `_id`.
4. 27 card packs have no items; no enabled bundle uses them. `getCardPack` of one gives an empty reward.
5. `parentProductId` is null on all 3712 products, so `BundleItems` is always empty with the seed.
6. All prices and resale prices are whole numbers. 6 products have a null `dropWeight`.
7. 373 of 382 basket definitions contain `<ExpirationDate/>`: `unmarshal` must give `undefined`, not fail (asked of A, section 7). 3 definitions have a physics hash that is in no car class (or only after the 32-bit wrap): `calcNewCarClass` then changes nothing, as in Java.
8. `trans2Entity` in Java copies `ownershipType` from the entity itself (`bo/util/OwnedCarConverter.java`), so a bought car is `CustomizedCar`, not `PresetCar`. Kept.

### 2.3 Java facts that matter
- `AchievementBO.RANK_COMPLETED_AT_FORMATTER` is `yyyy-MM-dd'T'hh:mm:ss`: a 12-hour clock without AM/PM. Kept (open point 5). `InventoryBO` uses `HH`. Both print server local time.
- `VisualPartTrans.equals` compares only `partHash` (`jaxb/http/VisualPartTrans.java:82-90`); the other four compare every field.
- `ProductDAO.findByProductId / findByHash / findByEntitlementTag` throw when nothing is found, although callers test for null.
- `CommerceBO.doCommerce` uses up inventory items and sells entitlements **before** the money check, and commits that when it answers `Fail_InsufficientFunds`.
- Selling part of a stack (`InventoryBO.removeItem` with `quantity < remaining`) pays nothing. Kept.
- `AchievementBO` updates rarity in the database only; its cached list stays old until a reload.
- `AchievementRankEntity.isRare()` = rarity <= 0.05f; A offers `isRare(rank)`.

### 2.4 What B calls from A (A§)
`Db`, `Clock`, `EngineError`, `EngineErrorCode`, `Secured`, `Session`, `Xml`, `Html`, `XmlBody`, `QueryInt`, `PathInt`, `QueryText`, `FormText`, `safeEqual`, `toInt`, `marshal`, `unmarshal`, `XmlInput`; `TokenSessionService.verifyPersonaOwnership`; `ParameterService`; `PersonaService.getPersonaById / getDefaultCarEntity / getCarByOwnedCarId / changeDefaultCar / updateBadges`; `DriverPersonaService.creditCash / getBadges`; `AccountHooks.onPersonaCreated / onPersonaLogin`; tests: `startTestApp`, `FakeClock`. Rows are plain objects: writes are explicit.

No shared file is edited: `src/app.module.ts` is wired by A's P11.

## 3. Design

### 3.1 Files and dependencies (services form no cycle)
```
src/garage/      list-differences, pick-weighted, owned-car-converter          pure functions
                 performance.service -> Db
                 car-damage.service  -> performance
                 car-slot.service    -> performance, PersonaService            job: expired cars
                 inventory.service   -> Db, DriverPersonaService               job: expired items; hook onPersonaCreated
                 product.service, drop.service
                 wallet.service      -> Db, ParameterService
                 car-grant.service   -> inventory, performance, car-slot, car-damage, AchievementService
                 item-reward.ts (types), item-reward.service -> ScriptingService, inventory, car-grant, DriverPersonaService
                 basket.service      -> wallet, car-grant, item-reward, inventory, car-damage, AchievementService
                 commerce.service    -> wallet, inventory, performance, car-slot, AchievementService
                 catalog.controller, personas.controller, car-classes.controller, gifts.controller, garage.module
src/achievements/ scripting.service, script-view, achievement-transaction, achievement-contexts
                 achievement.service -> scripting, DriverPersonaService        job: rarity; hook onPersonaLogin
                 achievement-reward.service -> ItemRewardService
                 achievements.controller, badges.controller, reload-achievements.controller, achievements.module
```
Java has a cycle Basket -> ItemReward -> Basket.addCar -> Achievement -> ItemReward. It is cut in two places: `addCar` and the amplifiers move to `CarGrantService`, `redeemReward` moves to `AchievementRewardService`. Only the two **modules** import each other with `forwardRef`; no service needs it.

### 3.2 Routes (all `@Secured()` except the last)
| Method and path | In | Out | Ownership check |
|---|---|---|---|
| GET `catalog/productsInCategory` | `categoryName`, `clientProductType` | `ArrayOfProductTrans` | active persona |
| GET `catalog/categories` | | `ArrayOfCategoryTrans` | active persona |
| POST `personas/:personaId/commerce` | `CommerceSessionTrans` | `CommerceSessionResultTrans` | yes |
| POST `personas/:personaId/baskets` | `BasketTrans` | `CommerceResultTrans` | yes |
| GET `personas/:personaId/carslots` | | `CarSlotInfoTrans` | yes |
| GET `personas/inventory/objects` | | `InventoryTrans` | active persona |
| GET `personas/inventory/sell/:entitlementTag` | | empty | active persona |
| POST `personas/:personaId/cars?serialNumber=` | | `OwnedCarTrans` of the default car, or empty | yes |
| GET `personas/:personaId/cars` | | `ArrayOfOwnedCarTrans` | none, as Java |
| GET `personas/:personaId/cars/:carId` | | `OwnedCarTrans` | none, as Java |
| PUT `personas/:personaId/cars` | body ignored | `OwnedCarTrans` default car | yes |
| GET `personas/:personaId/defaultcar` | | `OwnedCarTrans` | none, as Java |
| PUT `personas/:personaId/defaultcar/:carId` | | empty | yes |
| GET `achievements/loadall` | | `AchievementsPacket` | active persona; 0 -> `FailedSessionSecurityPolicy` fatal |
| GET `achievements/redeemreward?achievementRankId=` | | `AchievementRewards` | active persona |
| PUT `badges/set` | `BadgeBundle` | empty | active persona; 0 -> `FailedSessionSecurityPolicy`, not fatal |
| GET `carclasses`, POST `Gifts/GetAndTriggerAvailableLevelGifts` | | `ArrayOfCarClass`, empty `ArrayOfLevelGiftDefinition` | open point 2 |
| POST `ReloadAchievements` (no session) | form `adminAuth` | html text | `ADMIN_TOKEN` |

Other players' cars stay readable because the game shows them; a car row holds no personal data.

### 3.3 Script engine
`ScriptingService.eval(script: string, bindings: Record<string, unknown>): unknown`, synchronous.
- The `bindings` object itself becomes the vm context (`vm.isContext(b) ? b : vm.createContext(b)`), so the ~40 COMMERCE scripts of one purchase share one context.
- Compiled `vm.Script` objects are cached by source text; only database texts reach it, so the cache is bounded by the data. `runInContext(context, { timeout: 250 })`.
- Errors (syntax, runtime, time-out) are thrown as they are; callers decide.

`scriptView(value)` (`script-view.ts`) makes rows and XML objects look like Java beans, with one small `Proxy`:
- property `n`: the target's own `n`; else first letter upper case (`rank` -> `Rank`, for XML objects); else `is` + upper case (`enabled` -> `isEnabled`); else for `id` the target's `_id`; else `undefined`.
- `getX` / `isX` that is not a property of the target: a function returning property `x`. Functions of the target are bound to it.
- objects and arrays that come out are viewed too; `Date`, null and primitives are returned as they are. Assignments are ignored.

This is needed because rows have `_id` (with a plain row `event.id != 232` would always be true) and packets have `Rank`. `AchievementService` wraps every binding itself, so callers pass plain rows. C's own views stay valid but only `lobby` is really needed from C.

**Rewards are lazy.** Scripts are synchronous and the database is not. So every generator method returns a `RewardBuilder` that has done nothing yet; `build(): Promise<ItemRewardBase>` does the queries. Arrays given to `randomSelection`, `multipleRewards` hold builders; only the chosen one is built. No promise is ever created inside a script, so none can be left unhandled.

### 3.4 Achievements
`commitTransaction(persona, transaction)`:
1. Read the persona's `personaAchievements` once into a map; `score = persona.score`.
2. For each category and entry: `updateAchievements(...)` as `AchievementBO.java`, in the order of the achievement `_id`. Bindings: the entry's, viewed, plus `persona` = `{ ...persona, personaId: persona._id, score }` and `personaAchievement`.
3. Trigger must return exactly `true`. Then the value is computed and the ranks advance (table below). The row is written at once: `db.insert` if new, else `updateOne({ _id }, { $set: { canProgress, currentValue, ranks } })`.
4. If the score changed, run `PROGRESSION` again with `{ cash: 0, rep: 0, level, score, treasureStreak: 0, levelChanged: false, scoreChanged: true, treasureStreakChanged: false, inEvent: false }`. It ends because every rank gives points only once.
5. `personas.updateOne({ _id }, { $inc: { score: delta } })` if delta is not 0. **Only `score` is written** (C depends on that).
6. Send `XMPP_ResponseTypeAchievementsAwarded` even if nothing changed, as Java does.
7. Mark the transaction committed; a second commit throws.

A script error is logged with the achievement id and that achievement is skipped. Java does that for triggers but fails the whole request for values; here a request that failed after a race was paid could not be rolled back.

Value: number -> `Math.floor(v + 0.5)`; `NaN` is a script error; anything that is not a number counts as 0. `new = max(0, min(max threshold, overwrite ? v : current + v))`. If `canProgress` is false nothing happens.

Rank step, for each rank `i` in ascending order (missing persona ranks are created `Locked`):
| Condition, first match | Effect |
|---|---|
| state is `Completed` or `RewardWaiting` | next rank |
| `new >= threshold` and `new != current` | `RewardWaiting`, `achievedOn = clock.now()`, points added, next rank |
| previous rank is `InProgress` | `Locked`, stop |
| `0 < new < threshold` and `new != current` | `InProgress`, progress reported, stop |
| otherwise | next rank |

If `new` is 0 the ranks are left alone and progress 0 is reported. Afterwards `currentValue = new`, `canProgress = new < max threshold`.
`Locked -> InProgress -> RewardWaiting` are caused by commits, `RewardWaiting -> Completed` only by `redeemReward`.

Worked example 1, achievement 1 (thresholds 6, 30, 90, 150, 240; 4 points each), current 5, won race: new = 6. Rank 1: 6 >= 6 -> `RewardWaiting`, +4. Rank 2: 6 < 30 -> `InProgress`, stop. Two rank entries, score +4.
Worked example 2, first car `SRV-SCAR0` (Volkswagen) bought by a level 60 driver with score 0. COMMERCE: 15 (threshold 2) -> value 1 `InProgress`; 61 (thresholds 1, 4, 9; 1 point) -> rank 1 `RewardWaiting`, +1; score 1. PROGRESSION, score 1: 19 (5, 15, 25, 35, 45; 4 points) -> min(45, 60) = 45, five ranks done, +20; 20 -> value 1; score 21. PROGRESSION, score 21: 19 cannot progress; 20 -> value 21 of 100, `InProgress`. **End: score 21.** The same driver at level 1: 19 -> value 1, no points; score 1, and 20 -> value 1.

`redeemReward`: read the persona achievement holding the rank; state must be `RewardWaiting`; `rollRewards`; **claim** with `updateOne({ _id, ranks: { $elemMatch: { achievementRankId, state: 'RewardWaiting' } } }, { $set: { 'ranks.$.state': 'Completed' } })`, `matchedCount` 0 = error; grant; on failure put `RewardWaiting` back and rethrow. The claim makes a double click pay once.

Rarity job, every 30 minutes: one aggregation counts rank entries with `achievedOn` not null per rank; rarity = `Math.fround(count / personas)`; written with `bulkWrite` and also into the cached list. No personas: nothing.

### 3.5 Money and items: what makes each write safe
`WalletService.change(personaId, { cash, boost }): Promise<Persona | null>`: one `findOneAndUpdate` with filter `{ _id, cash: { $gte: -cash } (if cash < 0), boost: { $gte: -boost } (if boost < 0) }` and a pipeline update (`updatePipeline: true`). A positive cash change is clamped to the maximum but never lowers a balance already above it. Null = not enough money, nothing changed. Rejects non-finite amounts.

| Operation | Order | If a later step fails |
|---|---|---|
| purchase (`BasketService`) | all checks that depend on data, `change(-price)`, grant, achievements | `change(+price)`, rethrow |
| bundle | roll **all** rewards, debit, grant | debit given back |
| commerce | plan everything in memory, `change(net)`, write car, take items | car row restored, inverse `change`, rethrow |
| sell item, sell car | `findOneAndDelete` of the row, `creditCash` | row put back, rethrow |
| inventory add | conditional `$inc` of the used slots, then insert | slot given back |
| stack add / use one | `findOneAndUpdate $inc` | none needed |

`findOneAndDelete` is what makes a sale pay once. Achievements after a paid purchase go through `commitTransactionSafely`, which logs and never fails the purchase. One player's requests are serialised by `@Secured()`.

What can be data-dependent is checked before the debit: product exists and is enabled, premium, currency, car limit, basket definition exists and parses, rental needs a non-rental car (`CarGrantService.assertCarGrantable`), amplifier row exists, card pack exists, all scripts give a grantable reward.

### 3.6 Numbers
`calcNewCarClass` in `float` steps (`Math.fround` after every operation). Checked by hand and by a float32 emulation:
- `200sx`, no parts: (153 + 212 + 322) / 3 = 229 -> class 872416321.
- `200sx`, one part 2/2/0: tt = ta = 0.02; total = 1 / (0.04 * 0.6666667 + 1) = 0.974026; tt = ta = 0.0194805, const = 0.961039. Speed 0.961039*153 + 0.0194805*721 + 0.0194805*876 = 147.039 + 14.045 + 17.065 = 178.149; accel 234.831; handling 325.545. (178 + 234 + 325) / 3 = 245.67 -> **245**, 872416321.
- `200sx`, sum 60/60/60 -> 677, 685, 398 -> **586**, -406473455. Sum 100/100/100 -> 794, 791, 415 -> **666**, -405837480.
- `scirocco`, no parts: (205 + 290 + 144) / 3 = **213**; one part 2/2/0: 228, 309, 150 -> **229**; both 872416321.

Class limits: < 250: 872416321; < 400: 415909161; < 500: 1866825865; < 600: -406473455; < 750: -405837480; else -2142411446.
Repair: `toInt(price * (100 - durability))`, 150 * (100 - 95) = 750. Damage: 5 per event, 2 for drag (mode 19), never below 0.

### 3.7 Exported signatures (for C and D)
```ts
// src/garage/inventory.service.ts
getInventory(persona: Persona): Promise<Inventory>;            // creates it if missing
createInventory(persona: Persona): Promise<Inventory>;
getClientInventory(inventory: Inventory): Promise<XmlInput<'InventoryTrans'>>;
convertItemToItemTrans(item: InventoryItem): XmlInput<'InventoryItemTrans'>;
canInventoryHold(inventory: Inventory, product: Product): boolean;
addInventoryItem(inventory: Inventory, productId: string, quantity?: number /* -1 */, expirationDate?: Date | null, ignoreLimits?: boolean): Promise<InventoryItem>;
addStackedInventoryItem(inventory: Inventory, productId: string, quantity: number, ignoreLimits?: boolean): Promise<InventoryItem>;
decreaseItemCount(inventory: Inventory, item: number | string | InventoryItem): Promise<InventoryItem>;   // hash, tag or row
removeItem(personaId: number, entitlementTag: string, quantity?: number /* -1 = all */): Promise<void>;
// src/garage/drop.service.ts
getRandomProductItem(): Promise<Product>;
copyProduct2LuckyDraw(product: Product): XmlInput<'LuckyDrawItem'>;
// src/garage/car-damage.service.ts
induceCarDamage(personaId: number, packet: { CarId: number }, event: { eventModeId: number }): Promise<number>;
updateDurability(car: Car, newDurability: number): Promise<void>;
// src/garage/car-slot.service.ts
getPersonasCar(personaId: number): Promise<Car[]>;  countPersonasCar(personaId: number): Promise<number>;
getDefaultCar(personaId: number): Promise<XmlInput<'OwnedCarTrans'>>;
// src/garage/item-reward.ts
abstract class ItemRewardBase { abstract getProducts(): Product[] }
class ItemRewardCash extends ItemRewardBase { readonly cash: number }            // getProducts throws, as Java
class ItemRewardProduct extends ItemRewardBase { readonly product: Product }
class ItemRewardQuantityProduct extends ItemRewardProduct { readonly useCount: number }   // -1 = the product's own count
class ItemRewardMulti extends ItemRewardBase { readonly rewards: ItemRewardBase[] }
// src/garage/item-reward.service.ts
getGenerator(): RewardGenerator;    // .table().tableName(name).weighted(true).build(): Promise<ItemRewardBase>
getRewards(persona: Persona, script: string): Promise<RewardedItemsContainer>;
convertRewards(rewarded: RewardedItemsContainer, result: XmlInput<'CommerceResultTrans'>): void;
// src/achievements/achievement.service.ts
createTransaction(personaId: number): AchievementTransaction;    // .add(category, parameters)
commitTransaction(persona: Persona, transaction: AchievementTransaction): Promise<void>;
commitTransactionSafely(persona: Persona, transaction: AchievementTransaction): Promise<void>;   // logs instead of throwing
onAwarded(listener: (personaId: number, message: XmlInput<'XMPP_ResponseTypeAchievementsAwarded'>) => unknown): void;
```
These match what `area-c.md` section 7 expects.

### Contract changes against the Java names
1. `BasketBO.addCar` -> `CarGrantService.addCar(product, persona)`; `AchievementBO.redeemReward` -> `AchievementRewardService.redeemReward`. Only B calls them.
2. `ProductBO.categories` + `getVinylByCategory` became `ProductService.getCategories(personaId)` (one vinyl query instead of 54). `getProductTransList` is async.
3. `convertItemToItemTrans` needs only the row (it carries tag, hash and type).
4. Generator methods return builders; `build()` is async (3.3).
5. `addInventoryItem`'s overloads became optional arguments. `calcNewCarClass(car, ignoreParts?)` fills `carClassHash` and `rating` of the row it gets; the caller saves.
6. Contexts for EVENT, PROGRESSION and INVENTORY are plain objects (TypeScript interfaces), the shape C already uses.
7. Insurance repairs all cars with `CarSlotService` + `CarDamageService`, not `PersonaService.repairAllCars`, which would leave the rating of a car with durability 0 at its value without parts.

### Deliberate differences from Java
1. Commerce changes nothing when the money is short (2.3).
2. An unknown product in a basket or commerce answers `Fail_InvalidBasket`, which Java's code intends but never reaches (its DAO throws first).
3. `induceCarDamage` ignores a car that is missing or not the persona's and returns 100. In Java a client could damage anyone's car by its id.
4. The weighted draw returns the last item with a positive weight when rounding leaves a rest; Java throws.
5. A failing achievement value script skips that achievement (3.4). Rarity is also refreshed in the cache.

## 4. Tasks
T1 pure helpers (P1). T2 script engine and contexts (P2). T3 inventory (P3). T4 cars: class, damage, slots (P4). T5 products, drops, wallet (P5). T6 achievements (P6). T7 car grants (P7). T8 item rewards (P8). T9 commerce (P9). T10 basket (P10). T11 redeem and achievement endpoints (P11). T12 garage endpoints, modules, whole flow (P12). Files, tests and commands are in `area-b.pieces.md`.

## 5. Repository-wide checks
None exist. New files name soapbox-race-core (GPL-3.0) in their header. B adds no collection and no index.

## 6. Open points
1. **Stops the build of everything but P1 and P2's engine: A's foundation (its P1 to P6) must be in `area-b`; pieces with cash also need A's P7.** B needs nothing from C, and from D only in P12.
2. **Stops the merge: two owners for `carclasses` and `Gifts/*`.** My brief gives them to B; `contracts-a.md` section 11 and A's P9 give them to A. Both would register the same routes. I suggest A keeps them (constants only) and P12 drops its two files; until ruled, P12 contains them.
3. **Security, can wait: reading other players' cars** needs no ownership, as in Java (3.2).
4. **Can wait: a grant that fails half way** (database lost between two items of a bundle) gives the money back but leaves the items already given. Everything data-dependent is checked before the debit, so only an outage can cause it. A cure needs a stored purchase record.
5. **Can wait: the 12-hour `AchievedOn`** is kept as Java prints it. One format function to change.
6. **Can wait: script rows with top-level `let` or `const`.** Scripts of one transaction entry share a context, so two scripts declaring the same name collide. The seed declares nothing and Nashorn only knew `var`.
7. **Can wait: `productEntity` below an inventory item** (`ctx.inventoryItemEntity.productEntity.x`) is not available to operators' scripts; tag, hash and type are, on the item. No seed script uses it.

No question for a domain expert.

## 7. Order and dependencies
- **Asked of A:** (a) `unmarshal` gives `undefined` for an empty `dateTime` element (373 basket definitions); (b) `PersonaService.repairAllCars` has no caller left and can be dropped.
- **Told to C:** pass `lobby` (or null) inside `eventSession`; the other views in `script-views.ts` are no longer needed, because `AchievementService` wraps every binding.
- **From D (P12 only, compare when built):** `XmppService.sendToPersona(personaId, 'XMPP_ResponseTypeAchievementsAwarded', value)` and `RealtimeModule`.
- **After B:** A's P11 imports `GarageModule` (`src/garage/garage.module.ts`) and `AchievementsModule` (`src/achievements/achievements.module.ts`). C imports both.
