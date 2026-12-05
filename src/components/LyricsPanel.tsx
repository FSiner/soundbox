import { Minus, Plus, RefreshCw, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { clock } from "../lib/format";
import { docFromRecord, ensureLyrics, guessTrack, lineAt, parseLrc, saveLyrics, searchLyrics, useLyrics, type LyricsDoc } from "../lib/lyrics";
import { usePlayer } from "../lib/player";
import type { Song } from "../lib/types";

type Found = Awaited<ReturnType<typeof searchLyrics>>[number];

export function LyricsPanel({ onClose }: { onClose: () => void }) {
  const p = usePlayer();
  const song = p.current;
  const { doc, loading, offline } = useLyrics(song);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => setSearching(false), [song?.id]);

  const src = doc?.source;
  const sub = !song ? "재생 중인 노래가 없어요" : src ? `${src.artist} · ${src.track}` : song.title;

  return (
    <div className="absolute bottom-full right-0 flex h-[min(72dvh,640px)] w-full flex-col rounded-t-xl border border-b-0 border-line bg-paper text-ink shadow-2xl sm:right-4 sm:w-[27rem]">
      <div className="flex items-center gap-2 border-b border-line py-2.5 pl-4 pr-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">가사</h2>
          <p className="truncate text-xs text-mute">{sub}</p>
        </div>
        {song && (
          <button
            type="button"
            onClick={() => setSearching(v => !v)}
            aria-pressed={searching}
            className={`flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold ${searching ? "bg-hl text-brass-ink" : "text-mute hover:bg-fog hover:text-ink"}`}
          >
            <Search size={14} aria-hidden />
            다른 가사 찾기
          </button>
        )}
        <button type="button" aria-label="닫기" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-md text-mute hover:bg-fog hover:text-ink">
          <X size={17} />
        </button>
      </div>

      {!song ? (
        <Empty>노래를 틀면 여기에 가사가 나와요.</Empty>
      ) : searching ? (
        <SearchPane song={song} onDone={() => setSearching(false)} />
      ) : !doc || (loading && doc.status === "unknown") ? (
        <Empty>가사를 찾는 중이에요…</Empty>
      ) : offline || doc.status === "unknown" ? (
        <Empty>
          지금은 인터넷에 연결되지 않아 가사를 찾지 못했어요.
          <br />
          한 번 찾아 둔 가사는 인터넷 없이도 보여요.
          <Retry song={song} />
        </Empty>
      ) : doc.status === "none" ? (
        <Empty>
          이 노래의 가사를 찾지 못했어요.
          <button type="button" onClick={() => setSearching(true)} className="mt-3 rounded-md bg-brass px-3 py-1.5 text-sm font-semibold text-on-brass hover:brightness-110">
            제목으로 직접 찾기
          </button>
        </Empty>
      ) : doc.status === "instrumental" ? (
        <Empty>가사가 없는 연주곡이에요.</Empty>
      ) : doc.synced ? (
        <Synced key={song.id} song={song} doc={doc} />
      ) : (
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <p className="mb-3 rounded-md bg-fog/70 px-3 py-2 text-xs text-mute">시간 정보가 없는 가사라 재생 위치를 따라가지 않아요.</p>
          <p className="whitespace-pre-line break-keep text-[15px] leading-8">{doc.plain}</p>
        </div>
      )}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center text-sm leading-relaxed text-mute break-keep">{children}</div>;
}

function Retry({ song }: { song: Song }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void ensureLyrics(song, { refresh: true }).finally(() => setBusy(false));
      }}
      className="mt-3 flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm font-semibold text-ink hover:bg-fog disabled:opacity-50"
    >
      <RefreshCw size={14} className={busy ? "animate-spin" : ""} aria-hidden />
      다시 찾기
    </button>
  );
}

