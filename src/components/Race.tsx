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
  SPEED,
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
const MIN_LANE = 12; // 노래가 아주 많을 때 레인 하나의 가장 작은 높이(px)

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
const QUAKE: Partial<Record<Fx["kind"], number>> = { rail: 14, emp: 16, chain: 9, rewind: 9, swap: 9, portal: 5, hit: 4, stun: 5 };
// 능력을 쓰는 순간의 흔들림(0 이면 흔들지 않음)
const CAST_QUAKE: Record<AbilityId, number> = { shot: 4, tusk: 6, d4c: 8, gold: 12, sandy: 10, hack: 4, cloak: 0, rail: 6, chain: 5, emp: 6, mirror: 0, well: 7, fire: 6, portal: 5, rewind: 8, nitro: 6 };
const POP: Partial<Record<Fx["kind"], string>> = { hit: "충격!", stun: "시스템 정지", miss: "빗나감", block: "반사!" };
// 맞았을 때 뜨는 말: 무엇에 맞았는지에 따라
const HIT_WORD: Partial<Record<AbilityId, string>> = { shot: "회전에 휘말림!", tusk: "관통!", rail: "직격!", chain: "감전!", emp: "방전!", hack: "시스템 정지", mirror: "되돌아옴!" };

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
  // 바닥 아래 끝은 그대로, 위 끝은 멀어지며 작아진다. 위 끝이 화면 위에서 top 만큼 떨어지도록 바닥 높이를 거꾸로 구한다.
  const bottomY = box.h - 10;
  const fitH = (top: number) => Math.max(80, (persp * (bottomY - top)) / (persp * Math.cos(rad) + top * Math.sin(rad)));
  const HEAD = 34;
  const PW = Math.max(240, box.w - 24 - (n * MIN_LANE + HEAD + 20 > box.h ? 10 : 0));
  const sizeOf = (h: number) => {
    const lane = Math.max(4, Math.min(92, Math.floor((h - HEAD) / n)));
    return { lane, ball: Math.max(10, Math.min(60, lane * 0.8, PW * (PW < 640 ? 0.1 : 0.055))) };
  };
  // 맨 윗줄 레이서는 바닥 위로 서 있으니 그만큼 위를 더 비운다.
  const first = sizeOf(fitH(12));
  const tiltLane = sizeOf(fitH(Math.max(12, first.ball * 1.5 - HEAD - first.lane / 2))).lane;
  // 노래가 많아 눕힌 코스에선 레이서가 너무 작아지면 위에서 내려다보는 평평한 코스로 바꾼다.
  // 그래도 안 들어가면 레인을 MIN_LANE 아래로 줄이지 않고 코스를 위아래로 넘겨 본다.
  const flat = tiltLane < 16;
  const flatLane = Math.max(MIN_LANE, Math.min(92, Math.floor((box.h - 20 - HEAD) / n)));
  const laneH = flat ? flatLane : tiltLane;
  const PH = HEAD + n * laneH;
  const scroll = flat && PH + 20 > box.h;
  const crowded = n > 24;
  const ball = flat ? Math.max(8, Math.min(60, laneH * 0.86, PW * (PW < 640 ? 0.1 : 0.055))) : sizeOf(PH).ball;
  const run = PW - ball - 34;
  const xOf = (p: number) => 14 + p * run; // 레이서 왼쪽 끝
  const cx = (p: number) => xOf(p) + ball / 2; // 레이서 가운데
  const nose = (p: number) => xOf(p) + ball;
  const cy = (lane: number) => HEAD + lane * laneH + laneH / 2;
  // 바닥 위 한 점이 화면 어디에 보이는지(글자는 3D 밖에 띄워야 앞 레인에 가려지지 않는다)
  const planeTop = box.h - 10 - PH;
  const proj = (x: number, y: number) => {
    if (flat) return { x: 12 + x, y: 10 + y, k: 1 };
    const dy = y - PH;
    const X = 12 + x;
    const Y = planeTop + PH + dy * Math.cos(rad);
    const Z = dy * Math.sin(rad);
    const k = persp / (persp - Z);
    return { x: box.w / 2 + (X - box.w / 2) * k, y: Y * k, k };
  };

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
  const cutOn = lastCut && t - lastCut.t < 1.05 * SPEED ? lastCut : null;

  // 흔들림·번쩍임: 방금 터진 큰 효과일수록 세게.
  let quake = 0;
  let flash: { color: string; a: number } | null = null;
  for (const f of r.fx) {
    const q = f.kind === "cast" ? CAST_QUAKE[rs[f.a].ability] : QUAKE[f.kind];
    if (!q) continue;
    const age = (t - f.t0) / SPEED; // 실제로 지난 시간
    quake = Math.max(quake, q * Math.max(0, 1 - age / 0.4));
    const a = Math.max(0, 0.5 * (1 - age / 0.3)) * (q >= 8 ? 1 : 0.4);
    const by = (f.kind === "hit" || f.kind === "stun") && f.b !== undefined ? f.b : f.a;
    if (a > (flash?.a ?? 0)) flash = { color: ABILITY[rs[by].ability].color, a };
  }
  // 노래가 많으면 효과를 최근 것만 그리고 글자도 몇 개만 띄운다(한꺼번에 수백 개가 터져 화면이 멈추지 않게).
  const shownFx = crowded ? r.fx.slice(-28) : r.fx;
  const castOf = new Map<number, Fx>();
  const popOf = new Map<number, Fx>();
  let labelLeft = crowded ? 6 : Infinity;
  for (let i = r.fx.length - 1; i >= 0 && labelLeft > 0; i--) {
    const f = r.fx[i];
    if (f.kind === "cast") {
      if (!castOf.has(f.a)) {
        castOf.set(f.a, f);
        labelLeft--;
      }
    } else if (POP[f.kind] && !popOf.has(f.a) && !castOf.has(f.a)) {
      popOf.set(f.a, f);
      labelLeft--;
    }
  }
  const labels = rs.map(x => {
              if (x.place) return null;
              const cast = castOf.get(x.lane);
              const pop = cast ? null : popOf.get(x.lane);
              if (!cast && !pop) return null;
              const pt = proj(cx(x.p), cy(x.lane));
              const at = { left: pt.x, top: pt.y - ball * (flat ? 0.6 : 1.55) * pt.k } as CSSProperties;
              if (cast) {
                const ab = ABILITY[x.ability];
                return (
                  <span key={cast.id} className="race-label" style={at}>
                    <span className="race-cast-name" style={{ fontSize: Math.max(15, Math.min(30, ball * 0.6 * pt.k)), color: ab.color }}>
                      {ab.name}!
                    </span>
                  </span>
                );
              }
              const by = pop!.b !== undefined && (pop!.kind === "hit" || pop!.kind === "stun") ? rs[pop!.b].ability : null;
              return (
                <span key={pop!.id} className="race-label" style={at}>
                  <span className={`race-pop-text is-${pop!.kind}`} style={{ fontSize: Math.max(13, Math.min(24, ball * 0.48 * pt.k)), color: by ? ABILITY[by].color : undefined }}>
                    {(by && HIT_WORD[by]) || POP[pop!.kind]}
                  </span>
                </span>
              );
            });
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
          <span key={zi} className="race-call shrink-0 text-xs font-bold" style={{ color: zone.glow }}>
            구간 {zi + 1} / {ZONES.length}
          </span>
          <span className="whitespace-nowrap text-lg font-black tracking-tight md:text-xl">{zone.name}</span>
        </p>
        <p className="text-sm tabular-nums text-deck-mute">
          <span className="hidden sm:inline">선두까지 남은 거리 </span>
          <b className="text-white">{leftM.toLocaleString()}m</b>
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
          <div className={`absolute inset-0 ${scroll ? "race-scroll overflow-y-auto overflow-x-hidden" : ""}`} style={{ transform: shake }}>
            <div className={flat ? "relative" : "absolute inset-0"} style={flat ? { height: PH + 20 } : { perspective: persp, perspectiveOrigin: "50% 0%" }}>
              <div
                className={`race-plane absolute left-3 ${flat ? "is-flat" : ""}`}
                style={flat ? { width: PW, height: PH, top: 10 } : { width: PW, height: PH, bottom: 10, transform: `rotateX(${TILT}deg)` }}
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
                {PW >= 420 && laneH >= 12 &&
                  rs.map(x => (
                    <span key={x.song.id} className="race-lane-title" style={{ top: cy(x.lane) - 7, left: nose(0) + 8, maxWidth: PW * 0.2, fontSize: laneH < 15 ? 9 : undefined }}>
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
                      {!flat && <span className="race-shadow" style={{ left: xOf(x.p) - ball * 0.1, top: cy(x.lane) - ball * 0.32, width: ball * 1.2, height: ball * 0.64 }} />}
                      {len > 2 && <span className={`race-trail ${boosted ? "is-boost" : ""}`} style={{ left: cx(x.p) - len, top: cy(x.lane) - ball * 0.14, width: len, height: ball * 0.28, "--c": col } as CSSProperties} />}
                    </div>
                  );
                })}

                {/* 날아가는 효과(바닥 위에 그린다) */}
                <svg className={`pointer-events-none absolute inset-0 overflow-visible ${crowded ? "is-lite" : ""}`} width={PW} height={PH}>
                  {shownFx.map(f => (
                    <FxShape key={f.id} f={f} r={r} t={t} cx={cx} cy={cy} ball={ball} laneH={laneH} run={run} />
                  ))}
                </svg>

                {/* 레이서: 바닥 위에 세운다 */}
                {rs.map(x => {
                  const slowed = t < x.slowUntil && !x.place;
                  const boosted = t < x.boostUntil && !x.place;
                  const cloaked = t < x.cloakUntil && !x.place;
                  const cast = castOf.get(x.lane);
                  const Icon = ABILITY_ICON[x.ability];
                  const ab = ABILITY[x.ability];
                  const ghosts = !crowded && boosted && (x.boost === "sandy" || x.boost === "gold" || x.boost === "nitro") ? x.hist.slice(-7, -1) : [];
                  return (
                    <div key={x.song.id}>
                      {ghosts.map((gp, i) => (
                        <div key={i} className="race-stand" style={{ left: xOf(gp), top: cy(x.lane) + (flat ? ball / 2 : 0), width: ball }}>
                          <div className={`race-bill race-ghost is-${x.boost}`} style={{ transform: flat ? undefined : `rotateX(${-TILT}deg)`, opacity: 0.12 + (i / ghosts.length) * 0.4, "--c": ab.color } as CSSProperties}>
                            <Ball song={x.song} lane={x.lane} size={ball} />
                          </div>
                        </div>
                      ))}
                      <div className="race-stand" style={{ left: xOf(x.p), top: cy(x.lane) + (flat ? ball / 2 : 0), width: ball }}>
                        <div
                          className={`race-bill ${x.place ? "" : "is-running"} ${slowed ? "is-slowed" : ""} ${x.stun && slowed ? "is-stun" : ""} ${cloaked ? "is-cloak" : ""}`}
                          style={{ transform: flat ? undefined : `rotateX(${-TILT}deg)`, "--c": ab.color } as CSSProperties}
                        >
                          <div className="race-hover">
                            {cast && <span key={cast.id} className={`race-cast is-${x.ability}`} style={{ "--s": `${ball}px` } as CSSProperties} aria-hidden><i /></span>}
                            {boosted && x.boost !== "surge" && x.boost !== "cloak" && <span className={`race-aura is-${x.boost}`} style={{ inset: -ball * 0.22 }} />}
                            <Ball song={x.song} lane={x.lane} size={ball} spin={x.p * 2600} />
                            {x.charge && <span className="race-mirror" style={{ inset: -ball * 0.16 }} />}
                          </div>
                          {!x.place && laneH >= 22 && (
                            <span className="race-chip" style={{ color: ab.color }} title={ab.name}>
                              <Icon size={Math.max(9, Math.min(13, ball * 0.3))} aria-hidden />
                            </span>
                          )}
                          {x.place > 0 && laneH >= 16 && (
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
              {flat && (
                <div className="pointer-events-none absolute inset-0" aria-hidden>
                  {labels}
                </div>
              )}
            </div>
          </div>

          {!flat && (
            <div className="pointer-events-none absolute inset-0" style={{ transform: shake }} aria-hidden>
              {labels}
            </div>
          )}
          {scroll && (
            <span className="pointer-events-none absolute bottom-2 right-4 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white/80">
              {n}곡 · 코스를 위아래로 넘겨 보세요
            </span>
          )}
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

function zig(x1: number, y1: number, x2: number, y2: number, seed: number, amp = 9) {
  const pts = [`${x1},${y1}`];
  const steps = 7;
  for (let i = 1; i < steps; i++) {
    const k = i / steps;
    const j = Math.sin(seed * 13.7 + i * 7.3) * amp;
    pts.push(`${x1 + (x2 - x1) * k + j * 0.3},${y1 + (y2 - y1) * k + j}`);
  }
  pts.push(`${x2},${y2}`);
  return pts.join(" ");
}

function poly(x: number, y: number, n: number, r1: number, r2: number, turn = 0) {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const rr = i % 2 ? r2 : r1;
    const ang = (i / (n * 2)) * Math.PI * 2 + turn;
    pts.push(`${(x + Math.cos(ang) * rr).toFixed(1)},${(y + Math.sin(ang) * rr).toFixed(1)}`);
  }
  return pts.join(" ");
}

// 맞은 자리의 모양: 무엇에 맞았는지에 따라 다르다.
function Impact({ x, y, k, B, by, stun, seed }: { x: number; y: number; k: number; B: number; by: AbilityId; stun: boolean; seed: number }) {
  const c = ABILITY[by].color;
  const fade = 1 - k;
  if (stun || by === "hack") {
    return (
      <g opacity={k < 0.85 ? 1 : fade / 0.15}>
        <rect x={x - B * 0.9} y={y - B * 0.9} width={B * 1.8} height={B * 1.8} fill="none" stroke={c} strokeWidth={3} strokeDasharray={`${B * 0.5} ${B * 0.8}`} className="race-fx-glow" />
        {Array.from({ length: 10 }, (_, i) => {
          const on = Math.sin(seed + i * 3.1 + Math.floor(k * 14) * 1.7) > 0.1;
          if (!on) return null;
          const px = x + Math.sin(i * 2.3 + seed) * B * 1.1;
          const py = y + Math.cos(i * 1.7 + seed) * B * 0.9;
          return <rect key={i} x={px} y={py} width={B * 0.22} height={B * 0.14} fill={i % 3 ? c : "#ff2bd6"} />;
        })}
      </g>
    );
  }
  switch (by) {
    case "shot":
      return (
        <g opacity={fade}>
          {[0, 1, 2].map(i => (
            <circle key={i} cx={x} cy={y} r={B * (0.5 + i * 0.35 + k * 1.2)} fill="none" stroke={i ? "#dfe6ea" : "#fff"} strokeWidth={3 - i * 0.6} strokeDasharray={`${B * 0.6} ${B * 0.25}`} transform={`rotate(${(i % 2 ? -1 : 1) * k * 540} ${x} ${y})`} className="race-fx-glow" />
          ))}
        </g>
      );
    case "tusk":
      return (
        <g opacity={fade}>
          <polygon points={poly(x, y, 6, B * (0.4 + k * 1.6), B * (0.15 + k * 0.5), k * 2)} fill={c} opacity={0.55} className="race-fx-glow" />
          <polygon points={poly(x, y, 6, B * (0.25 + k), B * 0.1, -k * 2)} fill="#fff" />
        </g>
      );
    case "rail":
      return (
        <g opacity={fade}>
          <circle cx={x} cy={y} r={B * (0.6 + k * 2.4)} fill={c} opacity={0.3} />
          <circle cx={x} cy={y} r={B * (0.4 + k * 1.8)} fill="none" stroke="#fff" strokeWidth={4} />
          <path d={`M${x - B * 1.6} ${y - B * 1.6}L${x + B * 1.6} ${y + B * 1.6}M${x + B * 1.6} ${y - B * 1.6}L${x - B * 1.6} ${y + B * 1.6}`} stroke={c} strokeWidth={B * 0.22 * fade + 2} strokeLinecap="round" className="race-fx-glow" />
        </g>
      );
    case "chain":
      return (
        <g opacity={k < 0.7 ? 1 : (1 - k) / 0.3}>
          {Array.from({ length: 6 }, (_, i) => {
            const ang = (i / 6) * Math.PI * 2 + seed;
            const d = B * (0.9 + k * 0.9);
            return <polyline key={i} points={zig(x, y, x + Math.cos(ang) * d, y + Math.sin(ang) * d, seed + i + Math.floor(k * 18), B * 0.18)} fill="none" stroke={i % 2 ? "#fffbe0" : c} strokeWidth={2.5} className="race-fx-glow" />;
          })}
        </g>
      );
    case "emp":
      return (
        <g opacity={fade}>
          <circle cx={x} cy={y} r={B * (0.5 + k * 1.5)} fill="none" stroke={c} strokeWidth={5} className="race-fx-glow" />
          <circle cx={x} cy={y} r={B * (0.3 + k)} fill="none" stroke="#fff" strokeWidth={2} />
        </g>
      );
    case "mirror":
      return (
        <g opacity={fade}>
          {Array.from({ length: 6 }, (_, i) => {
            const ang = (i / 6) * Math.PI * 2;
            const d = B * (0.3 + k * 1.8);
            return <polygon key={i} points={poly(x + Math.cos(ang) * d, y + Math.sin(ang) * d, 3, B * 0.28, B * 0.12, ang + k * 4)} fill={c} className="race-fx-glow" />;
          })}
        </g>
      );
    default:
      return (
        <g opacity={fade}>
          <circle cx={x} cy={y} r={B * (0.5 + k * 1.5)} fill="none" stroke={c} strokeWidth={5} className="race-fx-glow" />
          {Array.from({ length: 10 }, (_, i) => {
            const ang = (i / 10) * Math.PI * 2 + seed;
            const d0 = B * (0.4 + k * 0.7);
            const d1 = B * (0.8 + k * 1.9);
            return <line key={i} x1={x + Math.cos(ang) * d0} y1={y + Math.sin(ang) * d0} x2={x + Math.cos(ang) * d1} y2={y + Math.sin(ang) * d1} stroke="#ffe9a8" strokeWidth={3} strokeLinecap="round" />;
          })}
        </g>
      );
  }
}

function FxShape({ f, r, t, cx, cy, ball, laneH, run }: { f: Fx; r: Race; t: number; cx: (p: number) => number; cy: (l: number) => number; ball: number; laneH: number; run: number }) {
  const rs = r.runners;
  const a = rs[f.a];
  const k = Math.min(1, (t - f.t0) / f.dur);
  const ax = cx(a.p);
  const ay = cy(a.lane);
  const color = ABILITY[a.ability].color;
  const B = Math.max(16, ball);
  switch (f.kind) {
    case "cast": {
      // 쓰는 순간 바닥에 퍼지는 고리. 능력마다 무늬가 다르다.
      const dash: Partial<Record<AbilityId, string>> = { hack: "3 6", cloak: "1 8", chain: "14 4 2 4", tusk: "2 5", well: "20 6", portal: "10 10", rewind: "6 3" };
      const big = ABILITY[a.ability].big ? 3.2 : 2.2;
      if (a.ability === "nitro" || a.ability === "fire") {
        return (
          <g opacity={1 - k}>
            {Array.from({ length: 7 }, (_, i) => {
              const yy = ay + (i - 3) * B * 0.14;
              const len = B * (1.5 + Math.sin(i * 1.9 + t * 30) * 0.6) * (0.5 + k);
              return <line key={i} x1={ax - B * 0.4} y1={yy} x2={ax - B * 0.4 - len} y2={yy} stroke={i % 2 ? "#ffe08a" : color} strokeWidth={B * 0.12} strokeLinecap="round" className="race-fx-glow" />;
            })}
          </g>
        );
      }
      return (
        <g opacity={1 - k}>
          <circle cx={ax} cy={ay} r={B * (0.6 + k * big)} fill={color} opacity={0.15} />
          <circle cx={ax} cy={ay} r={B * (0.6 + k * big)} fill="none" stroke={color} strokeWidth={B * 0.14 * (1 - k) + 1.5} strokeDasharray={dash[a.ability]} className="race-fx-glow" />
        </g>
      );
    }
    case "shot": {
      if (f.b === undefined) return null;
      const b = rs[f.b];
      const bx = cx(b.p);
      const by = cy(b.lane);
      const x = ax + (bx - ax) * k;
      const y = ay + (by - ay) * k - Math.sin(k * Math.PI) * B * 0.8;
      return (
        <g>
          <path d={`M${ax} ${ay} Q${(ax + x) / 2} ${Math.min(ay, y) - B * 0.4} ${x} ${y}`} fill="none" stroke="#fff" strokeWidth={3} strokeDasharray="5 4" opacity={0.7} />
          {[0, 1].map(i => (
            <ellipse key={i} cx={x} cy={y} rx={B * (0.55 + i * 0.25)} ry={B * (0.25 + i * 0.1)} fill="none" stroke="#dfe6ea" strokeWidth={2} transform={`rotate(${k * 1080 * (i ? -1 : 1)} ${x} ${y})`} className="race-fx-glow" />
          ))}
          <circle cx={x} cy={y} r={B * 0.32} className="race-fx-steel" />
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
            return [0, 0.1, 0.2, 0.3].map(d => {
              const q = Math.max(0, Math.min(1, (k - d) * 1.6));
              if (q <= 0 || q >= 1) return null;
              const x = ax + (bx - ax) * q;
              const y = ay + (by - ay) * q;
              return (
                <g key={`${l}-${d}`}>
                  <line x1={ax + (bx - ax) * Math.max(0, q - 0.25)} y1={ay + (by - ay) * Math.max(0, q - 0.25)} x2={x} y2={y} stroke={color} strokeWidth={B * 0.1} strokeLinecap="round" opacity={0.6} className="race-fx-glow" />
                  <polygon points={poly(x, y, 4, B * 0.3, B * 0.1, q * 20)} className="race-fx-nail" />
                </g>
              );
            });
          })}
        </g>
      );
    case "rail": {
      if (f.b === undefined) return null;
      const b = rs[f.b];
      const w = B * 0.5 * (1 - k * 0.8);
      const ex = cx(b.p) + B * 6;
      const ey = cy(b.lane) + ((cy(b.lane) - ay) / Math.max(1, cx(b.p) - ax)) * B * 6;
      return (
        <g>
          <line x1={ax} y1={ay} x2={ex} y2={ey} stroke={color} strokeWidth={w * 3.2} strokeLinecap="round" opacity={0.45 * (1 - k)} className="race-fx-glow" />
          <line x1={ax} y1={ay} x2={ex} y2={ey} stroke={color} strokeWidth={w * 1.6} strokeLinecap="round" opacity={1 - k * 0.5} />
          <line x1={ax} y1={ay} x2={ex} y2={ey} stroke="#fff" strokeWidth={w * 0.6} strokeLinecap="round" />
          <circle cx={ax} cy={ay} r={B * (0.8 - k * 0.4)} fill="#fff" opacity={1 - k} />
        </g>
      );
    }
    case "charge":
      return (
        <g>
          <circle cx={ax} cy={ay} r={B * (1.8 - k * 1.2)} fill="none" stroke={color} strokeWidth={2 + k * 5} strokeDasharray="8 5" transform={`rotate(${k * 360} ${ax} ${ay})`} opacity={0.4 + k * 0.6} className="race-fx-glow" />
          {Array.from({ length: 10 }, (_, i) => {
            const ang = (i / 10) * Math.PI * 2;
            const d = B * 2.2 * (1 - k);
            return <circle key={i} cx={ax + Math.cos(ang) * d} cy={ay + Math.sin(ang) * d} r={B * 0.08} fill="#fff" />;
          })}
          <line x1={ax} y1={ay - B * 1.4} x2={ax} y2={ay + B * 1.4} stroke={color} strokeWidth={2} opacity={k} />
          <line x1={ax - B * 1.4} y1={ay} x2={ax + B * 1.4} y2={ay} stroke={color} strokeWidth={2} opacity={k} />
        </g>
      );
    case "hack": {
      if (f.b === undefined) return null;
      const b = rs[f.b];
      const bx = cx(b.p);
      const by = cy(b.lane);
      return (
        <g opacity={1 - k * 0.5}>
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke={color} strokeWidth={3} strokeDasharray="2 4 12 4" strokeDashoffset={-k * 120} className="race-fx-glow" />
          {[0, 0.33, 0.66].map(d => {
            const q = (k * 2 + d) % 1;
            return <rect key={d} x={ax + (bx - ax) * q - B * 0.12} y={ay + (by - ay) * q - B * 0.12} width={B * 0.24} height={B * 0.24} fill={color} />;
          })}
          <path
            d={`M${bx - B} ${by - B * 0.5}V${by - B}H${bx - B * 0.5}M${bx + B * 0.5} ${by - B}H${bx + B}V${by - B * 0.5}M${bx + B} ${by + B * 0.5}V${by + B}H${bx + B * 0.5}M${bx - B * 0.5} ${by + B}H${bx - B}V${by + B * 0.5}`}
            fill="none"
            stroke={color}
            strokeWidth={3}
            transform={`translate(${bx} ${by}) scale(${1.6 - k * 0.6}) translate(${-bx} ${-by})`}
            className="race-fx-glow"
          />
        </g>
      );
    }
    case "chain": {
      const list = f.list ?? [];
      const pts = [a, ...list.map(l => rs[l])];
      const shown = Math.ceil(Math.min(1, k * 2.4) * list.length);
      return (
        <g opacity={k < 0.7 ? 1 : (1 - k) / 0.3}>
          {pts.slice(0, shown).map((p0, i) => {
            const p1 = pts[i + 1];
            const seed = f.id + i + Math.floor(t * 24);
            const s = zig(cx(p0.p), cy(p0.lane), cx(p1.p), cy(p1.lane), seed, B * 0.35);
            const s2 = zig(cx(p0.p), cy(p0.lane), cx(p1.p), cy(p1.lane), seed + 5, B * 0.5);
            return (
              <g key={i}>
                <polyline points={s} fill="none" stroke={color} strokeWidth={B * 0.3} opacity={0.45} className="race-fx-glow" />
                <polyline points={s2} fill="none" stroke={color} strokeWidth={1.5} opacity={0.8} />
                <polyline points={s} fill="none" stroke="#fffbe0" strokeWidth={3} />
                <circle cx={cx(p1.p)} cy={cy(p1.lane)} r={B * 0.6} fill={color} opacity={0.35} />
              </g>
            );
          })}
        </g>
      );
    }
    case "emp": {
      const x0 = cx(f.p ?? a.p);
      const R = 0.04 * run + B * 2;
      return (
        <g>
          <circle cx={x0} cy={ay} r={R * Math.min(1, k * 1.4)} fill={color} opacity={0.22 * (1 - k)} />
          {[0, 0.15, 0.3].map(d => {
            const q = Math.max(0, Math.min(1, (k - d) / 0.7));
            if (!q) return null;
            return <circle key={d} cx={x0} cy={ay} r={R * q} fill="none" stroke={d ? "#fff" : color} strokeWidth={(B * 0.18 + 2) * (1 - q)} opacity={1 - q * 0.6} className="race-fx-glow" />;
          })}
          {Array.from({ length: 8 }, (_, i) => {
            const ang = (i / 8) * Math.PI * 2 + f.id;
            const d = R * Math.min(1, k * 1.4);
            return <polyline key={i} points={zig(x0, ay, x0 + Math.cos(ang) * d, ay + Math.sin(ang) * d, f.id + i + Math.floor(t * 20), B * 0.2)} fill="none" stroke="#cfe4ff" strokeWidth={2} opacity={1 - k} />;
          })}
        </g>
      );
    }
    case "swap": {
      if (f.b === undefined) return null;
      const b = rs[f.b];
      const bx = cx(b.p);
      const by = cy(b.lane);
      const open = Math.sin(Math.min(1, k * 1.3) * Math.PI);
      return (
        <g opacity={1 - k * 0.8}>
          {[
            [ax, ay],
            [bx, by],
          ].map(([x, y], i) => (
            <g key={i}>
              <rect x={x - B * 0.15 - B * 0.7 * open} y={y - B * 1.2} width={B * 0.3} height={B * 2.4} rx={3} fill={color} opacity={0.8} className="race-fx-glow" />
              <rect x={x - B * 0.15 + B * 0.7 * open} y={y - B * 1.2} width={B * 0.3} height={B * 2.4} rx={3} fill={color} opacity={0.8} className="race-fx-glow" />
              <rect x={x - B * 0.7 * open} y={y - B * 1.2} width={B * 1.4 * open} height={B * 2.4} fill={color} opacity={0.18} />
            </g>
          ))}
          <path d={`M${ax} ${ay} Q${(ax + bx) / 2} ${Math.min(ay, by) - laneH * 1.8} ${bx} ${by}`} fill="none" stroke={color} strokeWidth={3} strokeDasharray="6 6" strokeDashoffset={-k * 60} />
        </g>
      );
    }
    case "portal": {
      const p0 = cx(f.p ?? a.p);
      const p1 = cx(f.p2 ?? a.p);
      const ry = B * (0.6 + Math.min(1, k * 3) * 0.8);
      return (
        <g opacity={1 - k}>
          <line x1={p0} y1={ay} x2={p1} y2={ay} stroke={color} strokeWidth={B * 0.25} strokeDasharray={`${B * 0.3} ${B * 0.3}`} strokeDashoffset={-k * 200} opacity={0.6} />
          {[p0, p1].map((x, i) => (
            <g key={i}>
              <ellipse cx={x} cy={ay} rx={B * 0.55} ry={ry} fill={color} opacity={0.2} />
              <ellipse cx={x} cy={ay} rx={B * 0.55} ry={ry} fill="none" stroke={color} strokeWidth={5} strokeDasharray="12 6" transform={`rotate(${(i ? -1 : 1) * k * 300} ${x} ${ay})`} className="race-fx-glow" />
              <ellipse cx={x} cy={ay} rx={B * 0.3} ry={ry * 0.6} fill="none" stroke="#fff" strokeWidth={2} />
            </g>
          ))}
        </g>
      );
    }
    case "rewind": {
      const p0 = cx(f.p ?? a.p);
      const p1 = cx(f.p2 ?? a.p);
      const R = B * 1.1;
      const hand = -k * Math.PI * 6;
      return (
        <g opacity={1 - k}>
          <line x1={p0} y1={ay} x2={p1} y2={ay} stroke={color} strokeWidth={B * 0.7} strokeLinecap="round" opacity={0.35} className="race-fx-glow" />
          {[0, 1, 2].map(i => (
            <text key={i} x={p0 + (p1 - p0) * ((k * 2 + i / 3) % 1)} y={ay + B * 0.25} fill="#fff" fontSize={Math.max(14, B * 0.7)} fontWeight={900} textAnchor="middle">
              ◀◀
            </text>
          ))}
          <circle cx={p1} cy={ay} r={R} fill="none" stroke={color} strokeWidth={4} className="race-fx-glow" />
          {Array.from({ length: 12 }, (_, i) => {
            const ang = (i / 12) * Math.PI * 2;
            return <line key={i} x1={p1 + Math.cos(ang) * R * 0.8} y1={ay + Math.sin(ang) * R * 0.8} x2={p1 + Math.cos(ang) * R} y2={ay + Math.sin(ang) * R} stroke={color} strokeWidth={2} />;
          })}
          <line x1={p1} y1={ay} x2={p1 + Math.sin(hand) * R * 0.75} y2={ay - Math.cos(hand) * R * 0.75} stroke="#fff" strokeWidth={3} strokeLinecap="round" />
          <line x1={p1} y1={ay} x2={p1 + Math.sin(hand / 12) * R * 0.5} y2={ay - Math.cos(hand / 12) * R * 0.5} stroke="#fff" strokeWidth={4} strokeLinecap="round" />
        </g>
      );
    }
    case "hit":
    case "stun":
      return <Impact x={ax} y={ay} k={k} B={B} by={f.b !== undefined ? rs[f.b].ability : "nitro"} stun={f.kind === "stun"} seed={f.id} />;
    case "sandy":
      return (
        <g>
          {[0, 0.2, 0.4].map(d => {
            const q = Math.max(0, Math.min(1, (k - d) / 0.6));
            if (!q) return null;
            return <circle key={d} cx={ax} cy={ay} r={B * (1 + q * 9)} fill="none" stroke={color} strokeWidth={4} opacity={(1 - q) * 0.8} className="race-fx-glow" />;
          })}
        </g>
      );
    case "block":
      return (
        <g opacity={1 - k}>
          <polygon points={poly(ax, ay, 3, B * (0.9 + k * 0.6), B * (0.9 + k * 0.6), Math.PI / 6)} fill="#c8f2ff" opacity={0.25} />
          <polygon points={poly(ax, ay, 3, B * (0.9 + k * 0.6), B * (0.9 + k * 0.6), Math.PI / 6)} fill="none" stroke="#fff" strokeWidth={4} className="race-fx-glow" />
        </g>
      );
    case "miss":
      return (
        <g opacity={1 - k}>
          <circle cx={ax} cy={ay} r={B * (0.7 + k)} fill="none" stroke="#9fd4ff" strokeWidth={3} strokeDasharray="3 6" />
          <circle cx={ax + B * 0.4} cy={ay} r={B * 0.5} fill="#9fd4ff" opacity={0.25} />
        </g>
      );
  }
}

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
