import { useEffect, useRef } from "react";
import { usePlayer } from "./player";

// 텍스트를 쓰는 칸이 아니면 Space 로 재생·일시정지, ←/→ 로 5초 이동.
export function useShortcuts() {
  const p = usePlayer();
  const ref = useRef(p);
  ref.current = p;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest("textarea, select, [contenteditable=true], [role=dialog], [role=menu]")) return;
      if (t instanceof HTMLInputElement && !["checkbox", "radio"].includes(t.type)) return;
      if (t.closest("button, a") && !t.closest("[data-song-row]")) return;
      const cur = ref.current;
      if (e.code === "Space") {
        e.preventDefault();
        cur.toggle();
      } else if (e.key === "ArrowRight" && cur.current) {
        e.preventDefault();
        cur.seek(Math.min(cur.time + 5, cur.duration || cur.time + 5));
      } else if (e.key === "ArrowLeft" && cur.current) {
        e.preventDefault();
        cur.seek(Math.max(cur.time - 5, 0));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
