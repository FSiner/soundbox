import { AlarmClock, BellRing, Maximize2, Moon, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { clock } from "../lib/format";
import { canMoveWindow, dragRegion, startWindowDrag } from "../lib/windowDrag";
import { useLibrary } from "../lib/library";
import { useMiniWindow } from "../lib/miniWindow";
import { usePlayer } from "../lib/player";
import { useSleep, type AlarmRepeat } from "../lib/sleep";
import { Cover } from "./Cover";
import { useShortcuts } from "../lib/shortcuts";

const timeKo = (ms: number) => new Date(ms).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });

/** "내일 오전 7:00" */
function whenKo(ms: number, now: number) {
  const d = new Date(ms);
  const today = new Date(now);
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - today.setHours(0, 0, 0, 0)) / 86_400_000);
  const day = days === 0 ? "오늘" : days === 1 ? "내일" : d.toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
  return `${day} ${timeKo(ms)}`;
}

/** "8시간 20분" */
function spanKo(ms: number) {
  const m = Math.max(1, Math.round(ms / 60_000));
  const h = Math.floor(m / 60);
  return h ? `${h}시간${m % 60 ? ` ${m % 60}분` : ""}` : `${m}분`;
}

export function sleepLeft(endsAt: number | null, now: number) {
  return endsAt ? clock(Math.max(0, (endsAt - now) / 1000)) : "";
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-brass" : "bg-mute/45"}`}
    >
      <span className={`absolute left-1 top-1 size-5 rounded-full bg-paper shadow transition-transform ${on ? "translate-x-5" : ""}`} />
    </button>
  );
}

const repeats: { id: AlarmRepeat; label: string }[] = [
  { id: "once", label: "한 번" },
  { id: "daily", label: "매일" },
  { id: "weekdays", label: "평일" },
  { id: "weekend", label: "주말" },
];

const sleepChoices = [15, 30, 45, 60, 90];

