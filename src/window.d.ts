// Windows 프로그램 창이 화면에 넣어 주는 기능. 미리보기·휴대폰·브라우저에는 없다.
interface Window {
  nsNativeDrag?: boolean;
  nsWindowTheme?: (caption: string, text: string, border: string, dark: boolean) => Promise<void>;
  nsWindowDrag?: (hit: number) => Promise<void>;
  nsWindowCmd?: (cmd: "min" | "max" | "close") => Promise<boolean>;
  nsWindowState?: () => Promise<boolean>;
  nsWindowPenStart?: (hit: number, ratioX: number, offsetY: number) => Promise<void>;
  nsWindowPenEnd?: () => Promise<void>;
  nsWindowPenHint?: (dx: number, dy: number) => Promise<void>;
}
