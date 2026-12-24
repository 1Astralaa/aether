import type { GameDownload } from '../../shared/home';
import { amountLine, percent, statusLine } from '../lib/downloads';
import { Cover } from './Cover';

export const DOWNLOAD_BAR_ID = 'download-bar';

/** Sits at the bottom of every page while a store is downloading. Opens the Downloads page. */
export function DownloadBar({ downloads, open }: { downloads: GameDownload[]; open: () => void }) {
  const [first, ...others] = downloads;
  if (!first) return null;
  const done = percent(first);
  const more = others.length ? `, and ${others.length} more` : '';
  return (
    <button
      type="button"
      id={DOWNLOAD_BAR_ID}
      className="download-bar"
      aria-label={`${first.name}: ${statusLine(first)}${done === null ? '' : `, ${done}%`}${more}. Show downloads`}
      onClick={open}
    >
      <span className="download-cover">
        <Cover src={first.cover} name="" />
      </span>
      <span className="download-title">
        <span className="card-name">{first.name}</span>
        <span className="card-quiet">
          {statusLine(first)}
          {more}
        </span>
      </span>
      <span className="progress" aria-hidden="true">
        <span style={{ width: `${done ?? 0}%` }} />
      </span>
      <span className="download-amount">
        <span>{done === null ? '' : `${done}%`}</span>
        <span className="card-quiet">{amountLine(first)}</span>
      </span>
    </button>
  );
}