// 재생 바의 달 단추를 누르면 열리는 칸: 수면 타이머와 기상 알람.
export function SleepPanel({ onClose }: { onClose: () => void }) {
  const s = useSleep();
  const p = usePlayer();
  const { lib } = useLibrary();
  const a = s.alarm;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-brass bg-hl text-brass-ink" : "border-line hover:border-mute/60"}`;
  const seg = (on: boolean) => `flex-1 rounded px-2 py-1.5 text-sm font-semibold ${on ? "bg-ink text-on-ink" : "text-mute hover:text-ink"}`;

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

      <section aria-labelledby="alarm-title" className="border-t border-line px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <h3 id="alarm-title" className="flex items-center gap-2 font-semibold">
            <AlarmClock size={16} className="text-brass-ink" aria-hidden /> 기상 알람
          </h3>
          {s.alarmSupported && <Switch on={a.on} onChange={on => s.setAlarm({ on })} label="기상 알람" />}
        </div>

        {!s.alarmSupported ? (
          <p className="mt-2 text-sm text-mute">알람은 PC의 사운드박스에서 맞춰요. 휴대폰 브라우저는 화면이 꺼지면 시간을 세지 못해서요.</p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="alarm-time" className="block text-xs font-semibold text-mute">
                  일어날 시각
                </label>
                <input
                  id="alarm-time"
                  type="time"
                  value={a.time}
                  onChange={e => e.target.value && s.setAlarm({ time: e.target.value, on: true })}
                  className="mt-1 rounded-md border border-line bg-paper px-3 py-1.5 text-2xl font-bold tabular-nums"
                />
              </div>
              <p className="pb-2 text-sm" role="status">
                {a.on && a.nextAt ? (
                  <>
                    <span className="font-semibold text-brass-ink">{a.snoozed ? `${timeKo(a.nextAt)}에 다시 울려요` : `${whenKo(a.nextAt, s.now)}에 울려요`}</span>
                    <span className="block text-xs text-mute">{spanKo(a.nextAt - s.now)} 뒤</span>
                  </>
                ) : (
                  <span className="text-mute">꺼져 있어요</span>
                )}
              </p>
            </div>

            <p id="alarm-repeat" className="mt-4 text-xs font-semibold text-mute">
              반복
            </p>
            <div role="radiogroup" aria-labelledby="alarm-repeat" className="mt-1 flex rounded-md border border-line p-0.5">
              {repeats.map(r => (
                <button key={r.id} type="button" role="radio" aria-checked={a.repeat === r.id} onClick={() => s.setAlarm({ repeat: r.id })} className={seg(a.repeat === r.id)}>
                  {r.label}
                </button>
              ))}
            </div>

            <label htmlFor="alarm-sound" className="mt-4 block text-xs font-semibold text-mute">
              울릴 소리
            </label>
            <select
              id="alarm-sound"
              value={a.sound}
              onChange={e => s.setAlarm({ sound: e.target.value })}
              className="mt-1 w-full rounded-md border border-line bg-paper px-3 py-2 text-sm"
            >
              <option value="chime">기본 알람음 (종소리)</option>
              <option value="all">모든 노래 섞어서</option>
              {!!lib?.playlists.length && (
                <optgroup label="재생목록">
                  {lib.playlists.map(pl => (
                    <option key={pl.id} value={`pl:${pl.id}`}>
                      {pl.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {!!lib?.categories.length && (
                <optgroup label="카테고리">
                  {lib.categories.map(c => (
                    <option key={c.id} value={`cat:${c.id}`}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <div className="mt-4 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3">
              <label htmlFor="alarm-volume" className="text-sm font-semibold">
                알람 음량 <span className="ml-1 font-normal tabular-nums text-mute">{Math.round(a.volume * 100)}%</span>
              </label>
              <input
                id="alarm-volume"
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={a.volume}
                onChange={e => s.setAlarm({ volume: Number(e.target.value) })}
                className="w-32 accent-brass"
              />
              <label htmlFor="alarm-fade" className="text-sm font-semibold">
                작게 시작해서 점점 크게
              </label>
              <input id="alarm-fade" type="checkbox" checked={a.fadeIn} onChange={e => s.setAlarm({ fadeIn: e.target.checked })} className="size-4 justify-self-end accent-brass" />
              <label htmlFor="alarm-snooze" className="text-sm font-semibold">
                다시 알림 간격
              </label>
              <select
                id="alarm-snooze"
                value={a.snooze}
                onChange={e => s.setAlarm({ snooze: Number(e.target.value) })}
                className="rounded-md border border-line bg-paper px-2 py-1 text-sm"
              >
                {[5, 10, 15].map(m => (
                  <option key={m} value={m}>
                    {m}분
                  </option>
                ))}
              </select>
            </div>

            <p className="mt-4 rounded-md bg-well px-3 py-2 text-xs text-mute">
              PC와 사운드박스를 켜 둔 채로 주무세요. 알람이 켜져 있는 동안은 PC가 절전 모드로 들어가지 않아요(화면은 꺼져도 돼요). 스피커 음량도 확인해 주세요.
            </p>
          </>
        )}
      </section>
    </div>
  );
}

// 알람이 울리는 동안 화면 전체를 덮는다.
export function AlarmRinging() {
  const s = useSleep();
  const p = usePlayer();
  if (!s.ringing) return null;
  const now = new Date(s.now);
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="ring-title" className="fixed inset-0 z-[90] grid place-items-center bg-deck p-6 text-white">
      <div className="flex w-full max-w-sm flex-col items-center text-center">
        <span className="grid size-16 animate-pulse place-items-center rounded-full bg-deck-2 text-brass-hi">
          <BellRing size={30} aria-hidden />
        </span>
        <p className="mt-6 text-6xl font-bold tabular-nums tracking-tight">
          {now.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false })}
        </p>
        <h2 id="ring-title" className="mt-3 text-xl font-bold">
          일어날 시간이에요
        </h2>
        <p className="mt-1 min-h-5 truncate text-sm text-deck-mute">{p.current && p.playing ? `${p.current.title}` : "기본 알람음"}</p>
        <button
          type="button"
          autoFocus
          onClick={s.dismiss}
          className="mt-8 h-14 w-full rounded-full bg-brass-hi text-lg font-bold text-on-brass hover:brightness-110"
        >
          알람 끄기
        </button>
        <button type="button" onClick={s.snooze} className="mt-3 h-12 w-full rounded-full border border-deck-mute/50 font-semibold text-white hover:bg-deck-2">
          {s.alarm.snooze}분 더 자기
        </button>
      </div>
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
  const { setMini } = useMiniWindow();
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
  const alarmText = s.alarm.on && s.alarm.nextAt ? `알람 ${timeKo(s.alarm.nextAt)}` : "";
  // 창 크기에 맞춰 모양을 바꾼다: 세로로 넉넉하면 큰 표지를 가운데에.
  const { w, h } = useViewport();
  const tall = h >= 250 && w >= 230;

  const info = (center: boolean) => (
    <div className={`min-w-0 ${center ? "w-full text-center" : "flex-1"}`}>
      <p className={`truncate font-semibold ${center ? "text-base" : "text-sm"}`} title={song?.title}>
        {song ? song.title : "재생 중인 노래가 없어요"}
      </p>
      <p className="truncate text-xs text-deck-mute">{song ? song.artist || "알 수 없는 채널" : "큰 창에서 노래를 골라 주세요"}</p>
    </div>
  );
  const controls = (
    <div className="flex shrink-0 items-center">
      <button type="button" aria-label="이전 곡" title="이전 곡" onClick={p.prev} disabled={!song} className={btn}>
        <SkipBack size={16} fill="currentColor" />
      </button>
      <button
        type="button"
        aria-label={p.playing ? "일시정지" : "재생"}
        onClick={p.toggle}
        disabled={!song}
        className={`mx-0.5 grid shrink-0 place-items-center rounded-full bg-brass-hi text-on-brass hover:brightness-110 disabled:opacity-40 ${tall ? "size-12" : "size-10"}`}
      >
        {p.playing ? <Pause size={tall ? 20 : 17} fill="currentColor" /> : <Play size={tall ? 20 : 17} fill="currentColor" className="translate-x-px" />}
      </button>
      <button type="button" aria-label="다음 곡" title="다음 곡" onClick={p.next} disabled={!song} className={btn}>
        <SkipForward size={16} fill="currentColor" />
      </button>
    </div>
  );
  const progress = (
    <div className="flex w-full items-center gap-2 text-[11px] tabular-nums text-deck-mute">
      <span className="w-9 text-right">{clock(p.time)}</span>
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
      <span className="w-9">{clock(p.duration)}</span>
    </div>
  );
  const footer = (
    <div className="flex w-full items-center gap-3 text-xs text-deck-mute">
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
      <button type="button" onClick={() => setMini(false)} className="ml-auto flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-semibold hover:bg-deck-2 hover:text-white">
        <Maximize2 size={12} aria-hidden /> 크게 보기
      </button>
    </div>
  );

  return (
    <div className={`relative grid h-dvh ${dragRegion} touch-none select-none place-items-center overflow-hidden bg-deck text-white`} onPointerDown={dragWindow}>
      {frameless && <ResizeEdges />}
      {tall ? (
        <div className="flex h-full w-full max-w-[560px] flex-col items-center justify-center gap-3 px-5 py-4">
          <Cover song={song} dark className="min-h-0 shadow-xl" style={{ width: coverSize(w, h), height: coverSize(w, h) }} />
          {info(true)}
          {progress}
          {controls}
          {footer}
        </div>
      ) : (
        <div className="w-full max-w-[720px] px-3 py-2.5">
          <div className="flex items-center gap-3">
            <Cover song={song} dark className={h >= 150 ? "size-16" : "size-14"} />
            {info(false)}
            {controls}
          </div>
          <div className="mt-2">{progress}</div>
          <div className="mt-1.5">{footer}</div>
        </div>
      )}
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
    const on = () => setV({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return v;
}
