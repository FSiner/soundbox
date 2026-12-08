import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLibrary } from "./library";
import { useListenTracker } from "./listening";
import { dbToGain, eqGains, songGainDb, SoundChain, useSound, volumeWorks } from "./sound";
import { onPc, type Song } from "./types";

type Repeat = "off" | "all" | "one";

type PlayerCtx = {
  current: Song | null;
  playing: boolean;
  time: number;
  duration: number;
  queue: string[];
  index: number;
  label: string;
  shuffle: boolean;
  repeat: Repeat;
  volume: number;
  muted: boolean;
  playList: (ids: string[], startId?: string, label?: string, opts?: { shuffle?: boolean }) => void;
  playNext: (id: string) => void;
  jumpTo: (i: number) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (t: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  release: (songId: string) => void;
  /** 음량에 곱하는 값(0~1). 수면 타이머가 줄이고 알람이 키운다. 저장하지 않는다. */
  setFade: (f: number) => void;
  pause: () => void;
  resume: () => void;
  /** 켜 두면 지금 곡이 끝날 때 멈춘다(수면 타이머 「이 곡 끝나면」). */
  stopAfterSong: boolean;
  setStopAfterSong: (on: boolean) => void;
};

/** 「이 곡 끝나면」으로 멈췄을 때 알린다. */
export const SLEPT_EVENT = "ns:slept";

const Ctx = createContext<PlayerCtx | null>(null);

export function usePlayer() {
  const c = use(Ctx);
  if (!c) throw new Error("PlayerProvider 밖에서 쓰였어요");
  return c;
}

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem("ns.player") || "{}") as Partial<{
      volume: number; muted: boolean; shuffle: boolean; repeat: Repeat; queue: string[]; base: string[]; index: number; label: string;
    }>;
  } catch {
    return {};
  }
})();

