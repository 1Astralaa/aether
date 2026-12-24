interface Props {
  label: string;
  on: boolean;
  change: (on: boolean) => void;
}

export function Switch({ label, on, change }: Props) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} onClick={() => change(!on)}>
      <span />
    </button>
  );
}
