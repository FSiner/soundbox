import { Music2 } from "lucide-react";
import { useState, type CSSProperties } from "react";
import type { Song } from "../lib/types";

export function Cover({ song, className = "size-11", dark = false, style }: { song: Song | null; className?: string; dark?: boolean; style?: CSSProperties }) {
  const [broken, setBroken] = useState(false);
  if (song?.hasCover && !broken) {
    return <img src={`/media/cover/${song.id}`} alt="" loading="lazy" onError={() => setBroken(true)} className={`${className} shrink-0 rounded object-cover`} style={style} />;
  }
  return (
    <span className={`${className} grid shrink-0 place-items-center rounded ${dark ? "bg-deck-2 text-brass-hi" : "bg-fog text-mute"}`} style={style} aria-hidden>
      <Music2 size={18} />
    </span>
  );
}
