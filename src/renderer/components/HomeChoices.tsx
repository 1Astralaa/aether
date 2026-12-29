import { useLayoutEffect, useRef, useState } from 'react';
import type { HomeLayout, HomeRowId } from '../../shared/layout';
import { moveRow, ROW_NAMES, showRow } from '../lib/layout';
import { Switch } from './Switch';

interface Props {
  home: HomeLayout;
  change: (home: HomeLayout) => void;
}

/** Which rows Home shows, and in what order. */
export function HomeChoices({ home, change }: Props) {
  /** The button that moved a row. Moving it in the page can lose the keyboard's place. */
  const pressed = useRef<HTMLButtonElement | null>(null);
  const [said, setSaid] = useState('');

  useLayoutEffect(() => {
    pressed.current?.focus({ preventScroll: true });
    pressed.current = null;
  }, [home]);

  const move = (row: HomeRowId, by: 1 | -1, button: HTMLButtonElement) => {
    pressed.current = button;
    const next = moveRow(home, row, by);
    change(next);
    setSaid(`${ROW_NAMES[row]} is now ${next.rows.findIndex((choice) => choice.row === row) + 1} of ${next.rows.length}.`);
  };

  const arrow = (row: HomeRowId, by: 1 | -1, stopped: boolean) => (
    <button type="button" className="arrow" aria-label={`Move ${ROW_NAMES[row]} ${by === 1 ? 'down' : 'up'}`} aria-disabled={stopped} onClick={(event) => !stopped && move(row, by, event.currentTarget)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={by === 1 ? 'M5 9l7 7 7-7' : 'M5 15l7-7 7 7'} />
      </svg>
    </button>
  );

  return (
    <>
      <ul>
        <li>
          <span>Greeting</span>
          <Switch label="Show Greeting" on={home.greeting} change={(greeting) => change({ ...home, greeting })} />
        </li>
        {home.rows.map(({ row, show }, at) => (
          <li key={row}>
            <span>{ROW_NAMES[row]}</span>
            {arrow(row, -1, at === 0)}
            {arrow(row, 1, at === home.rows.length - 1)}
            <Switch label={`Show ${ROW_NAMES[row]}`} on={show} change={(on) => change(showRow(home, row, on))} />
          </li>
        ))}
      </ul>
      <p className="unseen" role="status">
        {said}
      </p>
    </>
  );
}