/** 재생 위치에 맞춰 줄이 켜지고, 켜진 줄이 가운데로 온다. 줄을 누르면 그 자리로 간다. */
function Synced({ song, doc }: { song: Song; doc: LyricsDoc }) {
  const p = usePlayer();
  const lines = useMemo(() => parseLrc(doc.synced ?? ""), [doc.synced]);
  const [offset, setOffset] = useState(doc.offset ?? 0);
  const box = useRef<HTMLOListElement>(null);
  const userScroll = useRef(0);
  const at = lineAt(lines, p.time - offset + 0.15);

  // 시간 맞추기는 잠깐 뒤에 한 번만 저장한다.
  useEffect(() => {
    if ((doc.offset ?? 0) === offset) return;
    const t = setTimeout(() => void saveLyrics(song.id, { ...doc, offset }), 600);
    return () => clearTimeout(t);
  }, [offset]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (Date.now() - userScroll.current < 4000) return;
    const el = box.current?.querySelector<HTMLElement>(`[data-i="${Math.max(0, at)}"]`);
    const b = box.current;
    if (!el || !b) return;
    const top = el.offsetTop - b.clientHeight / 2 + el.clientHeight / 2;
    b.scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [at]);

  const bump = (d: number) => setOffset(o => Math.round((o + d) * 10) / 10);

  return (
    <>
      {doc.approx && (
        <p className="mx-4 mt-3 rounded-md bg-hl px-3 py-2 text-xs leading-relaxed text-ink break-keep">
          영상 길이가 음원과 달라서 가사가 조금 빠르거나 늦을 수 있어요. 아래 −·+ 단추로 맞춰 주세요.
        </p>
      )}
      <ol
        ref={box}
        onWheel={() => (userScroll.current = Date.now())}
        onTouchMove={() => (userScroll.current = Date.now())}
        className="scroll-thin relative min-h-0 flex-1 overflow-y-auto px-5 py-[30%]"
      >
        {lines.map((l, i) => {
          const cur = i === at;
          const past = i < at;
          return (
            <li key={i} data-i={i}>
              <button
                type="button"
                onClick={() => p.seek(Math.max(0, l.t + offset))}
                aria-current={cur ? "true" : undefined}
                className={`block w-full rounded-md px-2 py-1.5 text-left text-[17px] leading-snug break-keep transition-colors duration-300 hover:bg-fog/70 ${
                  cur ? "font-bold text-brass-ink" : past ? "text-mute/70" : "text-mute"
                }`}
              >
                {l.text || <span aria-hidden>♪</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <div className="flex items-center gap-1.5 border-t border-line px-4 py-2 text-xs">
        <span className="hidden font-semibold text-mute min-[400px]:inline">시간 맞추기</span>
        <button type="button" onClick={() => bump(-5)} aria-label="가사를 5초 빠르게" className="h-7 rounded-md border border-line px-1.5 font-semibold tabular-nums hover:bg-fog">
          −5
        </button>
        <button type="button" onClick={() => bump(-0.5)} aria-label="가사를 0.5초 빠르게" className="grid size-7 place-items-center rounded-md border border-line hover:bg-fog">
          <Minus size={13} />
        </button>
        <span className="w-14 text-center font-semibold tabular-nums" aria-live="polite">
          {offset === 0 ? "그대로" : `${offset > 0 ? "+" : ""}${offset.toFixed(1)}초`}
        </span>
        <button type="button" onClick={() => bump(0.5)} aria-label="가사를 0.5초 늦게" className="grid size-7 place-items-center rounded-md border border-line hover:bg-fog">
          <Plus size={13} />
        </button>
        <button type="button" onClick={() => bump(5)} aria-label="가사를 5초 늦게" className="h-7 rounded-md border border-line px-1.5 font-semibold tabular-nums hover:bg-fog">
          +5
        </button>
        {offset !== 0 && (
          <button type="button" onClick={() => setOffset(0)} className="rounded-md px-2 py-1 font-semibold text-mute hover:bg-fog hover:text-ink">
            되돌리기
          </button>
        )}
        <span className="ml-auto hidden text-mute sm:inline">LRCLIB</span>
      </div>
    </>
  );
}

function SearchPane({ song, onDone }: { song: Song; onDone: () => void }) {
  const g = guessTrack(song);
  const [q, setQ] = useState(`${g.artist} ${g.track}`.trim());
  const [list, setList] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const run = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const r = await searchLyrics(q);
      r.sort((a, b) => Math.abs(a.duration - song.duration) - Math.abs(b.duration - song.duration));
      setList(r.slice(0, 15));
    } catch {
      setErr("인터넷에 연결되지 않아 찾지 못했어요. 연결을 확인하고 다시 찾아 주세요.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void run();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <form onSubmit={run} className="flex gap-2 border-b border-line px-4 py-3">
        <label htmlFor="lyrics-q" className="sr-only">
          가수와 노래 제목
        </label>
        <input
          id="lyrics-q"
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="가수와 노래 제목"
          className="min-w-0 flex-1 rounded-md border border-line bg-paper px-3 py-1.5 text-sm focus:border-brass focus:outline-none focus:ring-2 focus:ring-brass/30"
        />
        <button type="submit" disabled={busy || !q.trim()} className="rounded-md bg-brass px-3 py-1.5 text-sm font-semibold text-on-brass hover:brightness-110 disabled:opacity-50">
          찾기
        </button>
      </form>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto py-1">
        {busy && !list ? (
          <p className="px-4 py-8 text-center text-sm text-mute">찾는 중이에요…</p>
        ) : err ? (
          <p className="px-4 py-8 text-center text-sm text-mute break-keep">{err}</p>
        ) : list && list.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-mute break-keep">찾은 가사가 없어요. 영어 제목이나 가수 이름만으로도 찾아 보세요.</p>
        ) : (
          <ul>
            {list?.map(r => {
              const diff = Math.round(r.duration - song.duration);
              const close = Math.abs(diff) <= 4;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      void saveLyrics(song.id, docFromRecord(r, song.duration));
                      onDone();
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-fog/70"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{r.trackName}</span>
                      <span className="block truncate text-xs text-mute">{r.artistName}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs">
                      <span className="block font-semibold text-mute">{r.instrumental ? "연주곡" : r.syncedLyrics ? "시간 맞춤" : "가사만"}</span>
                      <span className={`block tabular-nums ${close ? "text-brass-ink" : "text-mute"}`}>
                        {clock(r.duration)}
                        {!close && ` (${diff > 0 ? "+" : ""}${diff}초)`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="border-t border-line px-4 py-2 text-xs text-mute break-keep">길이가 이 노래({clock(song.duration)})와 비슷한 가사가 시간이 잘 맞아요.</p>
    </div>
  );
}
