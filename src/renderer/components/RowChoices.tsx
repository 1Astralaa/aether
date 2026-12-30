import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { RowLayout } from '../../shared/layout';
import { moveRow, showRow } from '../lib/layout';
import { Switch } from './Switch';

interface Props<Id extends string, Page extends RowLayout<Id>> {
  page: Page & RowLayout<Id>;
  names: Record<Id, string>;
  change: (page: Page) => void;
  /** Choices that go before the rows. */
  children?: ReactNode;
}

/** Which rows a page shows, and in what order. */
export function RowChoices<Id extends string, Page extends RowLayout<Id>>({ page, names, change, children }: Props<Id, Page>) {
  /** The button that moved a row. Moving it in the page can lose the keyboard's place. */
  const pressed = useRef<HTMLButtonElement | null>(null);
  const [said, setSaid] = useState('');

  useLayoutEffect(() => {
    pressed.current?.focus({ preventScroll: true });
    pressed.current = null;
  }, [page]);

  const move = (row: Id, by: 1 | -1, button: HTMLButtonElement) => {
    pressed.current = button;
    const next = moveRow<Id, Page>(page, row, by);
    change(next);
    setSaid(`${names[row]} is now ${next.rows.findIndex((choice) => choice.row === row) + 1} of ${next.rows.length}.`);
  };

  const arrow = (row: Id, by: 1 | -1, stopped: boolean) => (
    <button type="button" className="arrow" aria-label={`Move ${names[row]} ${by === 1 ? 'down' : 'up'}`} aria-disabled={stopped} onClick={(event) => !stopped && move(row, by, event.currentTarget)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={by === 1 ? 'M5 9l7 7 7-7' : 'M5 15l7-7 7 7'} />
      </svg>
    </button>
  );

  return (
    <>
      <ul>
        {children}
        {page.rows.map(({ row, show }, at) => (
          <li key={row}>
            <span>{names[row]}</span>
            {arrow(row, -1, at === 0)}
            {arrow(row, 1, at === page.rows.length - 1)}
            <Switch label={`Show ${names[row]}`} on={show} change={(on) => change(showRow<Id, Page>(page, row, on))} />
          </li>
        ))}
      </ul>
      <p className="unseen" role="status">
        {said}
      </p>
    </>
  );
}
