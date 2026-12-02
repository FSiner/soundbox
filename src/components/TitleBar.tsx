import { ChevronLeft, ChevronRight, Download, Library, Music2, Search, Settings, Smartphone } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { NavLink, useLocation, useNavigate, useNavigationType } from "react-router";
import { clock } from "../lib/format";
import { useLibrary } from "../lib/library";
import { usePlayer } from "../lib/player";
import { activeStatuses, type Song } from "../lib/types";
import { dragRegion, startWindowDrag } from "../lib/windowDrag";
import { Cover } from "./Cover";

// 창 위 바(서랍장 윗판). Windows 프로그램에서는 시스템 제목 줄 대신 이 바가 창을 옮기고 줄이고 닫는다.
const native = typeof window !== "undefined" && !!window.nsWindowCmd;
const showControls = native || import.meta.env.DEV;
const noDrag = "button, a, input, [data-nodrag]";

const iconBase =
  "grid size-8 shrink-0 place-items-center rounded-md transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30";
const iconBtn = `${iconBase} text-deck-mute`;
const iconLink = ({ isActive }: { isActive: boolean }) => `${iconBase} ${isActive ? "bg-white/10 text-brass-hi" : "text-deck-mute"}`;

function useMaximized() {
  const [max, setMax] = useState(false);
  useEffect(() => {
    if (!native) return;
    void window.nsWindowState?.().then(setMax);
    const on = (e: Event) => setMax(!!(e as CustomEvent<{ max: boolean }>).detail?.max);
    window.addEventListener("ns:window-state", on);
    return () => window.removeEventListener("ns:window-state", on);
  }, []);
  return max;
}

export function TitleBar({ className = "" }: { className?: string }) {
  const max = useMaximized();
  const lastDown = useRef({ t: 0, x: 0, y: 0 });

  // 빈 곳을 누르면 창을 끌고, 빠르게 두 번 누르면 최대화/복원(Windows 제목 줄과 같게). 마우스·펜·터치 모두.
  const onPointerDown = (e: ReactPointerEvent) => {
    if (!native || (e.pointerType === "mouse" && e.button !== 0) || (e.target as HTMLElement).closest(noDrag)) return;
    const prev = lastDown.current;
    const now = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    lastDown.current = now;
    const slop = e.pointerType === "mouse" ? 6 : 14;
    if (now.t - prev.t < 450 && Math.abs(now.x - prev.x) < slop && Math.abs(now.y - prev.y) < slop) {
      e.preventDefault();
      lastDown.current = { t: 0, x: 0, y: 0 };
      void window.nsWindowCmd?.("max");
      return;
    }
    startWindowDrag(e, 2);
  };

  return (
    <header className={`topbar ${dragRegion} z-30 h-12 shrink-0 touch-none select-none grid-cols-[minmax(15rem,1fr)_minmax(0,34rem)_minmax(15rem,1fr)] items-center text-white ${className}`} onPointerDown={onPointerDown}>
      {native && !max && (
        <div data-nodrag aria-hidden className="absolute inset-x-0 top-0 z-10 h-[5px] cursor-ns-resize touch-none" onPointerDown={e => startWindowDrag(e, 12)} />
      )}

      <div className="flex min-w-0 items-center gap-1 pl-3.5">
        <span className="flex items-center gap-2 pr-3">
          <span className="grid size-7 place-items-center rounded-md bg-brass-hi/15 text-brass-hi ring-1 ring-brass/40">
            <Music2 size={15} />
          </span>
          <span className="text-[15px] font-bold tracking-tight">사운드박스</span>
        </span>
        <HistoryButtons />
      </div>

      <div className="flex min-w-0 items-center gap-2 px-2">
        <NavLink
          to="/"
          end
          aria-label="모든 노래"
          title="모든 노래"
          className={({ isActive }) =>
            `grid size-9 shrink-0 place-items-center rounded-[10px] transition-colors ${isActive ? "bg-brass-hi text-on-brass" : "slot text-deck-mute hover:text-white"}`
          }
        >
          <Library size={17} />
        </NavLink>
        <QuickFind />
      </div>

      <div className="flex min-w-0 items-center justify-end gap-1 pl-2">
        <DownloadsButton />
        <NavLink to="/phone" aria-label="휴대폰 연결" title="휴대폰 연결" className={iconLink}>
          <Smartphone size={17} />
        </NavLink>
        <NavLink to="/settings" aria-label="설정 · 도구" title="설정 · 도구" className={iconLink}>
          <Settings size={17} />
        </NavLink>
        {showControls ? (
          <>
            <span aria-hidden className="mx-1.5 h-5 w-px bg-white/15" />
            <WindowControls max={max} />
          </>
        ) : (
          <span className="w-2" />
        )}
      </div>
    </header>
  );
}

function HistoryButtons() {
  const navigate = useNavigate();
  const loc = useLocation();
  const type = useNavigationType();
  const idx = (window.history.state?.idx as number | undefined) ?? 0;
  const [far, setFar] = useState(idx);
  useEffect(() => {
    setFar(f => (type === "POP" ? Math.max(f, idx) : idx));
  }, [loc.key, type, idx]);
  return (
    <>
      <button type="button" className={iconBtn} aria-label="뒤로" title="뒤로 (Alt+←)" disabled={idx <= 0} onClick={() => navigate(-1)}>
        <ChevronLeft size={19} />
      </button>
      <button type="button" className={iconBtn} aria-label="앞으로" title="앞으로 (Alt+→)" disabled={idx >= far} onClick={() => navigate(1)}>
        <ChevronRight size={19} />
      </button>
    </>
  );
}

