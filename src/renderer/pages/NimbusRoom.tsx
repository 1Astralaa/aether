import { useContext, useEffect, useRef, useState } from 'react';
import type { LibraryGame, NimbusItem, Room, Shelves, ShownAchievement, Stardust } from '../../shared/home';
import { Picture } from '../components/Achievements';
import { ChooseShown } from '../components/ChooseShown';
import { Critter } from '../components/Critter';
import { cardId } from '../components/GameCard';
import { BEDS, THINGS, Wearing } from '../components/Outfit';
import { StardustShop } from '../components/StardustShop';
import { Trophy } from '../components/Trophy';
import { notHidden } from '../lib/collections';
import { count, rarityLine } from '../lib/game';
import { changeWall, finishedOn, inView, onWall, skyAt, startLine, trophyLine, trophySize } from '../lib/room';

interface Props {
  /** Null until his trophies have been counted. */
  room: Room | null;
  library: LibraryGame[];
  shelves: Shelves;
  now: Date;
  /** While a game is open, when he keeps still. */
  busy: boolean;
  /** What he is doing if he isn't in his room, because there is only one of him. */
  away: 'showing' | 'downloading' | null;
  /** Null until it has been counted, and in the older version. */
  stardust: Stardust | null;
  unlock: (item: NimbusItem) => void;
  use: (item: NimbusItem, on: boolean) => void;
  /** Null lets Aether pick. */
  show: (shown: ShownAchievement[] | null) => void;
  back: () => void;
  open: (game: LibraryGame, row?: string) => void;
}

const PANEL_ID = 'choose-shown';
const SHOP_ID = 'stardust-shop';

