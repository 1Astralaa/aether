import type { ReactNode } from 'react';
import type { Song, SongButton } from '../../shared/home';

interface Props {
  song: Song;
  /** Why the last button did nothing. Empty if it worked. */
  problem: string;
  press: (song: Song, button: SongButton) => void;
}

const Icon = ({ children }: { children: ReactNode }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {children}
  </svg>
);

const BACK = <path d="M5 5h2.5v14H5zM19 5.6v12.8a.8.8 0 0 1-1.3.6l-8-6.4a.8.8 0 0 1 0-1.2l8-6.4a.8.8 0 0 1 1.3.6z" />;
const SKIP = <path d="M16.5 5H19v14h-2.5zM5 5.6v12.8a.8.8 0 0 0 1.3.6l8-6.4a.8.8 0 0 0 0-1.2l-8-6.4a.8.8 0 0 0-1.3.6z" />;
const PAUSE = <path d="M6.5 5h3.5v14H6.5zM14 5h3.5v14H14z" />;
const PLAY = <path d="M7 4.8v14.4a.8.8 0 0 0 1.2.7l11.5-7.2a.8.8 0 0 0 0-1.4L8.2 4.1A.8.8 0 0 0 7 4.8z" />;

/** The song that is playing in another program, with its picture and buttons. */
export function SongPlaying({ song, problem, press }: Props) {
  const button = (which: SongButton, label: string, icon: ReactNode, works: boolean) => (
    // Stays where the keyboard is, even if the next song can't be skipped.
    <button type="button" className="song-button" data-main={which === 'play' || undefined} aria-label={label} title={label} aria-disabled={!works} onClick={() => works && press(song, which)}>
      <Icon>{icon}</Icon>
    </button>
  );
  return (
    <section className="in-game-part" aria-labelledby="in-game-music">
      <h2 id="in-game-music">{song.app ? `Music from ${song.app}` : 'Music'}</h2>
      <div className="song">
        {song.picture ? (
          <img className="song-picture" src={song.picture} alt="" draggable={false} />
        ) : (
          <span className="song-picture" aria-hidden="true">
            <Icon>
              <path d="M9 17.5V5.2l11-2.2v12.5a3 3 0 1 1-2-2.8V7.3L11 8.7v8.8a3 3 0 1 1-2-2.8z" />
            </Icon>
          </span>
        )}
        <div className="song-text">
          <p className="song-title" title={song.title}>
            {song.title}
          </p>
          {song.artist && (
            <p className="song-artist" title={song.artist}>
              {song.artist}
            </p>
          )}
        </div>
        <div className="song-buttons">
          {button('back', 'Previous song', BACK, song.canGoBack)}
          {button('play', song.playing ? 'Pause' : 'Play', song.playing ? PAUSE : PLAY, song.canPause)}
          {button('skip', 'Next song', SKIP, song.canSkip)}
        </div>
      </div>
      <p className="card-quiet song-problem" role="status">
        {problem}
      </p>
    </section>
  );
}
