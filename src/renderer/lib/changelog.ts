import v01 from '../assets/changelog/v0.1.png';
import v02 from '../assets/changelog/v0.2.png';
import v03 from '../assets/changelog/v0.3.png';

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
  {
    version: 'v0.2',
    name: 'Close Look',
    date: '2026-12-24',
    summary: 'Aether has its own icon, and you can make everything bigger or smaller.',
    changes: [
      'An icon for Aether: the letter A with the sun rising inside it',
      'Zoom from 50% to 200% in Settings, remembered after closing',
      'Ctrl with +, − or the mouse wheel zooms from any page, and Ctrl with 0 resets it',
    ],
    screenshot: { src: v02, caption: 'Settings at 125%' },
  },
  {
    version: 'v0.3',
    name: 'Market Street',
    date: '2026-12-24',
    summary: 'The Store page now shows real games from the stores.',
    changes: [
      'Real games and UK prices from Steam, Epic, GOG and Xbox, in Aether’s own Store page',
      'Search the stores by name, and see one game’s price at each store that sells it',
      'Buy opens the store’s own page in your browser',
      'Aether only connects when you ask it to check, and lists every connection in Settings',
    ],
    screenshot: { src: v03, caption: 'The Store page' },
  },
];

export const CURRENT_VERSION = VERSIONS.at(-1)!;

/** Such as 24 Dec 2026. */
export function versionDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
