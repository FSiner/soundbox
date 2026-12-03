import { Flag, Play, RotateCcw, Shuffle, Trophy, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { usePlayer } from "../lib/player";
import type { Song } from "../lib/types";

// 노래 레이스: 강철 공 하나가 노래 하나. 공들이 레인을 굴러 결승선에 들어온 순서대로 듣는다.
// 속도는 매 순간 무작위로 바뀌고, 뒤처진 공은 조금 힘을 받아 끝까지 붙어 달린다. 마지막 직선은 느린 화면으로.

type Runner = {
  song: Song;
  lane: number;
  p: number; // 0~1 달린 거리
  v: number;
  target: number;
  nextChange: number;
  effectUntil: number;
  effect: "boost" | "stumble" | null;
  place: number; // 0 = 아직
  spin: number;
};

const RACE_SEC = 13; // 보통 빠르기로 결승까지 걸리는 시간
const COUNTS = [5, 8, 12, 16];
const HUES = ["#e2b65a", "#7fb3d5", "#e58e73", "#8fc79a", "#c3a0e0", "#e7d36f", "#6fc6c0", "#f0a0b8"];

function pick(songs: Song[], n: number) {
  const a = [...songs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function RaceDialog({ songs, label, onClose }: { songs: Song[]; label: string; onClose: () => void }) {
  const playable = useMemo(() => songs.filter(s => !s.missing), [songs]);
  const counts = COUNTS.filter(c => c < playable.length);
  const [count, setCount] = useState(() => Math.min(8, playable.length));
  const [entrants, setEntrants] = useState(() => pick(playable, Math.min(8, playable.length)));
  const [phase, setPhase] = useState<"setup" | "count" | "race" | "done">("setup");
  const [result, setResult] = useState<Song[]>([]);
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const choose = (n: number) => {
    setCount(n);
    setEntrants(pick(playable, n));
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
          <p className="truncate text-xs text-deck-mute">{label} · 들어온 순서대로 들어요</p>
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
              <p className="mt-1 text-sm text-deck-mute">강철 공 하나가 노래 하나예요. 결승선에 들어온 순서가 오늘의 재생 순서가 돼요.</p>
            </div>
            {counts.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-deck-mute">출전하는 공</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[...counts, playable.length].map((n, i) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => choose(n)}
                      aria-pressed={count === n}
                      className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${count === n ? "border-brass-hi bg-brass-hi text-on-brass" : "border-deck-mute/40 hover:border-deck-mute"}`}
                    >
                      {i === counts.length ? `전부 (${n})` : `${n}개`}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setEntrants(pick(playable, count))}
                    className="ml-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-deck-mute hover:bg-deck-2 hover:text-white"
                  >
                    <Shuffle size={14} aria-hidden /> 다시 뽑기
                  </button>
                </div>
                {count > 16 && <p className="mt-2 text-xs text-deck-mute">공이 많으면 레인이 얇아져요. 큰 창에서 보면 좋아요.</p>}
              </div>
            )}
            <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {entrants.map((s, i) => (
                <li key={s.id} className="flex min-w-0 items-center gap-3 rounded-lg bg-deck-2/70 px-3 py-2">
                  <Ball song={s} lane={i} size={30} />
                  <span className="w-5 shrink-0 text-xs font-bold tabular-nums text-deck-mute">{i + 1}번</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{s.title}</span>
                </li>
              ))}
            </ol>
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
          songs={entrants}
          counting={phase === "count"}
          onGo={() => setPhase("race")}
          onFinish={order => {
            setResult(order);
            setPhase("done");
          }}
        />
      )}

      {phase === "done" && <Results order={result} total={playable} entrants={entrants} label={label} onAgain={start} onReset={() => setPhase("setup")} onClose={onClose} />}
    </div>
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

function RaceTrack({ songs, counting, onGo, onFinish }: { songs: Song[]; counting: boolean; onGo: () => void; onFinish: (order: Song[]) => void }) {
  const [count, setCount] = useState(3);
  const [, setFrame] = useState(0);
  const [call, setCall] = useState<{ text: string; key: number; hot?: boolean }>({ text: "출발선에 섰어요", key: 0 });
  const [slow, setSlow] = useState(false);
  const runners = useRef<Runner[]>([]);
  const order = useRef<Song[]>([]);
  const track = useRef<HTMLDivElement>(null);
  const [trackW, setTrackW] = useState(600);
  const reduce = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  if (!runners.current.length) {
    runners.current = songs.map((song, lane) => {
      const v = rnd(0.85, 1.05);
      return { song, lane, p: 0, v, target: v, nextChange: rnd(0.2, 0.7), effectUntil: 0, effect: null, place: 0, spin: 0 };
    });
  }

  const say = useCallback((text: string, hot = false) => setCall(c => ({ text, key: c.key + 1, hot })), []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTrackW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 3, 2, 1, 출발
  useEffect(() => {
    if (!counting) return;
    if (count === 0) {
      onGo();
      say("출발!", true);
      return;
    }
    const id = setTimeout(() => setCount(c => c - 1), 700);
    return () => clearTimeout(id);
  }, [counting, count, onGo, say]);

  const finish = useCallback(() => {
    const rest = runners.current.filter(r => !r.place).sort((a, b) => b.p - a.p);
    for (const r of rest) {
      r.place = order.current.length + 1;
      r.p = 1;
      order.current.push(r.song);
    }
    onFinish(order.current);
  }, [onFinish]);

  useEffect(() => {
    if (counting) return;
    if (reduce) {
      // 움직임을 줄인 사람에게는 굴리지 않고 결과만 뽑는다.
      const shuffled = pick(songs, songs.length);
      order.current = shuffled;
      onFinish(shuffled);
      return;
    }
    let raf = 0;
    let last = performance.now();
    let t = 0;
    let leader = "";
    let lastLeadCall = 0;
    let halfCalled = false;
    let doneAt = 0;
    const loop = (now: number) => {
      const real = Math.min(0.05, (now - last) / 1000);
      last = now;
      const rs = runners.current;
      const running = rs.filter(r => !r.place);
      const front = Math.max(...rs.map(r => r.p));
      const firstDone = order.current.length > 0;
      // 1등이 들어오기 전 마지막 직선은 느린 화면, 시상대가 정해지면 빨리 감기.
      const scale = !firstDone && front > 0.86 ? 0.42 : order.current.length >= 3 ? 2.6 : 1;
      setSlow(scale < 1);
      const dt = real * scale;
      t += dt;
      for (const r of running) {
        if (t >= r.nextChange) {
          r.nextChange = t + rnd(0.35, 0.9);
          const behind = front - r.p;
          // 끝까지 붙어 달리게: 뒤처진 공은 조금 힘을 받는다(마지막 직선에서는 덜).
          const pull = Math.min(0.45, behind * (front > 0.8 ? 1.2 : 3));
          r.target = rnd(0.72, 1.22) + pull - (r.p === front ? 0.06 : 0);
          if (r.effect === null && t > 1.2 && Math.random() < 0.09) {
            const boost = Math.random() < 0.6;
            r.effect = boost ? "boost" : "stumble";
            r.effectUntil = t + (boost ? rnd(0.6, 1.0) : rnd(0.45, 0.7));
            const name = `${r.lane + 1}번 「${r.song.title}」`;
            if (front < 0.95) say(boost ? `${name} 스퍼트!` : `${name} 휘청!`, boost);
          }
        }
        if (r.effect && t >= r.effectUntil) r.effect = null;
        const goal = r.effect === "boost" ? r.target + 0.75 : r.effect === "stumble" ? 0.25 : r.target;
        r.v += (goal - r.v) * Math.min(1, dt * 3);
        r.p = Math.min(1, r.p + (r.v * dt) / RACE_SEC);
        r.spin += r.v * dt * 900;
        if (r.p >= 1 && !r.place) {
          r.place = order.current.length + 1;
          order.current.push(r.song);
          if (r.place === 1) say(`1등! 「${r.song.title}」`, true);
          else if (r.place <= 3) say(`${r.place}등 「${r.song.title}」`);
        }
      }
      if (!firstDone) {
        const lead = [...running].sort((a, b) => b.p - a.p)[0];
        if (lead && lead.song.id !== leader) {
          if (leader && front > 0.1 && t - lastLeadCall > 1.1) {
            say(`역전! ${lead.lane + 1}번 「${lead.song.title}」 선두`, true);
            lastLeadCall = t;
          }
          leader = lead.song.id;
        }
        if (!halfCalled && front >= 0.5) {
          halfCalled = true;
          if (t - lastLeadCall > 0.8) say("반환점을 돌았어요");
        }
      }
      setFrame(f => f + 1);
      if (rs.every(r => r.place)) {
        if (!doneAt) doneAt = now;
        if (now - doneAt > 1200) return finish();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counting]);

  const rs = runners.current;
  const ranking = [...rs].sort((a, b) => (a.place && b.place ? a.place - b.place : a.place ? -1 : b.place ? 1 : b.p - a.p));
  const n = rs.length;
  const laneH = Math.max(22, Math.min(56, Math.floor(((typeof window !== "undefined" ? window.innerHeight : 800) - 230) / n)));
  const ball = Math.max(18, Math.min(40, laneH - 10));
  const run = Math.max(10, trackW - ball - 8);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-3 px-4 pt-3 md:px-6" aria-live="polite">
        <p key={call.key} className={`race-call min-w-0 flex-1 truncate text-lg font-bold md:text-xl ${call.hot ? "text-brass-hi" : "text-white"}`}>
          {call.text}
        </p>
        {slow && <span className="race-slow shrink-0 rounded-full bg-danger px-2.5 py-0.5 text-xs font-bold text-white">마지막 직선 · 느린 화면</span>}
        <button type="button" onClick={finish} className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-deck-mute hover:bg-deck-2 hover:text-white">
          결과 바로 보기
        </button>
      </div>

      <div className="flex min-h-0 flex-1 gap-4 px-4 pb-4 pt-3 md:px-6">
        <div className="scroll-thin flex min-w-0 flex-1 flex-col overflow-y-auto">
          <div ref={track} className="race-track relative my-auto" style={{ "--lane": `${laneH}px` } as CSSProperties}>
            <div className="race-finish" aria-hidden />
            {rs.map(r => {
              const x = r.p * run;
              return (
                <div key={r.song.id} className="race-lane relative" style={{ height: laneH }}>
                  <span className="pointer-events-none absolute inset-y-0 left-2 flex max-w-[60%] items-center gap-2 text-xs text-white/35">
                    <b className="tabular-nums text-white/55">{r.lane + 1}</b>
                    <span className="truncate" style={{ paddingLeft: ball + 6 }}>
                      {r.song.title}
                    </span>
                  </span>
                  <span
                    className="race-tail pointer-events-none absolute top-1/2 h-[30%] -translate-y-1/2 rounded-full"
                    style={{ left: Math.max(0, x - r.v * 46), width: Math.max(0, Math.min(x, r.v * 46)) + ball / 2, opacity: r.place ? 0 : Math.min(0.9, r.v - 0.5) }}
                    aria-hidden
                  />
                  <Ball
                    song={r.song}
                    lane={r.lane}
                    size={ball}
                    spin={r.spin}
                    style={{ position: "absolute", top: (laneH - ball) / 2, left: 4, transform: `translateX(${x}px)` }}
                  />
                  {r.place > 0 && (
                    <span className="race-place absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-brass-hi px-2 text-xs font-black tabular-nums text-on-brass">
                      {r.place}등
                    </span>
                  )}
                  {r.effect === "boost" && !r.place && (
                    <span className="absolute top-0 text-[10px] font-black text-brass-hi" style={{ left: x + ball + 6 }}>
                      SPURT
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <aside aria-label="지금 순위" className="hidden w-56 shrink-0 flex-col gap-1 lg:flex">
          <p className="text-xs font-semibold text-deck-mute">지금 순위</p>
          <ol className="flex flex-col gap-1">
            {ranking.slice(0, 8).map((r, i) => (
              <li key={r.song.id} className="race-rank flex min-w-0 items-center gap-2 rounded-md bg-deck-2/70 px-2 py-1.5">
                <span className={`w-5 text-center text-sm font-black tabular-nums ${i < 3 ? "text-brass-hi" : "text-deck-mute"}`}>{i + 1}</span>
                <Ball song={r.song} lane={r.lane} size={20} />
                <span className="min-w-0 flex-1 truncate text-xs font-semibold">{r.song.title}</span>
              </li>
            ))}
          </ol>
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

const MEDAL = ["#e2b65a", "#c9d1d6", "#c98a5a"];

function Results({ order, total, entrants, label, onAgain, onReset, onClose }: { order: Song[]; total: Song[]; entrants: Song[]; label: string; onAgain: () => void; onReset: () => void; onClose: () => void }) {
  const p = usePlayer();
  const [rest, setRest] = useState(false);
  const others = total.filter(s => !order.some(o => o.id === s.id));
  const listen = () => {
    const ids = order.map(s => s.id);
    if (rest) ids.push(...pick(others, others.length).map(s => s.id));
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
          <p className="mt-1 text-2xl font-bold tracking-tight">{order[0]?.title}</p>
        </div>

        <div className="flex items-end justify-center gap-3" aria-hidden>
          {podium.map((s, i) => {
            if (!s) return <span key={i} className="w-24" />;
            const place = i === 1 ? 1 : i === 0 ? 2 : 3;
            const h = place === 1 ? 92 : place === 2 ? 66 : 48;
            return (
              <div key={s.id} className="race-pop flex w-24 flex-col items-center gap-2 sm:w-32" style={{ animationDelay: `${(3 - place) * 120}ms` }}>
                <Ball song={s} lane={entrants.findIndex(x => x.id === s.id)} size={place === 1 ? 64 : 50} />
                <p className="line-clamp-2 min-h-8 w-full text-center text-xs font-semibold">{s.title}</p>
                <div className="grid w-full place-items-center rounded-t-lg text-2xl font-black text-deck" style={{ height: h, background: MEDAL[place - 1] }}>
                  {place}
                </div>
              </div>
            );
          })}
        </div>

        <ol className="flex flex-col gap-1.5" aria-label="최종 순위">
          {order.map((s, i) => (
            <li key={s.id} className="flex min-w-0 items-center gap-3 rounded-lg bg-deck-2/70 px-3 py-2">
              <span className={`w-6 text-center font-black tabular-nums ${i < 3 ? "text-brass-hi" : "text-deck-mute"}`}>{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{s.title}</span>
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
          <RotateCcw size={16} aria-hidden /> 같은 공으로 다시
        </button>
        <button type="button" onClick={onReset} className="flex h-12 items-center gap-2 rounded-full px-4 font-semibold text-deck-mute hover:bg-deck-2 hover:text-white">
          출전 곡 바꾸기
        </button>
      </div>
    </div>
  );
}
