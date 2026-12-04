import type { Song } from "./types";

// 노래 경마(스틸볼런 풍): 말 한 마리가 노래 한 곡. 말마다 스탠드나 회전 기술이 하나 있어 서로를 방해하며
// 사막·협곡·강·평원을 지나 결승선까지 30초 남짓 달린다.
// 결승선에 먼저 닿은 순서가 재생 순서. 화면 없이도 돌아가게(결과 바로 보기, 시간 초과) 계산만 여기 둔다.

export type AbilityId = "shot" | "dust" | "trap" | "swap" | "wind" | "guard" | "vine" | "dash";

// name: 화면에 크게, sub: 어떤 기술인지 한마디.
export const ABILITY: Record<AbilityId, { name: string; sub: string; desc: string }> = {
  shot: { name: "강철 구 회전", sub: "회전", desc: "회전하는 강철 구를 바로 앞 말에게 던져 비틀거리게 해요" },
  vine: { name: "터스크", sub: "손톱 탄환", desc: "회전하는 손톱 탄환으로 멀리 있는 선두를 쏴요" },
  dust: { name: "캐치 더 레인보우", sub: "멈춘 빗방울", desc: "뒤따라오는 말들 앞에 빗방울을 칼날처럼 멈춰 세워 느리게 해요" },
  trap: { name: "인 어 사일런트 웨이", sub: "소리 덫", desc: "길에 소리를 새겨 두면 밟은 말이 튕겨 넘어져요" },
  swap: { name: "D4C", sub: "평행 세계", desc: "바로 앞 말과 평행 세계를 오가듯 자리를 맞바꿔요" },
  wind: { name: "기병의 회전", sub: "말의 힘", desc: "말의 힘을 회전에 실어 잠깐 힘껏 내달려요" },
  guard: { name: "20th 센추리 보이", sub: "절대 방어", desc: "날아오는 방해를 한 번 막아 내요. 6초 뒤 다시 차올라요" },
  dash: { name: "황금 회전", sub: "무한의 회전", desc: "막판에 뒤처져 있으면 딱 한 번 황금 회전으로 폭발적으로 달려요" },
};
export const ABILITY_IDS = Object.keys(ABILITY) as AbilityId[];

export const STAGE_M = 1200; // 화면에 보이는 코스 길이(m)
const BASE_T = 28; // 속도 1로 결승까지 걸리는 경기 시간(초)
export const REAL_LIMIT = 38; // 실제 시간으로 이보다 길어지면 남은 경기를 바로 계산해 끝낸다

export const ZONES = [
  { from: 0, name: "모래 사막", ground: "#b48a55", sky: "#e9b97c", mul: 0.97 },
  { from: 0.26, name: "붉은 협곡", ground: "#9c5a3f", sky: "#d98c60", mul: 1 },
  { from: 0.5, name: "강 건너기", ground: "#3e7a8e", sky: "#8db6c4", mul: 0.9 },
  { from: 0.66, name: "황금 평원", ground: "#8f8f45", sky: "#e2c77a", mul: 1.05 },
  { from: 0.88, name: "마지막 직선", ground: "#6f8450", sky: "#f0d58a", mul: 1 },
];
export function zoneIndex(p: number) {
  let i = 0;
  while (i + 1 < ZONES.length && p >= ZONES[i + 1].from) i++;
  return i;
}

export type Runner = {
  song: Song;
  lane: number;
  ability: AbilityId;
  p: number; // 0~1 달린 거리
  v: number;
  base: number;
  mood: number;
  nextMood: number;
  ready: number; // 능력을 다시 쓸 수 있는 시각
  dashUsed: boolean;
  shield: boolean;
  shieldAt: number;
  slowUntil: number;
  slowMul: number;
  boostUntil: number;
  boostMul: number;
  boost: "wind" | "dash" | null;
  place: number; // 0 = 아직 달리는 중
  hits: number; // 방해에 성공한 횟수
};
export type Trap = { p: number; owner: number; until: number };
export type FxKind = "shot" | "dust" | "swap" | "vine" | "hit" | "block" | "trap";
export type Fx = { id: number; kind: FxKind; a: number; b?: number; t0: number; dur: number };
export type Note = { id: number; t: number; text: string; hot: boolean; big: boolean };

