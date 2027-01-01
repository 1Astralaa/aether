import { useEffect, useRef, useState } from 'react';
import type { NimbusItem, Stardust } from '../../shared/home';
import { count } from '../lib/game';
import { isWorn, ITEMS, itemsIn, priceLine, useLabel, WORTH, type Section } from '../lib/stardust';
import { Pose } from './Critter';
import { SeasonNow } from './Hat';
import { BEDS, THINGS, Wearing } from './Outfit';

interface Props {
  id: string;
  stardust: Stardust;
  now: Date;
  unlock: (item: NimbusItem) => void;
  use: (item: NimbusItem, on: boolean) => void;
  close: () => void;
}

/** What it looks like. Nimbus tries on what he can wear. */
function Sample({ item: { id, place }, now }: { item: NimbusItem; now: Date }) {
  const picture = THINGS[id] ?? BEDS[id];
  return (
    <span className="shop-sample" aria-hidden="true">
      {isWorn({ place }) ? (
        <SeasonNow value={null}>
          <Wearing value={[id]}>
            <span className="critter" data-act="stand" data-still="true">
              <span className="critter-place">
                <Pose act="stand" now={now} />
              </span>
            </span>
          </Wearing>
        </SeasonNow>
      ) : picture ? (
        <img src={picture} alt="" draggable={false} />
      ) : place === 'wall' ? (
        <span className="room-paper" data-paper={id} />
      ) : (
        <span className="room-rug" data-rug={id} />
      )}
    </span>
  );
}

/** Where stardust is spent, on outfits for Nimbus and things for his room. */
export function StardustShop({ id, stardust, now, unlock, use, close }: Props) {
  const [section, setSection] = useState<Section>('outfits');
  const panel = useRef<HTMLElement>(null);
  // Tells a screen reader what opened, and starts keyboard use from here.
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);

  const choice = (one: Section, label: string) => (
    <button type="button" className="chip" aria-pressed={section === one} onClick={() => setSection(one)}>
      {label}
    </button>
  );

  return (
    <section id={id} className="customise room-choose" ref={panel} tabIndex={-1} aria-labelledby={`${id}-title`} onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // Otherwise it would leave the page too.
        event.preventDefault();
        close();
      }}>
      <h2 id={`${id}-title`}>Spend stardust</h2>
      <p role="status">{count(stardust.balance)} stardust to spend.</p>
      <div className="room-find" role="group" aria-label="What to look at">
        {choice('outfits', 'Outfits')}
        {choice('room', 'His room')}
      </div>
      <ul className="shop">
        {itemsIn(stardust, section).map((item) => {
          const name = ITEMS[item.id] ?? item.id;
          return (
            <li key={item.id} className="shop-item" data-used={item.used}>
              <Sample item={item} now={now} />
              <h3 className="card-name">{name}</h3>
              <p className="card-quiet">{item.unlocked ? (item.used ? (isWorn(item) ? 'He’s wearing it' : 'In his room') : 'Unlocked') : priceLine(item, stardust.balance)}</p>
              {/* The same button in every state, so that the keyboard stays on it. */}
              {item.unlocked ? (
                <button key="button" type="button" className="button" aria-label={`${useLabel(item)}: ${name}`} onClick={() => use(item, !item.used)}>
                  {useLabel(item)}
                </button>
              ) : (
                <button key="button" type="button" className="button" aria-label={`Unlock ${name} for ${count(item.price)} stardust`} disabled={stardust.balance < item.price} onClick={() => unlock(item)}>
                  Unlock
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="shop-how">
        Stardust only comes from unlocking achievements in your games, and it can’t be bought. Each one gives {WORTH[0]!.stardust}, or more if it’s rare: {WORTH.slice(1).map(({ stardust: amount, players }) => `${amount} if ${players} of players have it`).join(', ')}. Only Steam’s achievements count, because Aether can’t read the other stores’ yet.
      </p>
      <div className="customise-end">
        <button type="button" className="button button-main" onClick={close}>
          Done
        </button>
      </div>
    </section>
  );
}
