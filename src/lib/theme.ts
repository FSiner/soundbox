import { syncSystemBars } from "./android";
import { useSyncExternalStore } from "react";

// 테마: 화면 색은 모두 styles.css 의 --color-* 변수에서 나온다. 여기서 그 변수만 바꿔 끼운다.
// 고른 테마는 이 기기(PC 창, 휴대폰 브라우저)마다 따로 기억한다.

type Vars = {
  ink: string; fog: string; paper: string; line: string; mute: string;
  brass: string; "brass-hi": string; "brass-ink": string;
  deck: string; "deck-2": string; "deck-mute": string;
  "on-ink": string; "on-brass": string;
  danger: string; "danger-bg": string; "danger-ink": string;
  ok: string; "ok-bg": string; "ok-ink": string;
};

export type Preset = { id: string; name: string; note: string; dark: boolean; vars: Vars };
export type Custom = { base: "light" | "dark"; accent: string };
export type ThemeChoice = { id: string; custom: Custom };

const lightStatus = { danger: "#b4443a", "danger-bg": "#f8e9e6", "danger-ink": "#8f3229", ok: "#3f7d55", "ok-bg": "#eef5f0", "ok-ink": "#2f5f40" };
const darkStatus = { danger: "#ec8c82", "danger-bg": "#3b2321", "danger-ink": "#f6b8af", ok: "#80c99a", "ok-bg": "#1c3325", "ok-ink": "#ace2be" };

export const presets: Preset[] = [
  {
    id: "drawer", name: "서랍장", note: "회청색 바탕에 놋쇠색", dark: false,
    vars: {
      ink: "#1d2b36", fog: "#e9edf0", paper: "#ffffff", line: "#d5dce1", mute: "#56656f",
      brass: "#c99a3b", "brass-hi": "#e2b65a", "brass-ink": "#7a5712",
      deck: "#1d2b36", "deck-2": "#2c3e4c", "deck-mute": "#a9b8c3", "on-ink": "#ffffff", "on-brass": "#1d2b36", ...lightStatus,
    },
  },
  {
    id: "night", name: "한밤", note: "어두운 방에서 눈부시지 않게", dark: true,
    vars: {
      ink: "#e3e8ec", fog: "#10161b", paper: "#192229", line: "#2b3842", mute: "#95a4ae",
      brass: "#d0a04a", "brass-hi": "#e6bb65", "brass-ink": "#e6bb65",
      deck: "#0a0f13", "deck-2": "#1d2831", "deck-mute": "#8b9ba7", "on-ink": "#10161b", "on-brass": "#14100a", ...darkStatus,
    },
  },
  {
    id: "forest", name: "숲", note: "옅은 풀빛에 초록", dark: false,
    vars: {
      ink: "#1f2e27", fog: "#e7eee9", paper: "#ffffff", line: "#d1ddd5", mute: "#56695e",
      brass: "#4f8a63", "brass-hi": "#7db58e", "brass-ink": "#2d6141",
      deck: "#1f2e27", "deck-2": "#2e4337", "deck-mute": "#a6bdaf", "on-ink": "#ffffff", "on-brass": "#0f1a14", ...lightStatus,
    },
  },
  {
    id: "blossom", name: "벚꽃", note: "분홍빛 종이에 장밋빛", dark: false,
    vars: {
      ink: "#3a2530", fog: "#f5ecee", paper: "#ffffff", line: "#e8d6db", mute: "#74606a",
      brass: "#d0728a", "brass-hi": "#e795a9", "brass-ink": "#983d55",
      deck: "#3a2530", "deck-2": "#513445", "deck-mute": "#ceb1bd", "on-ink": "#ffffff", "on-brass": "#2a1520", ...lightStatus,
    },
  },
  {
    id: "sea", name: "바다", note: "맑은 하늘색에 파랑", dark: false,
    vars: {
      ink: "#15304a", fog: "#e6eef5", paper: "#ffffff", line: "#cfdbe7", mute: "#51677b",
      brass: "#3a86c6", "brass-hi": "#63a9e2", "brass-ink": "#1c5a8e",
      deck: "#15304a", "deck-2": "#234664", "deck-mute": "#a3bbd0", "on-ink": "#ffffff", "on-brass": "#0b1c2c", ...lightStatus,
    },
  },
  {
    id: "violet", name: "보랏빛 밤", note: "짙은 남보라에 라벤더", dark: true,
    vars: {
      ink: "#ebe6f5", fog: "#14111e", paper: "#1f1a2c", line: "#342d47", mute: "#a39ab7",
      brass: "#a68af5", "brass-hi": "#c2adff", "brass-ink": "#c2adff",
      deck: "#0d0a15", "deck-2": "#251e37", "deck-mute": "#9b92b2", "on-ink": "#14111e", "on-brass": "#150f26", ...darkStatus,
    },
  },
];