export type Race = {
  t: number;
  runners: Runner[];
  traps: Trap[];
  fx: Fx[];
  notes: Note[];
  pending: { at: number; run: () => void }[];
  order: number[];
  seq: number;
  leader: number;
  leadCallT: number;
  zone: number;
  quiet: boolean;
};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function shuffle<T>(list: T[]) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 능력은 골고루: 여덟 가지를 섞어 한 바퀴씩 나눠 준다.
export function dealAbilities(n: number): AbilityId[] {
  const out: AbilityId[] = [];
  while (out.length < n) out.push(...shuffle(ABILITY_IDS));
  return out.slice(0, n);
}

export function createRace(songs: Song[], abilities: AbilityId[]): Race {
  return {
    t: 0,
    runners: songs.map((song, lane) => {
      const ability = abilities[lane] ?? "wind";
      return {
        song,
        lane,
        ability,
        p: 0,
        v: 0,
        base: rnd(0.96, 1.04),
        mood: 1,
        nextMood: rnd(0.3, 1),
        ready: rnd(1.6, 4.5),
        dashUsed: false,
        shield: ability === "guard",
        shieldAt: 0,
        slowUntil: 0,
        slowMul: 1,
        boostUntil: 0,
        boostMul: 1,
        boost: null,
        place: 0,
        hits: 0,
      };
    }),
    traps: [],
    fx: [],
    notes: [],
    pending: [],
    order: [],
    seq: 0,
    leader: -1,
    leadCallT: 0,
    zone: 0,
    quiet: false,
  };
}

const short = (s: string) => (s.length > 16 ? `${s.slice(0, 15)}…` : s);
export const who = (x: Runner) => `${x.lane + 1}번 「${short(x.song.title)}」`;
const num = (x: Runner) => `${x.lane + 1}번`;

function note(r: Race, text: string, hot = false, big = true) {
  if (r.quiet) return;
  r.notes.push({ id: ++r.seq, t: r.t, text, hot, big });
  if (r.notes.length > 40) r.notes.splice(0, r.notes.length - 40);
}

function fx(r: Race, kind: FxKind, a: number, b: number | undefined, dur: number) {
  if (r.quiet) return;
  r.fx.push({ id: ++r.seq, kind, a, b, t0: r.t, dur });
}

// 방해가 닿았을 때. 철벽이 있으면 막고 false.
function hit(r: Race, target: Runner, by: Runner, mul: number, dur: number) {
  if (target.place) return false;
  if (target.shield) {
    target.shield = false;
    target.shieldAt = r.t + 6;
    fx(r, "block", target.lane, undefined, 0.7);
    note(r, `${num(target)} · 20th 센추리 보이! 절대 방어로 막아 냈어요`, false, false);
    return false;
  }
  target.slowUntil = r.t + dur;
  target.slowMul = mul;
  if (target.boost === "wind") target.boostUntil = r.t;
  by.hits++;
  surge(r, by, 1.3, 1);
  fx(r, "hit", target.lane, undefined, 0.8);
  return true;
}

// 방해에 성공한 말은 기세를 받아 잠깐 더 빨라진다(남을 막기만 해서는 이길 수 없으니까).
function surge(r: Race, x: Runner, mul: number, dur: number) {
  if (x.place || (r.t < x.boostUntil && x.boostMul >= mul)) return;
  x.boost = null;
  x.boostUntil = r.t + dur;
  x.boostMul = mul;
}

const running = (r: Race) => r.runners.filter(x => !x.place);