function shuffled<T>(list: T[]) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type Fade = { from: HTMLAudioElement; to: HTMLAudioElement; t0: number; len: number };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { songById, lib, notify } = useLibrary();
  // 재생기 둘: 곡 사이를 겹쳐 넘길 때 다음 곡은 쉬고 있던 쪽에서 시작하고, 그쪽이 「지금 재생기」가 된다.
  const [decks] = useState(() => [new Audio(), new Audio()] as const);
  const [audio, setAudio] = useState<HTMLAudioElement>(decks[0]);
  const el = useRef<HTMLAudioElement>(decks[0]);
  const deckSong = useRef<[string, string]>(["", ""]);
  const pendingStart = useRef(new Map<HTMLAudioElement, number>());
  const xf = useRef<Fade | null>(null);
  const xfTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const xfToken = useRef(0);
  const [queue, setQueue] = useState<string[]>(saved.queue ?? []);
  const [base, setBase] = useState<string[]>(saved.base ?? saved.queue ?? []);
  const [index, setIndex] = useState(saved.index ?? -1);
  const [label, setLabel] = useState(saved.label ?? "");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(!!saved.shuffle);
  const [repeat, setRepeat] = useState<Repeat>(saved.repeat ?? "all");
  const [volume, setVol] = useState(saved.volume ?? 0.8);
  const [muted, setMuted] = useState(!!saved.muted);
  const [stopAfterSong, setStopAfterSong] = useState(false);
  const stopAfterRef = useRef(false);
  stopAfterRef.current = stopAfterSong;
  const fade = useRef(1);
  // 곡마다 소리 크기 맞추기(휴대폰은 음량으로 줄이기만, PC는 Web Audio 로)
  const chain = useRef<SoundChain | null>(null);
  const chainTried = useRef(false);
  const sound = useSound();
  const pc = onPc(lib);
  const loadedId = useRef<string>("");
  const wantPlay = useRef(false);

  const currentId = index >= 0 ? queue[index] : undefined;
  const current = (currentId && songById.get(currentId)) || null;

  // 이벤트·타이머에서 늘 최신 값을 쓰도록.
  const live = useRef({ volume, muted, sound, songById, pc });
  live.current = { volume, muted, sound, songById, pc };

  useEffect(() => {
    localStorage.setItem("ns.player", JSON.stringify({ volume, muted, shuffle, repeat, queue, base, index, label }));
  }, [volume, muted, shuffle, repeat, queue, base, index, label]);

  /** 무음 건너뛰기를 켰으면 소리가 처음 나는 곳, 아니면 0. */
  const startOf = useCallback((id: string) => {
    const e = live.current.songById.get(id)?.edges;
    return live.current.sound.skipSilence && e && e[0] >= 0.3 ? Math.max(0, e[0] - 0.05) : 0;
  }, []);

  /** 재생기에 곡을 끼운다. 앞 무음은 파일 정보를 읽는 대로 건너뛴다. */
  const load = useCallback(
    (d: HTMLAudioElement, id: string) => {
      deckSong.current[d === decks[0] ? 0 : 1] = id;
      const s0 = startOf(id);
      if (s0 > 0) pendingStart.current.set(d, s0);
      else pendingStart.current.delete(d);
      // 파일 이름을 붙여 두면 듣는 도중 MP3 로 바뀌어도 처음 열었던 파일을 끝까지 받는다.
      const file = live.current.songById.get(id)?.file;
      d.src = `/media/song/${id}${file ? `?f=${encodeURIComponent(file)}` : ""}`;
      return s0;
    },
    [decks, startOf],
  );

  const restart = useCallback(() => {
    const d = el.current;
    d.currentTime = startOf(deckSong.current[d === decks[0] ? 0 : 1]);
    void d.play();
  }, [decks, startOf]);

  // 두 재생기의 실제 음량: 사용자 음량 × 수면 타이머 × 곡마다 맞춤 × 겹쳐 넘기기.
  const finishFadeRef = useRef<() => void>(() => {});
  const applyVol = useCallback(() => {
    const { volume: v, muted: m, sound: s, songById: byId } = live.current;
    const x = xf.current;
    const p = x ? clamp01((performance.now() - x.t0) / (x.len * 1000)) : 1;
    decks.forEach((d, i) => {
      const mix = x ? (d === x.to ? Math.sin((p * Math.PI) / 2) : d === x.from ? Math.cos((p * Math.PI) / 2) : 0) : d === el.current ? 1 : 0;
      const song = byId.get(deckSong.current[i]);
      d.muted = m;
      if (chain.current) {
        chain.current.setDeck(i, (s.normalize ? dbToGain(songGainDb(song, true)) : 1) * mix);
        d.volume = clamp01(v * fade.current);
      } else {
        d.volume = clamp01(v * fade.current * (s.normalize ? Math.min(1, dbToGain(songGainDb(song, false))) : 1) * mix);
      }
    });
    if (x && p >= 1) finishFadeRef.current();
  }, [decks]);

  /** 겹쳐 넘기기를 끝낸다: 앞 곡을 멈추고 비운다. 사용자가 무엇을 누르면 바로 끝낸다. */
  const finishFade = useCallback(() => {
    xfToken.current++;
    if (xfTimer.current) clearInterval(xfTimer.current);
    xfTimer.current = null;
    const x = xf.current;
    if (!x) return;
    xf.current = null;
    x.from.pause();
    x.from.removeAttribute("src");
    x.from.load();
    deckSong.current[x.from === decks[0] ? 0 : 1] = "";
    applyVol();
  }, [decks, applyVol]);
  finishFadeRef.current = finishFade;

  useEffect(() => {
    applyVol();
  }, [applyVol, volume, muted]);

  // 소리 설정이나 곡이 바뀌면 크기 맞춤·이퀄라이저를 다시 건다.
  const [chainOn, setChainOn] = useState(false);
  useEffect(() => {
    chain.current?.setEq(eqGains(sound));
    applyVol();
  }, [applyVol, current?.id, current?.loudness, sound, chainOn]);

  // 보관함에서 지워진 곡은 대기열에서도 뺀다.
  useEffect(() => {
    if (!lib) return;
    const alive = (ids: string[]) => ids.filter(id => songById.has(id));
    setQueue(q => {
      const nq = alive(q);
      if (nq.length === q.length) return q;
      const cur = q[index];
      setIndex(cur && nq.includes(cur) ? nq.indexOf(cur) : Math.min(index, nq.length - 1));
      return nq;
    });
    setBase(b => alive(b));
  }, [lib, songById]); // eslint-disable-line react-hooks/exhaustive-deps

  // 지금 곡이 바뀌면 소리 파일을 바꿔 끼운다.
  useEffect(() => {
    if (!current) {
      if (loadedId.current) {
        finishFade();
        el.current.pause();
        el.current.removeAttribute("src");
        el.current.load();
        loadedId.current = "";
      }
      return;
    }
    if (loadedId.current === current.id) return;
    finishFade();
    loadedId.current = current.id;
    setTime(load(el.current, current.id));
    setDuration(current.duration || 0);
    applyVol();
    if (wantPlay.current) el.current.play().catch(() => setPlaying(false));
  }, [current, load, finishFade, applyVol]);

  /** 저절로 넘어갈 때 다음 곡 자리. 멈춰야 하면 -1. */
  const autoNext = () => {
    if (!queue.length || stopAfterRef.current || repeat === "one") return -1;
    let ni = index + 1;
    if (ni >= queue.length) {
      if (repeat === "off") return -1;
      ni = 0;
    }
    return ni;
  };

  const step = useCallback(
    (dir: 1 | -1, auto = false) => {
      if (!queue.length) return;
      finishFade();
      const audio = el.current;
      if (auto && stopAfterRef.current) {
        stopAfterRef.current = false;
        setStopAfterSong(false);
        wantPlay.current = false;
        audio.pause();
        setPlaying(false);
        window.dispatchEvent(new Event(SLEPT_EVENT));
        return;
      }
      if (auto && repeat === "one") return restart();
      let ni = index + dir;
      if (ni >= queue.length) {
        if (repeat === "off" && auto) {
          wantPlay.current = false;
          audio.pause();
          setPlaying(false);
          audio.currentTime = 0;
          return;
        }
        ni = 0;
      }
      if (ni < 0) ni = repeat === "off" ? 0 : queue.length - 1;
      wantPlay.current = true;
      if (ni === index) return restart();
      // 다음 곡은 화면이 다시 그려지기를 기다리지 않고 이 자리에서 끼워 튼다: 휴대폰 잠금화면에서도 곡 사이가 끊기지 않게.
      const nextId = queue[ni];
      if (nextId && nextId !== loadedId.current) {
        loadedId.current = nextId;
        setTime(load(audio, nextId));
        applyVol();
        audio.play().catch(() => setPlaying(false));
        setDuration(songById.get(nextId)?.duration || 0);
      }
      setIndex(ni);
    },
    [queue, index, repeat, songById, finishFade, restart, load, applyVol],
  );

  /** 지금 곡 끝 무렵: 다음 곡을 쉬던 재생기에서 작게 시작해 서로 크기를 바꾼다. */
  const startCrossfade = (len: number) => {
    const ni = autoNext();
    const nextId = ni >= 0 ? queue[ni] : undefined;
    const song = nextId ? songById.get(nextId) : undefined;
    if (!nextId || !song || song.missing || nextId === loadedId.current) return false;
    const from = el.current;
    const to = from === decks[0] ? decks[1] : decks[0];
    const token = ++xfToken.current;
    const s0 = load(to, nextId);
    applyVol(); // 쉬던 재생기는 소리 0 에서 시작
    to.play().then(
      () => {
        if (token !== xfToken.current || el.current !== from) {
          to.pause();
          return;
        }
        xf.current = { from, to, t0: performance.now(), len };
        el.current = to;
        loadedId.current = nextId;
        setAudio(to);
        setIndex(ni);
        setTime(s0);
        setDuration(song.duration || 0);
        applyVol();
        xfTimer.current = setInterval(applyVol, 50);
      },
      () => {
        // 이 기기가 막으면 겹치지 않고 곡이 끝날 때 넘어간다.
        if (token === xfToken.current) xfToken.current++;
        to.removeAttribute("src");
        deckSong.current[to === decks[0] ? 0 : 1] = "";
        xfBlocked.current = loadedId.current;
      },
    );
    return true;
  };
  const xfBlocked = useRef("");
  const xfPending = useRef("");

  /** 재생 위치마다: 겹쳐 넘기기를 시작하거나, 끝 무음에 닿으면 다음 곡으로. */
  const onTick = () => {
    const audio = el.current;
    const id = loadedId.current;
    if (xf.current || audio.paused || !id) return;
    const song = songById.get(id);
    const { sound: s } = live.current;
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : song?.duration || 0;
    if (!dur) return;
    const e = s.skipSilence ? song?.edges : undefined;
    const end = e && e[1] > 0 ? Math.min(e[1], dur) : dur;
    const left = end - audio.currentTime;
    const canFade =
      s.crossfade > 0 && volumeWorks && (live.current.pc || document.visibilityState === "visible") &&
      end - startOf(id) > s.crossfade * 3 && xfBlocked.current !== id && xfPending.current !== id;
    if (canFade && left <= s.crossfade && left > 0.4) {
      xfPending.current = id;
      if (startCrossfade(Math.max(1, left))) return;
    }
    if (end < dur - 0.5 && left <= 0.05) stepRef.current(1, true);
  };
  const tickRef = useRef(onTick);
  tickRef.current = onTick;

  const pcRef = useRef(pc);
  pcRef.current = pc;
  const stepRef = useRef(step);
  stepRef.current = step;

  // 앞 무음 건너뛰기: 파일 정보를 읽으면 소리가 나는 곳으로 옮긴다.
  useEffect(() => {
    const offs = decks.map(d => {
      const fn = () => {
        const s0 = pendingStart.current.get(d);
        pendingStart.current.delete(d);
        if (s0 && d.currentTime < s0) d.currentTime = s0;
      };
      d.addEventListener("loadedmetadata", fn);
      return () => d.removeEventListener("loadedmetadata", fn);
    });
    return () => offs.forEach(f => f());
  }, [decks]);

  useEffect(() => {
    const on = (ev: string, fn: () => void) => {
      const h = () => {
        if (audio === el.current) fn();
      };
      audio.addEventListener(ev, h);
      return () => audio.removeEventListener(ev, h);
    };
    const offs = [
      on("timeupdate", () => {
        setTime(audio.currentTime);
        tickRef.current();
      }),
      on("durationchange", () => Number.isFinite(audio.duration) && setDuration(audio.duration)),
      on("play", () => {
        setPlaying(true);
        chain.current?.resume();
        if (pcRef.current && !chainTried.current) {
          chainTried.current = true;
          void SoundChain.attach([...decks]).then(c => {
            if (!c) return void (chainTried.current = false);
            chain.current = c;
            setChainOn(true);
          });
        }
      }),
      on("playing", () => setPlaying(true)),
      on("pause", () => setPlaying(false)),
      on("ended", () => stepRef.current(1, true)),
      on("error", () => {
        if (!audio.getAttribute("src")) return;
        setPlaying(false);
        notify("이 노래 파일을 열지 못했어요. 파일이 옮겨졌거나 지워졌는지 확인해 주세요.", "error");
      }),
    ];
    if (!audio.paused) setPlaying(true);
    return () => offs.forEach(f => f());
  }, [audio, decks, notify]);

  const playList = useCallback<PlayerCtx["playList"]>(
    (ids, startId, lbl = "", opts) => {
      const playable = ids.filter(id => !songById.get(id)?.missing);
      if (!playable.length) {
        notify("재생할 수 있는 노래가 없어요.", "error");
        return;
      }
      finishFade();
      const useShuffle = opts?.shuffle ?? shuffle;
      if (opts?.shuffle !== undefined) setShuffle(opts.shuffle);
      const first = startId && playable.includes(startId) ? startId : useShuffle ? undefined : playable[0];
      let order = useShuffle ? shuffled(playable) : playable;
      if (useShuffle && first) order = [first, ...order.filter(id => id !== first)];
      setBase(playable);
      setQueue(order);
      setLabel(lbl);
      wantPlay.current = true;
      const ni = first ? order.indexOf(first) : 0;
      if (order[ni] === loadedId.current) restart();
      setIndex(ni);
    },
    [songById, shuffle, notify, finishFade, restart],
  );

  const value = useMemo<PlayerCtx>(
    () => ({
      current, playing, time, duration, queue, index, label, shuffle, repeat, volume, muted, playList,
      toggle: () => {
        if (!current) return;
        finishFade();
        const a = el.current;
        if (a.paused) {
          wantPlay.current = true;
          a.play().catch(() => notify("재생하지 못했어요.", "error"));
        } else {
          wantPlay.current = false;
          a.pause();
        }
      },
      next: () => step(1),
      prev: () => {
        const a = el.current;
        if (a.currentTime > startOf(loadedId.current) + 3) {
          finishFade();
          a.currentTime = startOf(loadedId.current);
        } else step(-1);
      },
      seek: t => {
        finishFade();
        xfPending.current = "";
        el.current.currentTime = t;
        setTime(t);
      },
      setVolume: v => {
        setVol(v);
        if (v > 0) setMuted(false);
      },
      toggleMute: () => setMuted(m => !m),
      toggleShuffle: () => {
        const on = !shuffle;
        setShuffle(on);
        const cur = queue[index];
        if (!cur) return;
        const order = on ? [cur, ...shuffled(base.filter(id => id !== cur))] : base;
        setQueue(order);
        setIndex(order.indexOf(cur));
      },
      cycleRepeat: () => setRepeat(r => (r === "all" ? "one" : r === "one" ? "off" : "all")),
      // 지금 곡 바로 뒤에 끼워 넣는다. 아무것도 안 듣고 있으면 바로 튼다.
      playNext: id => {
        if (songById.get(id)?.missing) return;
        if (!current) return playList([id], id, "다음에 재생");
        if (id === current.id) return;
        const rest = queue.filter(x => x !== id);
        const at = rest.indexOf(current.id) + 1;
        rest.splice(at, 0, id);
        setQueue(rest);
        setIndex(at - 1);
        setBase(b => (b.includes(id) ? b : [...b, id]));
      },
      jumpTo: i => {
        if (i < 0 || i >= queue.length) return;
        finishFade();
        wantPlay.current = true;
        if (i === index) restart();
        else setIndex(i);
      },
      release: songId => {
        if (deckSong.current.includes(songId)) finishFade();
        if (loadedId.current !== songId) return;
        wantPlay.current = false;
        const a = el.current;
        a.pause();
        a.removeAttribute("src");
        a.load();
        loadedId.current = "";
        setIndex(-1);
      },
      setFade: f => {
        fade.current = clamp01(f);
        applyVol();
      },
      pause: () => {
        wantPlay.current = false;
        finishFade();
        el.current.pause();
      },
      resume: () => {
        if (!current) return;
        wantPlay.current = true;
        el.current.play().catch(() => setPlaying(false));
      },
      stopAfterSong,
      setStopAfterSong,
    }),
    [current, playing, time, duration, queue, base, index, label, shuffle, repeat, volume, muted, playList, step, notify, songById, stopAfterSong, finishFade, restart, startOf, applyVol],
  );

  // 미디어 키·Windows 재생 알림·휴대폰 잠금화면과 연결. 처리기는 한 번만 달고, 늘 최신 동작을 부른다.
  const actions = useRef(value);
  actions.current = value;
  useEffect(() => {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const set = (a: MediaSessionAction, h: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(a, h);
      } catch {
        /* 이 브라우저에는 없는 동작 */
      }
    };
    set("play", () => el.current.paused && actions.current.toggle());
    set("pause", () => !el.current.paused && actions.current.toggle());
    set("previoustrack", () => actions.current.prev());
    set("nexttrack", () => actions.current.next());
    set("seekto", d => d.seekTime !== undefined && actions.current.seek(d.seekTime));
  }, []);

  useEffect(() => {
    const ms = navigator.mediaSession;
    if (!ms) return;
    ms.metadata = current
      ? new MediaMetadata({
          title: current.title,
          artist: current.artist,
          album: label || "사운드박스",
          artwork: current.hasCover ? [{ src: `/media/cover/${current.id}`, sizes: "480x360", type: "image/jpeg" }] : [],
        })
      : null;
  }, [current, label]);

  useEffect(() => {
    if (navigator.mediaSession) navigator.mediaSession.playbackState = current ? (playing ? "playing" : "paused") : "none";
  }, [current, playing]);

  // 잠금화면의 진행 막대: 곡이 바뀌거나 멈추거나 옮길 때 위치를 알려 준다.
  useEffect(() => {
    const ms = navigator.mediaSession;
    if (!ms?.setPositionState) return;
    const sync = () => {
      const d = audio.duration;
      if (!Number.isFinite(d) || d <= 0) return;
      try {
        ms.setPositionState({ duration: d, position: Math.min(audio.currentTime, d), playbackRate: audio.playbackRate || 1 });
      } catch {
        /* 위치를 못 알리면 막대만 안 보인다 */
      }
    };
    const evs = ["loadedmetadata", "durationchange", "play", "pause", "seeked", "ratechange"];
    evs.forEach(e => audio.addEventListener(e, sync));
    return () => evs.forEach(e => audio.removeEventListener(e, sync));
  }, [audio]);

  useListenTracker(audio, current?.id ?? null);

  // 휴대폰 연결이 끊겨 보관함 화면이 내려가면 소리도 멈춘다.
  useEffect(() => () => decks.forEach(d => d.pause()), [decks]);

  return <Ctx value={value}>{children}</Ctx>;
}
