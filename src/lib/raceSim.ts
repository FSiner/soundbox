import type { Song } from "./types";

// 노래 레이스: 레이서 하나가 노래 한 곡. 레이서마다 능력이 하나씩 무작위로 붙어 서로를 방해하며
// 다섯 구간을 지나 결승선까지 30초 남짓 달린다. 결승선에 먼저 닿은 순서가 재생 순서.
// 화면 없이도 돌아가게(결과 바로 보기, 시간 초과, 움직임 줄이기) 계산만 여기 둔다.

export type AbilityId =
  | "shot"
  | "tusk"
  | "d4c"
  | "gold"
  | "sandy"
  | "rail"
  | "hack"
  | "chain"
  | "emp"
  | "cloak"
  | "mirror"
  | "well"
  | "fire"
  | "portal"
  | "rewind"
  | "nitro";

export type AbilityGroup = "sbr" | "cyber" | "new";
export const GROUP_NAME: Record<AbilityGroup, string> = { sbr: "스틸볼런", cyber: "사이버펑크", new: "새 능력" };

// name: 화면에 크게, sub: 한마디, color: 효과·컷인 색, big: 쓰면 화면 가득 컷인
export const ABILITY: Record<AbilityId, { name: string; sub: string; desc: string; group: AbilityGroup; color: string; big: boolean }> = {
  shot: { name: "강철 구 회전", sub: "회전", desc: "회전하는 강철 구를 바로 앞 레이서에게 던져 비틀거리게 해요", group: "sbr", color: "#dfe6ea", big: false },
  tusk: { name: "터스크", sub: "손톱 탄환", desc: "회전하는 손톱 탄환을 연달아 쏴 앞쪽 레이서 둘을 맞혀요", group: "sbr", color: "#ff7ad9", big: true },
  d4c: { name: "D4C", sub: "평행 세계", desc: "평행 세계를 지나 앞쪽 레이서와 자리를 맞바꿔요", group: "sbr", color: "#a98bff", big: true },
  gold: { name: "황금 회전", sub: "무한의 회전", desc: "막판에 뒤처져 있으면 딱 한 번 황금빛으로 폭발하듯 치고 나가요", group: "sbr", color: "#ffd24a", big: true },
  sandy: { name: "산데비스탄", sub: "시간 가속", desc: "세상이 느려진 사이 혼자 제 속도로 달려요. 지나간 자리에 잔상이 남아요", group: "cyber", color: "#5dffb0", big: true },
  hack: { name: "퀵핵", sub: "시스템 정지", desc: "앞쪽 레이서의 시스템에 침투해 잠깐 멈춰 세워요", group: "cyber", color: "#3cf0ff", big: false },
  cloak: { name: "광학 위장", sub: "투명화", desc: "3초 동안 모습을 감춰 어떤 공격에도 맞지 않아요", group: "cyber", color: "#9fd4ff", big: false },
  rail: { name: "레일건", sub: "관통 광선", desc: "반 박자 충전한 뒤 앞쪽 레이서를 광선으로 꿰뚫어요", group: "new", color: "#ff4d6d", big: true },
  chain: { name: "연쇄 번개", sub: "세 번 튀는 번개", desc: "앞 레이서를 맞힌 번개가 옆 레이서로 두 번 더 튀어요", group: "new", color: "#ffe14d", big: true },
  emp: { name: "EMP 폭발", sub: "전자기 충격파", desc: "주변 레이서를 앞뒤 가리지 않고 한꺼번에 멈칫하게 해요", group: "new", color: "#7ab8ff", big: true },
  mirror: { name: "반사막", sub: "되돌려 주기", desc: "날아온 공격을 쏜 레이서에게 그대로 되돌려요. 7초 뒤 다시 차올라요", group: "new", color: "#c8f2ff", big: false },
  well: { name: "중력 우물", sub: "붙잡는 땅", desc: "선두 바로 앞에 중력 우물을 만들어 지나가는 레이서를 붙잡아요", group: "new", color: "#b06bff", big: false },
  fire: { name: "화염 궤적", sub: "불타는 길", desc: "불을 뿜으며 내달리고, 지나온 길을 태워 뒤따르는 레이서를 느리게 해요", group: "new", color: "#ff7a2f", big: false },
  portal: { name: "포털", sub: "순간 이동", desc: "눈앞에 문을 열어 24m 앞으로 건너뛰어요", group: "new", color: "#4dd6ff", big: false },
  rewind: { name: "시간 되감기", sub: "되돌려 보내기", desc: "바로 앞 레이서의 시간을 2초 전으로 되감아 뒤로 돌려보내요", group: "new", color: "#ff9ec7", big: true },
  nitro: { name: "니트로", sub: "부스터", desc: "엔진에 불을 붙여 잠깐 힘껏 내달려요", group: "new", color: "#ff9b3d", big: false },
};
export const ABILITY_IDS = Object.keys(ABILITY) as AbilityId[];

