import { AlarmClock, Disc3, Maximize2, Moon, Pause, Play, RectangleHorizontal, SkipBack, SkipForward, X } from "lucide-react";
import { useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { clock } from "../lib/format";
import { canMoveWindow, dragRegion, setWindowBusy, startWindowDrag } from "../lib/windowDrag";
import { useMiniWindow } from "../lib/miniWindow";
import { usePlayer } from "../lib/player";
import { useSleep } from "../lib/sleep";
import { timeKo } from "../lib/format";
import { AlarmSection } from "./AlarmSection";
export { AlarmRinging } from "./AlarmSection";
import { Cover } from "./Cover";
import { Marquee } from "./Marquee";
import { Turntable } from "./Turntable";
import { useShortcuts } from "../lib/shortcuts";

export function sleepLeft(endsAt: number | null, now: number) {
  return endsAt ? clock(Math.max(0, (endsAt - now) / 1000)) : "";
}

const sleepChoices = [15, 30, 45, 60, 90];

// 재생 바의 달 단추를 누르면 열리는 칸: 수면 타이머와 기상 알람.
export function SleepPanel({ onClose }: { onClose: () => void }) {
  const s = useSleep();
  const p = usePlayer();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-brass bg-hl text-brass-ink" : "border-line hover:border-mute/60"}`;

  return (
    <div
      role="dialog"
      aria-label="잠들기 · 알람"
      className="scroll-thin absolute bottom-full right-0 max-h-[min(78dvh,680px)] w-full overflow-y-auto rounded-t-xl border border-b-0 border-line bg-paper text-ink shadow-2xl sm:right-4 sm:w-[25rem]"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-paper px-4 py-3">
        <h2 className="font-bold">잠들기 · 알람</h2>
        <button type="button" aria-label="닫기" onClick={onClose} className="grid size-8 place-items-center rounded-md text-mute hover:bg-fog hover:text-ink">
          <X size={17} />
        </button>
      </div>

      <section aria-labelledby="sleep-title" className="px-4 py-4">
        <h3 id="sleep-title" className="flex items-center gap-2 font-semibold">
          <Moon size={16} className="text-brass-ink" aria-hidden /> 수면 타이머
        </h3>
        {s.sleepMode ? (
          <div className="mt-3 flex items-center gap-3 rounded-lg bg-hl px-4 py-3">
            <div className="min-w-0 flex-1">
              {s.sleepMode === "song" ? (
                <p className="font-semibold">이 곡이 끝나면 멈춰요</p>
              ) : (
                <>
                  <p className="text-2xl font-bold tabular-nums tracking-tight">{sleepLeft(s.sleepEndsAt, s.now)}</p>
                  <p className="text-xs text-mute">{s.sleepEndsAt && `${timeKo(s.sleepEndsAt)}에 소리를 줄이며 멈춰요`}</p>
                </>
              )}
            </div>
            {s.sleepMode === "time" && (
              <button type="button" onClick={() => s.addSleep(10)} className="rounded-md border border-line bg-paper px-3 py-1.5 text-sm font-semibold hover:border-mute/60">
                +10분
              </button>
            )}
            <button type="button" onClick={s.stopSleep} className="rounded-md px-3 py-1.5 text-sm font-semibold text-mute hover:bg-paper hover:text-ink">
              끄기
            </button>
          </div>
        ) : (
          <p className="mt-1 text-sm text-mute">정한 시간이 지나면 1분에 걸쳐 소리를 줄이고 멈춰요.</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {sleepChoices.map(m => (
            <button
              key={m}
              type="button"
              onClick={() => {
                s.startSleep(m);
                if (!p.playing && p.current) p.resume();
              }}
              className={chip(s.sleepMode === "time" && s.sleepTotal === m * 60_000)}
            >
              {m < 60 ? `${m}분` : m === 60 ? "1시간" : `1시간 ${m - 60}분`}
            </button>
          ))}
          <button type="button" onClick={() => s.startSleep("song")} className={chip(s.sleepMode === "song")}>
            이 곡 끝나면
          </button>
        </div>
      </section>

      <AlarmSection />
    </div>
  );
}

// 작은 창: 화면 구석에 떠서 지금 나오는 곡과 재생 단추만 보여 준다.
// 작은 창은 제목 줄이 없다: 빈 곳을 끌면 창이 옮겨지고, 가장자리를 끌면 크기가 바뀐다(PC 창에서만, 마우스·펜·터치).
const frameless = canMoveWindow;

function dragWindow(e: ReactPointerEvent) {
  if ((e.target as HTMLElement).closest("button, input, a, [data-edge]")) return;
  startWindowDrag(e, 2);
}

const edges: [number, string][] = [
  [12, "inset-x-2 top-0 h-1.5 cursor-ns-resize"],
  [15, "inset-x-2 bottom-0 h-1.5 cursor-ns-resize"],
  [10, "inset-y-2 left-0 w-1.5 cursor-ew-resize"],
  [11, "inset-y-2 right-0 w-1.5 cursor-ew-resize"],
  [13, "left-0 top-0 size-3 cursor-nwse-resize"],
  [17, "bottom-0 right-0 size-3 cursor-nwse-resize"],
  [14, "right-0 top-0 size-3 cursor-nesw-resize"],
  [16, "bottom-0 left-0 size-3 cursor-nesw-resize"],
];

function ResizeEdges() {
  return edges.map(([hit, cls]) => (
    <div key={hit} data-edge aria-hidden className={`absolute z-10 touch-none ${cls}`} onPointerDown={e => startWindowDrag(e, hit)} />
  ));
}

export function MiniPlayer() {
  const p = usePlayer();
  const s = useSleep();
  const { setMini, style, setStyle } = useMiniWindow();
  useShortcuts();
  useEffect(() => {
    document.title = p.current ? `${p.current.title} · 사운드박스` : "사운드박스";
    return () => {
      document.title = "사운드박스";
    };
  }, [p.current]);

  const song = p.current;
  const pct = p.duration ? Math.min(100, (p.time / p.duration) * 100) : 0;
  const btn = "grid size-9 shrink-0 place-items-center rounded-full text-deck-mute hover:bg-deck-2 hover:text-white disabled:opacity-35";
  const status = s.sleepMode === "song" ? "이 곡 끝나면 멈춤" : s.sleepEndsAt ? `${sleepLeft(s.sleepEndsAt, s.now)} 뒤 멈춤` : "";
  const next = s.nextAlarm;
  const alarmText = next ? `알람 ${timeKo(next.nextAt)}` : "";
  // 창 크기에 맞춰 모양을 바꾼다: 세로로 넉넉하면 큰 표지를 가운데에.
  const { w, h } = useViewport();
  const turntable = style === "turntable";
  const tall = !turntable && h >= 250 && w >= 230;
  // 턴테이블: 세로로 길면 위에 턴테이블, 가로로 넉넉하면 왼쪽에 턴테이블. 세로가 짧으면 재생 위치 막대를 빼고 간격을 줄인다.
  const side = turntable && w >= h * 1.15 && w >= 420;
  const compact = turntable && !side && h < 340;

  const info = (center: boolean, big = false) => (
    <div className={`min-w-0 ${center ? "w-full text-center" : "flex-1"}`}>
      <Marquee text={song ? song.title : "재생 중인 노래가 없어요"} className={`font-semibold ${big ? "text-base" : "text-sm"}`} />
      <p className="truncate text-xs text-deck-mute">{song ? song.artist || "알 수 없는 채널" : "큰 창에서 노래를 골라 주세요"}</p>
    </div>
  );
  const controls = (size: "sm" | "lg") => (
    <div className="flex shrink-0 items-center">
      <button type="button" aria-label="이전 곡" title="이전 곡" onClick={p.prev} disabled={!song} className={btn}>
        <SkipBack size={16} fill="currentColor" />
      </button>
      <button
        type="button"
        aria-label={p.playing ? "일시정지" : "재생"}
        onClick={p.toggle}
        disabled={!song}
        className={`mx-0.5 grid shrink-0 place-items-center rounded-full bg-brass-hi text-on-brass hover:brightness-110 disabled:opacity-40 ${size === "lg" ? "size-12" : "size-10"}`}
      >
        {p.playing ? <Pause size={size === "lg" ? 20 : 17} fill="currentColor" /> : <Play size={size === "lg" ? 20 : 17} fill="currentColor" className="translate-x-px" />}
      </button>
      <button type="button" aria-label="다음 곡" title="다음 곡" onClick={p.next} disabled={!song} className={btn}>
        <SkipForward size={16} fill="currentColor" />
      </button>
    </div>
  );
  const progress = (
    <div className="flex w-full min-w-0 items-center gap-2 text-[11px] tabular-nums text-deck-mute">
      <span className="w-9 shrink-0 text-right">{clock(p.time)}</span>
      <input
        type="range"
        className="bar min-w-0 flex-1"
        min={0}
        max={p.duration || 0}
        step={0.1}
        value={Math.min(p.time, p.duration || 0)}
        onChange={e => p.seek(Number(e.target.value))}
        disabled={!song}
        aria-label="재생 위치"
        style={{ "--fill": `${pct}%` } as CSSProperties}
      />
      <span className="w-9 shrink-0">{clock(p.duration)}</span>
    </div>
  );
  const footer = (
    <div className="flex w-full min-w-0 items-center gap-3 text-xs text-deck-mute">
      {status && (
        <span className="flex min-w-0 items-center gap-1 truncate text-brass-hi">
          <Moon size={12} aria-hidden /> {status}
        </span>
      )}
      {alarmText && (
        <span className="flex min-w-0 items-center gap-1 truncate">
          <AlarmClock size={12} aria-hidden /> {alarmText}
        </span>
      )}
      <span className="ml-auto flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() => setStyle(turntable ? "classic" : "turntable")}
          title={turntable ? "기본 모양으로" : "턴테이블 모양으로"}
          aria-label={turntable ? "기본 모양으로 바꾸기" : "턴테이블 모양으로 바꾸기"}
          className="grid size-6 place-items-center rounded hover:bg-deck-2 hover:text-white"
        >
          {turntable ? <RectangleHorizontal size={13} aria-hidden /> : <Disc3 size={13} aria-hidden />}
        </button>
        <button type="button" onClick={() => setMini(false)} className="flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold hover:bg-deck-2 hover:text-white">
          <Maximize2 size={12} aria-hidden /> 크게 보기
        </button>
      </span>
    </div>
  );

  let body: ReactNode;
  if (turntable) {
    // 턴테이블 높이 = 폭 × 0.78. 아래 글자·막대·단추·바닥 줄 자리(보통 200px, 줄이면 150px)를 빼고 남는 만큼.
    const ttWidth = side ? Math.max(120, Math.min(w * 0.52, (h - 24) * 1.25)) : Math.max(96, Math.min(w - 32, (h - (compact ? 150 : 200)) / 0.78, 460));
    body = side ? (
      <div className="flex h-full w-full items-center gap-4 px-4 py-3">
        <Turntable song={song} playing={p.playing} width={ttWidth} onToggle={p.toggle} />
        <div className="flex min-w-0 flex-1 flex-col items-center gap-2.5">
          {info(true, true)}
          {progress}
          {controls("lg")}
          {footer}
        </div>
      </div>
    ) : (
      <div className={`flex h-full w-full max-w-[560px] flex-col items-center justify-center px-4 ${compact ? "gap-1.5 pb-2 pt-2.5" : "gap-2.5 pb-3 pt-4"}`}>
        <Turntable song={song} playing={p.playing} width={ttWidth} onToggle={p.toggle} />
        {info(true, !compact)}
        {!compact && progress}
        {controls(compact ? "sm" : "lg")}
        {footer}
      </div>
    );
  } else if (tall) {
    body = (
      <div className="flex h-full w-full max-w-[560px] flex-col items-center justify-center gap-3 px-5 py-4">
        <Cover song={song} dark className="min-h-0 shadow-xl" style={{ width: coverSize(w, h), height: coverSize(w, h) }} />
        {info(true, true)}
        {progress}
        {controls("lg")}
        {footer}
      </div>
    );
  } else {
    body = (
      <div className="w-full max-w-[720px] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <Cover song={song} dark className={h >= 150 ? "size-16" : "size-14"} />
          {info(false)}
          {controls("sm")}
        </div>
        <div className="mt-2">{progress}</div>
        <div className="mt-1.5">{footer}</div>
      </div>
    );
  }

  // 칸 폭이 글자 길이에 끌려가지 않게 한 칸짜리 격자(minmax(0,1fr))로 둔다: 긴 제목이 단추를 밀어내지 않는다.
  return (
    <div
      className={`relative grid h-dvh grid-cols-[minmax(0,1fr)] ${dragRegion} touch-none select-none place-items-center overflow-hidden bg-deck text-white`}
      onPointerDown={dragWindow}
    >
      {frameless && <ResizeEdges />}
      {body}
    </div>
  );
}

// 큰 표지: 글자·막대·단추 자리(약 190px)를 빼고 남는 높이와 폭 중 작은 쪽.
function coverSize(w: number, h: number) {
  return Math.max(64, Math.min(h - 200, w - 48, 420));
}

function useViewport() {
  const [v, setV] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => {
      setWindowBusy(true, 250);
      setV({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return v;
}
