import { useEffect } from "react";
import { api } from "./api";

// 들은 시간 기록: 소리가 실제로 흘러간 만큼(건너뛴 구간·멈춘 시간은 빼고) 모았다가 30초마다 보관함 엔진에 보낸다.
// 날짜·시간대는 이 기기의 시계로 정한다.

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const monthKey = (d: Date) => dayKey(d).slice(0, 7);

type Pending = { day: string; hour: number; songId: string; seconds: number };

export function useListenTracker(audio: HTMLAudioElement, songId: string | null) {
  useEffect(() => {
    if (!songId) return;
    let last = audio.currentTime;
    let pend: Pending | null = null;

    const flush = (leaving = false) => {
      const p = pend;
      pend = null;
      if (!p || p.seconds < 1) return;
      const body = { day: p.day, hour: p.hour, songId: p.songId, seconds: Math.round(p.seconds * 10) / 10 };
      if (leaving) {
        void fetch("/api/listen", {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json", "X-Noraeseorap": "1" },
          body: JSON.stringify(body),
        }).catch(() => {});
      } else void api("/api/listen", { method: "POST", body }).catch(() => {});
    };

    const onTime = () => {
      const t = audio.currentTime;
      const d = t - last;
      last = t;
      if (audio.paused || d <= 0 || d > 2) return;
      const now = new Date();
      const day = dayKey(now);
      const hour = now.getHours();
      if (pend && (pend.day !== day || pend.hour !== hour)) flush();
      if (!pend) pend = { day, hour, songId, seconds: 0 };
      pend.seconds += d / (audio.playbackRate || 1);
      if (pend.seconds >= 30) flush();
    };
    const onSeek = () => {
      last = audio.currentTime;
    };
    const onStop = () => flush();
    const onHide = () => document.visibilityState === "hidden" && flush(true);
    const onLeave = () => flush(true);

    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("seeking", onSeek);
    audio.addEventListener("loadstart", onSeek);
    audio.addEventListener("pause", onStop);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onLeave);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("seeking", onSeek);
      audio.removeEventListener("loadstart", onSeek);
      audio.removeEventListener("pause", onStop);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onLeave);
      flush();
    };
  }, [audio, songId]);
}