/** Nimbus's own room, with a trophy for each finished game and the owner's best achievements on the wall. */
export function NimbusRoom({ room: all, library, shelves, now, busy, away, stardust, unlock, use, show, back, open }: Props) {
  const [choosing, setChoosing] = useState<'wall' | 'shop' | null>(null);
  const used = useContext(Wearing);
  const title = useRef<HTMLHeadingElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const spend = useRef<HTMLButtonElement>(null);
  // Going back from a game puts the keyboard on that game instead.
  useEffect(() => {
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, []);

  const games = notHidden(library, shelves);
  const room = all && inView(all, games);
  const wall = room ? onWall(room) : [];
  const gameOf = (id: string) => games.find((game) => game.id === id)!;
  const next = room?.started[0];
  const trophies = room?.trophies ?? [];

  const close = () => {
    setChoosing(null);
    (choosing === 'shop' ? spend : choose).current?.focus();
  };
  const paper = used.find((id) => id.endsWith('-wall'));
  const rug = used.find((id) => id.endsWith('-rug'));
  const bed = used.map((id) => BEDS[id]).find(Boolean);
  const things = Object.keys(THINGS).filter((id) => used.includes(id));

  return (
    <main className="wide room-page">
      <div className="room-head">
        <div>
          <h1 ref={title} tabIndex={-1}>
            Nimbus’s room
          </h1>
          <p>{!room ? 'Counting his trophies…' : trophies.length ? `${count(trophies.length)} ${trophies.length === 1 ? 'trophy' : 'trophies'}, one for each game you’ve unlocked everything in.` : 'Unlock every achievement in a game and he gets a trophy for it.'}</p>
          {away && <p>{away === 'downloading' ? 'He’s out, keeping an eye on your download.' : 'He’s out, showing you what’s new.'}</p>}
        </div>
        <div className="home-buttons">
          {stardust && (
            <button type="button" className="chip" ref={spend} data-show="stardust" aria-expanded={choosing === 'shop'} aria-controls={SHOP_ID} onClick={() => setChoosing(choosing === 'shop' ? null : 'shop')}>
              {choosing === 'shop' ? 'Close' : `Spend stardust: ${count(stardust.balance)}`}
            </button>
          )}
          {room && room.unlocked.length > 0 && (
            <button type="button" className="chip" ref={choose} data-show="wall" aria-expanded={choosing === 'wall'} aria-controls={PANEL_ID} onClick={() => setChoosing(choosing === 'wall' ? null : 'wall')}>
              {choosing === 'wall' ? 'Close' : 'Choose achievements'}
            </button>
          )}
          <button type="button" className="button" onClick={back}>
            Back to Profile
          </button>
        </div>
      </div>

      {stardust && choosing === 'shop' && <StardustShop id={SHOP_ID} stardust={stardust} now={now} unlock={unlock} use={use} close={close} />}
      {room && choosing === 'wall' && <ChooseShown id={PANEL_ID} unlocked={room.unlocked} wall={wall} chosen={room.shown !== null} now={now} put={(one, up) => show(changeWall(wall, one, up))} reset={() => show(null)} close={close} />}

      <div className="room">
        {paper && <span className="room-paper" data-paper={paper} aria-hidden="true" />}
        <div className="room-wall">
          <Window sky={skyAt(now)} />
          <section className="room-best" aria-labelledby="room-best">
            <h2 id="room-best">Best achievements</h2>
            {wall.length > 0 ? (
              <ul className="frames">
                {wall.map((one) => {
                  const row = `room-${one.id}-`;
                  return (
                    <li key={`${one.gameId} ${one.id}`}>
                      <button type="button" className="frame" id={cardId(one.gameId, row)} title={one.description || undefined} onClick={() => open(gameOf(one.gameId), row)}>
                        <span className="frame-picture">
                          <Picture src={one.picture} unlocked />
                        </span>
                        <span className="frame-text">
                          <span className="card-name">{one.name}</span>
                          <span className="card-quiet">{one.game}</span>
                          {one.rarity !== null && <span className="card-quiet">{rarityLine(one.rarity)}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              room && <p>{room.unlocked.length ? 'The wall is empty. Press Choose achievements to put some up.' : 'Nothing to put up yet. Your achievements can go here once you unlock some on Steam.'}</p>
            )}
          </section>
        </div>

        <section aria-labelledby="room-trophies">
          <h2 id="room-trophies">Trophies</h2>
          {room && (
            <ul className="trophies">
              {trophies.map((one) => {
                const game = gameOf(one.gameId);
                return (
                  <li key={one.gameId}>
                    <button type="button" className="trophy-place" data-size={trophySize(one)} id={cardId(one.gameId, 'room-trophy-')} title={`${game.name}. ${trophyLine(one)}`} onClick={() => open(game, 'room-trophy-')}>
                      <Trophy cover={game.cover} />
                      <span className="trophy-text">
                        <span className="card-name">{game.name}</span>
                        <span className="card-quiet">{finishedOn(one)}</span>
                        <span className="unseen">{trophyLine(one)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {next && (
                <li>
                  <button type="button" className="trophy-place" data-size="small" id={cardId(next.gameId, 'room-next-')} title={`${gameOf(next.gameId).name} is closest to a trophy`} onClick={() => open(gameOf(next.gameId), 'room-next-')}>
                    <Trophy ghost />
                    <span className="trophy-text">
                      <span className="card-name">Next: {gameOf(next.gameId).name}</span>
                      <span className="card-quiet">{startLine(next)}</span>
                    </span>
                  </button>
                </li>
              )}
              {!trophies.length && !next && <li className="trophies-none">An empty shelf, for now.</li>}
            </ul>
          )}
        </section>

        <div className="room-floor">
          <span className="room-rug" data-rug={rug} aria-hidden="true" />
          {bed ? <img className="room-bed-own" src={bed} alt="" draggable={false} /> : <span className="room-bed" aria-hidden="true" />}
          {things.length > 0 && (
            <div className="room-things" aria-hidden="true">
              {things.map((id) => (
                <img key={id} src={THINGS[id]} alt="" draggable={false} />
              ))}
            </div>
          )}
          {!away && <Critter now={now} busy={busy} roams floor />}
        </div>
      </div>

      <p className="library-note">Trophies and achievements come from what Steam has saved on this PC, so a game can be missing until Steam has shown its page. Games from Epic, GOG and Xbox can’t win one yet, because Aether can’t read their achievements. The more there was to unlock, the bigger the trophy, and he keeps it if the game gets more achievements later.</p>
    </main>
  );
}

/** Only for looks, so screen readers skip it. The sky goes by the PC's clock. */
function Window({ sky }: { sky: ReturnType<typeof skyAt> }) {
  return (
    <svg className="room-window" data-sky={sky} viewBox="0 0 180 200" aria-hidden="true">
      <path className="window-sky" d="M10 10h160v170H10z" />
      {sky === 'night' ? (
        <>
          <path className="window-light" d="M118 38a26 26 0 1 0 22 40 22 22 0 0 1-22-40z" />
          <path className="window-light" d="m40 44 2 6 6 2-6 2-2 6-2-6-6-2 6-2zM68 104l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM134 122l1.500 4 4 1.500-4 1.500-1.500 4-1.500-4-4-1.500 4-1.500z" />
        </>
      ) : (
        <>
          <circle className="window-light" cx="118" cy={sky === 'day' ? 58 : 128} r="22" />
          <path className="window-cloud" d="M34 88a12 12 0 0 1 12-14 16 16 0 0 1 30-2 11 11 0 0 1 8 16zM104 112a9 9 0 0 1 10-10 12 12 0 0 1 22 0 9 9 0 0 1 8 10z" />
        </>
      )}
      <path className="window-hill" d="M10 160c30-22 56-22 84-6s52 8 76-8v34H10z" />
      <path className="window-frame" d="M10 10h160v170H10zM90 10v170M10 92h160" />
      <path className="window-sill" d="M0 180h180v12H0z" />
    </svg>
  );
}
