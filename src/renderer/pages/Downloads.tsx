import { useEffect, useRef } from 'react';
import { STORE_NAMES, type AetherBridge, type FinishedDownload, type GameDownload, type StoreId } from '../../shared/home';
import { Cover } from '../components/Cover';
import { EmptyPage } from '../components/Mascot';
import { Progress } from '../components/Progress';
import { Ride } from '../components/Ride';
import { amountLine, estimateLine, finishedLine, finishedTotal, percent, speedLine, statusLine, timeLeft, useFinished, type AskedFor } from '../lib/downloads';
import { timeLine } from '../lib/home';

interface Props {
  bridge: AetherBridge;
  downloads: GameDownload[];
  /** Games whose store hasn't started downloading them yet. */
  asked: AskedFor[];
  askAgain: (id: string) => void;
  forget: (id: string) => void;
  now: Date;
  /** Whether Nimbus rides along the first download's bar. He is only ever in one place. */
  nimbus: boolean;
  /** Whether a game is open. */
  busy: boolean;
  back: () => void;
  openStore: (store: StoreId) => void;
  /** Opens a finished game's page, or null if it isn't in the library. */
  opener: (download: FinishedDownload) => (() => void) | null;
}

export function Downloads({ bridge, downloads, asked, askAgain, forget, now, nimbus, busy, back, openStore, opener }: Props) {
  const finished = useFinished(bridge, downloads);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const all = [...downloads, ...asked];
  const stores = [...new Set<StoreId>(all.length ? all.map(({ store }) => store) : ['steam'])];

  return (
    <main className="plain downloads">
      <button type="button" className="button" onClick={back}>
        Back
      </button>
      <div className="page-head">
        <h1 ref={title} tabIndex={-1}>
          Downloads
        </h1>
        {stores.map((store) => (
          <button key={store} type="button" className="button" onClick={() => openStore(store)}>
            {store === 'steam' ? 'Open Steam’s downloads' : `Open ${STORE_NAMES[store]}`}
          </button>
        ))}
      </div>
      {all.length ? (
        <ul>
          {asked.map((one) => (
            <Asked key={one.id} game={one} askAgain={() => askAgain(one.id)} forget={() => forget(one.id)} />
          ))}
          {downloads.map((download, index) => (
            <Details key={download.id} download={download} now={now} nimbus={nimbus && index === 0} busy={busy} />
          ))}
        </ul>
      ) : finished.length ? (
        <p className="card-quiet">Nothing is downloading now.</p>
      ) : (
        <EmptyPage>
          <p>Nothing is downloading, and nothing has finished today. When Steam or Epic downloads a game, it shows here.</p>
        </EmptyPage>
      )}
      {finished.length > 0 && (
        <section className="finished" aria-labelledby="finished-today">
          <div className="finished-head">
            <h2 id="finished-today">Finished today</h2>
            <p className="card-quiet">{finishedTotal(finished)}</p>
          </div>
          <ul>
            {finished.map((one) => (
              <Finished key={`${one.id} ${one.finishedAt}`} download={one} open={opener(one)} />
            ))}
          </ul>
        </section>
      )}
      <p className="library-note">
        Steam and Epic do the downloading in the background, so keep them running, and pause or cancel there. Switching Aether to Offline doesn’t stop them. What finished comes from their own records,
        and the list starts again at midnight. Aether can’t see downloads in GOG, Xbox or the Riot Client yet.
      </p>
    </main>
  );
}

function Finished({ download, open }: { download: FinishedDownload; open: (() => void) | null }) {
  const { name, cover, store } = download;
  return (
    <li>
      <Cover src={cover} name={name} />
      <div>
        <h3 className="card-name">{name}</h3>
        <p>{finishedLine(download)}</p>
        <p className="card-quiet">{STORE_NAMES[store]}</p>
      </div>
      {open && (
        <button type="button" className="button" aria-label={`Open ${name}’s page`} onClick={open}>
          Open
        </button>
      )}
    </li>
  );
}

function Asked({ game: { name, cover, store }, askAgain, forget }: { game: AskedFor; askAgain: () => void; forget: () => void }) {
  const from = STORE_NAMES[store];
  return (
    <li className="download">
      <div className="download-head">
        <Cover src={cover} name={name} />
        <div>
          <h2>{name}</h2>
          <p role="status">Waiting for you to press Install in {from}’s window</p>
        </div>
      </div>
      <p className="card-quiet">
        {from} asks where to put each game, and Aether can’t answer for you. Once the download starts, Aether sends {from} to the tray and the progress shows here.
      </p>
      <div className="download-actions">
        <button type="button" className="button" onClick={askAgain}>
          Ask {from} again
        </button>
        <button type="button" className="button" aria-label={`Remove ${name} from this list`} onClick={forget}>
          Remove from this list
        </button>
      </div>
    </li>
  );
}

function Details({ download, now, nimbus, busy }: { download: GameDownload; now: Date; nimbus: boolean; busy: boolean }) {
  const { name, cover, store, speed, estimated } = download;
  const done = percent(download);
  const left = timeLeft(download);
  const facts = [
    ['Downloaded', amountLine(download)],
    speed && ['Speed', `${speedLine(speed.mbps)}, ${timeLine(speed.at, now)}`],
    left && ['Time left', left],
    ['From', STORE_NAMES[store]],
  ].filter((fact) => fact !== null);
  const bar = <Progress label={`${name} download`} value={done} />;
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
      {nimbus ? (
        <Ride status={download.status} done={done ?? 0} at={(done ?? 0) / 100} now={now} busy={busy}>
          {bar}
        </Ride>
      ) : (
        bar
      )}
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
          {estimateLine(download)}
        </p>
      )}
    </li>
  );
}