export const STAGE_M = 1200; // 화면에 보이는 코스 길이(m)
const BASE_T = 26.5; // 속도 1로 결승까지 걸리는 경기 시간(초)
export const REAL_LIMIT = 26; // 실제 시간으로 이보다 길어지면 남은 경기를 바로 계산해 끝낸다
// 경기 시간이 실제보다 이만큼 빨리 흐른다(경기 계산·균형은 그대로, 화면에서 20초 남짓).
export const SPEED = 1.5;

export const ZONES = [
  { from: 0, name: "모래 사막", ground: "#b48a55", glow: "#ffcf8a", mul: 0.97 },
  { from: 0.24, name: "붉은 협곡", ground: "#9c5a3f", glow: "#ff8f6b", mul: 1 },
  { from: 0.46, name: "네온 시티", ground: "#4a2f78", glow: "#ff4dd2", mul: 0.92 },
  { from: 0.66, name: "데이터 고속도로", ground: "#17506a", glow: "#3cf0ff", mul: 1.06 },
  { from: 0.88, name: "마지막 직선", ground: "#3a4a38", glow: "#e2ff6b", mul: 1 },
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
  used: boolean; // 한 번만 쓰는 능력
  charge: boolean; // 반사막이 차 있는지
  chargeAt: number;
  slowUntil: number;
  slowMul: number;
  stun: boolean; // 퀵핵 같은 완전 정지
  boostUntil: number;
  boostMul: number;
  boost: AbilityId | "surge" | null;
  cloakUntil: number;
  place: number; // 0 = 아직 달리는 중
  hits: number; // 방해에 성공한 횟수
  hist: number[]; // 0.1초마다 지나온 거리(잔상, 시간 되감기)
};
export type Area = { kind: "well" | "fire"; from: number; to: number; owner: number; t0: number; until: number; mul: number; caught: number[] };
export type FxKind = "cast" | "shot" | "nail" | "swap" | "rail" | "charge" | "hack" | "chain" | "emp" | "hit" | "stun" | "block" | "miss" | "portal" | "rewind" | "sandy";
export type Fx = { id: number; kind: FxKind; a: number; b?: number; list?: number[]; p?: number; p2?: number; t0: number; dur: number };
export type Note = { id: number; t: number; text: string; hot: boolean; big: boolean };
export type Cut = { id: number; t: number; lane: number; ability: AbilityId };

