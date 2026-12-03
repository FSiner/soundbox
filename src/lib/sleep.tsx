import { onPc } from "./types";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import { useLibrary } from "./library";
import { androidBridge } from "./android";
import { SLEPT_EVENT, usePlayer } from "./player";

// 수면 타이머(정한 시간이 지나면 소리를 천천히 줄이고 멈춤)와 기상 알람(정한 시각에 노래나 알람음이 점점 커짐).
// 알람은 PC 창과 안드로이드 앱에서 맞춘다(휴대폰 브라우저는 화면이 꺼지면 시간을 세지 못한다). 알람은 여러 개, 기기마다 따로 기억한다.

export type AlarmMission = "none" | "math" | "type";
export type Alarm = {
  id: string;
  on: boolean;
  time: string; // "07:00"
  /** 울릴 요일(0=일 … 6=토). 비어 있으면 한 번만 울리고 꺼진다. */
  days: number[];
  label: string;
  /** "chime" 알람음 | "all" 모든 노래 섞어서 | "pl:<id>" 재생목록 | "cat:<id>" 카테고리 */
  sound: string;
  volume: number;
  fadeIn: boolean;
  snooze: number; // 분, 0이면 다시 알림 없음
  /** 다시 알림을 몇 번까지 누를 수 있나 */
  snoozeMax: number;
  /** 끄기 전에 풀어야 하는 것: 없음 | 암산 3문제 | 문장 따라 쓰기 */
  mission: AlarmMission;
  /** 다음에 울릴 때(ms). 다시 알림을 누르면 그 시각으로 바뀐다. */
  nextAt: number;
  /** 이번에 다시 알림을 누른 횟수 */
  snoozed: number;
};
export type AlarmPatch = Partial<Omit<Alarm, "id" | "nextAt" | "snoozed">>;

type SleepCtx = {
  now: number;
  sleepEndsAt: number | null;
  sleepMode: "time" | "song" | null;
  sleepTotal: number;
  startSleep: (minutes: number | "song") => void;
  addSleep: (minutes: number) => void;
  stopSleep: () => void;
  alarms: Alarm[];
  /** 켜진 알람 가운데 가장 먼저 울릴 것 */
  nextAlarm: Alarm | null;
  alarmSupported: boolean;
  addAlarm: (patch?: AlarmPatch) => string;
  updateAlarm: (id: string, patch: AlarmPatch) => void;
  removeAlarm: (id: string) => void;
  /** 다음 한 번만 건너뛰기(반복 알람) */
  skipNext: (id: string) => void;
  ringing: number | null; // 울리기 시작한 때
  ringingAlarm: Alarm | null;
  dismiss: () => void;
  snooze: () => void;
  /** 소리만 잠깐 줄인다(미션을 푸는 동안 30초) */
  hush: () => void;
};

const Ctx = createContext<SleepCtx | null>(null);

export function useSleep() {
  const c = use(Ctx);
  if (!c) throw new Error("SleepProvider 밖에서 쓰였어요");
  return c;
}

const FADE_OUT = 60_000; // 수면 타이머 끝 1분 동안 줄인다
const FADE_IN = 90_000; // 알람은 1분 30초에 걸쳐 커진다
const MISSED = 30 * 60_000; // PC가 꺼져 있다가 30분 넘게 지나 켜졌으면 울리지 않는다
const RING_LIMIT = 30 * 60_000; // 30분 울려도 안 끄면 저절로 끈다

