import { Fragment } from 'react';

interface Props {
  developers: string[];
  publishers: string[];
  /** Shows more about one of them. Missing in the older version, where they are only names. */
  show?: (name: string) => void;
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((name) => b.includes(name));

/** Who made a game and who publishes it, on its own page. */
export function Makers({ developers, publishers, show }: Props) {
  if (!developers.length && !publishers.length) return null;
  if (same(developers, publishers)) return <p>Developed and published by <Names names={developers} show={show} /></p>;
  return (
    <>
      {developers.length > 0 && <p>Developed by <Names names={developers} show={show} /></p>}
      {publishers.length > 0 && <p>Published by <Names names={publishers} show={show} /></p>}
    </>
  );
}

function Names({ names, show }: { names: string[]; show: Props['show'] }) {
  return new Intl.ListFormat('en-GB').formatToParts(names).map(({ type, value }, i) =>
    type === 'element' && show ? (
      <button key={i} type="button" className="link maker-link" aria-label={`${value}: see more of their games`} onClick={() => show(value)}>
        {value}
      </button>
    ) : (
      <Fragment key={i}>{value}</Fragment>
    ),
  );
}
