import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CHANGE_KINDS, CURRENT_VERSION, LATEST_UPDATE, versionDate, VERSIONS, type ChangeKind } from '../src/renderer/lib/changelog';

const USED_IN_CONCEPT = ['First Light', 'Clear Sky', 'Soft Edges', 'Full Shelf', 'Bright Stars', 'Paper Trail', 'Open Book', 'Trophy Room', 'Open Door', 'True Colours', 'Big Screen'];

it('says the same in the app and in CHANGELOG.md', () => {
  const file = readFileSync('CHANGELOG.md', 'utf8');
  const sections = VERSIONS.map(({ version, name, date, summary, changes, screenshot, fixes = [] }) => {
    const picture = `src/renderer/assets/changelog/${version}.png`;
    expect(existsSync(picture)).toBe(true);
    const small = fixes.map((fix) => [`### ${fix.version}`, versionDate(fix.date), `- ${CHANGE_KINDS[fix.kind]}: ${fix.summary}`].join('\n\n'));
    const labelled = (Object.keys(CHANGE_KINDS) as ChangeKind[]).flatMap((kind) => {
      const listed = changes[kind];
      return listed ? [`### ${CHANGE_KINDS[kind]}`, listed.map((change) => `- ${change}`).join('\n')] : [];
    });
    return [`## ${version}: ${name}`, versionDate(date), summary, ...labelled, `![${screenshot.caption}](${picture})`, ...small].join('\n\n');
  });
  expect(file).toBe(`# Changelog\n\n${sections.join('\n\n')}\n`);
});

it('ends with the version being built', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  // Even a small fix is listed, so that News always shows the update that is running.
  expect(LATEST_UPDATE.version).toBe(`v${version}`.replace(/\.0$/, ''));
});

it('lists each fix under the version it belongs to, in order', () => {
  for (const { version, fixes = [] } of VERSIONS) {
    const numbers = fixes.map((fix) => Number(fix.version.replace(`${version}.`, '')));
    expect(numbers.every((number) => number > 0)).toBe(true);
    expect(numbers).toEqual(numbers.toSorted((a, b) => a - b));
  }
  expect(LATEST_UPDATE).toBe(CURRENT_VERSION.fixes?.at(-1) ?? CURRENT_VERSION);
});

it('gives each version its own two-word name', () => {
  const names = VERSIONS.map(({ name }) => name);
  expect(new Set([...USED_IN_CONCEPT, ...names]).size).toBe(USED_IN_CONCEPT.length + names.length);
  for (const name of names) expect(name.split(' ')).toHaveLength(2);
});
