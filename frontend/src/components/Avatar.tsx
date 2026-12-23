import { useState } from 'react';

/** La inicial al momento y, encima, la foto cuando llega. Si no llega, se queda la inicial. */
export default function Avatar({ name, picture }: { name?: string; picture?: string }) {
  const [settled, setSettled] = useState<{ picture?: string; loaded: boolean }>({ loaded: false });
  const loaded = settled.loaded && settled.picture === picture;
  const failed = !settled.loaded && !!picture && settled.picture === picture;
  return (
    <span className="avatar" aria-hidden="true">
      {!loaded && <span>{(name?.trim()[0] ?? 'U').toUpperCase()}</span>}
      {picture && !failed && (
        <img
          src={picture}
          alt=""
          referrerPolicy="no-referrer"
          onLoad={() => setSettled({ picture, loaded: true })}
          onError={() => setSettled({ picture, loaded: false })}
        />
      )}
    </span>
  );
}
