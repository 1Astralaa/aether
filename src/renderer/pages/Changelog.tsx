import { useState } from 'react';
import { versionDate, VERSIONS, type Version } from '../lib/changelog';

export function Changelog() {
  const [newestFirst, setNewestFirst] = useState(false);
  const [openVersion, setOpenVersion] = useState<string | null>(null);
  const current = VERSIONS.at(-1)!;

  const item = ({ version, name, date, summary, changes, screenshot }: Version) => {
    const open = version === openVersion;
    const detailsId = `changes-${version}`;
    return (
      <li key={version}>
        <h2>
          <button type="button" className="version" aria-expanded={open} aria-controls={open ? detailsId : undefined} onClick={() => setOpenVersion(open ? null : version)}>
            <span className="version-number">{version}</span>
            <span className="version-name">{name}</span>
            <time className="card-quiet" dateTime={date}>
              {versionDate(date)}
            </time>
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </h2>
        {open && (
          <div id={detailsId} className="version-details">
            <p>{summary}</p>
            <ul>
              {changes.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
            <figure>
              <img src={screenshot.src} alt="" />
              <figcaption className="card-quiet">{screenshot.caption}</figcaption>
            </figure>
          </div>
        )}
      </li>
    );
  };

  return (
    <main className="narrow changelog">
      <div className="page-head">
        <div>
          <h1>Changelog</h1>
          <p>
            You’re on {current.version}, {current.name}.
          </p>
        </div>
        <button type="button" className="button" onClick={() => setNewestFirst(!newestFirst)}>
          {newestFirst ? 'Show oldest first' : 'Show newest first'}
        </button>
      </div>
      <ul>{(newestFirst ? VERSIONS.toReversed() : VERSIONS).map(item)}</ul>
    </main>
  );
}