function nearestAhead(r: Race, x: Runner, range: number) {
  let best: Runner | null = null;
  for (const y of r.runners) {
    if (y === x || y.place || y.p <= x.p || y.p - x.p > range) continue;
    if (!best || y.p < best.p) best = y;
  }
  return best;
}

function useAbility(r: Race, x: Runner, front: Runner) {
  const t = r.t;
  switch (x.ability) {
    case "shot": {
      const y = nearestAhead(r, x, 0.1);
      if (!y) return false;
      fx(r, "shot", x.lane, y.lane, 0.4);
      note(r, `${who(x)} · 강철 구 회전! ${num(y)}에게 날아가요`, true);
      r.pending.push({ at: t + 0.4, run: () => hit(r, y, x, 0.3, 1) });
      x.ready = t + rnd(4, 6);
      return true;
    }
    case "dust": {
      const back = r.runners.filter(y => !y.place && y !== x && y.p < x.p && x.p - y.p < 0.05);
      if (!back.length) return false;
      fx(r, "dust", x.lane, undefined, 1.8);
      const got = back.filter(y => hit(r, y, x, 0.7, 1.2)).length;
      note(r, got ? `${who(x)} · 캐치 더 레인보우! 멈춘 빗방울에 ${got}마리가 막혔어요` : `${who(x)} · 캐치 더 레인보우! 하지만 모두 막아 냈어요`, got > 0);
      x.ready = t + rnd(4.5, 6.5);
      return true;
    }
    case "trap": {
      if (!r.runners.some(y => !y.place && y !== x && y.p < x.p && x.p - y.p < 0.12)) return false;
      r.traps.push({ p: Math.max(0.01, x.p - 0.003), owner: x.lane, until: t + 7 });
      fx(r, "trap", x.lane, undefined, 0.6);
      note(r, `${who(x)} · 인 어 사일런트 웨이, 길에 소리를 새겼어요`, false, false);
      x.ready = t + rnd(4.5, 6.5);
      return true;
    }
    case "swap": {
      const y = nearestAhead(r, x, 0.12);
      if (!y) return false;
      x.ready = t + rnd(5, 6.5);
      if (y.shield) {
        hit(r, y, x, 1, 0);
        return true;
      }
      [x.p, y.p] = [y.p, x.p];
      x.hits++;
      fx(r, "swap", x.lane, y.lane, 0.9);
      note(r, `D4C! ${num(x)}과 ${num(y)}이 평행 세계를 지나 자리를 바꿨어요`, true);
      return true;
    }
    case "wind": {
      x.boost = "wind";
      x.boostUntil = t + 1.1;
      x.boostMul = 1.4;
      note(r, `${who(x)} · 기병의 회전! 말의 힘을 끌어내요`, false, false);
      x.ready = t + rnd(4.5, 6.5);
      return true;
    }
    case "vine": {
      if (front === x || front.p - x.p < 0.015) return false;
      fx(r, "vine", x.lane, front.lane, 0.6);
      note(r, `${who(x)} · 터스크! 손톱 탄환이 선두 ${num(front)}을 노려요`, true);
      r.pending.push({ at: t + 0.3, run: () => hit(r, front, x, 0.4, 1.3) });
      x.ready = t + rnd(4.5, 6.5);
      return true;
    }
    case "dash": {
      if (x.dashUsed || x.p < 0.66) return false;
      const rank = r.runners.filter(y => y.p > x.p).length + 1;
      if (rank <= Math.max(1, Math.floor(r.runners.length / 3))) return false;
      x.dashUsed = true;
      x.boost = "dash";
      x.boostUntil = t + 1.7;
      x.boostMul = 1.7;
      note(r, `${who(x)} · 황금 회전! ${rank}등에서 무한의 회전으로 치고 나와요`, true);
      return true;
    }
    case "guard":
      return false;
  }
}

