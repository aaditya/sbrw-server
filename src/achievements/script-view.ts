// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core

const GETTER = /^(?:get|is)([A-Z].*)$/;

/**
 * Makes a row or an XML object look like the Java bean the scripts were written for: `rank` finds `Rank`,
 * `enabled` finds `isEnabled`, `id` finds `_id`, `getX()` and `isX()` read `x`. Assignments are ignored.
 */
export function scriptView<T>(value: T): T {
  if (typeof value !== 'object' || value === null || value instanceof Date) {
    return value;
  }
  return new Proxy(value as object, {
    get: (target, name) => (typeof name === 'symbol' ? Reflect.get(target, name) : read(target, name)),
    set: () => true,
    deleteProperty: () => true,
  }) as T;
}

function read(target: object, name: string): unknown {
  const property = find(target, name);
  if (property !== undefined) {
    const value: unknown = Reflect.get(target, property);
    if (typeof value !== 'function') {
      return scriptView(value);
    }
    // An array's own methods must run on the view, so that the elements they pass on are viewed too.
    return Array.isArray(target) ? value : value.bind(target);
  }
  const bean = GETTER.exec(name)?.[1];
  return bean === undefined ? undefined : () => read(target, bean[0]!.toLowerCase() + bean.slice(1));
}

function find(target: object, name: string): string | undefined {
  const capitalised = name.charAt(0).toUpperCase() + name.slice(1);
  const found = [name, capitalised, `is${capitalised}`].find((candidate) => candidate in target);
  if (found !== undefined) {
    return found;
  }
  return name === 'id' && '_id' in target ? '_id' : undefined;
}