export type Race = {
  t: number;
  runners: Runner[];
  areas: Area[];
  fx: Fx[];
  notes: Note[];
  cuts: Cut[];
  pending: { at: number; run: () => void }[];
  order: number[];
  seq: number;
  leader: number;
  leadCallT: number;
  zone: number;
  quiet: boolean;
  worldUntil: number; // 산데비스탄: 이때까지 다른 레이서는 느려진다
  worldBy: number;
  histT: number;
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

// 능력은 무작위지만 한쪽으로 몰리지 않게: 열여섯 가지를 섞어 한 바퀴씩 나눠 준다.
export function dealAbilities(n: number): AbilityId[] {
  const out: AbilityId[] = [];
  while (out.length < n) out.push(...shuffle(ABILITY_IDS));
  return out.slice(0, n);
}

export function createRace(songs: Song[], abilities: AbilityId[]): Race {
  return {
    t: 0,
    runners: songs.map((song, lane) => {
      const ability = abilities[lane] ?? "nitro";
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
        used: false,
        charge: ability === "mirror",
        chargeAt: 0,
        slowUntil: 0,
        slowMul: 1,
        stun: false,
        boostUntil: 0,
        boostMul: 1,
        boost: null,
        cloakUntil: 0,
        place: 0,
        hits: 0,
        hist: [0],
      };
    }),
    areas: [],
    fx: [],
    notes: [],
    cuts: [],
    pending: [],
    order: [],
    seq: 0,
    leader: -1,
    leadCallT: 0,
    zone: 0,
    quiet: false,
    worldUntil: 0,
    worldBy: -1,
    histT: 0,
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

// 날아가는 효과는 맞는 시각과 맞춰야 하니 그대로, 터지고 남는 효과는 실제 시간만큼 보이게 늘린다.
const LINGER = new Set<FxKind>(["cast", "hit", "stun", "block", "miss", "swap", "portal", "rewind", "emp", "sandy"]);
function fx(r: Race, kind: FxKind, a: number, dur: number, more: Partial<Fx> = {}) {
  if (r.quiet) return;
  r.fx.push({ id: ++r.seq, kind, a, t0: r.t, dur: LINGER.has(kind) ? dur * SPEED : dur, ...more });
}

// 화면 가득 컷인. 너무 자주 뜨면 정신없으니 1.3초에 하나만.
function cut(r: Race, x: Runner) {
  if (r.quiet || !ABILITY[x.ability].big) return;
  const last = r.cuts[r.cuts.length - 1];
  if (last && r.t - last.t < 1.15 * SPEED) return;
  r.cuts.push({ id: ++r.seq, t: r.t, lane: x.lane, ability: x.ability });
  if (r.cuts.length > 10) r.cuts.shift();
}

// 방해에 성공한 레이서는 기세를 받아 잠깐 더 빨라진다(남을 막기만 해서는 이길 수 없으니까).
function surge(r: Race, x: Runner, mul: number, dur: number) {
  if (x.place || (r.t < x.boostUntil && x.boostMul >= mul)) return;
  x.boost = "surge";
  x.boostUntil = r.t + dur;
  x.boostMul = mul;
}

// 상대에게 닿을 수 있는지. 광학 위장이면 빗나가고, 반사막이 있으면 막는다(reflect 면 되돌려 준다).
function touch(r: Race, target: Runner, by: Runner, reflect: (() => void) | null) {
  if (target.place) return false;
  if (r.t < target.cloakUntil) {
    fx(r, "miss", target.lane, 0.6);
    note(r, `${num(target)} · 광학 위장! 공격이 그대로 빗나갔어요`, false, false);
    return false;
  }
  if (target.charge && target !== by) {
    target.charge = false;
    target.chargeAt = r.t + 7;
    fx(r, "block", target.lane, 0.7, { b: by.lane });
    if (reflect) {
      note(r, `${num(target)} · 반사막! 공격을 ${num(by)}에게 되돌려요`, true);
      r.pending.push({ at: r.t + 0.25, run: reflect });
    } else note(r, `${num(target)} · 반사막으로 막아 냈어요`, false, false);
    return false;
  }
  return true;
}

function hit(r: Race, target: Runner, by: Runner, mul: number, dur: number, stun = false, canReflect = true): boolean {
  if (!touch(r, target, by, canReflect ? () => void hit(r, by, target, mul, dur, stun, false) : null)) return false;
  target.slowUntil = r.t + dur;
  target.slowMul = mul;
  target.stun = stun;
  if (target.boost === "nitro" || target.boost === "surge") target.boostUntil = r.t;
  by.hits++;
  surge(r, by, 1.3, 1);
  fx(r, stun ? "stun" : "hit", target.lane, stun ? dur : 0.8, { b: by.lane });
  return true;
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

function rankOf(r: Race, x: Runner) {
  return r.runners.filter(y => y.p > x.p).length + 1;
}

function useAbility(r: Race, x: Runner, lead: Runner): boolean {
  const t = r.t;
  switch (x.ability) {
    case "shot": {
      const y = nearestAhead(r, x, 0.1);
      if (!y) return false;
      fx(r, "shot", x.lane, 0.4, { b: y.lane });
      note(r, `${who(x)} · 강철 구 회전! ${num(y)}에게 날아가요`, true);
      r.pending.push({ at: t + 0.4, run: () => hit(r, y, x, 0.3, 1) });
      x.ready = t + rnd(4, 6);
      return true;
    }
    case "tusk": {
      const ahead = r.runners.filter(y => !y.place && y !== x && y.p > x.p && y.p - x.p < 0.2).sort((a, b) => a.p - b.p).slice(0, 2);
      if (!ahead.length) return false;
      fx(r, "nail", x.lane, 0.55, { list: ahead.map(y => y.lane) });
      cut(r, x);
      note(r, `${who(x)} · 터스크! 손톱 탄환이 ${ahead.map(num).join("과 ")}을 노려요`, true);
      for (const y of ahead) r.pending.push({ at: t + 0.4, run: () => hit(r, y, x, 0.4, 1.2) });
      x.ready = t + rnd(5, 6.5);
      return true;
    }
    case "d4c": {
      // 닿는 범위 안의 앞쪽 레이서 하나와 바꾼다. 마지막 직선에서는 못 쓴다(막판 한 방으로 끝나지 않게).
      if (x.p > 0.88) return false;
      const near = r.runners.filter(z => !z.place && z !== x && z.p > x.p && z.p - x.p < 0.06);
      const y = near[Math.floor(Math.random() * near.length)];
      if (!y) return false;
      x.ready = t + rnd(6, 7.5);
      cut(r, x);
      if (!touch(r, y, x, null)) return true;
      fx(r, "swap", x.lane, 0.9, { b: y.lane, p: x.p, p2: y.p });
      [x.p, y.p] = [y.p, x.p];
      x.hits++;
      note(r, `D4C! ${num(x)}과 ${num(y)}이 평행 세계를 지나 자리를 바꿨어요`, true);
      return true;
    }
    case "gold": {
      if (x.used || x.p < 0.66) return false;
      const rank = rankOf(r, x);
      if (rank <= Math.max(1, Math.floor(r.runners.length / 3))) return false;
      x.used = true;
      x.boost = "gold";
      x.boostUntil = t + 1.7;
      x.boostMul = 1.75;
      cut(r, x);
      note(r, `${who(x)} · 황금 회전! ${rank}등에서 무한의 회전으로 치고 나와요`, true);
      return true;
    }
    case "sandy": {
      if (t < 3 || t < r.worldUntil) return false;
      r.worldUntil = t + 1.2;
      r.worldBy = x.lane;
      x.boost = "sandy";
      x.boostUntil = t + 1.2;
      x.boostMul = 1.25;
      fx(r, "sandy", x.lane, 1.2);
      cut(r, x);
      note(r, `${who(x)} · 산데비스탄! 세상이 느려졌어요`, true);
      x.ready = t + rnd(10, 12);
      return true;
    }
    case "rail": {
      const y = nearestAhead(r, x, 0.3);
      if (!y) return false;
      fx(r, "charge", x.lane, 0.5);
      cut(r, x);
      note(r, `${who(x)} · 레일건 충전! ${num(y)}을 조준해요`, true);
      r.pending.push({
        at: t + 0.5,
        run: () => {
          if (x.place) return;
          fx(r, "rail", x.lane, 0.45, { b: y.lane });
          hit(r, y, x, 0.15, 1.4);
        },
      });
      x.ready = t + rnd(5, 7);
      return true;
    }
    case "hack": {
      const list = r.runners.filter(y => !y.place && y !== x && y.p > x.p && y.p - x.p < 0.2);
      if (!list.length) return false;
      const y = list[Math.floor(Math.random() * list.length)];
      fx(r, "hack", x.lane, 0.6, { b: y.lane });
      note(r, `${who(x)} · 퀵핵! ${num(y)}의 시스템에 침투해요`, true);
      r.pending.push({ at: t + 0.3, run: () => hit(r, y, x, 0.08, 0.8, true) });
      x.ready = t + rnd(5, 7);
      return true;
    }
    case "chain": {
      const first = nearestAhead(r, x, 0.1);
      if (!first) return false;
      const got = [first];
      while (got.length < 3) {
        const prev = got[got.length - 1];
        let best: Runner | null = null;
        for (const y of r.runners) {
          if (y === x || y.place || got.includes(y) || Math.abs(y.p - prev.p) > 0.06) continue;
          if (!best || Math.abs(y.p - prev.p) < Math.abs(best.p - prev.p)) best = y;
        }
        if (!best) break;
        got.push(best);
      }
      fx(r, "chain", x.lane, 0.6, { list: got.map(y => y.lane) });
      cut(r, x);
      note(r, `${who(x)} · 연쇄 번개! ${got.map(num).join(" → ")}`, true);
      got.forEach((y, i) => r.pending.push({ at: t + 0.12 * (i + 1), run: () => hit(r, y, x, 0.55, 0.9) }));
      x.ready = t + rnd(5.5, 7);
      return true;
    }
    case "emp": {
      const near = r.runners.filter(y => !y.place && y !== x && Math.abs(y.p - x.p) < 0.04);
      if (!near.length) return false;
      fx(r, "emp", x.lane, 0.8, { p: x.p });
      cut(r, x);
      const got = near.filter(y => hit(r, y, x, 0.5, 1)).length;
      note(r, got ? `${who(x)} · EMP 폭발! ${got}명이 멈칫해요` : `${who(x)} · EMP 폭발! 하지만 모두 버텼어요`, got > 0);
      x.ready = t + rnd(7, 9);
      return true;
    }
    case "cloak": {
      if (t < 2.5) return false;
      x.cloakUntil = t + 3;
      x.boost = "cloak";
      x.boostUntil = t + 3;
      x.boostMul = 1.06;
      note(r, `${who(x)} · 광학 위장, 모습을 감췄어요`, false, false);
      x.ready = t + rnd(7, 9);
      return true;
    }
    case "well": {
      if (lead === x || lead.p - x.p < 0.02 || lead.p > 0.97) return false;
      r.areas.push({ kind: "well", from: lead.p + 0.006, to: lead.p + 0.026, owner: x.lane, t0: t, until: t + 3, mul: 0.55, caught: [] });
      note(r, `${who(x)} · 중력 우물! 선두 바로 앞을 붙잡아요`, true);
      x.ready = t + rnd(6.5, 8.5);
      return true;
    }
    case "fire": {
      if (!r.runners.some(y => !y.place && y !== x && y.p < x.p && x.p - y.p < 0.1)) return false;
      r.areas.push({ kind: "fire", from: Math.max(0, x.p - 0.035), to: x.p - 0.002, owner: x.lane, t0: t, until: t + 3, mul: 0.5, caught: [] });
      x.boost = "fire";
      x.boostUntil = t + 1.2;
      x.boostMul = 1.25;
      note(r, `${who(x)} · 화염 궤적! 불을 뿜으며 지나온 길을 태워요`, true);
      x.ready = t + rnd(5, 7);
      return true;
    }
    case "portal": {
      if (x.p > 0.96) return false;
      const from = x.p;
      x.p = Math.min(0.999, x.p + 0.02);
      fx(r, "portal", x.lane, 0.8, { p: from, p2: x.p });
      note(r, `${who(x)} · 포털! 24m 앞으로 건너뛰었어요`, true);
      x.ready = t + rnd(7, 9);
      return true;
    }
    case "rewind": {
      const y = nearestAhead(r, x, 0.15);
      if (!y) return false;
      x.ready = t + rnd(5.5, 7);
      cut(r, x);
      if (!touch(r, y, x, null)) return true;
      const back = y.hist[Math.max(0, y.hist.length - 21)] ?? y.p;
      fx(r, "rewind", y.lane, 0.9, { p: y.p, p2: back });
      y.p = Math.min(y.p, back);
      x.hits++;
      surge(r, x, 1.3, 1);
      note(r, `${who(x)} · 시간 되감기! ${num(y)}이 2초 전으로 돌아가요`, true);
      return true;
    }
    case "nitro": {
      x.boost = "nitro";
      x.boostUntil = t + 1.2;
      x.boostMul = 1.35;
      note(r, `${who(x)} · 니트로! 불꽃을 뿜으며 내달려요`, false, false);
      x.ready = t + rnd(4.5, 6.5);
      return true;
    }
    case "mirror":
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
  if (r.areas.length) r.areas = r.areas.filter(a => t < a.until);

  const live = running(r);
  if (!live.length) return;
  const lead = live.reduce((a, b) => (b.p > a.p ? b : a));
  const front = lead.p;
  const world = t < r.worldUntil;
  const keepHist = t - r.histT >= 0.1;
  if (keepHist) r.histT = t;

  for (const x of live) {
    if (t >= x.nextMood) {
      x.nextMood = t + rnd(0.7, 1.6);
      x.mood = rnd(0.9, 1.1);
    }
    // 뒤처진 레이서는 조금 힘을 받아 끝까지 붙어 달린다(막판에는 덜).
    const behind = front - x.p;
    const pull = front < 0.88 ? Math.min(0.2, behind * 1.8) : Math.min(0.08, behind * 0.6);
    let goal = (x.base * x.mood + pull) * ZONES[zoneIndex(x.p)].mul;
    const slowed = t < x.slowUntil;
    if (slowed) goal *= x.slowMul;
    else x.stun = false;
    if (t < x.boostUntil) goal *= x.boostMul;
    else x.boost = null;
    if (world && x.lane !== r.worldBy) goal *= 0.55;
    for (const a of r.areas) {
      if (a.owner === x.lane || x.p < a.from || x.p > a.to || t < x.cloakUntil) continue;
      goal *= a.mul;
      if (!a.caught.includes(x.lane)) {
        a.caught.push(x.lane);
        const owner = r.runners[a.owner];
        owner.hits++;
        surge(r, owner, 1.2, 0.8);
        if (a.caught.length === 1) note(r, a.kind === "well" ? `${num(x)}이 중력 우물에 붙잡혔어요!` : `${num(x)}이 불길에 휩싸였어요!`, true);
      }
    }
    x.v += (goal - x.v) * Math.min(1, dt * (x.stun ? 12 : 4));
    x.p = Math.min(1, x.p + (x.v * dt) / BASE_T);
    if (keepHist) {
      x.hist.push(x.p);
      if (x.hist.length > 30) x.hist.shift();
    }
    if (x.ability === "mirror" && !x.charge && x.chargeAt && t >= x.chargeAt) x.charge = true;

    if (x.p >= 1) {
      x.place = r.order.length + 1;
      r.order.push(x.lane);
      if (x.place === 1) note(r, `1등! ${who(x)}`, true);
      else if (x.place <= 3) note(r, `${x.place}등 ${who(x)}`);
      continue;
    }
    if (t >= x.ready && t > 1.6 && !x.stun && Math.random() < 1 - Math.exp(-1.2 * dt)) {
      if (useAbility(r, x, lead)) fx(r, "cast", x.lane, 0.9);
      else x.ready = t + 0.6;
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
  if (!live.length) return SPEED;
  const front = Math.max(...live.map(x => x.p));
  if (!r.order.length) return SPEED * (front > 0.94 ? 0.55 : 1);
  return SPEED * (r.order.length < 3 ? 1.5 : 2.8);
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
