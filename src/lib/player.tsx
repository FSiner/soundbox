import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLibrary } from "./library";
import { useListenTracker } from "./listening";
import { dbToGain, eqGains, songGainDb, SoundChain, useSound } from "./sound";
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

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { songById, lib, notify } = useLibrary();
  const [audio] = useState(() => new Audio());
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
  const norm = useRef(1);
  const chain = useRef<SoundChain | null>(null);
  const chainTried = useRef(false);
  const sound = useSound();
  const pc = onPc(lib);
  const loadedId = useRef<string>("");
  const wantPlay = useRef(false);

  const currentId = index >= 0 ? queue[index] : undefined;
  const current = (currentId && songById.get(currentId)) || null;

  useEffect(() => {
    localStorage.setItem("ns.player", JSON.stringify({ volume, muted, shuffle, repeat, queue, base, index, label }));
  }, [volume, muted, shuffle, repeat, queue, base, index, label]);

  useEffect(() => {
    audio.volume = Math.max(0, Math.min(1, volume * fade.current * norm.current));
    audio.muted = muted;
  }, [audio, volume, muted]);

  // 소리 설정이나 곡이 바뀌면 크기 맞춤·이퀄라이저를 다시 건다.
  const [chainOn, setChainOn] = useState(false);
  useEffect(() => {
    if (chain.current) {
      chain.current.apply(sound.normalize ? songGainDb(current, true) : 0, eqGains(sound));
      norm.current = 1;
    } else {
      norm.current = sound.normalize ? Math.min(1, dbToGain(songGainDb(current, false))) : 1;
    }
    audio.volume = Math.max(0, Math.min(1, volume * fade.current * norm.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio, current?.id, current?.loudness, sound, chainOn]);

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
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        loadedId.current = "";
      }
      return;
    }
    if (loadedId.current === current.id) return;
    loadedId.current = current.id;
    audio.src = `/media/song/${current.id}`;
    setTime(0);
    setDuration(current.duration || 0);
    if (wantPlay.current) audio.play().catch(() => setPlaying(false));
  }, [audio, current]);

  const step = useCallback(
    (dir: 1 | -1, auto = false) => {
      if (!queue.length) return;
      if (auto && stopAfterRef.current) {
        stopAfterRef.current = false;
        setStopAfterSong(false);
        wantPlay.current = false;
        setPlaying(false);
        window.dispatchEvent(new Event(SLEPT_EVENT));
        return;
      }
      if (auto && repeat === "one") {
        audio.currentTime = 0;
        void audio.play();
        return;
      }
      let ni = index + dir;
      if (ni >= queue.length) {
        if (repeat === "off" && auto) {
          wantPlay.current = false;
          setPlaying(false);
          audio.currentTime = 0;
          return;
        }
        ni = 0;
      }
      if (ni < 0) ni = repeat === "off" ? 0 : queue.length - 1;
      wantPlay.current = true;
      if (ni === index) {
        audio.currentTime = 0;
        void audio.play();
        return;
      }
      // 다음 곡은 화면이 다시 그려지기를 기다리지 않고 이 자리에서 끼워 튼다: 휴대폰 잠금화면에서도 곡 사이가 끊기지 않게.
      const nextId = queue[ni];
      if (nextId && nextId !== loadedId.current) {
        loadedId.current = nextId;
        audio.src = `/media/song/${nextId}`;
        audio.play().catch(() => setPlaying(false));
        setTime(0);
        setDuration(songById.get(nextId)?.duration || 0);
      }
      setIndex(ni);
    },
    [audio, queue, index, repeat, songById],
  );

  const pcRef = useRef(pc);
  pcRef.current = pc;
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    const on = (ev: string, fn: () => void) => {
      audio.addEventListener(ev, fn);
      return () => audio.removeEventListener(ev, fn);
    };
    const offs = [
      on("timeupdate", () => setTime(audio.currentTime)),
      on("durationchange", () => Number.isFinite(audio.duration) && setDuration(audio.duration)),
      on("play", () => {
        setPlaying(true);
        chain.current?.resume();
        if (pcRef.current && !chainTried.current) {
          chainTried.current = true;
          void SoundChain.attach(audio).then(c => {
            if (!c) return void (chainTried.current = false);
            chain.current = c;
            setChainOn(true);
          });
        }
      }),
      on("pause", () => setPlaying(false)),
      on("ended", () => stepRef.current(1, true)),
      on("error", () => {
        if (!audio.getAttribute("src")) return;
        setPlaying(false);
        notify("이 노래 파일을 열지 못했어요. 파일이 옮겨졌거나 지워졌는지 확인해 주세요.", "error");
      }),
    ];
    return () => offs.forEach(f => f());
  }, [audio, notify]);

  const playList = useCallback<PlayerCtx["playList"]>(
    (ids, startId, lbl = "", opts) => {
      const playable = ids.filter(id => !songById.get(id)?.missing);
      if (!playable.length) {
        notify("재생할 수 있는 노래가 없어요.", "error");
        return;
      }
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
      if (order[ni] === loadedId.current) {
        audio.currentTime = 0;
        void audio.play();
      }
      setIndex(ni);
    },
    [audio, songById, shuffle, notify],
  );

  const value = useMemo<PlayerCtx>(
    () => ({
      current, playing, time, duration, queue, index, label, shuffle, repeat, volume, muted, playList,
      toggle: () => {
        if (!current) return;
        if (audio.paused) {
          wantPlay.current = true;
          audio.play().catch(() => notify("재생하지 못했어요.", "error"));
        } else {
          wantPlay.current = false;
          audio.pause();
        }
      },
      next: () => step(1),
      prev: () => (audio.currentTime > 3 ? (audio.currentTime = 0) : step(-1)),
      seek: t => {
        audio.currentTime = t;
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
        wantPlay.current = true;
        if (i === index) {
          audio.currentTime = 0;
          void audio.play();
        } else setIndex(i);
      },
      release: songId => {
        if (loadedId.current !== songId) return;
        wantPlay.current = false;
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        loadedId.current = "";
        setIndex(-1);
      },
      setFade: f => {
        fade.current = Math.max(0, Math.min(1, f));
        audio.volume = Math.max(0, Math.min(1, volume * fade.current * norm.current));
      },
      pause: () => {
        wantPlay.current = false;
        audio.pause();
      },
      resume: () => {
        if (!current) return;
        wantPlay.current = true;
        audio.play().catch(() => setPlaying(false));
      },
      stopAfterSong,
      setStopAfterSong,
    }),
    [audio, current, playing, time, duration, queue, base, index, label, shuffle, repeat, volume, muted, playList, step, notify, songById, stopAfterSong],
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
    set("play", () => audio.paused && actions.current.toggle());
    set("pause", () => !audio.paused && actions.current.toggle());
    set("previoustrack", () => actions.current.prev());
    set("nexttrack", () => actions.current.next());
    set("seekto", d => d.seekTime !== undefined && actions.current.seek(d.seekTime));
  }, [audio]);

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
  useEffect(() => () => audio.pause(), [audio]);

  return <Ctx value={value}>{children}</Ctx>;
}
