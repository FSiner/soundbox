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
  if (hit !== 2) setWindowBusy(true);
  void window.nsWindowPenStart(hit, e.clientX / window.innerWidth, e.clientY * dpr);
  let frame = 0;
  let d: [number, number] = [0, 0];
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    // 펜을 떼고 화면 위에 띄워 둔 채 움직이면(누른 단추 없음) 끌기를 끝낸다: 창이 펜을 따라 내려가지 않게.
    if (ev.buttons === 0) return end(ev);
    d = [Math.round((ev.screenX - sx) * dpr), Math.round((ev.screenY - sy) * dpr)];
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      void window.nsWindowPenHint?.(d[0], d[1]);
    });
  };
  // 창이 펜 밑에서 움직이면 떼는 자리가 이 칸 밖일 수 있다: 창 전체에서 듣는다.
  const end = (ev: Event) => {
    if (ev instanceof PointerEvent && ev.pointerId !== id) return;
    if (frame) cancelAnimationFrame(frame);
    void window.nsWindowPenEnd?.();
    if (hit !== 2) setWindowBusy(false);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", end, true);
    window.removeEventListener("pointercancel", end, true);
    window.removeEventListener("blur", end);
    el.removeEventListener("lostpointercapture", end);
  };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", end, true);
  window.addEventListener("pointercancel", end, true);
  window.addEventListener("blur", end);
  el.addEventListener("lostpointercapture", end);
}

// 창 크기를 바꾸는 동안: 턴테이블의 도는 판 같은 움직임을 잠깐 멈춰 다시 그리는 일을 줄인다.
let busyTimer = 0;
export function setWindowBusy(on: boolean, settleMs = 0) {
  const root = document.documentElement;
  clearTimeout(busyTimer);
  if (on) {
    root.dataset.winbusy = "1";
    if (settleMs) busyTimer = window.setTimeout(() => delete root.dataset.winbusy, settleMs);
  } else {
    delete root.dataset.winbusy;
  }
}
