import { useState } from 'react';
import { ChangeList } from '../components/ChangeList';
import { CURRENT_VERSION, LATEST_UPDATE, versionDate, VERSIONS, type Version } from '../lib/changelog';

/** `showMe` starts Nimbus showing a version again. */
export function Changelog({ showMe }: { showMe: (version: Version) => void }) {
  const [newestFirst, setNewestFirst] = useState(false);
  const [openVersion, setOpenVersion] = useState<string | null>(null);

  const item = (one: Version) => {
    const { version, name, date, summary, changes, screenshot, fixes, tour } = one;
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
            <div>
              <p>{summary}</p>
              <ChangeList changes={changes} fixes={fixes} />
              {tour && (
                <button type="button" className="button" aria-label={`Show me what’s new in ${version}`} onClick={() => showMe(one)}>
                  Show me
                </button>
              )}
            </div>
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
    <main className="plain changelog">
      <div className="page-head">
        <div>
          <h1>Changelog</h1>
          <p>
            You’re on {LATEST_UPDATE.version}, {CURRENT_VERSION.name}.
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
