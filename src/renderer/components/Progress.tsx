/** A bar for how much is done. With no number yet, it stays empty and says so to screen readers. */
export function Progress({ label, value }: { label: string; value: number | null }) {
  return (
    <span className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value ?? undefined} aria-valuetext={value === null ? 'Not known yet' : undefined}>
      <span style={{ width: `${value ?? 0}%` }} />
    </span>
  );
}
