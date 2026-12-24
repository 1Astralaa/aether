export function Cover({ src, name }: { src: string | null; name: string }) {
  return src ? (
    <img className="cover" src={src} alt="" loading="lazy" draggable={false} />
  ) : (
    <span className="cover cover-plain" aria-hidden="true">
      {name}
    </span>
  );
}
