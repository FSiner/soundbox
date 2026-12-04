import {
  AudioWaveform,
  CircleDot,
  Crosshair,
  Cpu,
  EyeOff,
  Flag,
  Flame,
  Hourglass,
  Layers,
  Orbit,
  Play,
  Radiation,
  Rewind,
  Rocket,
  RotateCcw,
  ShieldHalf,
  Shuffle,
  Sparkles,
  Trophy,
  Waypoints,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { usePlayer } from "../lib/player";
import {
  ABILITY,
  ABILITY_IDS,
  GROUP_NAME,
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
  type AbilityGroup,
  type AbilityId,
  type Fx,
  type Race,
} from "../lib/raceSim";
import type { Song } from "../lib/types";

// 노래 레이스: 레이서 하나가 노래 한 곡, 레이서는 표지를 새긴 강철 구. 레이서마다 능력이 무작위로 하나씩 붙어
// (스틸볼런·사이버펑크·새 능력 열여섯 가지) 서로를 방해하며 다섯 구간을 30초 남짓 달린다.
// 코스는 비스듬히 눕힌 3D 바닥, 레이서는 그 위에 선 채로 그린다. 결승선에 들어온 순서대로 듣는다.

const COUNTS = [5, 8, 12, 16];
const HUES = ["#e2b65a", "#7fb3d5", "#e58e73", "#8fc79a", "#c3a0e0", "#e7d36f", "#6fc6c0", "#f0a0b8"];
const TILT = 38; // 바닥을 눕힌 각도

export const ABILITY_ICON: Record<AbilityId, LucideIcon> = {
  shot: CircleDot,
  tusk: Crosshair,
  d4c: Layers,
  gold: Orbit,
  sandy: Hourglass,
  hack: Cpu,
  cloak: EyeOff,
  rail: Zap,
  chain: Waypoints,
  emp: Radiation,
  mirror: ShieldHalf,
  well: Sparkles,
  fire: Flame,
  portal: AudioWaveform,
  rewind: Rewind,
  nitro: Rocket,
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
  const reroll = () => {
    const ab = dealAbilities(entrants.length);
    setEntrants(entrants.map((e, i) => ({ ...e, ability: ab[i] })));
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
            노래 레이스
          </h2>
          <p className="truncate text-xs text-deck-mute">{label} · 결승선에 들어온 순서대로 들어요</p>
        </div>
        <button type="button" onClick={onClose} aria-label="레이스 닫기" className="grid size-9 place-items-center rounded-full text-deck-mute hover:bg-deck-2 hover:text-white">
          <X size={18} />
        </button>
      </header>

      {phase === "setup" && (
        <div className="scroll-thin flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-6">
            <div>
              <p className="text-2xl font-bold tracking-tight">어떤 노래가 1등으로 들어올까요?</p>
              <p className="mt-1 text-sm text-deck-mute">
                레이서 하나가 노래 한 곡이에요. 레이서마다 능력이 무작위로 하나씩 붙어서 서로 방해하며 {STAGE_M.toLocaleString()}m를 달려요. 30초쯤 걸리고, 결승선에 들어온 순서가 재생 순서가 돼요.
              </p>
            </div>
            {counts.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-deck-mute">출전하는 레이서</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[...counts, playable.length].map((n, i) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => choose(n)}
                      aria-pressed={count === n}
                      className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${count === n ? "border-brass-hi bg-brass-hi text-on-brass" : "border-deck-mute/40 hover:border-deck-mute"}`}
                    >
                      {i === counts.length ? `전부 (${n})` : `${n}곡`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="-mb-3 flex flex-wrap items-center justify-end gap-1">
              <button type="button" onClick={reroll} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-deck-mute hover:bg-deck-2 hover:text-white">
                <Sparkles size={14} aria-hidden /> 능력만 다시
              </button>
              <button
                type="button"
                onClick={() => setEntrants(draw(playable, count))}
                className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-deck-mute hover:bg-deck-2 hover:text-white"
              >
                <Shuffle size={14} aria-hidden /> 곡도 다시 뽑기
              </button>
            </div>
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
            {count > 16 && <p className="-mt-3 text-xs text-deck-mute">레이서가 많으면 레인이 얇아져요. 큰 창에서 보면 좋아요.</p>}
            <details className="rounded-lg border border-deck-2 px-4 py-3 text-sm">
              <summary className="cursor-pointer font-semibold">능력 열여섯 가지</summary>
              {(Object.keys(GROUP_NAME) as AbilityGroup[]).map(g => (
                <div key={g} className="mt-3">
                  <p className="text-xs font-semibold text-deck-mute">{GROUP_NAME[g]}</p>
                  <ul className="mt-1.5 grid gap-2 sm:grid-cols-2">
                    {ABILITY_IDS.filter(id => ABILITY[id].group === g).map(id => {
                      const Icon = ABILITY_ICON[id];
                      return (
                        <li key={id} className="flex gap-2">
                          <Icon size={15} className="mt-0.5 shrink-0" style={{ color: ABILITY[id].color }} aria-hidden />
                          <span>
                            <b className="font-semibold">{ABILITY[id].name}</b> <span className="text-deck-mute">· {ABILITY[id].sub}</span>
                            <span className="block text-deck-mute">{ABILITY[id].desc}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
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
          {entrants.length < 2 && <p className="mt-2 text-center text-xs text-deck-mute">레이스에는 노래가 두 곡 이상 있어야 해요.</p>}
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
  const a = ABILITY[id];
  return (
    <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs" title={a.desc}>
      <Icon size={12} style={{ color: a.color }} aria-hidden />
      <span className="truncate font-semibold" style={{ color: a.color }}>
        {a.name}
      </span>
      <span className="shrink-0 text-deck-mute">· {a.sub}</span>
    </span>
  );
}

export function Ball({ song, lane, size, spin = 0, style, className = "" }: { song: Song; lane: number; size: number; spin?: number; style?: CSSProperties; className?: string }) {
  const hue = HUES[lane % HUES.length];
  return (
    <span className={`race-ball shrink-0 ${className}`} style={{ width: size, height: size, "--hue": hue, ...style } as CSSProperties}>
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

// 화면을 흔들고 번쩍이게 하는 효과의 세기
const QUAKE: Partial<Record<Fx["kind"], number>> = { rail: 9, emp: 11, chain: 6, rewind: 7, swap: 6, portal: 4, hit: 2.5, stun: 3 };
const POP: Partial<Record<Fx["kind"], string>> = { hit: "충격!", stun: "시스템 정지", miss: "빗나감", block: "반사!" };

function RaceTrack({ entrants, counting, onGo, onFinish }: { entrants: Entrant[]; counting: boolean; onGo: () => void; onFinish: (r: Race) => void }) {
  const [count, setCount] = useState(3);
  const [, setFrame] = useState(0);
  const race = useRef<Race | null>(null);
  if (!race.current) race.current = createRace(entrants.map(e => e.song), entrants.map(e => e.ability));
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 450 });
  const reduce = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const realT = useRef(0);
  const done = useRef(false);

  useEffect(() => {
    const el = stage.current;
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

  // 3D 바닥 크기: 눕힌 바닥이 화면 높이에 딱 맞게 원래 높이를 거꾸로 구한다.
  const rad = (TILT * Math.PI) / 180;
  const persp = Math.max(900, box.h * 2.6);
  const avail = Math.max(120, box.h - (box.w < 640 ? 84 : 56));
  const tallest = (avail * persp) / (persp * Math.cos(rad) - avail * Math.sin(rad));
  const HEAD = 34;
  const laneH = Math.max(14, Math.min(92, Math.floor((tallest - HEAD) / n)));
  const PH = HEAD + n * laneH;
  const PW = Math.max(240, box.w - 24);
  const ball = Math.max(14, Math.min(60, laneH * 0.8, PW * (PW < 640 ? 0.1 : 0.055)));
  const run = PW - ball - 34;
  const xOf = (p: number) => 14 + p * run; // 레이서 왼쪽 끝
  const cx = (p: number) => xOf(p) + ball / 2; // 레이서 가운데
  const nose = (p: number) => xOf(p) + ball;
  const cy = (lane: number) => HEAD + lane * laneH + laneH / 2;

  const front = Math.max(...rs.map(x => (x.place ? 1 : x.p)));
  const zi = zoneIndex(Math.min(0.999, front));
  const zone = ZONES[zi];
  const lastNote = r.notes[r.notes.length - 1];
  const bigNote = [...r.notes].reverse().find(x => x.big);
  const log = r.notes.slice(-6).reverse();
  const slow = !r.order.length && front > 0.94 && front < 1;
  const leftM = Math.max(0, Math.round((1 - front) * STAGE_M));
  const shownT = Math.floor(realT.current);
  const world = t < r.worldUntil;
  const lastCut = r.cuts[r.cuts.length - 1];
  const cutOn = lastCut && t - lastCut.t < 1.05 ? lastCut : null;

  // 흔들림·번쩍임: 방금 터진 큰 효과일수록 세게.
  let quake = 0;
  let flash: { color: string; a: number } | null = null;
  for (const f of r.fx) {
    const q = QUAKE[f.kind];
    if (!q) continue;
    const age = t - f.t0;
    quake = Math.max(quake, q * Math.max(0, 1 - age / 0.35));
    const a = Math.max(0, 0.42 * (1 - age / 0.28)) * (q >= 6 ? 1 : 0.35);
    if (a > (flash?.a ?? 0)) flash = { color: f.kind === "hit" ? "#ff4d4d" : f.kind === "stun" ? "#3cf0ff" : ABILITY[rs[f.a].ability].color, a };
  }
  const shake = quake ? `translate(${(Math.sin(t * 97) * quake).toFixed(1)}px, ${(Math.cos(t * 83) * quake * 0.6).toFixed(1)}px)` : undefined;

  const ground = ZONES.map((z, i) => {
    const a = (i === 0 ? 0 : nose(z.from)) / PW;
    const b = (i + 1 < ZONES.length ? nose(ZONES[i + 1].from) : PW) / PW;
    const c = `color-mix(in srgb, ${z.ground} 55%, #0b1016)`;
    return `${c} ${(a * 100).toFixed(2)}% ${(b * 100).toFixed(2)}%`;
  }).join(", ");

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3 md:px-6">
        <p className="flex items-baseline gap-2">
          <span key={zi} className="race-call text-xs font-bold" style={{ color: zone.glow }}>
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

      <div className="flex min-h-0 flex-1 gap-4 px-2 pb-3 pt-1 md:px-4">
        <div ref={stage} className="race-stage relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl" style={{ "--glow": zone.glow } as CSSProperties}>
          <div className="absolute inset-0" style={{ transform: shake }}>
            <div className="absolute inset-0" style={{ perspective: persp, perspectiveOrigin: "50% 0%" }}>
              <div
                className="race-plane absolute left-3"
                style={{ width: PW, height: PH, bottom: 10, transform: `rotateX(${TILT}deg)` }}
              >
                {/* 바닥 */}
                <div className="race-ground absolute inset-0" style={{ "--ground": `linear-gradient(to right, ${ground})`, "--lane": `${laneH}px`, "--head": `${HEAD}px` } as CSSProperties} />
                {ZONES.slice(1).map(z => (
                  <span key={z.name} className="race-zone-mark" style={{ left: nose(z.from), "--c": z.glow } as CSSProperties}>
                    {PW >= 620 ? z.name : ""}
                  </span>
                ))}
                <span className="race-zone-mark race-zone-start" style={{ left: nose(0), "--c": ZONES[0].glow } as CSSProperties}>
                  {PW >= 620 ? "출발" : ""}
                </span>
                <div className="race-finish" style={{ left: nose(1), top: HEAD }} />
                {PW >= 420 &&
                  rs.map(x => (
                    <span key={x.song.id} className="race-lane-title" style={{ top: cy(x.lane) - 7, left: nose(0) + 8, maxWidth: PW * 0.2 }}>
                      {x.lane + 1} · {x.song.title}
                    </span>
                  ))}

                {/* 바닥에 깔리는 능력: 중력 우물, 불길 */}
                {r.areas.map((a, i) => (
                  <div
                    key={i}
                    className={`race-area is-${a.kind}`}
                    style={{ left: nose(a.from), width: Math.max(8, nose(a.to) - nose(a.from)), top: HEAD, opacity: Math.min(1, (a.until - t) * 2, (t - a.t0) * 5) }}
                  />
                ))}

                {/* 빛 궤적·그림자 */}
                {rs.map(x => {
                  const boosted = t < x.boostUntil && !x.place;
                  const col = boosted && x.boost !== "surge" ? ABILITY[x.ability].color : HUES[x.lane % HUES.length];
                  const len = Math.max(0, Math.min(xOf(x.p) - 6, (x.place ? 0 : x.v) * ball * (boosted ? 4.2 : 2.2)));
                  return (
                    <div key={x.song.id}>
                      <span className="race-shadow" style={{ left: xOf(x.p) - ball * 0.1, top: cy(x.lane) - ball * 0.32, width: ball * 1.2, height: ball * 0.64 }} />
                      {len > 2 && <span className={`race-trail ${boosted ? "is-boost" : ""}`} style={{ left: cx(x.p) - len, top: cy(x.lane) - ball * 0.14, width: len, height: ball * 0.28, "--c": col } as CSSProperties} />}
                    </div>
                  );
                })}

                {/* 날아가는 효과(바닥 위에 그린다) */}
                <svg className="pointer-events-none absolute inset-0 overflow-visible" width={PW} height={PH}>
                  {r.fx.map(f => (
                    <FxShape key={f.id} f={f} r={r} t={t} cx={cx} cy={cy} ball={ball} laneH={laneH} run={run} />
                  ))}
                </svg>

                {/* 레이서: 바닥 위에 세운다 */}
                {rs.map(x => {
                  const slowed = t < x.slowUntil && !x.place;
                  const boosted = t < x.boostUntil && !x.place;
                  const cloaked = t < x.cloakUntil && !x.place;
                  const pop = [...r.fx].reverse().find(f => f.a === x.lane && POP[f.kind]);
                  const Icon = ABILITY_ICON[x.ability];
                  const ab = ABILITY[x.ability];
                  const ghosts = boosted && (x.boost === "sandy" || x.boost === "gold" || x.boost === "nitro") ? x.hist.slice(-7, -1) : [];
                  return (
                    <div key={x.song.id}>
                      {ghosts.map((gp, i) => (
                        <div key={i} className="race-stand" style={{ left: xOf(gp), top: cy(x.lane), width: ball }}>
                          <div className={`race-bill race-ghost is-${x.boost}`} style={{ transform: `rotateX(${-TILT}deg)`, opacity: 0.12 + (i / ghosts.length) * 0.4, "--c": ab.color } as CSSProperties}>
                            <Ball song={x.song} lane={x.lane} size={ball} />
                          </div>
                        </div>
                      ))}
                      <div className="race-stand" style={{ left: xOf(x.p), top: cy(x.lane), width: ball }}>
                        <div
                          className={`race-bill ${x.place ? "" : "is-running"} ${slowed ? "is-slowed" : ""} ${x.stun && slowed ? "is-stun" : ""} ${cloaked ? "is-cloak" : ""}`}
                          style={{ transform: `rotateX(${-TILT}deg)`, "--c": ab.color } as CSSProperties}
                        >
                          <div className="race-hover">
                            {boosted && x.boost !== "surge" && x.boost !== "cloak" && <span className={`race-aura is-${x.boost}`} style={{ inset: -ball * 0.22 }} />}
                            <Ball song={x.song} lane={x.lane} size={ball} spin={x.p * 2600} />
                            {x.charge && <span className="race-mirror" style={{ inset: -ball * 0.16 }} />}
                          </div>
                          {!x.place && laneH >= 22 && (
                            <span className="race-chip" style={{ color: ab.color }} title={ab.name}>
                              <Icon size={Math.max(9, Math.min(13, ball * 0.3))} aria-hidden />
                            </span>
                          )}
                          {pop && (
                            <span key={pop.id} className={`race-pop-text is-${pop.kind}`} style={{ fontSize: Math.max(10, Math.min(18, ball * 0.36)) }}>
                              {POP[pop.kind]}
                            </span>
                          )}
                          {x.place > 0 && (
                            <span className="race-place-tag" style={{ fontSize: Math.max(10, Math.min(16, ball * 0.32)) }}>
                              {x.place}등
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {world && <div className="race-sandy-veil" aria-hidden />}
          {flash && <div className="pointer-events-none absolute inset-0" style={{ background: flash.color, opacity: flash.a, mixBlendMode: "screen" }} aria-hidden />}
          {cutOn && <CutIn key={cutOn.id} r={r} lane={cutOn.lane} ability={cutOn.ability} />}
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
                  <Icon size={13} className="shrink-0" style={{ color: ABILITY[x.ability].color }} aria-label={ABILITY[x.ability].name} />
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
    </div>
  );
}

// 능력 이름이 화면을 가로지르는 컷인
function CutIn({ r, lane, ability }: { r: Race; lane: number; ability: AbilityId }) {
  const x = r.runners[lane];
  const a = ABILITY[ability];
  const Icon = ABILITY_ICON[ability];
  return (
    <div className={`race-cutin is-${ability}`} style={{ "--c": a.color } as CSSProperties} aria-hidden>
      <div className="race-cutin-band">
        <Ball song={x.song} lane={lane} size={56} className="race-cutin-ball" />
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-white/80">
            {lane + 1}번 「{x.song.title}」 · {GROUP_NAME[a.group]}
          </p>
          <p className="race-cutin-name flex items-center gap-2 text-3xl font-black tracking-tight md:text-5xl">
            <Icon className="size-7 shrink-0 md:size-10" />
            {a.name}
          </p>
          <p className="text-sm font-bold" style={{ color: a.color }}>
            {a.sub}
          </p>
        </div>
      </div>
    </div>
  );
}

function zig(x1: number, y1: number, x2: number, y2: number, seed: number) {
  const pts = [`${x1},${y1}`];
  const steps = 6;
  for (let i = 1; i < steps; i++) {
    const k = i / steps;
    const j = Math.sin(seed * 13.7 + i * 7.3) * 9;
    pts.push(`${x1 + (x2 - x1) * k + j * 0.3},${y1 + (y2 - y1) * k + j}`);
  }
  pts.push(`${x2},${y2}`);
  return pts.join(" ");
}

function FxShape({ f, r, t, cx, cy, ball, laneH, run }: { f: Fx; r: Race; t: number; cx: (p: number) => number; cy: (l: number) => number; ball: number; laneH: number; run: number }) {
  const rs = r.runners;
  const a = rs[f.a];
  const k = Math.min(1, (t - f.t0) / f.dur);
  const ax = cx(a.p);
  const ay = cy(a.lane);
  const color = ABILITY[a.ability].color;
  switch (f.kind) {
    case "shot": {
      if (f.b === undefined) return null;
      const b = rs[f.b];
      const bx = cx(b.p);
      const by = cy(b.lane);
      const x = ax + (bx - ax) * k;
      const y = ay + (by - ay) * k;
      return (
        <g>
          <line x1={ax + (bx - ax) * Math.max(0, k - 0.3)} y1={ay + (by - ay) * Math.max(0, k - 0.3)} x2={x} y2={y} className="race-fx-trail" />
          <circle cx={x} cy={y} r={Math.max(4, ball * 0.24)} className="race-fx-steel" />
          <circle cx={x} cy={y} r={Math.max(6, ball * 0.36)} fill="none" stroke="#fff" strokeWidth={1.5} strokeDasharray="4 3" transform={`rotate(${k * 900} ${x} ${y})`} />
        </g>
      );
    }
    case "nail":
      return (
        <g>
          {(f.list ?? []).map(l => {
            const b = rs[l];
            const bx = cx(b.p);
            const by = cy(b.lane);
            return [0, 0.1, 0.2].map(d => {
              const q = Math.max(0, Math.min(1, (k - d) * 1.5));
              if (q <= 0 || q >= 1) return null;
              return <circle key={`${l}-${d}`} cx={ax + (bx - ax) * q} cy={ay + (by - ay) * q} r={Math.max(3, ball * 0.15)} className="race-fx-nail" />;
            });
          })}
        </g>
      );
    case "rail": {
      if (f.b === undefined) return null;
      const b = rs[f.b];
      const w = Math.max(3, ball * 0.4) * (1 - k);
      return (
        <g>
          <line x1={ax} y1={ay} x2={cx(b.p) + ball * 3} y2={cy(b.lane)} stroke={color} strokeWidth={w * 2.4} strokeLinecap="round" opacity={0.45} className="race-fx-glow" />
          <line x1={ax} y1={ay} x2={cx(b.p) + ball * 3} y2={cy(b.lane)} stroke="#fff" strokeWidth={w} strokeLinecap="round" />
          <circle cx={cx(b.p)} cy={cy(b.lane)} r={ball * (0.5 + k * 1.4)} fill="none" stroke={color} strokeWidth={3} opacity={1 - k} />
        </g>
      );
    }
    case "charge":
      return <circle cx={ax} cy={ay} r={ball * (1.2 - k * 0.7)} fill="none" stroke={color} strokeWidth={2 + k * 4} strokeDasharray="6 4" opacity={0.4 + k * 0.6} className="race-fx-glow" />;
    case "hack": {
      if (f.b === undefined) return null;
      const b = rs[f.b];
      return <line x1={ax} y1={ay} x2={cx(b.p)} y2={cy(b.lane)} stroke={color} strokeWidth={2} strokeDasharray="2 4 10 4" strokeDashoffset={-k * 80} opacity={1 - k * 0.6} className="race-fx-glow" />;
    }
    case "chain": {
      const list = f.list ?? [];
      const pts = [a, ...list.map(l => rs[l])];
      const shown = Math.ceil(Math.min(1, k * 2.4) * list.length);
      return (
        <g opacity={k < 0.7 ? 1 : (1 - k) / 0.3}>
          {pts.slice(0, shown).map((p0, i) => {
            const p1 = pts[i + 1];
            const s = zig(cx(p0.p), cy(p0.lane), cx(p1.p), cy(p1.lane), f.id + i + Math.floor(t * 20));
            return (
              <g key={i}>
                <polyline points={s} fill="none" stroke={color} strokeWidth={6} opacity={0.5} className="race-fx-glow" />
                <polyline points={s} fill="none" stroke="#fffbe0" strokeWidth={2} />
              </g>
            );
          })}
        </g>
      );
    }
    case "emp": {
      const x0 = cx(f.p ?? a.p);
      const R = 0.04 * run + ball;
      return (
        <g>
          <circle cx={x0} cy={ay} r={R * k} fill={color} opacity={0.18 * (1 - k)} />
          <circle cx={x0} cy={ay} r={R * k} fill="none" stroke={color} strokeWidth={4 * (1 - k) + 1} className="race-fx-glow" />
          <circle cx={x0} cy={ay} r={R * k * 0.7} fill="none" stroke="#fff" strokeWidth={1.5} opacity={1 - k} />
        </g>
      );
    }
    case "swap": {
      if (f.b === undefined) return null;
      const b = rs[f.b];
      const r0 = ball * (0.7 + k * 1.2);
      return (
        <g opacity={1 - k}>
          <circle cx={ax} cy={ay} r={r0} fill="none" stroke={color} strokeWidth={3} className="race-fx-glow" />
          <circle cx={cx(b.p)} cy={cy(b.lane)} r={r0} fill="none" stroke={color} strokeWidth={3} className="race-fx-glow" />
          <path d={`M${ax} ${ay} Q${(ax + cx(b.p)) / 2} ${Math.min(ay, cy(b.lane)) - laneH * 1.5} ${cx(b.p)} ${cy(b.lane)}`} fill="none" stroke={color} strokeWidth={2} strokeDasharray="5 5" />
        </g>
      );
    }
    case "portal": {
      const p0 = cx(f.p ?? a.p);
      const p1 = cx(f.p2 ?? a.p);
      return (
        <g opacity={1 - k}>
          <ellipse cx={p0} cy={ay} rx={ball * 0.5} ry={ball * (0.4 + k)} fill="none" stroke={color} strokeWidth={4} className="race-fx-glow" />
          <ellipse cx={p1} cy={ay} rx={ball * 0.5} ry={ball * (0.4 + k)} fill="none" stroke={color} strokeWidth={4} className="race-fx-glow" />
        </g>
      );
    }
    case "rewind": {
      const p0 = cx(f.p ?? a.p);
      const p1 = cx(f.p2 ?? a.p);
      return (
        <g opacity={1 - k}>
          <line x1={p0} y1={ay} x2={p1} y2={ay} stroke={color} strokeWidth={ball * 0.5} strokeLinecap="round" opacity={0.35} className="race-fx-glow" />
          {[0, 1, 2].map(i => (
            <text key={i} x={p0 + (p1 - p0) * ((k * 2 + i / 3) % 1)} y={ay + 5} fill="#fff" fontSize={Math.max(12, ball * 0.5)} fontWeight={900} textAnchor="middle">
              ◀◀
            </text>
          ))}
        </g>
      );
    }
    case "hit":
    case "stun":
      return (
        <g opacity={1 - k}>
          <circle cx={ax} cy={ay} r={ball * (0.5 + k * 1.3)} fill="none" stroke={f.kind === "stun" ? "#3cf0ff" : "#ff4d4d"} strokeWidth={4} className="race-fx-glow" />
          {Array.from({ length: 8 }, (_, i) => {
            const ang = (i / 8) * Math.PI * 2 + f.id;
            const d0 = ball * (0.4 + k * 0.6);
            const d1 = ball * (0.7 + k * 1.6);
            return <line key={i} x1={ax + Math.cos(ang) * d0} y1={ay + Math.sin(ang) * d0} x2={ax + Math.cos(ang) * d1} y2={ay + Math.sin(ang) * d1} stroke="#ffe9a8" strokeWidth={2} strokeLinecap="round" />;
          })}
        </g>
      );
    case "sandy":
      return <circle cx={ax} cy={ay} r={ball * (1 + k * 6)} fill="none" stroke={color} strokeWidth={3} opacity={(1 - k) * 0.8} className="race-fx-glow" />;
    case "block":
    case "miss":
      return <circle cx={ax} cy={ay} r={ball * (0.7 + k * 0.8)} fill="none" stroke={f.kind === "block" ? "#c8f2ff" : "#9fd4ff"} strokeWidth={3} strokeDasharray={f.kind === "miss" ? "3 5" : undefined} opacity={1 - k} />;
  }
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
    p.playList(ids, ids[0], `레이스 결과 · ${label}`, { shuffle: false });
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
          {order[0] && <p className="mt-1 text-sm text-brass-hi">{withRo(ABILITY[order[0].ability].name)} 결승선을 먼저 넘었어요</p>}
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
            가장 거친 레이서: <b>{mvp.lane + 1}번 「{mvp.song.title}」</b> <span className="text-deck-mute">· 방해 {mvp.hits}번 성공</span>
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
            레이스에 안 나온 노래 {others.length}곡도 뒤에 섞어서 잇기
          </label>
        )}
      </div>
      <div className="sticky bottom-0 flex flex-wrap justify-center gap-2 border-t border-deck-2 bg-deck px-4 py-3">
        <button type="button" autoFocus onClick={listen} className="flex h-12 items-center gap-2 rounded-full bg-brass-hi px-6 font-bold text-on-brass hover:brightness-110">
          <Play size={17} fill="currentColor" aria-hidden /> 이 순서대로 듣기
        </button>
        <button type="button" onClick={onAgain} className="flex h-12 items-center gap-2 rounded-full border border-deck-mute/50 px-5 font-semibold hover:bg-deck-2">
          <RotateCcw size={16} aria-hidden /> 같은 레이서로 다시
        </button>
        <button type="button" onClick={onReset} className="flex h-12 items-center gap-2 rounded-full px-4 font-semibold text-deck-mute hover:bg-deck-2 hover:text-white">
          출전 곡 바꾸기
        </button>
      </div>
    </div>
  );
}
