import { AudioWaveform, CircleDot, CloudRain, Crosshair, Flag, Layers, Orbit, Play, RotateCcw, RotateCw, Shield, Shuffle, Trophy, X, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { usePlayer } from "../lib/player";
import {
  ABILITY,
  ABILITY_IDS,
  REAL_LIMIT,
  STAGE_M,
  ZONES,
  createRace,
  dealAbilities,
  finished,
  runToEnd,
  shuffle,
  stepRace,
  timeScale,
  zoneIndex,
  type AbilityId,
  type Race,
  type Runner,
} from "../lib/raceSim";
import type { Song } from "../lib/types";

// 노래 경마(스틸볼런 풍): 말 한 마리가 노래 한 곡, 기수는 표지를 새긴 강철 구. 말마다 스탠드나 회전 기술이 하나씩 있어
// 서로를 방해하며 사막·협곡·강·평원을 지나 결승선까지 30초 남짓 달린다. 결승선에 들어온 순서대로 듣는다.

const COUNTS = [5, 8, 12, 16];
const HUES = ["#e2b65a", "#7fb3d5", "#e58e73", "#8fc79a", "#c3a0e0", "#e7d36f", "#6fc6c0", "#f0a0b8"];
const COATS = ["#5b3a26", "#2a2320", "#8a5a3a", "#c4ad8a", "#6a6560", "#9c4f2e", "#3d3530", "#b07a4a"];

export const ABILITY_ICON: Record<AbilityId, LucideIcon> = {
  shot: CircleDot,
  vine: Crosshair,
  dust: CloudRain,
  trap: AudioWaveform,
  swap: Layers,
  wind: RotateCw,
  guard: Shield,
  dash: Orbit,
};

type Entrant = { song: Song; ability: AbilityId };

function draw(songs: Song[], n: number): Entrant[] {
  const picked = shuffle(songs).slice(0, n);
  const ab = dealAbilities(picked.length);
  return picked.map((song, i) => ({ song, ability: ab[i] }));
}

export function RaceDialog({ songs, label, onClose }: { songs: Song[]; label: string; onClose: () => void }) {
  const playable = useMemo(() => songs.filter(s => !s.missing), [songs]);
  const counts = COUNTS.filter(c => c < playable.length);
  const [count, setCount] = useState(() => Math.min(8, playable.length));
  const [entrants, setEntrants] = useState(() => draw(playable, Math.min(8, playable.length)));
  const [phase, setPhase] = useState<"setup" | "count" | "race" | "done">("setup");
  const [result, setResult] = useState<Race | null>(null);
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const choose = (n: number) => {
    setCount(n);
    setEntrants(draw(playable, n));
  };

  const start = () => {
    setRunId(r => r + 1);
    setPhase("count");
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="race-title" className="fixed inset-0 z-[70] flex flex-col bg-deck text-white">
      <header className="flex shrink-0 items-center gap-3 border-b border-deck-2 px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-full bg-deck-2 text-brass-hi">
          <Flag size={17} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="race-title" className="font-bold">
            노래 경마
          </h2>
          <p className="truncate text-xs text-deck-mute">{label} · 결승선에 들어온 순서대로 들어요</p>
        </div>
        <button type="button" onClick={onClose} aria-label="경마 닫기" className="grid size-9 place-items-center rounded-full text-deck-mute hover:bg-deck-2 hover:text-white">
          <X size={18} />
        </button>
      </header>

      {phase === "setup" && (
        <div className="scroll-thin flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-6">
            <div>
              <p className="text-2xl font-bold tracking-tight">사막을 건너 먼저 들어오는 노래는?</p>
              <p className="mt-1 text-sm text-deck-mute">
                말 한 마리가 노래 한 곡이에요. 말마다 스탠드나 회전 기술이 하나씩 있어서 서로 방해하며 {STAGE_M.toLocaleString()}m를 달려요. 30초쯤 걸리고, 결승선에 들어온 순서가 재생 순서가 돼요.
              </p>
            </div>
            {counts.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-deck-mute">출전하는 말</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[...counts, playable.length].map((n, i) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => choose(n)}
                      aria-pressed={count === n}
                      className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${count === n ? "border-brass-hi bg-brass-hi text-on-brass" : "border-deck-mute/40 hover:border-deck-mute"}`}
                    >
                      {i === counts.length ? `전부 (${n})` : `${n}마리`}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setEntrants(draw(playable, count))}
                    className="ml-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-deck-mute hover:bg-deck-2 hover:text-white"
                  >
                    <Shuffle size={14} aria-hidden /> 다시 뽑기
                  </button>
                </div>
                {count > 16 && <p className="mt-2 text-xs text-deck-mute">말이 많으면 레인이 얇아져요. 큰 창에서 보면 좋아요.</p>}
              </div>
            )}
            <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {entrants.map((e, i) => (
                <li key={e.song.id} className="flex min-w-0 items-center gap-3 rounded-lg bg-deck-2/70 px-3 py-2">
                  <Ball song={e.song} lane={i} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 text-xs font-bold tabular-nums text-deck-mute">{i + 1}번</span>
                      <span className="truncate text-sm font-semibold">{e.song.title}</span>
                    </span>
                    <AbilityTag id={e.ability} />
                  </span>
                </li>
              ))}
            </ol>
            <details className="rounded-lg border border-deck-2 px-4 py-3 text-sm">
              <summary className="cursor-pointer font-semibold">스탠드와 회전 여덟 가지</summary>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {ABILITY_IDS.map(id => {
                  const Icon = ABILITY_ICON[id];
                  return (
                    <li key={id} className="flex gap-2">
                      <Icon size={15} className="mt-0.5 shrink-0 text-brass-hi" aria-hidden />
                      <span>
                        <b className="font-semibold">{ABILITY[id].name}</b> <span className="text-brass-hi">· {ABILITY[id].sub}</span>
                        <span className="block text-deck-mute">{ABILITY[id].desc}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </details>
          </div>
        </div>
      )}
      {phase === "setup" && (
        <div className="shrink-0 border-t border-deck-2 px-4 py-3 md:px-6">
          <button
            type="button"
            autoFocus
            onClick={start}
            disabled={entrants.length < 2}
            className="mx-auto flex h-12 w-full max-w-sm items-center justify-center gap-2 rounded-full bg-brass-hi text-lg font-bold text-on-brass hover:brightness-110 disabled:opacity-40"
          >
            <Flag size={18} aria-hidden /> 출발!
          </button>
          {entrants.length < 2 && <p className="mt-2 text-center text-xs text-deck-mute">경마에는 노래가 두 곡 이상 있어야 해요.</p>}
        </div>
      )}

      {(phase === "count" || phase === "race") && (
        <RaceTrack
          key={runId}
          entrants={entrants}
          counting={phase === "count"}
          onGo={() => setPhase("race")}
          onFinish={r => {
            setResult(r);
            setPhase("done");
          }}
        />
      )}

      {phase === "done" && result && <Results race={result} total={playable} label={label} onAgain={start} onReset={() => setPhase("setup")} onClose={onClose} />}
    </div>
  );
}

function AbilityTag({ id }: { id: AbilityId }) {
  const Icon = ABILITY_ICON[id];
  return (
    <span className="mt-0.5 flex items-center gap-1 text-xs text-brass-hi" title={ABILITY[id].desc}>
      <Icon size={12} aria-hidden /> {ABILITY[id].name} <span className="text-deck-mute">· {ABILITY[id].sub}</span>
    </span>
  );
}

export function Ball({ song, lane, size, spin = 0, style }: { song: Song; lane: number; size: number; spin?: number; style?: CSSProperties }) {
  const hue = HUES[lane % HUES.length];
  return (
    <span className="race-ball shrink-0" style={{ width: size, height: size, "--hue": hue, ...style } as CSSProperties}>
      <span
        className="race-ball-face"
        style={{ transform: `rotate(${spin}deg)`, backgroundImage: song.hasCover ? `url(/media/cover/${song.id})` : undefined }}
      >
        {!song.hasCover && <span className="font-black leading-none text-deck" style={{ fontSize: Math.max(9, size * 0.42) }}>{lane + 1}</span>}
      </span>
      <span className="race-ball-shine" />
    </span>
  );
}

// 옆에서 본 달리는 말. 다리는 CSS 로 번갈아 휘두른다(race-leg). 기수(강철 공)는 바깥에서 얹는다.
function Horse({ lane, w }: { lane: number; w: number }) {
  const coat = COATS[lane % COATS.length];
  const hue = HUES[lane % HUES.length];
  return (
    <svg viewBox="0 0 64 40" width={w} height={(w * 40) / 64} className="race-horse block overflow-visible" aria-hidden>
      <path d="M13 15 C6 15 3 20 1 27 C5 24 8 21 13 19 Z" fill="#1c1410" className="race-tail-hair" />
      <g fill={coat}>
        <rect className="race-leg race-leg-a" x="15" y="20" width="3.4" height="17" rx="1.6" />
        <rect className="race-leg race-leg-b" x="19.5" y="20" width="3.4" height="17" rx="1.6" />
        <rect className="race-leg race-leg-b" x="37" y="20" width="3.4" height="17" rx="1.6" />
        <rect className="race-leg race-leg-a" x="41.5" y="20" width="3.4" height="17" rx="1.6" />
        <ellipse cx="29" cy="18" rx="17" ry="8" />
        <path d="M39 13 L47 3 L53 5 L46 21 Z" />
        <ellipse cx="54" cy="8" rx="7.5" ry="3.8" transform="rotate(28 54 8)" />
        <path d="M48 3 L50 -1 L51.5 4 Z" />
      </g>
      <path d="M41 12 L47 3 L49 3.6 L43 15 Z" fill="#1c1410" />
      <rect x="22" y="11" width="13" height="10" rx="2" fill={hue} />
      <text x="28.5" y="19" textAnchor="middle" fontSize="8" fontWeight="900" fill="#1d2b36">
        {lane + 1}
      </text>
    </svg>
  );
}

const PLACE_CALL = (r: Runner) => (r.place ? `${r.place}등` : "");

function RaceTrack({ entrants, counting, onGo, onFinish }: { entrants: Entrant[]; counting: boolean; onGo: () => void; onFinish: (r: Race) => void }) {
  const [count, setCount] = useState(3);
  const [, setFrame] = useState(0);
  const race = useRef<Race | null>(null);
  if (!race.current) race.current = createRace(entrants.map(e => e.song), entrants.map(e => e.ability));
  const track = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 700, h: 400 });
  const reduce = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const realT = useRef(0);
  const done = useRef(false);

  useEffect(() => {
    const el = track.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 3, 2, 1, 출발
  useEffect(() => {
    if (!counting) return;
    if (count === 0) {
      onGo();
      return;
    }
    const id = setTimeout(() => setCount(c => c - 1), 700);
    return () => clearTimeout(id);
  }, [counting, count, onGo]);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    const r = race.current!;
    if (!finished(r)) runToEnd(r);
    onFinish(r);
  }, [onFinish]);

  useEffect(() => {
    if (counting) return;
    if (reduce) {
      // 움직임을 줄인 사람에게는 달리는 화면 없이 같은 경기를 계산해 결과만 보여 준다.
      finish();
      return;
    }
    const r = race.current!;
    let raf = 0;
    const startAt = performance.now();
    let last = startAt;
    let doneAt = 0;
    const loop = (now: number) => {
      // 화면이 버벅여도 경기는 실제 시간대로 흐른다(가려졌다 돌아온 경우만 크게 건너뛰지 않게).
      const real = Math.min(0.12, (now - last) / 1000);
      last = now;
      realT.current = (now - startAt) / 1000;
      // 한 번에 너무 크게 건너뛰지 않게 잘게 나눠 계산한다.
      let left = real * timeScale(r);
      while (left > 0) {
        const d = Math.min(1 / 60, left);
        stepRace(r, d);
        left -= d;
      }
      if (realT.current > REAL_LIMIT) return finish();
      setFrame(f => f + 1);
      if (finished(r)) {
        if (!doneAt) doneAt = now;
        if (now - doneAt > 1400) return finish();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counting]);

  const r = race.current;
  const rs = r.runners;
  const n = rs.length;
  const t = r.t;
  const ranking = [...rs].sort((a, b) => (a.place && b.place ? a.place - b.place : a.place ? -1 : b.place ? 1 : b.p - a.p));
  const rankOf = new Map(ranking.map((x, i) => [x.lane, i + 1]));
  const horseCap = Math.max(26, box.w * 0.12);
  const laneH = Math.max(16, Math.min(60, Math.floor((box.h - 28) / n), Math.round(horseCap * 1.1)));
  const horseW = Math.max(26, Math.min(78, laneH * 1.45, horseCap));
  const horseH = (horseW * 40) / 64;
  const rider = Math.max(10, horseW * 0.3);
  const trackW = box.w;
  const run = Math.max(20, trackW - horseW - 14);
  const nose = (p: number) => p * run + horseW + 4;
  const laneY = (lane: number) => 24 + lane * laneH + laneH / 2;
  const front = Math.max(...rs.map(x => (x.place ? 1 : x.p)));
  const zi = zoneIndex(Math.min(0.999, front));
  const zone = ZONES[zi];
  const lastNote = r.notes[r.notes.length - 1];
  const bigNote = [...r.notes].reverse().find(x => x.big);
  const log = r.notes.slice(-6).reverse();
  const slow = !r.order.length && front > 0.94 && front < 1;
  const leftM = Math.max(0, Math.round((1 - front) * STAGE_M));
  const shownT = Math.floor(realT.current);

  // 구간마다 땅 색이 바뀐다. 테마의 짙은 색과 섞어 어느 테마에서도 어울리게.
  const ground = ZONES.map((z, i) => {
    const a = (i === 0 ? 0 : nose(z.from)) / trackW;
    const b = (i + 1 < ZONES.length ? nose(ZONES[i + 1].from) : trackW) / trackW;
    const c = `color-mix(in srgb, ${z.ground} 46%, var(--color-deck))`;
    return `${c} ${(a * 100).toFixed(2)}% ${(b * 100).toFixed(2)}%`;
  }).join(", ");
  const river = ZONES.findIndex(z => z.name.startsWith("강"));

  return (
    <div className="race-stage relative flex min-h-0 flex-1 flex-col" style={{ "--sky": zone.sky } as CSSProperties}>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3 md:px-6">
        <p className="flex items-baseline gap-2">
          <span key={zi} className="race-call text-xs font-bold text-brass-hi">
            구간 {zi + 1} / {ZONES.length}
          </span>
          <span className="text-lg font-black tracking-tight md:text-xl">{zone.name}</span>
        </p>
        <p className="text-sm tabular-nums text-deck-mute">
          선두까지 남은 거리 <b className="text-white">{leftM.toLocaleString()}m</b>
        </p>
        <p className="text-sm tabular-nums text-deck-mute">
          {Math.floor(shownT / 60)}:{String(shownT % 60).padStart(2, "0")}
        </p>
        {slow && <span className="race-slow rounded-full bg-danger px-2.5 py-0.5 text-xs font-bold text-white">결승 직전 · 느린 화면</span>}
        <button type="button" onClick={finish} className="ml-auto shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-deck-mute hover:bg-deck-2 hover:text-white">
          결과 바로 보기
        </button>
      </div>
      <div className="shrink-0 px-4 md:px-6" aria-live="polite">
        <p key={bigNote?.id ?? 0} className={`race-call min-h-8 truncate text-lg font-bold md:text-xl ${bigNote?.hot ? "text-brass-hi" : "text-white"}`}>
          {bigNote?.text ?? (counting ? "출발선에 섰어요" : "출발!")}
        </p>
        <p className="truncate text-xs text-deck-mute lg:hidden">
          {ranking
            .slice(0, 3)
            .map((x, i) => `${i + 1}위 ${x.lane + 1}번`)
            .join(" · ")}
          {lastNote && !lastNote.big ? ` — ${lastNote.text}` : ""}
        </p>
      </div>

      <div className="flex min-h-0 flex-1 gap-4 px-4 pb-4 pt-2 md:px-6">
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          <div
            ref={track}
            className="race-track absolute inset-x-0 top-1/2 -translate-y-1/2"
            style={{ height: 28 + n * laneH, "--lane": `${laneH}px`, "--ground": `linear-gradient(to right, ${ground})` } as CSSProperties}
          >
            {river >= 0 && (
              <div
                className="race-water"
                style={{ left: nose(ZONES[river].from), width: nose(ZONES[river + 1]?.from ?? 1) - nose(ZONES[river].from) }}
                aria-hidden
              />
            )}
            {ZONES.slice(1).map(z => (
              <span key={z.name} className="race-zone-mark" style={{ left: nose(z.from) }} aria-hidden>
                {trackW >= 620 ? z.name : ""}
              </span>
            ))}
            <span className="race-zone-mark race-zone-start" style={{ left: horseW + 4 }} aria-hidden>
              {trackW >= 620 ? "출발" : ""}
            </span>
            <div className="race-finish" style={{ left: nose(1) }} aria-hidden />

            {r.traps.map((tr, i) => (
              <div key={i} className="race-trap" style={{ left: nose(tr.p) - 5 }} aria-hidden />
            ))}

            {rs.map(x => {
              const left = x.p * run;
              const slowed = t < x.slowUntil && !x.place;
              const boosted = t < x.boostUntil && !x.place;
              const hitNow = r.fx.some(f => f.kind === "hit" && f.a === x.lane);
              const blockNow = r.fx.some(f => f.kind === "block" && f.a === x.lane);
              const Icon = ABILITY_ICON[x.ability];
              return (
                <div key={x.song.id} className="race-lane absolute inset-x-0" style={{ top: 24 + x.lane * laneH, height: laneH }}>
                  {laneH >= 26 && (
                    <span className="pointer-events-none absolute inset-y-0 left-1 flex max-w-[45%] items-center gap-1.5 text-[11px] text-white/40">
                      <span className="truncate" style={{ paddingLeft: horseW + 8 }}>
                        {x.song.title}
                      </span>
                    </span>
                  )}
                  <div
                    className={`race-runner absolute ${x.place ? "" : "is-running"} ${slowed ? "is-slowed" : ""} ${hitNow ? "is-hit" : ""}`}
                    style={{ left, top: laneH - horseH - 1, width: horseW, height: horseH, transform: "translateZ(0)" }}
                  >
                    {boosted && <span className={`race-boost ${x.boost === "dash" ? "is-dash" : x.boost === "wind" ? "is-wind" : ""}`} aria-hidden />}
                    <Horse lane={x.lane} w={horseW} />
                    <Ball
                      song={x.song}
                      lane={x.lane}
                      size={rider}
                      spin={x.p * 2400}
                      style={{ position: "absolute", left: horseW * 0.36, top: -rider * 0.55 }}
                    />
                    {boosted && (x.boost === "wind" || x.boost === "dash") && (
                      <span className={`race-spin ${x.boost === "dash" ? "is-dash" : ""}`} style={{ width: rider + 10, height: rider + 10, left: horseW * 0.36 - 5, top: -rider * 0.55 - 5 }} aria-hidden />
                    )}
                    {(x.shield || blockNow) && <span className={`race-shield ${blockNow ? "is-block" : ""}`} style={{ width: rider + 8, height: rider + 8, left: horseW * 0.36 - 4, top: -rider * 0.55 - 4 }} aria-hidden />}
                    {slowed && laneH >= 22 && (
                      <span className="race-dizzy absolute -top-1 text-[10px] font-black text-danger" style={{ left: horseW * 0.75 }} aria-hidden>
                        !!
                      </span>
                    )}
                  </div>
                  {laneH >= 22 && !x.place && (
                    <span className="pointer-events-none absolute top-1/2 grid -translate-y-1/2 place-items-center rounded-full bg-black/35 p-0.5 text-white/70" style={{ left: left + horseW + 6, width: 16, height: 16 }} aria-hidden>
                      <Icon size={10} />
                    </span>
                  )}
                  {x.place > 0 && (
                    <span className="race-place absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-brass-hi px-2 text-xs font-black tabular-nums text-on-brass">{PLACE_CALL(x)}</span>
                  )}
                </div>
              );
            })}

            <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
              {r.fx.map(f => {
                const a = rs[f.a];
                const k = Math.min(1, (t - f.t0) / f.dur);
                const ax = nose(a.p) - horseW * 0.5;
                const ay = laneY(a.lane) - horseH * 0.35;
                if (f.kind === "shot" && f.b !== undefined) {
                  const b = rs[f.b];
                  const bx = nose(b.p) - horseW * 0.5;
                  const by = laneY(b.lane) - horseH * 0.35;
                  const x = ax + (bx - ax) * k;
                  const y = ay + (by - ay) * k - Math.sin(k * Math.PI) * 18;
                  return (
                    <g key={f.id}>
                      <line x1={ax + (bx - ax) * Math.max(0, k - 0.25)} y1={ay + (by - ay) * Math.max(0, k - 0.25)} x2={x} y2={y} className="race-fx-trail" />
                      <circle cx={x} cy={y} r={Math.max(3, rider * 0.28)} className="race-fx-steel" />
                    </g>
                  );
                }
                if (f.kind === "vine" && f.b !== undefined) {
                  // 터스크: 손톱 탄환 세 발이 일직선으로 날아간다.
                  const b = rs[f.b];
                  const bx = nose(b.p) - horseW * 0.4;
                  const by = laneY(b.lane) - horseH * 0.2;
                  return (
                    <g key={f.id}>
                      {[0, 0.12, 0.24].map(d => {
                        const q = Math.max(0, Math.min(1, (k - d) * 1.5));
                        if (q <= 0 || q >= 1) return null;
                        const x = ax + (bx - ax) * q;
                        const y = ay + (by - ay) * q;
                        return <circle key={d} cx={x} cy={y} r={Math.max(2.5, rider * 0.2)} className="race-fx-nail" />;
                      })}
                      <line x1={ax} y1={ay} x2={ax + (bx - ax) * Math.min(1, k * 1.5)} y2={ay + (by - ay) * Math.min(1, k * 1.5)} className="race-fx-nail-line" opacity={1 - k} />
                    </g>
                  );
                }
                if (f.kind === "swap" && f.b !== undefined) {
                  const b = rs[f.b];
                  const bx = nose(b.p) - horseW * 0.5;
                  return (
                    <g key={f.id} opacity={1 - k}>
                      <circle cx={ax} cy={laneY(a.lane)} r={horseW * 0.5 * (0.6 + k)} className="race-fx-swap" />
                      <circle cx={bx} cy={laneY(b.lane)} r={horseW * 0.5 * (0.6 + k)} className="race-fx-swap" />
                    </g>
                  );
                }
                if (f.kind === "dust") {
                  // 캐치 더 레인보우: 뒤쪽 허공에 빗방울이 멈춰 선다.
                  const cx = ax - horseW * 1.1;
                  const cy = laneY(a.lane);
                  return (
                    <g key={f.id} opacity={k < 0.8 ? 1 : (1 - k) * 5}>
                      {Array.from({ length: 14 }, (_, i) => {
                        const dx = ((i * 37) % 23) / 23 - 0.5;
                        const dy = ((i * 53) % 29) / 29 - 0.5;
                        const fall = Math.min(1, k * 4);
                        return <line key={i} x1={cx + dx * horseW * 1.8} y1={cy + dy * laneH * 2.6 - 10 * (1 - fall)} x2={cx + dx * horseW * 1.8 - 2} y2={cy + dy * laneH * 2.6 - 10 * (1 - fall) + 7} className="race-fx-rain" />;
                      })}
                    </g>
                  );
                }
                if (f.kind === "hit") {
                  return <circle key={f.id} cx={ax} cy={ay} r={rider * (0.6 + k * 1.2)} className="race-fx-hit" opacity={1 - k} />;
                }
                return null;
              })}
            </svg>
          </div>
        </div>
        <aside aria-label="지금 순위" className="hidden w-60 shrink-0 flex-col gap-1 lg:flex">
          <p className="text-xs font-semibold text-deck-mute">지금 순위</p>
          <ol className="flex flex-col gap-1">
            {ranking.slice(0, 8).map((x, i) => {
              const Icon = ABILITY_ICON[x.ability];
              return (
                <li key={x.song.id} className="race-rank flex min-w-0 items-center gap-2 rounded-md bg-deck-2/70 px-2 py-1.5">
                  <span className={`w-5 text-center text-sm font-black tabular-nums ${i < 3 ? "text-brass-hi" : "text-deck-mute"}`}>{i + 1}</span>
                  <Ball song={x.song} lane={x.lane} size={20} />
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold">{x.song.title}</span>
                  <Icon size={13} className="shrink-0 text-deck-mute" aria-label={ABILITY[x.ability].name} />
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-xs font-semibold text-deck-mute">중계</p>
          <ul className="flex min-h-0 flex-col gap-1 overflow-hidden text-xs">
            {log.map((m, i) => (
              <li key={m.id} className={`race-rank leading-snug ${m.hot ? "text-brass-hi" : "text-white/75"}`} style={{ opacity: 1 - i * 0.13 }}>
                {m.text}
              </li>
            ))}
          </ul>
        </aside>
      </div>

      {counting && (
        <div className="absolute inset-0 grid place-items-center bg-deck/60" aria-live="assertive">
          <span key={count} className="race-count text-8xl font-black tabular-nums text-brass-hi">
            {count || "출발"}
          </span>
        </div>
      )}
      {/* 현재 순위는 화면 읽기 프로그램용으로 한 줄 */}
      <span className="sr-only">{rankOf.size ? `지금 1위 ${ranking[0].lane + 1}번 ${ranking[0].song.title}` : ""}</span>
    </div>
  );
}

// 「~으로/~로」: 받침이 없거나 ㄹ 받침이면 「로」.
function withRo(word: string) {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  const jong = c >= 0 && c < 11172 ? c % 28 : 0;
  return word + (jong === 0 || jong === 8 ? "로" : "으로");
}

const MEDAL = ["#e2b65a", "#c9d1d6", "#c98a5a"];

function Results({ race, total, label, onAgain, onReset, onClose }: { race: Race; total: Song[]; label: string; onAgain: () => void; onReset: () => void; onClose: () => void }) {
  const p = usePlayer();
  const [rest, setRest] = useState(false);
  const order = race.order.map(i => race.runners[i]);
  const others = total.filter(s => !order.some(o => o.song.id === s.id));
  const mvp = [...race.runners].sort((a, b) => b.hits - a.hits)[0];
  const listen = () => {
    const ids = order.map(x => x.song.id);
    if (rest) ids.push(...shuffle(others).map(s => s.id));
    p.playList(ids, ids[0], `경마 결과 · ${label}`, { shuffle: false });
    onClose();
  };
  const podium = [order[1], order[0], order[2]];

  return (
    <div className="scroll-thin flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-6">
        <div className="race-pop text-center">
          <Trophy size={30} className="mx-auto text-brass-hi" aria-hidden />
          <p className="mt-2 text-sm text-deck-mute">오늘의 1등</p>
          <p className="mt-1 text-2xl font-bold tracking-tight">{order[0]?.song.title}</p>
          {order[0] && <p className="mt-1 text-sm text-brass-hi">{withRo(ABILITY[order[0].ability].name)} 사막을 건넜어요</p>}
        </div>

        <div className="flex items-end justify-center gap-3" aria-hidden>
          {podium.map((x, i) => {
            if (!x) return <span key={i} className="w-24" />;
            const place = i === 1 ? 1 : i === 0 ? 2 : 3;
            const h = place === 1 ? 92 : place === 2 ? 66 : 48;
            return (
              <div key={x.song.id} className="race-pop flex w-24 flex-col items-center gap-2 sm:w-32" style={{ animationDelay: `${(3 - place) * 120}ms` }}>
                <Ball song={x.song} lane={x.lane} size={place === 1 ? 64 : 50} />
                <p className="line-clamp-2 min-h-8 w-full text-center text-xs font-semibold">{x.song.title}</p>
                <div className="grid w-full place-items-center rounded-t-lg text-2xl font-black text-deck" style={{ height: h, background: MEDAL[place - 1] }}>
                  {place}
                </div>
              </div>
            );
          })}
        </div>

        {mvp && mvp.hits >= 2 && (
          <p className="rounded-lg bg-deck-2/70 px-4 py-2.5 text-center text-sm">
            가장 거친 말: <b>{mvp.lane + 1}번 「{mvp.song.title}」</b> <span className="text-deck-mute">· 방해 {mvp.hits}번 성공</span>
          </p>
        )}

        <ol className="flex flex-col gap-1.5" aria-label="최종 순위">
          {order.map((x, i) => (
            <li key={x.song.id} className="flex min-w-0 items-center gap-3 rounded-lg bg-deck-2/70 px-3 py-2">
              <span className={`w-6 text-center font-black tabular-nums ${i < 3 ? "text-brass-hi" : "text-deck-mute"}`}>{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{x.song.title}</span>
                <AbilityTag id={x.ability} />
              </span>
              <span className="shrink-0 text-xs text-deck-mute">{i === 0 ? "첫 곡" : `${i + 1}번째`}</span>
            </li>
          ))}
        </ol>

        {others.length > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={rest} onChange={e => setRest(e.target.checked)} className="size-4 accent-brass" />
            경마에 안 나온 노래 {others.length}곡도 뒤에 섞어서 잇기
          </label>
        )}
      </div>
      <div className="sticky bottom-0 flex flex-wrap justify-center gap-2 border-t border-deck-2 bg-deck px-4 py-3">
        <button type="button" autoFocus onClick={listen} className="flex h-12 items-center gap-2 rounded-full bg-brass-hi px-6 font-bold text-on-brass hover:brightness-110">
          <Play size={17} fill="currentColor" aria-hidden /> 이 순서대로 듣기
        </button>
        <button type="button" onClick={onAgain} className="flex h-12 items-center gap-2 rounded-full border border-deck-mute/50 px-5 font-semibold hover:bg-deck-2">
          <RotateCcw size={16} aria-hidden /> 같은 말로 다시
        </button>
        <button type="button" onClick={onReset} className="flex h-12 items-center gap-2 rounded-full px-4 font-semibold text-deck-mute hover:bg-deck-2 hover:text-white">
          출전 말 바꾸기
        </button>
      </div>
    </div>
  );
}
