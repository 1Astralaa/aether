import { ROOM_ID } from '../pages/pages';
import { count } from '../lib/game';
import { Mascot } from './Mascot';
import { Trophy } from './Trophy';

/** The way from the owner's profile into Nimbus's room. `trophies` is null until they have been counted. */
export function RoomDoor({ trophies, open }: { trophies: number | null; open: () => void }) {
  return (
    <button type="button" id={ROOM_ID} className="room-door" data-show="room" onClick={open}>
      <Mascot />
      <span className="room-door-text">
        <span className="room-door-title">Nimbus’s room</span>
        <span>{trophies === null ? 'Counting his trophies…' : trophies ? `${count(trophies)} ${trophies === 1 ? 'trophy' : 'trophies'}, and your best achievements on the wall` : 'Finish a game to win him a trophy'}</span>
      </span>
      <span className="room-door-trophies">
        {Array.from({ length: Math.min(trophies ?? 0, 3) }, (_, at) => (
          <Trophy key={at} />
        ))}
      </span>
      <span className="room-door-go">Visit</span>
    </button>
  );
}
