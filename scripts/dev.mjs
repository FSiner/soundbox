// 미리보기: 화면(vite, 5173)을 바로 띄우고, 사운드박스 엔진(desktop/, Go)을 개발 모드로 127.0.0.1:8090 에 함께 띄운다.
// vite 는 /api·/media 를 엔진으로 넘긴다(vite.config.ts). Go 가 없으면 scripts/go.mjs 가 ~/.cache/go 에 한 번 받아 둔다.
// 개발용 보관함·변환 도구는 ~/.cache/noraeseorap 에 쌓인다(프로젝트 밖). 한쪽이 죽어도 다른 쪽은 유지한다.
import { spawn } from "node:child_process";
import { ensureGo, goEnv } from "./go.mjs";

const procs = [];
const run = (cmd, args, opts = {}) => {
  const p = spawn(cmd, args, { stdio: "inherit", env: goEnv, ...opts });
  procs.push(p);
  return p;
};

run(process.execPath, ["node_modules/vite/bin/vite.js", "--strictPort"]);

async function engineUp() {
  try {
    const r = await fetch("http://127.0.0.1:8090/api/health", { signal: AbortSignal.timeout(1500) });
    return (await r.json()).app === "noraeseorap";
  } catch {
    return false;
  }
}

if (await engineUp()) {
  console.log("[dev] 엔진이 이미 8090 에서 돌고 있어요");
} else if (ensureGo()) {
  run("go", ["run", ".", "-dev", "-addr", "127.0.0.1:8090"], { cwd: "desktop" });
} else {
  console.error("[dev] Go 를 준비하지 못해 엔진 없이 화면만 띄워요");
}

const stop = () => {
  for (const p of procs) p.kill("SIGTERM");
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
