// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
// AdminBO.CommandInfo and MiscUtils.lengthToSeconds.

export interface AdminCommand {
  action: 'BAN' | 'KICK' | 'UNBAN' | 'UNKNOWN';
  reason: string | null;
  timeEnd: Date | null;
}

const ACTIONS = new Map<string, AdminCommand['action']>([
  ['ban', 'BAN'],
  ['kick', 'KICK'],
  ['unban', 'UNBAN'],
]);

const UNITS = [
  ['d', 86_400],
  ['h', 3600],
  ['m', 60],
  ['s', 1],
] as const;

/** Every number followed by d, h, m or s counts; anything else is ignored. */
export function lengthToSeconds(text: string): number {
  let seconds = 0;
  for (const [unit, length] of UNITS) {
    for (const match of text.matchAll(new RegExp(`([0-9]+)${unit}`, 'g'))) {
      const count = Number(match[1]);
      if (count > 2_147_483_647) {
        throw new Error(`Not a length of time: ${match[0]}`);
      }
      seconds += count * length;
    }
  }
  return seconds;
}

export function parseCommand(command: string, now: Date): AdminCommand {
  const words = command.replace('/', '').split(' ');
  // Java's split drops the empty strings at the end.
  while (words.length > 1 && words.at(-1) === '') {
    words.pop();
  }
  const action = ACTIONS.get(words[0]!.toLowerCase().trim()) ?? 'UNKNOWN';
  const result: AdminCommand = { action, reason: null, timeEnd: null };
  if (action !== 'BAN' || words.length < 2) {
    return result;
  }
  const seconds = lengthToSeconds(words[1]!);
  if (seconds === 0) {
    result.reason = words.slice(1).join(' ');
  } else {
    result.timeEnd = new Date(now.getTime() + seconds * 1000);
    result.reason = words.length > 2 ? words.slice(2).join(' ') : null;
  }
  return result;
}
