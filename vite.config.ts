import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// 미리보기는 샌드박스 밖에서 열린다: 0.0.0.0 에 붙고 모든 호스트를 받는다.
// /api 와 /media 는 같은 샌드박스에서 도는 사운드박스 엔진(desktop/, 8090)으로 넘긴다.
// Windows 프로그램에서는 같은 엔진이 빌드된 화면(dist → desktop/web)을 직접 내보낸다.
const engine = "http://127.0.0.1:8090";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
    proxy: { "/api": engine, "/media": engine },
  },
  build: { chunkSizeWarningLimit: 1500 },
});
