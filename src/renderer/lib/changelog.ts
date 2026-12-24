import v01 from '../assets/changelog/v0.1.png';

export interface Version {
  version: string;
  name: string;
  /** Such as 2026-12-24. */
  date: string;
  summary: string;
  changes: string[];
  screenshot: { src: string; caption: string };
}

/** Every finished version, oldest first. Keep CHANGELOG.md and package.json in step: a test checks both. */
export const VERSIONS: Version[] = [
  {
    version: 'v0.1',
    name: 'Solid Ground',
    date: '2026-12-24',
    summary: 'The first version of Aether, with every main page in place.',
    changes: [
      'A home page with a greeting and the games you played last',
      'Your installed Steam games in one library, with search, sorting and Play',
      'A Store page for Steam, Epic, GOG and Xbox, ready for prices later',
      '12 themes, or Match Windows, remembered after closing',
      'An Offline switch that blocks every connection, and a list of any that Aether makes',
      'This changelog',
    ],
    screenshot: { src: v01, caption: 'The Themes page' },
  },
];

export const CURRENT_VERSION = VERSIONS.at(-1)!;

/** Such as 24 Dec 2026. */
export function versionDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
