import { onPc } from "./types";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";
import { useLibrary } from "./library";

// 작은 창: PC 창을 화면 구석의 작은 「지금 재생 중」 창으로 줄인다. 휴대폰에서는 쓰지 않는다.
// 모양은 두 가지: 기본(가로로 긴 막대)과 턴테이블(3D 턴테이블이 도는 네모난 창). 고른 모양은 이 PC에 기억한다.
export type MiniStyle = "classic" | "turntable";
type MiniCtx = { mini: boolean; available: boolean; style: MiniStyle; setMini: (on: boolean) => void; setStyle: (s: MiniStyle) => void };
type WinState = { mini: boolean; supported: boolean };

const KEY = "ns.miniStyle";
const Ctx = createContext<MiniCtx | null>(null);

export function useMiniWindow() {
  const c = use(Ctx);
  if (!c) throw new Error("MiniWindowProvider 밖에서 쓰였어요");
  return c;
}

const savedStyle = (): MiniStyle => (localStorage.getItem(KEY) === "turntable" ? "turntable" : "classic");

export function MiniWindowProvider({ children }: { children: ReactNode }) {
  const { lib, notify } = useLibrary();
  const available = onPc(lib);
  const [mini, setMiniState] = useState(false);
  const [style, setStyleState] = useState<MiniStyle>(savedStyle);

  // 창이 작은 채로 화면만 새로 열렸으면 작은 화면으로 이어서 보여 준다.
  useEffect(() => {
    if (!available) return;
    api<WinState>("/api/window")
      .then(w => setMiniState(w.mini))
      .catch(() => {});
  }, [available]);

  const send = useCallback(
    (on: boolean, s: MiniStyle) =>
      void api<WinState>("/api/window", { method: "POST", body: { mini: on, style: s } }).catch(e => {
        setMiniState(false);
        notify((e as Error).message, "error");
      }),
    [notify],
  );

  const setMini = useCallback(
    (on: boolean) => {
      setMiniState(on);
      send(on, savedStyle());
    },
    [send],
  );

  // 작은 창이 떠 있는 동안 모양을 바꾸면 창 크기도 그 모양에 맞게 바꾼다.
  const setStyle = useCallback(
    (s: MiniStyle) => {
      localStorage.setItem(KEY, s);
      setStyleState(s);
      if (mini) send(true, s);
    },
    [mini, send],
  );

  const value = useMemo(() => ({ mini: available && mini, available, style, setMini, setStyle }), [available, mini, style, setMini, setStyle]);
  return <Ctx value={value}>{children}</Ctx>;
}