export function stepRace(r: Race, dt: number) {
  r.t += dt;
  const t = r.t;
  if (r.pending.length) {
    const due = r.pending.filter(x => x.at <= t);
    r.pending = r.pending.filter(x => x.at > t);
    for (const d of due) d.run();
  }
  if (r.fx.length) r.fx = r.fx.filter(f => t < f.t0 + f.dur);
  if (r.traps.length) r.traps = r.traps.filter(tr => t < tr.until);

  const live = running(r);
  if (!live.length) return;
  const lead = live.reduce((a, b) => (b.p > a.p ? b : a));
  const front = lead.p;

  for (const x of live) {
    if (t >= x.nextMood) {
      x.nextMood = t + rnd(0.7, 1.6);
      x.mood = rnd(0.9, 1.1);
    }
    // 뒤처진 말은 조금 힘을 받아 끝까지 붙어 달린다(막판에는 덜).
    const behind = front - x.p;
    const pull = front < 0.88 ? Math.min(0.2, behind * 1.8) : Math.min(0.08, behind * 0.6);
    let goal = (x.base * x.mood + pull) * ZONES[zoneIndex(x.p)].mul;
    if (t < x.slowUntil) goal *= x.slowMul;
    if (t < x.boostUntil) goal *= x.boostMul;
    else x.boost = null;
    x.v += (goal - x.v) * Math.min(1, dt * 4);
    const prev = x.p;
    x.p = Math.min(1, x.p + (x.v * dt) / BASE_T);

    for (const tr of r.traps) {
      if (tr.until > t && tr.owner !== x.lane && prev < tr.p && x.p >= tr.p) {
        tr.until = 0;
        if (hit(r, x, r.runners[tr.owner], 0.25, 1.1)) note(r, `${num(x)}이 소리 덫을 밟았어요! 「쾅」 튕겨 나가요`, true);
      }
    }
    if (x.ability === "guard" && !x.shield && x.shieldAt && t >= x.shieldAt) x.shield = true;

    if (x.p >= 1) {
      x.place = r.order.length + 1;
      r.order.push(x.lane);
      if (x.place === 1) note(r, `1등! ${who(x)}`, true);
      else if (x.place <= 3) note(r, `${x.place}등 ${who(x)}`);
      continue;
    }
    if (t >= x.ready && t > 1.6 && Math.random() < 1 - Math.exp(-1.2 * dt)) {
      if (!useAbility(r, x, lead)) x.ready = t + 0.6;
    }
  }

  if (!r.order.length) {
    const now = running(r).reduce((a, b) => (b.p > a.p ? b : a), live[0]);
    if (now.lane !== r.leader) {
      if (r.leader >= 0 && now.p > 0.06 && t - r.leadCallT > 1.2) {
        note(r, `선두 교체! ${who(now)}`, true);
        r.leadCallT = t;
      }
      r.leader = now.lane;
    }
    const z = zoneIndex(front);
    if (z !== r.zone) {
      r.zone = z;
      note(r, `${ZONES[z].name} 구간에 들어섰어요`);
    }
  }
}

// 화면 빠르기: 1등이 들어오기 직전은 느린 화면, 시상대가 정해지면 빨리 감기.
export function timeScale(r: Race) {
  const live = running(r);
  if (!live.length) return 1;
  const front = Math.max(...live.map(x => x.p));
  if (!r.order.length) return front > 0.94 ? 0.55 : 1;
  return r.order.length < 3 ? 1.5 : 2.8;
}

export function finished(r: Race) {
  return r.runners.every(x => x.place);
}

// 남은 경기를 화면 없이 끝까지 계산한다.
export function runToEnd(r: Race) {
  r.quiet = true;
  let guard = 0;
  while (!finished(r) && guard++ < 30 * 400) stepRace(r, 1 / 30);
  for (const x of [...running(r)].sort((a, b) => b.p - a.p)) {
    x.place = r.order.length + 1;
    x.p = 1;
    r.order.push(x.lane);
  }
  r.quiet = false;
}
