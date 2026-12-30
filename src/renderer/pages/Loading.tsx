import logo from '../../../assets/mascot-logo.svg';
import { Progress } from '../components/Progress';
import { LATEST_UPDATE } from '../lib/changelog';
import { loadedShare, type Loaded } from '../lib/loading';

/** Shown each time Aether opens, until there is a page to show. */
export function Loading({ loaded }: { loaded: Loaded }) {
  return (
    <main className="loading">
      <img src={logo} alt="" />
      <h1>Aether</h1>
      <Progress label="Loading Aether" value={loadedShare(loaded)} />
      <p>{LATEST_UPDATE.version}</p>
    </main>
  );
}
