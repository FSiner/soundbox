import { AlarmClock, ListMusic, MicVocal, Moon, Pause, PictureInPicture2, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { clock } from "../lib/format";
import { useLibrary } from "../lib/library";
import { ensureLyrics } from "../lib/lyrics";
import { useMiniWindow } from "../lib/miniWindow";
import { usePlayer } from "../lib/player";
import { useShortcuts } from "../lib/shortcuts";
import { useSleep } from "../lib/sleep";
import { Cover } from "./Cover";
import { LyricsPanel } from "./LyricsPanel";
import { SleepPanel, sleepLeft } from "./SleepPanel";

function DeckButton({ label, onClick, pressed, disabled, className = "", children }: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className={`relative grid size-9 shrink-0 place-items-center rounded-full disabled:opacity-35 ${
        pressed ? "text-brass-hi" : "text-deck-mute hover:text-white"
      } hover:bg-deck-2 ${className}`}
    >
      {children}
      {pressed && <span className="absolute bottom-0.5 size-1 rounded-full bg-brass-hi" aria-hidden />}
    </button>
  );
}

export function PlayerBar() {
  const p = usePlayer();
  const sleep = useSleep();
  const mini = useMiniWindow();
  const [panel, setPanel] = useState<"queue" | "sleep" | "lyrics" | null>(null);
  const queueOpen = panel === "queue";
  const lyricsOpen = panel === "lyrics";
  const toggleLyrics = () => setPanel(lyricsOpen ? null : "lyrics");
  const sleepOpen = panel === "sleep";
  const setQueueOpen = (f: (o: boolean) => boolean) => setPanel(f(queueOpen) ? "queue" : null);
  const toggleSleep = () => setPanel(sleepOpen ? null : "sleep");
  const closePanel = useCallback(() => setPanel(null), []);
  const sleepOn = !!sleep.sleepMode;
  const alarmOn = !!sleep.nextAlarm;
  const sleepLabel = sleepOn ? (sleep.sleepMode === "song" ? "이 곡 끝나면 멈춰요" : `${sleepLeft(sleep.sleepEndsAt, sleep.now)} 뒤 멈춰요`) : "";
  useShortcuts();
  const s = p.current;
  // 들은 노래의 가사는 미리 찾아 둔다: 다음에 인터넷 없이도 보이게.
  const playingSong = p.playing ? s : null;
  useEffect(() => {
    if (!playingSong) return;
    const t = setTimeout(() => void ensureLyrics(playingSong).catch(() => {}), 3000);
    return () => clearTimeout(t);
  }, [playingSong?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = p.duration ? Math.min(100, (p.time / p.duration) * 100) : 0;
  const vol = p.muted ? 0 : p.volume;
  const repeatLabel = p.repeat === "one" ? "한 곡 반복 중" : p.repeat === "all" ? "전체 반복 중" : "반복 안 함";

  return (
    <footer aria-label="플레이어" className="relative z-30 shrink-0 bg-deck pb-[env(safe-area-inset-bottom)] text-white">
      <div className="absolute inset-x-0 top-0 h-0.5 bg-deck-2 md:hidden" aria-hidden>
        <div className="h-full bg-brass-hi" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex items-center gap-3 px-3 py-2.5 md:gap-6 md:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-3 md:w-80 md:flex-none">
          <Cover song={s} dark className="size-12" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{s ? s.title : "재생 중인 노래가 없어요"}</p>
            <p className="truncate text-xs text-deck-mute">
              {s ? `${s.artist || "알 수 없는 채널"}${p.label ? ` · ${p.label}` : ""}` : "목록에서 노래를 눌러 보세요"}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-center gap-0.5 md:flex-1">
          <div className="flex items-center gap-0.5 md:gap-2">
            <DeckButton label={p.shuffle ? "섞어 듣기 켜짐" : "섞어 듣기"} pressed={p.shuffle} onClick={p.toggleShuffle} className="hidden md:grid">
              <Shuffle size={17} />
            </DeckButton>
            <DeckButton label="이전 곡" onClick={p.prev} disabled={!s} className="hidden sm:grid">
              <SkipBack size={18} fill="currentColor" />
            </DeckButton>
            <button
              type="button"
              aria-label={p.playing ? "일시정지" : "재생"}
              title={p.playing ? "일시정지 (Space)" : "재생 (Space)"}
              onClick={p.toggle}
              disabled={!s}
              className="mx-1 grid size-11 shrink-0 place-items-center rounded-full bg-brass-hi text-on-brass hover:brightness-110 disabled:opacity-40"
            >
              {p.playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" className="translate-x-px" />}
            </button>
            <DeckButton label="다음 곡" onClick={p.next} disabled={!s}>
              <SkipForward size={18} fill="currentColor" />
            </DeckButton>
            <DeckButton label={repeatLabel} pressed={p.repeat !== "off"} onClick={p.cycleRepeat} className="hidden md:grid">
              {p.repeat === "one" ? <Repeat1 size={17} /> : <Repeat size={17} />}
            </DeckButton>
            <DeckButton label={sleepLabel || "잠들기 · 알람"} pressed={sleepOpen || sleepOn || alarmOn} onClick={toggleSleep} className="md:hidden">
              <Moon size={18} />
            </DeckButton>
            <DeckButton label="가사" pressed={lyricsOpen} onClick={toggleLyrics} disabled={!s} className="md:hidden">
              <MicVocal size={18} />
            </DeckButton>
            <DeckButton label="지금 재생 목록" pressed={queueOpen} onClick={() => setQueueOpen(o => !o)} className="md:hidden">
              <ListMusic size={18} />
            </DeckButton>
          </div>
          <div className="hidden w-full max-w-xl items-center gap-2 text-xs tabular-nums text-deck-mute md:flex">
            <span className="w-11 text-right">{clock(p.time)}</span>
            <input
              type="range"
              className="bar min-w-0 flex-1"
              min={0}
              max={p.duration || 0}
              step={0.1}
              value={Math.min(p.time, p.duration || 0)}
              onChange={e => p.seek(Number(e.target.value))}
              disabled={!s}
              aria-label="재생 위치"
              aria-valuetext={`${clock(p.time)} / ${clock(p.duration)}`}
              style={{ "--fill": `${pct}%` } as CSSProperties}
            />
            <span className="w-11">{clock(p.duration)}</span>
          </div>
        </div>

        <div className="hidden items-center justify-end gap-1 md:flex md:w-80">
          <button
            type="button"
            onClick={toggleSleep}
            aria-pressed={sleepOpen}
            aria-label={`잠들기 · 알람${sleepLabel ? `, ${sleepLabel}` : ""}${alarmOn ? ", 알람 켜짐" : ""}`}
            title="수면 타이머 · 기상 알람"
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold tabular-nums hover:bg-deck-2 ${
              sleepOpen || sleepOn || alarmOn ? "text-brass-hi" : "text-deck-mute hover:text-white"
            }`}
          >
            <Moon size={17} aria-hidden />
            {sleepOn && <span>{sleep.sleepMode === "song" ? "곡 끝" : sleepLeft(sleep.sleepEndsAt, sleep.now)}</span>}
            {alarmOn && <AlarmClock size={15} aria-hidden />}
          </button>
          {mini.available && (
            <DeckButton label="작은 창으로 보기" onClick={() => mini.setMini(true)}>
              <PictureInPicture2 size={17} />
            </DeckButton>
          )}
          <DeckButton label="가사" pressed={lyricsOpen} onClick={toggleLyrics} disabled={!s}>
            <MicVocal size={18} />
          </DeckButton>
          <DeckButton label="지금 재생 목록" pressed={queueOpen} onClick={() => setQueueOpen(o => !o)}>
            <ListMusic size={18} />
          </DeckButton>
          <DeckButton label={p.muted ? "소리 켜기" : "소리 끄기"} onClick={p.toggleMute}>
            {vol === 0 ? <VolumeX size={18} /> : vol < 0.5 ? <Volume1 size={18} /> : <Volume2 size={18} />}
          </DeckButton>
          <input
            type="range"
            className="bar w-28"
            min={0}
            max={1}
            step={0.01}
            value={vol}
            onChange={e => p.setVolume(Number(e.target.value))}
            aria-label="음량"
            aria-valuetext={`${Math.round(vol * 100)}%`}
            style={{ "--fill": `${vol * 100}%` } as CSSProperties}
          />
        </div>
      </div>
      {queueOpen && <QueuePanel onClose={closePanel} />}
      {sleepOpen && <SleepPanel onClose={closePanel} />}
      {lyricsOpen && <LyricsPanel onClose={closePanel} />}
    </footer>
  );
}

function QueuePanel({ onClose }: { onClose: () => void }) {
  const p = usePlayer();
  const { songById } = useLibrary();
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "center" });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="absolute bottom-full right-0 flex max-h-[min(60dvh,520px)] w-full flex-col rounded-t-xl border border-b-0 border-line bg-paper text-ink shadow-2xl sm:right-4 sm:w-96">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-bold">지금 재생 목록</h2>
          <p className="truncate text-xs text-mute">{p.queue.length ? `${p.label || "노래"} · ${p.queue.length}곡${p.shuffle ? " · 섞어 듣기" : ""}` : "비어 있어요"}</p>
        </div>
        <button type="button" aria-label="닫기" onClick={onClose} className="grid size-8 place-items-center rounded-md text-mute hover:bg-fog hover:text-ink">
          <X size={17} />
        </button>
      </div>
      {p.queue.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-mute">목록에서 노래를 누르면 여기에 차례가 나와요.</p>
      ) : (
        <ol ref={list} className="scroll-thin min-h-0 flex-1 overflow-y-auto py-1">
          {p.queue.map((id, i) => {
            const s = songById.get(id);
            if (!s) return null;
            const cur = i === p.index;
            return (
              <li key={`${id}-${i}`}>
                <button
                  type="button"
                  onClick={() => p.jumpTo(i)}
                  aria-current={cur ? "true" : undefined}
                  className={`flex w-full items-center gap-3 px-4 py-2 text-left ${cur ? "bg-hl" : "hover:bg-fog/70"}`}
                >
                  <span className="w-5 shrink-0 text-right text-xs tabular-nums text-mute">
                    {cur && p.playing ? (
                      <span className="eq text-brass-ink">
                        <i />
                        <i />
                        <i />
                      </span>
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm font-semibold ${cur ? "text-brass-ink" : ""}`}>{s.title}</span>
                    <span className="block truncate text-xs text-mute">{s.artist || "알 수 없는 채널"}</span>
                  </span>
                  <span className="text-xs tabular-nums text-mute">{clock(s.duration)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
