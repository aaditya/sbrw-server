// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
/** Java's SceneryUtil. */
const SCENERY_IDS = new Map([
  ['SCENERY_GROUP_NORMAL', 0],
  ['SCENERY_GROUP_OKTOBERFEST', 1],
  ['SCENERY_GROUP_HALLOWEEN', 2],
  ['SCENERY_GROUP_CHRISTMAS', 3],
  ['SCENERY_GROUP_NEWYEARS', 5],
]);

export function getSceneryId(scenery: string): number {
  return SCENERY_IDS.get(scenery) ?? 0;
}

export function isValidScenery(scenery: string): boolean {
  return SCENERY_IDS.has(scenery);
}
