import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { clock } from "../lib/format";
import { useLibrary } from "../lib/library";
import type { Playlist } from "../lib/types";
import { Cover } from "./Cover";
import { Modal, btnGhost, btnPrimary } from "./Dialogs";

// 보관함에서 노래를 골라 재생목록에 넣는 창.
export function SongPicker({ playlist, onClose }: { playlist: Playlist; onClose: () => void }) {
  const { lib, addToPlaylist, notify } = useLibrary();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const candidates = useMemo(() => {
    const inList = new Set(playlist.songIds);
    return (lib?.songs ?? []).filter(s => !inList.has(s.id)).sort((a, b) => b.addedAt - a.addedAt);
  }, [lib, playlist]);
  const needle = q.trim().toLowerCase();
  const shown = needle ? candidates.filter(s => `${s.title} ${s.artist}`.toLowerCase().includes(needle)) : candidates;

  const submit = async () => {
    if (!picked.length || busy) return;
    setBusy(true);
    try {
      const n = await addToPlaylist(playlist.id, picked);
      notify(`'${playlist.name}'에 ${n}곡을 담았어요.`);
      onClose();
    } catch (e) {
      notify((e as Error).message, "error");
      setBusy(false);
    }
  };

  return (
    <Modal
      wide
      title={`'${playlist.name}'에 노래 더하기`}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <span className="mr-auto text-sm text-mute tabular-nums">{picked.length ? `${picked.length}곡 고름` : "담을 노래를 골라 주세요"}</span>
          <button type="button" className={btnGhost} onClick={onClose}>취소</button>
          <button data-primary disabled={!picked.length || busy} className={btnPrimary}>
            {picked.length ? `${picked.length}곡 담기` : "담기"}
          </button>
        </>
      }
    >
      {candidates.length === 0 ? (
        <p className="py-10 text-center text-mute">
          {lib?.songs.length ? "보관함의 노래가 모두 이 재생목록에 들어 있어요." : "아직 받은 노래가 없어요. 위 칸에 유튜브 링크를 넣어 먼저 받아 주세요."}
        </p>
      ) : (
        <div className="flex h-full flex-col">
          <div className="relative mt-3">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" aria-hidden />
            <input
              data-autofocus
              type="search"
              aria-label="노래 찾기"
              value={q}
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => e.key === "Enter" && e.preventDefault()}
              placeholder="제목·채널 찾기"
              className="h-10 w-full rounded-full border border-line pl-9 pr-3 text-sm outline-none focus:border-ink"
            />
          </div>
          <ul className="scroll-thin -mx-2 mt-3 max-h-[46dvh] min-h-24 overflow-y-auto">
            {shown.map(s => {
              const on = picked.includes(s.id);
              return (
                <li key={s.id}>
                  <label className={`flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 ${on ? "bg-fog" : "hover:bg-fog/60"}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => setPicked(p => (on ? p.filter(x => x !== s.id) : [...p, s.id]))}
                      className="size-4 shrink-0 accent-ink"
                    />
                    <Cover song={s} className="size-9" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{s.title}</span>
                      <span className="block truncate text-xs text-mute">{s.artist || "알 수 없는 채널"}</span>
                    </span>
                    <span className="text-xs tabular-nums text-mute">{clock(s.duration)}</span>
                  </label>
                </li>
              );
            })}
            {shown.length === 0 && <li className="py-8 text-center text-sm text-mute">맞는 노래가 없어요.</li>}
          </ul>
        </div>
      )}
    </Modal>
  );
}
