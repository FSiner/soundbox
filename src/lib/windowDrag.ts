import type { PointerEvent as ReactPointerEvent } from "react";

// PC 창 끌기·크기 바꾸기. hit: 2 = 옮기기, 10~17 = 가장자리(Windows 의 HT 번호).
// 마우스는 Windows 에 맡기고(스냅도 된다), 펜·터치는 Windows 끌기가 바로 끝나 버려서 프로그램이 펜 끝을 따라 직접 옮긴다.
// 화면은 시작과 끝만 알린다. 이동량은 펜이 커서를 못 움직이는 기기를 위한 예비다.
export const canMoveWindow = typeof window !== "undefined" && !!window.nsWindowDrag;
// Windows 가 직접 끌어 주는 제목 줄 영역(app-region)을 쓸 수 있으면 그 칸에 이 class 를 붙인다. 그 안에서는 화면이 누름을 받지 않는다.
export const dragRegion = typeof window !== "undefined" && window.nsNativeDrag ? "app-drag" : "";

export function startWindowDrag(e: ReactPointerEvent, hit: number) {
  if (!canMoveWindow) return;
  if (e.pointerType === "mouse") {
    if (e.button !== 0) return;
    e.preventDefault();
    void window.nsWindowDrag?.(hit);
    return;
  }
  if (!window.nsWindowPenStart || !window.nsWindowPenEnd) return;
  e.preventDefault();
  const el = e.currentTarget as HTMLElement;
  const id = e.pointerId;
  const dpr = window.devicePixelRatio || 1;
  const sx = e.screenX;
  const sy = e.screenY;
  try {
    el.setPointerCapture(id);
  } catch {
    /* 이미 놓았으면 그대로 */
  }
  void window.nsWindowPenStart(hit, e.clientX / window.innerWidth, e.clientY * dpr);
  let frame = 0;
  let d: [number, number] = [0, 0];
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    d = [Math.round((ev.screenX - sx) * dpr), Math.round((ev.screenY - sy) * dpr)];
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      void window.nsWindowPenHint?.(d[0], d[1]);
    });
  };
  const end = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    if (frame) cancelAnimationFrame(frame);
    void window.nsWindowPenEnd?.();
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", end);
    el.removeEventListener("pointercancel", end);
    el.removeEventListener("lostpointercapture", end);
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("lostpointercapture", end);
}
