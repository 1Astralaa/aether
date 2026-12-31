import { useState } from 'react';

/** A cup with the game's picture on it. `ghost` is only its outline, for a game that isn't finished yet. The words beside it say everything. */
export function Trophy({ cover = null, ghost = false }: { cover?: string | null; ghost?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className="trophy" data-ghost={ghost} aria-hidden="true">
      <svg viewBox="0 0 120 132">
        <path className="trophy-handle" d="M30 24H12v12c0 17 11 28 26 29M90 24h18v12c0 17-11 28-26 29" />
        <path className="trophy-cup" d="M26 10h68v36c0 24-13 40-34 40S26 70 26 46z" />
        <path className="trophy-shade" d="M80 10h14v36c0 24-13 40-34 40 14-7 20-20 20-40z" />
        <path className="trophy-cup" d="M54 85h12l3 17H51z" />
        <path className="trophy-cup" d="M22 6h76v9H22z" />
        <path className="trophy-foot" d="M36 101h48v10H36zM28 111h64v21H28z" />
      </svg>
      {cover && cover !== broken ? <img src={cover} alt="" loading="lazy" draggable={false} onError={() => setBroken(cover)} /> : <b>{ghost ? '?' : '★'}</b>}
    </span>
  );
}
