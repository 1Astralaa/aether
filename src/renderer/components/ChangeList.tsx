import { CHANGE_KINDS, versionDate, type ChangeKind, type Fix, type Version } from '../lib/changelog';

interface Props {
  changes: Version['changes'];
  /** Small updates since, each listed under its own label with its number and date. */
  fixes?: Fix[];
}

/** What changed, in a list under each label: New, Improved and Fixed. Labels with nothing under them are left out. */
export function ChangeList({ changes, fixes = [] }: Props) {
  return (Object.keys(CHANGE_KINDS) as ChangeKind[]).map((kind) => {
    const listed = changes[kind] ?? [];
    const since = fixes.filter((fix) => fix.kind === kind);
    if (!listed.length && !since.length) return null;
    return (
      <div key={kind} className="change-group">
        <h3>{CHANGE_KINDS[kind]}</h3>
        <ul>
          {listed.map((change) => (
            <li key={change}>{change}</li>
          ))}
          {since.map(({ version, date, summary }) => (
            <li key={version}>
              {summary}{' '}
              <span className="change-since">
                {version}, {versionDate(date)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  });
}
