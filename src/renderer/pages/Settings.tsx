import type { LibraryScan } from '../../shared/home';
import { timeLine } from '../lib/home';
import { foundLine } from '../lib/library';

interface Props {
  scan: LibraryScan;
  scanning: boolean;
  now: Date;
  startScan: () => void;
}

export function Settings({ scan, scanning, now, startScan }: Props) {
  return (
    <main className="narrow">
      <h1>Settings</h1>
      <section className="setting" aria-labelledby="this-pc">
        <div>
          <h2 id="this-pc">This PC</h2>
          <p>
            {foundLine(scan)}. Checked {timeLine(scan.scannedAt, now)}.
          </p>
        </div>
        <button type="button" className="button" aria-disabled={scanning} onClick={() => !scanning && startScan()}>
          {scanning ? 'Scanning' : 'Scan'}
        </button>
      </section>
      {scan.problems.length > 0 && (
        <section className="problems" aria-labelledby="skipped">
          <h2 id="skipped">Skipped</h2>
          <ul>
            {scan.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </section>
      )}
      <p>Themes, your store accounts and the connection list aren’t built yet. They’ll be here.</p>
    </main>
  );
}
