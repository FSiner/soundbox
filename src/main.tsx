import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { routes } from "./routes";
import "./styles.css";
import "./lib/android";
import { applyTheme } from "./lib/theme";

applyTheme();

// PC 프로그램 창: S펜·터치로 글자 칸을 누르면 Windows 화면 키보드(필기 창)가 뜨는데, 그때 화면이 줄어든 채 남아
// 창 전체가 스크롤되는 일이 있었다. 키보드가 화면 위에 덮이게만 하고(화면 크기는 그대로), 두 손가락 확대·끌어서 넘기기도 막는다.
if (window.nsWindowCmd) {
  document.documentElement.classList.add("pc-shell");
  const vk = (navigator as Navigator & { virtualKeyboard?: { overlaysContent: boolean } }).virtualKeyboard;
  if (vk) vk.overlaysContent = true;
}

const router = createBrowserRouter(routes);
// The BAZE preview reads the app's pages from here. Keep this line; add pages in routes.tsx.
(window as any).__baze = { ...(window as any).__baze, routes: router.routes };

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
