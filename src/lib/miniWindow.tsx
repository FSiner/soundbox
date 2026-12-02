import { onPc } from "./types";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";
import { useLibrary } from "./library";

// 작은 창: PC 창을 화면 구석의 작은 「지금 재생 중」 창으로 줄인다. 휴대폰에서는 쓰지 않는다.
type MiniCtx = { mini: boolean; available: boolean; setMini: (on: boolean) => void };
type WinState = { mini: boolean; supported: boolean };

const Ctx = createContext<MiniCtx | null>(null);

export function useMiniWindow() {
  const c = use(Ctx);
  if (!c) throw new Error("MiniWindowProvider 밖에서 쓰였어요");
  return c;
}

export function MiniWindowProvider({ children }: { children: ReactNode }) {
  const { lib, notify } = useLibrary();
  const available = onPc(lib);
  const [mini, setMiniState] = useState(false);

  // 창이 작은 채로 화면만 새로 열렸으면 작은 화면으로 이어서 보여 준다.
  useEffect(() => {
    if (!available) return;
    api<WinState>("/api/window")
      .then(w => setMiniState(w.mini))
      .catch(() => {});
  }, [available]);

  const setMini = useCallback(
    (on: boolean) => {
      setMiniState(on);
      void api<WinState>("/api/window", { method: "POST", body: { mini: on } }).catch(e => {
        setMiniState(false);
        notify((e as Error).message, "error");
      });
    },
    [notify],
  );

  const value = useMemo(() => ({ mini: available && mini, available, setMini }), [available, mini, setMini]);
  return <Ctx value={value}>{children}</Ctx>;
}