const KEY = "ns.alarms";
const OLD_KEY = "ns.alarm";
export const alarmDefaults: Omit<Alarm, "id"> = {
  on: true, time: "07:00", days: [1, 2, 3, 4, 5], label: "", sound: "chime", volume: 0.7, fadeIn: true,
  snooze: 5, snoozeMax: 3, mission: "none", nextAt: 0, snoozed: 0,
};
const newId = () => `al_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const oldDays: Record<string, number[]> = { once: [], daily: [0, 1, 2, 3, 4, 5, 6], weekdays: [1, 2, 3, 4, 5], weekend: [0, 6] };

function loadAlarms(): Alarm[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (Array.isArray(v)) return v.map(x => ({ ...alarmDefaults, ...x, snoozed: Number(x.snoozed) || 0 }));
    // 예전에 하나뿐이던 알람을 옮겨 온다.
    const o = JSON.parse(localStorage.getItem(OLD_KEY) || "null");
    if (o && typeof o === "object") {
      const days = oldDays[o.repeat as string] ?? [];
      const a: Alarm = { ...alarmDefaults, ...o, id: newId(), days, label: "", mission: "none", snoozeMax: 3, snoozed: 0 };
      a.nextAt = a.on ? nextFire(a.time, days, Date.now()) : 0;
      return [a];
    }
  } catch {
    /* 망가진 값은 버린다 */
  }
  return [];
}

/** from 이후 처음 울릴 때 */
export function nextFire(time: string, days: number[], from: number) {
  const [h, m] = time.split(":").map(Number);
  const d = new Date(from);
  d.setHours(h || 0, m || 0, 0, 0);
  for (let i = 0; i < 8; i++) {
    if (d.getTime() > from && (!days.length || days.includes(d.getDay()))) return d.getTime();
    d.setDate(d.getDate() + 1);
    d.setHours(h || 0, m || 0, 0, 0);
  }
  return d.getTime();
}

/** 다음 차례로 넘긴 알람(울렸거나 지나갔을 때). 한 번짜리는 꺼진다. */
const advance = (a: Alarm, from: number): Alarm =>
  a.days.length ? { ...a, snoozed: 0, nextAt: nextFire(a.time, a.days, from) } : { ...a, on: false, snoozed: 0, nextAt: 0 };

// 기본 알람음: 파일 없이 종소리 세 개를 되풀이한다.
class Chime {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer = 0;
  start(level: number) {
    this.stop();
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = level;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    void ctx.resume();
    const bell = (freq: number, at: number) => {
      for (const [mul, amp] of [[1, 0.5], [2.01, 0.18], [3.02, 0.07]] as const) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = freq * mul;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(amp, at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
        o.connect(g).connect(master);
        o.start(at);
        o.stop(at + 1.7);
      }
    };
    const phrase = () => {
      const t = ctx.currentTime + 0.05;
      bell(784, t);
      bell(988, t + 0.32);
      bell(1175, t + 0.64);
    };
    phrase();
    this.timer = window.setInterval(phrase, 2600);
  }
  level(v: number) {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.3);
  }
  stop() {
    clearInterval(this.timer);
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.master = null;
  }
}

export function SleepProvider({ children }: { children: ReactNode }) {
  const { lib, notify } = useLibrary();
  const player = usePlayer();
  const p = useRef(player);
  p.current = player;
  // PC 창, 그리고 안드로이드 앱(앱이 시각에 깨워 준다). 휴대폰 브라우저는 화면이 꺼지면 시간을 세지 못한다.
  const alarmSupported = onPc(lib) || (!!lib?.android && !!androidBridge?.setAlarm);

  const [now, setNow] = useState(() => Date.now());
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepMode, setSleepMode] = useState<"time" | "song" | null>(null);
  const [sleepTotal, setSleepTotal] = useState(0);
  const [alarms, setAlarms] = useState<Alarm[]>(loadAlarms);
  const [ringing, setRinging] = useState<{ at: number; id: string } | null>(null);
  const [hushUntil, setHushUntil] = useState(0);
  const chime = useRef<Chime | null>(null);
  const before = useRef<{ volume: number; muted: boolean } | null>(null);
  const alarmsRef = useRef(alarms);
  alarmsRef.current = alarms;

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(alarms));
  }, [alarms]);

  // 다른 창(작은 창 ↔ 큰 창은 같은 화면이지만, 휴대폰 화면을 두 개 연 경우)에서 바꾼 알람을 받아 온다.
  useEffect(() => {
    const on = (e: StorageEvent) => e.key === KEY && setAlarms(loadAlarms());
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);
  const stopSleep = useCallback(() => {
    setSleepEndsAt(null);
    setSleepMode(null);
    p.current.setStopAfterSong(false);
    p.current.setFade(1);
  }, []);

  const startSleep = useCallback((minutes: number | "song") => {
    p.current.setFade(1);
    if (minutes === "song") {
      setSleepEndsAt(null);
      setSleepMode("song");
      p.current.setStopAfterSong(true);
      return;
    }
    p.current.setStopAfterSong(false);
    setSleepMode("time");
    setSleepTotal(minutes * 60_000);
    setSleepEndsAt(Date.now() + minutes * 60_000);
    setNow(Date.now());
  }, []);

  const addSleep = useCallback((minutes: number) => {
    p.current.setFade(1);
    setSleepEndsAt(e => (e ? Math.max(e, Date.now()) + minutes * 60_000 : e));
    setSleepTotal(t => t + minutes * 60_000);
  }, []);

  useEffect(() => {
    const done = () => {
      setSleepMode(null);
      notify("이 곡이 끝나서 멈췄어요. 잘 자요.");
    };
    window.addEventListener(SLEPT_EVENT, done);
    return () => window.removeEventListener(SLEPT_EVENT, done);
  }, [notify]);

  const addAlarm = useCallback<SleepCtx["addAlarm"]>(patch => {
    const base = alarmsRef.current.at(-1);
    const a: Alarm = { ...alarmDefaults, ...(base ? { sound: base.sound, volume: base.volume, fadeIn: base.fadeIn, snooze: base.snooze, mission: base.mission } : {}), ...patch, id: newId() };
    a.nextAt = a.on ? nextFire(a.time, a.days, Date.now()) : 0;
    setAlarms(l => [...l, a]);
    return a.id;
  }, []);

  const updateAlarm = useCallback<SleepCtx["updateAlarm"]>((id, patch) => {
    setAlarms(l =>
      l.map(a => {
        if (a.id !== id) return a;
        const n = { ...a, ...patch };
        if ("on" in patch || "time" in patch || "days" in patch) {
          n.snoozed = 0;
          n.nextAt = n.on ? nextFire(n.time, n.days, Date.now()) : 0;
        }
        return n;
      }),
    );
  }, []);

  const removeAlarm = useCallback((id: string) => setAlarms(l => l.filter(a => a.id !== id)), []);

  const skipNext = useCallback((id: string) => {
    setAlarms(l => l.map(a => (a.id === id && a.on && a.nextAt ? advance(a, a.nextAt + 60_000) : a)));
  }, []);

  // 알람 소리 고르기: 고른 재생목록·카테고리가 없어졌거나 비었으면 알람음으로 울린다.
  const ring = useCallback(
    (a: Alarm) => {
      const cur = p.current;
      setRinging({ at: Date.now(), id: a.id });
      setHushUntil(0);
      if (!before.current) before.current = { volume: cur.volume, muted: cur.muted };
      const start = a.fadeIn ? 0.06 : 1;
      let ids: string[] = [];
      let label = a.label || "기상 알람";
      if (lib && a.sound !== "chime") {
        const songs = lib.songs.filter(s => !s.missing);
        if (a.sound === "all") ids = songs.map(s => s.id);
        else if (a.sound.startsWith("pl:")) {
          const pl = lib.playlists.find(x => x.id === a.sound.slice(3));
          ids = pl ? pl.songIds.filter(id => songs.some(s => s.id === id)) : [];
          if (pl) label = pl.name;
        } else if (a.sound.startsWith("cat:")) {
          const id = a.sound.slice(4);
          ids = songs.filter(s => s.categoryId === id).map(s => s.id);
          label = lib.categories.find(c => c.id === id)?.name ?? label;
        }
      }
      if (ids.length) {
        if (cur.muted) cur.toggleMute();
        cur.setVolume(a.volume);
        cur.setFade(start);
        cur.playList(ids, undefined, label, a.sound === "all" ? { shuffle: true } : undefined);
      } else {
        cur.pause();
        chime.current = new Chime();
        chime.current.start(a.volume * start);
      }
    },
    [lib],
  );

  const finishRing = useCallback(
    (mode: "dismiss" | "snooze" | "auto") => {
      chime.current?.stop();
      chime.current = null;
      const cur = p.current;
      cur.pause();
      cur.setFade(1);
      if (before.current) {
        cur.setVolume(before.current.volume);
        if (before.current.muted !== cur.muted) cur.toggleMute();
        before.current = null;
      }
      const id = ringing?.id;
      setRinging(null);
      setHushUntil(0);
      setAlarms(l =>
        l.map(a => {
          if (a.id !== id) return a;
          if (mode === "snooze" && a.snooze > 0 && a.snoozed < a.snoozeMax) return { ...a, snoozed: a.snoozed + 1, nextAt: Date.now() + a.snooze * 60_000 };
          return advance(a, Date.now() + 60_000);
        }),
      );
      if (mode === "auto") notify("알람이 30분 동안 울려서 저절로 껐어요.");
    },
    [notify, ringing],
  );

  // 1초마다: 남은 시간 표시, 수면 타이머 줄이기·멈추기, 알람 시각 확인, 알람 소리 키우기.
  const tick = useCallback(() => {
    const t = Date.now();
    setNow(t);
    const cur = p.current;
    if (sleepEndsAt) {
      const left = sleepEndsAt - t;
      if (left <= 0) {
        cur.pause();
        cur.setFade(1);
        setSleepEndsAt(null);
        setSleepMode(null);
        notify("수면 타이머가 끝나서 멈췄어요. 잘 자요.");
      } else if (left < FADE_OUT) cur.setFade(left / FADE_OUT);
    }
    if (ringing) {
      const el = t - ringing.at;
      if (el > RING_LIMIT) return finishRing("auto");
      const a = alarms.find(x => x.id === ringing.id);
      const f = a && a.fadeIn ? Math.min(1, 0.06 + el / FADE_IN) : 1;
      const v = (a?.volume ?? 0.7) * (t < hushUntil ? 0.15 : 1);
      if (chime.current) chime.current.level(v * f);
      else cur.setFade(f * (t < hushUntil ? 0.15 : 1));
      return;
    }
    if (!alarmSupported) return;
    const due = alarms.filter(a => a.on && a.nextAt && t >= a.nextAt).sort((x, y) => x.nextAt - y.nextAt);
    if (!due.length) return;
    const missed = due.filter(a => t - a.nextAt > MISSED);
    if (missed.length) {
      setAlarms(l => l.map(a => (missed.some(m => m.id === a.id) ? advance(a, t) : a)));
      notify(lib?.android ? "휴대폰이 꺼져 있는 동안 알람 시각이 지나갔어요." : "PC가 꺼져 있는 동안 알람 시각이 지나갔어요.", "error");
    }
    const go = due.find(a => t - a.nextAt <= MISSED);
    if (go) ring(go);
  }, [sleepEndsAt, ringing, alarms, alarmSupported, ring, finishRing, notify, hushUntil, lib?.android]);

  const tickRef = useRef(tick);
  tickRef.current = tick;
  const nextAlarm = useMemo(
    () => (alarmSupported ? alarms.filter(a => a.on && a.nextAt).sort((x, y) => x.nextAt - y.nextAt)[0] ?? null : null),
    [alarms, alarmSupported],
  );
  const active = !!sleepEndsAt || !!ringing || !!nextAlarm;
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => tickRef.current(), 1000);
    const wake = () => tickRef.current();
    // 엔진(안드로이드는 앱)이 알람 시각에 창을 깨우며 보내는 신호, 창이 다시 보일 때.
    window.addEventListener("ns:alarm-tick", wake);
    document.addEventListener("visibilitychange", wake);
    wake();
    return () => {
      clearInterval(id);
      window.removeEventListener("ns:alarm-tick", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [active]);

  // PC가 절전으로 들어가면 알람이 울리지 못한다: 알람·타이머가 있는 동안 엔진이 PC를 깨어 있게 붙잡고, 알람 시각에 창을 앞으로 가져온다.
  // 안드로이드는 앱이 휴대폰의 알람 시계에 시각을 맡겨 두었다가 그때 앱을 연다.
  const pc = onPc(lib);
  const awake = !!sleepEndsAt || sleepMode === "song" || !!nextAlarm;
  const ringAt = nextAlarm?.nextAt ?? 0;
  const ringLabel = nextAlarm?.label || "기상 알람";
  useEffect(() => {
    if (!pc) return;
    void api("/api/wake", { method: "POST", body: { awake, ringAt } }).catch(() => {});
  }, [pc, awake, ringAt]);
  useEffect(() => {
    if (!lib?.android || !androidBridge?.setAlarm) return;
    try {
      androidBridge.setAlarm(ringAt, ringLabel);
    } catch {
      /* 앱이 아직 준비 전 */
    }
  }, [lib?.android, ringAt, ringLabel]);
  useEffect(() => {
    if (!lib?.android) return;
    try {
      androidBridge?.ringing?.(!!ringing);
    } catch {
      /* 예전 앱 */
    }
  }, [lib?.android, ringing]);

  useEffect(() => () => chime.current?.stop(), []);

  const ringingAlarm = ringing ? (alarms.find(a => a.id === ringing.id) ?? null) : null;
  const value = useMemo<SleepCtx>(
    () => ({
      now, sleepEndsAt, sleepMode, sleepTotal, startSleep, addSleep, stopSleep,
      alarms, nextAlarm, alarmSupported, addAlarm, updateAlarm, removeAlarm, skipNext,
      ringing: ringing?.at ?? null,
      ringingAlarm,
      dismiss: () => finishRing("dismiss"),
      snooze: () => finishRing("snooze"),
      hush: () => setHushUntil(Date.now() + 30_000),
    }),
    [now, sleepEndsAt, sleepMode, sleepTotal, startSleep, addSleep, stopSleep, alarms, nextAlarm, alarmSupported, addAlarm, updateAlarm, removeAlarm, skipNext, ringing, ringingAlarm, finishRing],
  );

  return <Ctx value={value}>{children}</Ctx>;
}