export const accentSwatches = ["#c99a3b", "#e0703a", "#d24f6b", "#b45fd0", "#5a6ee0", "#2f8fd0", "#27a39a", "#4f9a4f"];

// --- 색 계산 ---
const hex = (h: string) => {
  const m = h.replace("#", "");
  const n = parseInt(m.length === 3 ? m.replace(/./g, c => c + c) : m, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (c: number[]) => "#" + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
/** a 를 t 만큼, 나머지는 b */
const mix = (a: string, b: string, t: number) => {
  const x = hex(a), y = hex(b);
  return toHex(x.map((v, i) => v * t + y[i] * (1 - t)));
};
const lum = (h: string) => {
  const [r, g, b] = hex(h).map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** 바탕 bg 위에서 ratio 이상 읽히도록 accent 를 toward 쪽으로 섞는다 */
const readable = (accent: string, bg: string, toward: string, ratio: number) => {
  for (let t = 1; t >= 0; t -= 0.05) {
    const c = mix(accent, toward, t);
    if (contrast(c, bg) >= ratio) return c;
  }
  return toward;
};

const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

export function customVars({ base, accent }: Custom): Vars {
  const a = isHex(accent) ? accent : "#c99a3b";
  const hi = mix(a, "#ffffff", 0.75);
  const darkText = base === "dark" ? "#14100a" : "#1b2228";
  const onBrass = contrast(hi, darkText) >= contrast(hi, "#ffffff") ? mix(a, darkText, 0.12) : "#ffffff";
  if (base === "dark") {
    const paper = mix(a, "#1a2025", 0.07);
    const fog = mix(a, "#101417", 0.06);
    return {
      ink: "#e6eaee", fog, paper, line: mix(a, "#2c353c", 0.12), mute: "#9ba6af",
      brass: a, "brass-hi": hi, "brass-ink": readable(a, paper, "#ffffff", 5.5),
      deck: mix(a, "#0a0d10", 0.1), "deck-2": mix(a, "#1e262c", 0.16), "deck-mute": "#94a1ab",
      "on-ink": fog, "on-brass": onBrass, ...darkStatus,
    };
  }
  return {
    ink: mix(a, "#1b2228", 0.1), fog: mix(a, "#eef1f3", 0.07), paper: "#ffffff", line: mix(a, "#d5dce1", 0.1), mute: mix(a, "#56636c", 0.08),
    brass: a, "brass-hi": hi, "brass-ink": readable(a, "#ffffff", "#000000", 5.2),
    deck: mix(a, "#161c21", 0.16), "deck-2": mix(a, "#27323a", 0.18), "deck-mute": mix(a, "#aab6bf", 0.1),
    "on-ink": "#ffffff", "on-brass": onBrass, ...lightStatus,
  };
}

// --- 고른 테마 기억하고 화면에 입히기 ---
const KEY = "ns.theme";
const fallback: ThemeChoice = { id: "drawer", custom: { base: "light", accent: "#5a6ee0" } };

function read(): ThemeChoice {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!v || typeof v.id !== "string") return fallback;
    const custom: Custom = {
      base: v.custom?.base === "dark" ? "dark" : "light",
      accent: isHex(v.custom?.accent) ? v.custom.accent : fallback.custom.accent,
    };
    return { id: v.id === "custom" || presets.some(p => p.id === v.id) ? v.id : "drawer", custom };
  } catch {
    return fallback;
  }
}

let choice = read();
const subs = new Set<() => void>();

export function resolve(c: ThemeChoice): { vars: Vars; dark: boolean } {
  if (c.id === "custom") return { vars: customVars(c.custom), dark: c.custom.base === "dark" };
  const p = presets.find(x => x.id === c.id) ?? presets[0];
  return { vars: p.vars, dark: p.dark };
}

export function applyTheme(c: ThemeChoice = choice) {
  const { vars, dark } = resolve(c);
  const root = document.documentElement;
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(`--color-${k}`, v);
  root.style.colorScheme = dark ? "dark" : "light";
  root.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", vars.fog);
  // PC 창이면 창 테두리도 위 바(deck)와 같은 색으로 칠한다(Windows 창에만 있는 기능).
  void window.nsWindowTheme?.(vars.deck, "#ffffff", vars.deck, dark);
  // 안드로이드 앱이면 상태 표시줄·내비게이션 바 색도 맞춘다.
  syncSystemBars(vars.fog, vars.deck, dark);
}

export function setTheme(next: ThemeChoice) {
  choice = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  applyTheme(next);
  subs.forEach(f => f());
}

export function useTheme() {
  return useSyncExternalStore(
    f => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => choice,
  );
}
