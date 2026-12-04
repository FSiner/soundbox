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

export type SoundSettings = { normalize: boolean; eq: string; custom: number[] };

const KEY = "ns.sound";
const defaults: SoundSettings = { normalize: true, eq: "flat", custom: [0, 0, 0, 0, 0] };

function load(): SoundSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    const custom = Array.isArray(v.custom) && v.custom.length === 5 ? v.custom.map((x: unknown) => clamp(Number(x) || 0, -EQ_MAX, EQ_MAX)) : defaults.custom;
    return { normalize: v.normalize ?? defaults.normalize, eq: typeof v.eq === "string" ? v.eq : defaults.eq, custom };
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

/** PC 프로그램: 재생 소리를 Web Audio 로 거친다. 소리 장치가 준비되지 않으면 만들지 않는다(그때는 그냥 나온다). */
export class SoundChain {
  private ctx: AudioContext;
  private norm: GainNode;
  private bands: BiquadFilterNode[];

  private constructor(ctx: AudioContext, audio: HTMLAudioElement) {
    this.ctx = ctx;
    const src = ctx.createMediaElementSource(audio);
    this.norm = ctx.createGain();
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
    let node: AudioNode = src;
    for (const n of [this.norm, ...this.bands, limiter]) {
      node.connect(n);
      node = n;
    }
    node.connect(ctx.destination);
  }

  static async attach(audio: HTMLAudioElement): Promise<SoundChain | null> {
    if (typeof AudioContext === "undefined") return null;
    const ctx = new AudioContext();
    if (ctx.state !== "running") {
      await Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 400))]);
    }
    if (ctx.state !== "running") {
      void ctx.close();
      return null;
    }
    return new SoundChain(ctx, audio);
  }

  apply(normDb: number, gains: number[]) {
    const t = this.ctx.currentTime;
    this.norm.gain.setTargetAtTime(dbToGain(normDb), t, 0.05);
    this.bands.forEach((b, i) => b.gain.setTargetAtTime(gains[i] ?? 0, t, 0.05));
  }

  resume() {
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
  }
}
