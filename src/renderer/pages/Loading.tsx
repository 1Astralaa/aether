import type { Season } from '../../shared/seasons';
import { Festivities } from '../components/Festivities';
import { Journey } from '../components/Journey';
import { LATEST_UPDATE } from '../lib/changelog';
import { loadedShare, type Loaded } from '../lib/loading';

/** Shown each time Aether opens, until there is a page to show. `season` is missing for most of the year. */
export function Loading({ loaded, now, season }: { loaded: Loaded; now: Date; season?: Season }) {
  return (
    <main className="loading">
      {season && <Festivities season={season} />}
      <Journey label="Loading Aether" value={loadedShare(loaded)} now={now} />
      <h1>{season ? season.greeting(now) : 'Aether'}</h1>
      <p>{season ? `Aether ${LATEST_UPDATE.version}` : LATEST_UPDATE.version}</p>
    </main>
  );
}
