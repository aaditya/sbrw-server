/** TimeConverter.getTicks: .NET ticks of the date, cut to whole seconds as Java does. */
export function toTicks(date: Date): bigint {
  return BigInt(Math.floor(date.getTime() / 1000)) * 10_000_000n + 621_355_968_000_000_000n;
}

/** The date in the server's time zone, 'YYYY-MM-DD'. */
export function localDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}
