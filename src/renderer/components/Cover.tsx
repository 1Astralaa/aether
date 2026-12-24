import { useState } from 'react';

/** The picture, or the name on a plain cover if there isn't one or it can't be loaded. */
export function Cover({ src, name }: { src: string | null; name: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return src && src !== broken ? (
    <img className="cover" src={src} alt="" loading="lazy" draggable={false} onError={() => setBroken(src)} />
  ) : (
    <span className="cover cover-plain" aria-hidden="true">
      {name}
    </span>
  );
}
