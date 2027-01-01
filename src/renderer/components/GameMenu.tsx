import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { LibraryGame, Shelves, StoreId } from '../../shared/home';
import { CollectionMark } from './CollectionMark';
import { nextItem, placeMenu, startItems } from '../lib/menu';

/** Where a menu was asked for, in the window. */
export interface MenuSpot {
  x: number;
  y: number;
  /** Whether it was with the keyboard, which then starts on the first item. */
  keyboard: boolean;
}

interface Props {
  game: LibraryGame;
  at: MenuSpot;
  /** Whether it's running, so there is nothing to start. */
  playing: boolean;
  shelves: Shelves;
  /** `from` is missing for whichever copy comes first. */
  play: (from?: StoreId) => void;
  install: () => void;
  /** Missing if no store can be asked to remove it. */
  uninstall?: () => void;
  open: () => void;
  /** Compares it with another. Missing for an app. */
  compare?: () => void;
  /** These four are missing in the older version, which has no favourites, collections or hidden games. */
  setFavourite?: (on: boolean) => void;
  put?: (collection: number, on: boolean) => void;
  setPinned?: (on: boolean) => void;
  /** Puts it in Play next. Missing for an app too. */
  setNext?: (on: boolean) => void;
  setHidden?: (on: boolean) => void;
  /** These two are only there for a file the owner added. */
  edit?: () => void;
  remove?: () => void;
  close: () => void;
}

/** What can be done with a game, beside the pointer. It covers the window, so that a click anywhere else only closes it. */
export function GameMenu({ game, at, playing, shelves, play, install, uninstall, open, compare, setFavourite, put, setPinned, setNext, setHidden, edit, remove, close }: Props) {
  const cover = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const favourite = shelves.favourites.includes(game.id);
  const pinned = shelves.pinned.includes(game.id);
  const next = shelves.next.includes(game.id);
  const hidden = shelves.hidden.includes(game.id);
  // A smart collection chooses its own games.
  const collections = shelves.collections.filter(({ rules }) => !rules);

  useLayoutEffect(() => {
    const el = menu.current!;
    // In front of everything, whatever it's inside.
    cover.current!.showPopover();
    const { left, top } = placeMenu(at, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    (at.keyboard ? items(el)[0]! : el).focus({ preventScroll: true });
  }, [at]);

  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  // As with any menu in Windows, going to another window closes it.
  useEffect(() => {
    const leave = () => latest.current();
    window.addEventListener('blur', leave);
    window.addEventListener('resize', leave);
    return () => {
      window.removeEventListener('blur', leave);
      window.removeEventListener('resize', leave);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      return close();
    }
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const all = items(menu.current!);
    const next = nextItem(event.key, all.indexOf(document.activeElement as HTMLElement), all.map((item) => item.textContent.trim()));
    if (next === null) return;
    event.preventDefault();
    all[next]!.focus();
  };

  const item = (label: string, act: () => void, off = false) => (
    <button
      key={label}
      type="button"
      role="menuitem"
      tabIndex={-1}
      aria-disabled={off}
      onClick={() => {
        if (off) return;
        // First, because this puts the keyboard back, and what it does can move it on.
        close();
        act();
      }}
    >
      {label}
    </button>
  );

  const about = (label: string, children: ReactNode) => (
    <div role="group" aria-label={label}>
      {children}
    </div>
  );

  return (
    <div
      ref={cover}
      className="menu-cover"
      popover="manual"
      onKeyDown={onKeyDown}
      onClick={(event) => event.target === event.currentTarget && close()}
      // Straight away, so that the right button can open another game's menu instead.
      onPointerDown={(event) => event.button === 2 && event.target === event.currentTarget && close()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        ref={menu}
        className="game-menu"
        role="menu"
        aria-label={game.name}
        tabIndex={-1}
        // The pointer and the keyboard share one place, so that only one item is ever picked out.
        onPointerMove={(event) => ((event.target as HTMLElement).closest<HTMLElement>('[role^="menuitem"]') ?? event.currentTarget).focus({ preventScroll: true })}
        onPointerLeave={(event) => event.currentTarget.focus({ preventScroll: true })}
      >
        <p aria-hidden="true">{game.name}</p>
        {about(
          'Start',
          <>
            {playing ? item('Playing', close, true) : startItems(game).map(({ label, from }) => item(label, () => (game.installed ? play(from) : install())))}
            {item(`About this ${game.kind}`, open)}
            {compare && item('Compare with another', compare)}
          </>,
        )}
        {(setFavourite || setPinned || setNext) &&
          about(
            'Favourites and Home',
            <>
              {setFavourite && item(favourite ? 'Remove from favourites' : 'Add to favourites', () => setFavourite(!favourite))}
              {setPinned && !hidden && item(pinned ? 'Unpin from Home' : 'Pin to Home', () => setPinned(!pinned))}
              {setNext && !hidden && item(next ? 'Remove from Play next' : 'Add to Play next', () => setNext(!next))}
            </>,
          )}
        {put && collections.length > 0 && (
          <div role="group" aria-label="Collections">
            <p aria-hidden="true">Collections</p>
            {collections.map((one) => {
              const { id, name, games } = one;
              const added = games.includes(game.id);
              // Stays open, so that more than one can be chosen.
              return (
                <button key={id} type="button" role="menuitemcheckbox" tabIndex={-1} aria-checked={added} onClick={() => put(id, !added)}>
                  <span>
                    <CollectionMark collection={one} />
                    {name}
                  </span>
                  {added && (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {edit && remove && about('The file you added', <>{item('Edit', edit)}{item('Remove from Aether', remove)}</>)}
        {uninstall && !playing && about('On this PC', item('Uninstall…', uninstall))}
        {setHidden && about('Hide', item(hidden ? 'Show again' : `Hide this ${game.kind}`, () => setHidden(!hidden)))}
      </div>
    </div>
  );
}

const items = (menu: HTMLElement) => [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