// 받는 중인 노래가 있으면 놋쇠 고리가 전체 진행만큼 찬다.
function DownloadsButton() {
  const { jobs } = useLibrary();
  const navigate = useNavigate();
  const active = jobs.filter(j => activeStatuses.includes(j.status));
  const pct = active.length ? active.reduce((n, j) => n + (j.status === "downloading" ? j.progress : 0), 0) / active.length : 0;
  const r = 14;
  const len = 2 * Math.PI * r;
  const label = active.length ? `받는 중 ${active.length}곡` : "받기 목록";
  return (
    <button type="button" className={`${iconBtn} relative !size-9`} aria-label={label} title={label} onClick={() => navigate("/")}>
      {active.length > 0 && (
        <svg viewBox="0 0 32 32" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="16" cy="16" r={r} fill="none" strokeWidth="2" className="stroke-white/12" />
          <circle cx="16" cy="16" r={r} fill="none" strokeWidth="2" strokeLinecap="round" className="stroke-brass-hi transition-[stroke-dashoffset] duration-500" strokeDasharray={len} strokeDashoffset={len * (1 - Math.max(0.06, pct / 100))} />
        </svg>
      )}
      <Download size={16} className={active.length ? "text-brass-hi" : ""} />
      {active.length > 1 && (
        <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-brass-hi px-1 text-[10px] font-bold tabular-nums text-on-brass">{active.length}</span>
      )}
    </button>
  );
}

// 보관함 빨리 찾기: 제목·채널로 찾아 바로 듣는다. Ctrl+K 로 칸에 간다.
function QuickFind() {
  const { lib } = useLibrary();
  const player = usePlayer();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle || !lib) return [];
    return lib.songs.filter(s => `${s.title} ${s.artist}`.toLowerCase().includes(needle)).slice(0, 8);
  }, [q, lib]);

  useEffect(() => setAt(0), [q]);

  const play = (s: Song) => {
    player.playList(results.map(r => r.id), s.id, `찾기: ${q.trim()}`);
    setQ("");
    setOpen(false);
    input.current?.blur();
  };

  const show = open && q.trim().length > 0;

  return (
    <div className="relative min-w-0 flex-1" data-nodrag>
      <label className="slot flex h-9 items-center gap-2 rounded-[10px] pl-3 pr-1.5 text-deck-mute">
        <Search size={16} aria-hidden className="shrink-0" />
        <span className="sr-only">보관함에서 노래 찾기</span>
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={show && results[at] ? `${listId}-${at}` : undefined}
          value={q}
          onChange={e => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={e => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setAt(i => Math.min(i + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setAt(i => Math.max(i - 1, 0));
            } else if (e.key === "Enter" && results[at]) {
              e.preventDefault();
              play(results[at]);
            } else if (e.key === "Escape") {
              setQ("");
              input.current?.blur();
            }
          }}
          placeholder="보관함에서 노래 찾기"
          className="min-w-0 flex-1 bg-transparent text-sm text-white !outline-none placeholder:text-deck-mute [&::-webkit-search-cancel-button]:hidden"
        />
        <kbd className="hidden shrink-0 rounded border border-white/15 px-1.5 py-px font-sans text-[10px] font-semibold text-deck-mute lg:block">Ctrl K</kbd>
      </label>

      {show && (
        <ul
          id={listId}
          role="listbox"
          aria-label="찾은 노래"
          className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-lg border border-line bg-paper py-1.5 text-ink shadow-2xl"
          onMouseDown={e => e.preventDefault()}
        >
          {results.length === 0 ? (
            <li className="px-4 py-3 text-sm text-mute">‘{q.trim()}’와 맞는 노래가 없어요</li>
          ) : (
            results.map((s, i) => (
              <li
                key={s.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === at}
                onMouseEnter={() => setAt(i)}
                onClick={() => play(s)}
                className={`flex cursor-pointer items-center gap-3 px-3 py-1.5 ${i === at ? "bg-fog" : ""}`}
              >
                <Cover song={s} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{s.title}</span>
                  <span className="block truncate text-xs text-mute">{s.artist || "알 수 없는 채널"}</span>
                </span>
                <span className="text-xs tabular-nums text-mute">{clock(s.duration)}</span>
              </li>
            ))
          )}
          <li aria-hidden className="mt-1 border-t border-line px-4 pt-2 pb-1 text-[11px] text-mute">
            Enter 로 바로 듣기 · ↑↓ 로 고르기
          </li>
        </ul>
      )}
    </div>
  );
}

function WindowControls({ max }: { max: boolean }) {
  const cmd = (c: "min" | "max" | "close") => void window.nsWindowCmd?.(c);
  const btn = "grid h-8 w-10 place-items-center rounded-md text-white/75 transition-colors hover:bg-white/10 hover:text-white";
  return (
    <div className="flex items-center gap-0.5 pr-2" data-nodrag>
      <button type="button" className={btn} aria-label="최소화" title="최소화" onClick={() => cmd("min")}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M0 5.5h10" stroke="currentColor" />
        </svg>
      </button>
      <button type="button" className={btn} aria-label={max ? "이전 크기로" : "최대화"} title={max ? "이전 크기로" : "최대화"} onClick={() => cmd("max")}>
        {max ? (
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden>
            <rect x="0.5" y="2.5" width="7" height="7" rx="1" stroke="currentColor" />
            <path d="M2.5 2.5V1.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1" stroke="currentColor" />
          </svg>
        ) : (
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden>
            <rect x="0.5" y="0.5" width="9" height="9" rx="1.5" stroke="currentColor" />
          </svg>
        )}
      </button>
      <button type="button" className={`${btn} hover:!bg-[#c42b1c]`} aria-label="닫기" title="닫기" onClick={() => cmd("close")}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" stroke="currentColor" />
        </svg>
      </button>
    </div>
  );
}
