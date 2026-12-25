import { randomInt } from 'node:crypto';

/** Java's (int) cast of a float or double. */
export function toInt(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.max(-2147483648, Math.min(2147483647, value)) | 0;
}

export function wrapInt(value: number): number {
  return value | 0;
}

export function floatToString(value: number): string {
  const float = Math.fround(value);
  // toPrecision drops the sign of -0.0.
  if (float === 0) {
    return format(float);
  }
  // 9 significant digits are enough to tell any two floats apart.
  for (let digits = 1; digits < 9; digits += 1) {
    const short = Number(float.toPrecision(digits));
    if (Math.fround(short) === float) {
      return format(short);
    }
  }
  return format(Number(float.toPrecision(9)));
}

export function doubleToString(value: number): string {
  return format(value);
}

export function randomInt32(): number {
  return randomInt(-2147483648, 2147483648);
}

/** Java's notation for the shortest digits of a double, with XML's names for the infinities. */
function format(value: number): string {
  if (Number.isNaN(value)) {
    return 'NaN';
  }
  if (!Number.isFinite(value)) {
    return value > 0 ? 'INF' : '-INF';
  }
  if (value === 0) {
    return Object.is(value, -0) ? '-0.0' : '0.0';
  }
  const size = Math.abs(value);
  if (size >= 1e-3 && size < 1e7) {
    const plain = String(value);
    return plain.includes('.') ? plain : `${plain}.0`;
  }
  const [mantissa, exponent] = value.toExponential().split('e') as [string, string];
  return `${mantissa.includes('.') ? mantissa : `${mantissa}.0`}E${Number(exponent)}`;
}
