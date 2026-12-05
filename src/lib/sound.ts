import { useSyncExternalStore } from "react";
import type { Song } from "./types";

// 소리 설정: 곡마다 소리 크기 맞추기와 이퀄라이저. 기기마다 저장한다.
// PC 프로그램에서는 소리를 Web Audio 로 한 번 거쳐(크기 맞춤 → 5밴드 이퀄라이저 → 찢어짐 방지) 내보낸다.
// 휴대폰은 화면이 꺼져도 재생이 이어져야 해서 Web Audio 를 쓰지 않고, 큰 곡만 음량을 줄여 맞춘다.

export const BANDS = [
  { hz: 60, label: "60", name: "저음" },
  { hz: 250, label: "250", name: "중저음" },
  { hz: 1000, label: "1k", name: "중음" },
  { hz: 4000, label: "4k", name: "중고음" },
  { hz: 12000, label: "12k", name: "고음" },
] as const;
export const EQ_MAX = 12;

export const EQ_PRESETS = [
  { id: "flat", name: "기본", note: "손대지 않은 그대로", gains: [0, 0, 0, 0, 0] },
  { id: "bass", name: "저음 강조", note: "둥둥 울리는 베이스", gains: [6, 3, 0, 0, 0] },
  { id: "vocal", name: "목소리 또렷하게", note: "가사가 잘 들리게", gains: [-2, -1, 3, 3, 1] },
  { id: "bright", name: "고음 선명하게", note: "심벌·기타가 반짝", gains: [0, 0, 0, 2, 5] },
  { id: "quiet", name: "작게 들을 때", note: "작은 음량에서도 꽉 차게", gains: [5, 2, 0, 1, 3] },
  { id: "warm", name: "부드럽게", note: "귀가 편한 소리", gains: [2, 1, 0, -2, -4] },
] as const;

export type SoundSettings = {
  normalize: boolean;
  eq: string;
  custom: number[];
  /** 곡 사이를 겹쳐 넘기는 시간(초). 0 이면 끈다. */
  crossfade: number;
  /** 곡 앞뒤의 무음을 건너뛴다. */
  skipSilence: boolean;
};

export const CROSSFADE_MAX = 12;
const KEY = "ns.sound";
const defaults: SoundSettings = { normalize: true, eq: "flat", custom: [0, 0, 0, 0, 0], crossfade: 4, skipSilence: true };

function load(): SoundSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    const custom = Array.isArray(v.custom) && v.custom.length === 5 ? v.custom.map((x: unknown) => clamp(Number(x) || 0, -EQ_MAX, EQ_MAX)) : defaults.custom;
    return {
      normalize: v.normalize ?? defaults.normalize,
      eq: typeof v.eq === "string" ? v.eq : defaults.eq,
      custom,
      crossfade: typeof v.crossfade === "number" ? clamp(Math.round(v.crossfade), 0, CROSSFADE_MAX) : defaults.crossfade,
      skipSilence: v.skipSilence ?? defaults.skipSilence,
    };
  } catch {
    return defaults;
  }
}

let state = load();
const subs = new Set<() => void>();
export function setSound(patch: Partial<SoundSettings>) {
  state = { ...state, ...patch };
  localStorage.setItem(KEY, JSON.stringify(state));
  subs.forEach(f => f());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const useSound = () => useSyncExternalStore(subscribe, () => state);
export const getSound = () => state;

export function eqGains(s: SoundSettings): number[] {
  if (s.eq === "custom") return s.custom;
  return [...(EQ_PRESETS.find(p => p.id === s.eq) ?? EQ_PRESETS[0]).gains];
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

// 곡의 소리 크기를 이만큼에 맞춘다(LUFS). 유튜브가 틀어 줄 때와 비슷한 크기.
const TARGET = -14;
/** 곡마다 소리 크기를 맞출 때 더하거나 빼는 dB. boost=false 면 줄이기만 한다. */
export function songGainDb(song: Pick<Song, "loudness"> | null | undefined, boost: boolean) {
  if (song?.loudness == null || !Number.isFinite(song.loudness)) return 0;
  return clamp(TARGET - song.loudness, -12, boost ? 6 : 0);
}
export const dbToGain = (db: number) => Math.pow(10, db / 20);

/** 이 기기가 재생 음량을 바꿀 수 있는지(아이폰 Safari 는 음량을 못 바꿔 곡 겹쳐 넘기기를 쓸 수 없다). */
export const volumeWorks = (() => {
  if (typeof Audio === "undefined") return false;
  const a = new Audio();
  a.volume = 0.5;
  return Math.abs(a.volume - 0.5) < 0.01;
})();

/**
 * PC 프로그램: 재생 소리를 Web Audio 로 거친다. 소리 장치가 준비되지 않으면 만들지 않는다(그때는 그냥 나온다).
 * 곡 겹쳐 넘기기 때문에 재생기가 둘(deck)이고, 각자 크기(곡마다 맞춤 × 겹침)를 거쳐 이퀄라이저 하나로 모인다.
 */
export class SoundChain {
  private ctx: AudioContext;
  private decks: GainNode[];
  private bands: BiquadFilterNode[];

  private constructor(ctx: AudioContext, els: HTMLAudioElement[]) {
    this.ctx = ctx;
    this.bands = BANDS.map((b, i) => {
      const f = ctx.createBiquadFilter();
      f.type = i === 0 ? "lowshelf" : i === BANDS.length - 1 ? "highshelf" : "peaking";
      f.frequency.value = b.hz;
      f.Q.value = 1;
      return f;
    });
    // 소리를 키운 곡이 찢어지지 않게 맨 끝에서만 눌러 준다.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    let node: AudioNode = this.bands[0];
    for (const n of [...this.bands.slice(1), limiter]) {
      node.connect(n);
      node = n;
    }
    node.connect(ctx.destination);
    this.decks = els.map(el => {
      const g = ctx.createGain();
      ctx.createMediaElementSource(el).connect(g);
      g.connect(this.bands[0]);
      return g;
    });
  }

  static async attach(els: HTMLAudioElement[]): Promise<SoundChain | null> {
    if (typeof AudioContext === "undefined") return null;
    const ctx = new AudioContext();
    if (ctx.state !== "running") {
      await Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 400))]);
    }
    if (ctx.state !== "running") {
      void ctx.close();
      return null;
    }
    return new SoundChain(ctx, els);
  }

  setEq(gains: number[]) {
    const t = this.ctx.currentTime;
    this.bands.forEach((b, i) => b.gain.setTargetAtTime(gains[i] ?? 0, t, 0.05));
  }

  /** i 번째 재생기의 크기. 겹쳐 넘기는 동안 자주 불러도 부드럽게 따라간다. */
  setDeck(i: number, gain: number) {
    this.decks[i]?.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.04);
  }

  resume() {
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
  }
}
