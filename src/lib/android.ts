// 안드로이드 앱(WebView) 안에서만 있는 기능. 앱이 window.SoundboxAndroid 를 넣어 준다.
// - 잠금화면·알림창 재생 조작: 브라우저의 미디어 세션(navigator.mediaSession) 자리를 앱과 이어 주는 것으로 바꿔 끼운다.
//   그래서 재생 코드(player.tsx)는 PC·휴대폰 브라우저와 똑같이 미디어 세션만 쓰면 된다.
// - 유튜브 앱 「공유」로 들어온 링크: 앱이 들고 있다가 takeShared() 로 한 번 내준다.
// - 상태 표시줄·내비게이션 바 색: 테마가 바뀌면 화면 색에 맞춘다.

type Bridge = {
  media: (json: string) => void;
  takeShared: () => string;
  setBars: (top: string, bottom: string, topLight: boolean) => void;
  openExternal: (url: string) => void;
  updateTools?: () => void;
  /** 다음 알람 시각(ms, 0이면 없음)을 휴대폰 알람 시계에 맡긴다. */
  setAlarm?: (at: number, label: string) => void;
  /** 알람이 울리는 동안 잠금화면 위로 화면을 켜 둔다. */
  ringing?: (on: boolean) => void;
};

declare global {
  interface Window {
    SoundboxAndroid?: Bridge;
    /** 앱이 부른다: 잠금화면·알림·이어폰 단추 */
    nsMediaAction?: (action: string, arg?: number) => boolean;
  }
}

export const androidBridge: Bridge | undefined = typeof window !== "undefined" ? window.SoundboxAndroid : undefined;
export const SHARED_EVENT = "ns:shared";

type State = {
  title: string;
  artist: string;
  album: string;
  artwork: string;
  state: MediaSessionPlaybackState;
  duration: number;
  position: number;
  rate: number;
};

function installMediaShim(bridge: Bridge) {
  const handlers = new Map<string, MediaSessionActionHandler | null>();
  const st: State = { title: "", artist: "", album: "", artwork: "", state: "none", duration: 0, position: 0, rate: 1 };
  let meta: MediaMetadata | null = null;
  let timer = 0;
  // 한 박자에 여러 값이 바뀌므로 묶어서 한 번만 보낸다.
  const push = () => {
    if (timer) return;
    timer = window.setTimeout(() => {
      timer = 0;
      try {
        bridge.media(JSON.stringify(st));
      } catch {
        /* 앱이 아직 준비 전 */
      }
    }, 30);
  };
  const shim = {
    get metadata() {
      return meta;
    },
    set metadata(m: MediaMetadata | null) {
      meta = m;
      st.title = m?.title ?? "";
      st.artist = m?.artist ?? "";
      st.album = m?.album ?? "";
      const src = m?.artwork?.[0]?.src;
      st.artwork = src ? new URL(src, location.href).href : "";
      push();
    },
    get playbackState() {
      return st.state;
    },
    set playbackState(v: MediaSessionPlaybackState) {
      st.state = v;
      push();
    },
    setActionHandler(action: MediaSessionAction, h: MediaSessionActionHandler | null) {
      handlers.set(action, h);
    },
    setPositionState(p?: MediaPositionState) {
      st.duration = p?.duration ?? 0;
      st.position = p?.position ?? 0;
      st.rate = p?.playbackRate ?? 1;
      push();
    },
    setMicrophoneActive() {},
    setCameraActive() {},
  };
  try {
    Object.defineProperty(navigator, "mediaSession", { value: shim, configurable: true });
  } catch {
    return;
  }
  // 안드로이드 WebView 에는 미디어 세션이 없어서 MediaMetadata 도 없다. 재생 코드가 그대로 쓰도록 같은 모양을 넣는다.
  if (typeof window.MediaMetadata === "undefined") {
    class Metadata {
      title: string;
      artist: string;
      album: string;
      artwork: ReadonlyArray<MediaImage>;
      constructor(init: MediaMetadataInit = {}) {
        this.title = init.title ?? "";
        this.artist = init.artist ?? "";
        this.album = init.album ?? "";
        this.artwork = init.artwork ?? [];
      }
    }
    Object.defineProperty(window, "MediaMetadata", { value: Metadata, configurable: true, writable: true });
  }
  window.nsMediaAction = (action, arg) => {
    const h = handlers.get(action);
    if (!h) return false;
    if (action === "seekto") h({ action: "seekto", seekTime: arg ?? 0 } as MediaSessionActionDetails);
    else h({ action } as MediaSessionActionDetails);
    return true;
  };
}

if (androidBridge) {
  installMediaShim(androidBridge);
  document.documentElement.dataset.android = "1";
}

/** 공유로 들어온 링크가 있으면 꺼낸다(한 번만). */
export function takeShared(): string {
  try {
    return androidBridge?.takeShared() ?? "";
  } catch {
    return "";
  }
}

/** 상태 표시줄은 화면 바탕(fog), 아래 내비게이션 바는 재생 바(deck) 색. */
export function syncSystemBars(fog: string, deck: string, dark: boolean) {
  try {
    androidBridge?.setBars(fog, deck, !dark);
  } catch {
    /* 오래된 앱 */
  }
}

export function openExternal(url: string) {
  if (androidBridge) androidBridge.openExternal(url);
  else window.open(url, "_blank", "noopener");
}
