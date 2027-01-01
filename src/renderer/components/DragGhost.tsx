import { useLayoutEffect, type RefObject } from 'react';
import type { LibraryGame } from '../../shared/home';
import { Cover } from './Cover';

/** The cover beside the mouse while a game is dragged onto a collection. In front of everything, and never in the mouse's way. */
export function DragGhost({ game, ghost, place }: { game: LibraryGame; ghost: RefObject<HTMLDivElement | null>; place: () => void }) {
  useLayoutEffect(() => {
    ghost.current!.showPopover();
    place();
  }, [ghost, place]);
  return (
    <div ref={ghost} className="drag-ghost" popover="manual" aria-hidden="true">
      <Cover src={game.cover} name={game.name} />
    </div>
  );
}
