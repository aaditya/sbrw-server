import { readFileSync } from 'node:fs';

// dist/src/account -> the folder of the project.
const packageJson = new URL('../../../package.json', import.meta.url);

/** The version of package.json. Java reads the rest from git; there is no git here. */
export const BuildInfo = {
  version: (JSON.parse(readFileSync(packageJson, 'utf8')) as { version: string }).version,
  unknown: 'unknown',
} as const;
