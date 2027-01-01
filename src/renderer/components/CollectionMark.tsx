import type { Collection, MarkIcon } from '../../shared/home';

const PATHS: Record<MarkIcon, string> = {
  heart: 'M12 20C7 16.5 4 13.4 4 9.6A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 8 2.2c0 3.8-3 6.9-8 10.4z',
  flag: 'M6 21V4h12.5l-3 4.25 3 4.25H6',
  trophy: 'M8 4h8v6a4 4 0 0 1-8 0zM8 6H4.5c0 3 1.4 4.8 3.9 5.2M16 6h3.5c0 3-1.4 4.8-3.9 5.2M12 14v5.5M8.5 20h7',
  people: 'M12.2 8a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0zM3 19.5c0-3.4 2.6-5.3 6-5.3s6 1.9 6 5.3M15.6 5a3.2 3.2 0 0 1 0 6M17.6 14.6c2.1.7 3.4 2.4 3.4 4.9',
  sword: 'M9 15 19.5 4.5M19.5 4.5H15L7.2 12.3M19.5 4.5V9l-7.8 7.8M5.5 11l7.5 7.5M8 16l-4 4',
  puzzle: 'M5 8.5h4.1a2.4 2.4 0 1 1 4.3 0h4.1v4.1a2.4 2.4 0 1 1 0 4.3V20H5z',
  car: 'M5 17H3v-4.5l3-1L8.5 7H15l3.5 4.5 2.5 1V17h-2M9.5 17h5M6 11.5h12.5M9.5 17.2a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0zM19 17.2a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0z',
  moon: 'M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2z',
  clock: 'M20.2 12a8.2 8.2 0 1 1-16.4 0 8.2 8.2 0 0 1 16.4 0zM12 7.2V12l3.2 2',
  leaf: 'M6.5 17C3.8 10 9 4.5 19.5 4.5 20.5 15 14 20 6.5 17zM4 20.5c2-4.3 5-7.3 9.5-9.5',
};

export function MarkPicture({ icon, size = 16 }: { icon: MarkIcon; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[icon]} />
    </svg>
  );
}

/** A collection's small picture in its colour, before its name. Without a picture it's a dot, or a star for a smart one. Nothing if the owner hasn't marked it. */
export function CollectionMark({ collection: { colour, icon, rules } }: { collection: Pick<Collection, 'colour' | 'icon' | 'rules'> }) {
  if (!colour && !icon && !rules) return null;
  return (
    <span className="mark" aria-hidden="true" data-plain={!colour || undefined} style={colour ? { color: `var(--mark-${colour})` } : undefined}>
      {icon ? (
        <MarkPicture icon={icon} />
      ) : rules ? (
        <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
          <path d="M7 .5 8.6 5.4 13.5 7 8.6 8.6 7 13.5 5.4 8.6 .5 7 5.4 5.4z" />
        </svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
          <circle cx="6" cy="6" r="5" />
        </svg>
      )}
    </span>
  );
}
