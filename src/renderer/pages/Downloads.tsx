import { useEffect, useRef } from 'react';
import { STORE_NAMES, type GameDownload, type StoreId } from '../../shared/home';
import { Cover } from '../components/Cover';
import { Progress } from '../components/Progress';
import { amountLine, percent, speedLine, statusLine, timeLeft } from '../lib/downloads';
import { timeLine } from '../lib/home';

interface Props {
  downloads: GameDownload[];
  now: Date;
  back: () => void;
  openStore: (store: StoreId) => void;
}

export function Downloads({ downloads, now, back, openStore }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  // Only Steam keeps a record of its downloads that Aether can read.
  const stores = [...new Set<StoreId>(downloads.length ? downloads.map(({ store }) => store) : ['steam'])];

  return (
    <main className="narrow downloads">
      <button type="button" className="button" onClick={back}>
        Back
      </button>
      <div className="page-head">
        <h1 ref={title} tabIndex={-1}>
          Downloads
        </h1>
        {stores.map((store) => (
          <button key={store} type="button" className="button" onClick={() => openStore(store)}>
            Open {STORE_NAMES[store]}’s downloads
          </button>
        ))}
      </div>
      {downloads.length ? (
        <ul>
          {downloads.map((download) => (
            <Details key={download.id} download={download} now={now} />
          ))}
        </ul>
      ) : (
        <p className="row-empty">Nothing is downloading. When Steam downloads a game, it shows here.</p>
      )}
      <p className="library-note">
        Steam does the downloading, so pause or cancel there. Switching Aether to Offline doesn’t stop it. Aether can’t see downloads in Epic, GOG or Xbox yet.
      </p>
    </main>
  );
}

function Details({ download, now }: { download: GameDownload; now: Date }) {
  const { name, cover, store, speed, estimated } = download;
  const done = percent(download);
  const left = timeLeft(download);
  const facts = [
    ['Downloaded', amountLine(download)],
    speed && ['Speed', `${speedLine(speed.mbps)}, ${timeLine(speed.at, now)}`],
    left && ['Time left', left],
    ['From', STORE_NAMES[store]],
  ].filter((fact) => fact !== null);
  return (
    <li className="download">
      <div className="download-head">
        <Cover src={cover} name={name} />
        <div>
          <h2>{name}</h2>
          <p>{statusLine(download)}</p>
        </div>
        {done !== null && <span className="download-percent">{done}%</span>}
      </div>
      <Progress label={`${name} download`} value={done} />
      <dl className="facts">
        {facts.map(([term, detail]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{detail}</dd>
          </div>
        ))}
      </dl>
      {(estimated || left) && (
        <p className="card-quiet">
          {left && estimated ? 'The amount and time left are' : left ? 'The time left is' : 'The amount is'} Aether’s estimate{estimated ? ` from ${STORE_NAMES[store]}’s files` : ''}.
          {speed && ` ${STORE_NAMES[store]} records its speed about once a minute.`}
        </p>
      )}
    </li>
  );
}
