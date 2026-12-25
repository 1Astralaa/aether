import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CURRENT_VERSION, versionDate, VERSIONS } from '../src/renderer/lib/changelog';

const USED_IN_CONCEPT = ['First Light', 'Clear Sky', 'Soft Edges', 'Full Shelf', 'Bright Stars', 'Paper Trail', 'Open Book', 'Trophy Room', 'Open Door', 'True Colours', 'Big Screen'];

it('says the same in the app and in CHANGELOG.md', () => {
  const file = readFileSync('CHANGELOG.md', 'utf8');
  const sections = VERSIONS.map(({ version, name, date, summary, changes, screenshot }) => {
    const picture = `src/renderer/assets/changelog/${version}.png`;
    expect(existsSync(picture)).toBe(true);
    return [`## ${version}: ${name}`, versionDate(date), summary, changes.map((change) => `- ${change}`).join('\n'), `![${screenshot.caption}](${picture})`].join('\n\n');
  });
  expect(file).toBe(`# Changelog\n\n${sections.join('\n\n')}\n`);
});

it('ends with the version being built', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  // A small fix changes only the last number, and doesn't get an entry of its own.
  expect(`v${version}`.replace(/\.\d+$/, '')).toBe(CURRENT_VERSION.version);
});

it('gives each version its own two-word name', () => {
  const names = VERSIONS.map(({ name }) => name);
  expect(new Set([...USED_IN_CONCEPT, ...names]).size).toBe(USED_IN_CONCEPT.length + names.length);
  for (const name of names) expect(name.split(' ')).toHaveLength(2);
});
