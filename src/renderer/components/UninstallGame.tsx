import { useEffect, useRef } from 'react';
import { STORE_NAMES, type LibraryGame, type StoreId } from '../../shared/home';
import { nameList } from '../lib/game';
import { sizeLine } from '../lib/library';
import { afterUninstall } from '../lib/uninstall';
import { Overlay } from './Overlay';

const TITLE_ID = 'uninstall-title';

interface Props {
  game: LibraryGame;
  uninstall: (from: StoreId) => void;
  close: () => void;
}

/** Makes sure, before a store is asked to remove a game. */
export function UninstallGame({ game, uninstall, close }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  // Tells a screen reader what opened, and starts keyboard use from here, not on a button.
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const stores = game.uninstallFrom ?? [];
  const others = game.installedFrom.filter((id) => !stores.includes(id) && id !== 'own').map((id) => STORE_NAMES[id]);
  return (
    <Overlay kind="uninstall" labelledBy={TITLE_ID} close={close}>
      <h1 id={TITLE_ID} ref={title} tabIndex={-1}>
        Uninstall {game.name}?
      </h1>
      {stores.map((id) => (
        <p key={id}>{afterUninstall(id)}</p>
      ))}
      <p>Saved games can go too, unless the store keeps them online. Aether keeps your playtime, favourites and collections.</p>
      {game.sizeBytes !== null && game.installedFrom.length === 1 && <p>It takes up {sizeLine(game.sizeBytes)}.</p>}
      {others.length > 0 && <p>Aether can’t ask {nameList(others)} to remove the other copy.</p>}
      <div className="uninstall-buttons">
        <button type="button" className="button" onClick={close}>
          Keep it
        </button>
        {stores.map((id) => (
          <button key={id} type="button" className="button button-main" onClick={() => uninstall(id)}>
            {stores.length > 1 ? `Uninstall from ${STORE_NAMES[id]}` : 'Uninstall'}
          </button>
        ))}
      </div>
    </Overlay>
  );
}
