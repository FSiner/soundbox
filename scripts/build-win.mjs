// Windows 프로그램 만들기: 화면을 빌드해(dist) 엔진 안에 넣고 사운드박스.exe 한 개로 묶는다.
// Windows·macOS·Linux 어디서든 돈다(Go 교차 빌드, cgo 없음). 결과: release/사운드박스.exe (--out 폴더로 바꿀 수 있다).
// 아이콘(desktop/icon.ico)·버전 정보·고해상도 화면 설정은 go-winres 로 exe 안에 넣는다.
// 작업은 임시 폴더에서 해서 desktop/web 의 자리표시 화면은 그대로 둔다.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ensureGo, goEnv } from "./go.mjs";

const WINRES = "github.com/tc-hib/go-winres@v0.3.3";
const exeName = "사운드박스.exe";
const outFlag = process.argv.indexOf("--out");
const outDir = resolve(outFlag > 0 && process.argv[outFlag + 1] ? process.argv[outFlag + 1] : "release");
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const winVersion = [...version.split("."), "0", "0", "0"].slice(0, 4).join(".");

function step(title, cmd, args, opts = {}) {
  console.log(`\n▸ ${title}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(`${title} 단계에서 멈췄어요.`);
}

let stage = "";
try {
  if (!ensureGo()) throw new Error("Go 가 있어야 Windows 프로그램을 만들 수 있어요.");

  step("화면 검사", process.execPath, ["node_modules/typescript/bin/tsc", "-b"]);
  step("화면 빌드", process.execPath, ["node_modules/vite/bin/vite.js", "build"]);

  stage = mkdtempSync(join(tmpdir(), "noraeseorap-win-"));
  for (const f of readdirSync("desktop")) {
    if (/\.go$|^go\.(mod|sum)$|^icon\.ico$/.test(f)) cpSync(join("desktop", f), join(stage, f));
  }
  cpSync("dist", join(stage, "web"), { recursive: true });

  step("아이콘·버전 정보", "go", [
    "run", WINRES, "simply", "--arch", "amd64", "--manifest", "gui", "--icon", "icon.ico",
    "--file-version", winVersion, "--product-version", winVersion,
    "--file-description", "사운드박스", "--product-name", "사운드박스", "--original-filename", exeName,
  ], { cwd: stage, env: goEnv });

  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, exeName);
  step("Windows 프로그램 묶기", "go", [
    "build", "-trimpath", "-buildvcs=false",
    "-ldflags", `-H windowsgui -s -w -X main.appVersion=${version}`,
    "-o", out, ".",
  ], { cwd: stage, env: { ...goEnv, GOOS: "windows", GOARCH: "amd64", CGO_ENABLED: "0" } });

  console.log(`\n✓ ${out} (${(statSync(out).size / 1048576).toFixed(1)}MB, 버전 ${version})`);
} catch (e) {
  console.error(`\n✗ ${e.message}`);
  process.exitCode = 1;
} finally {
  if (stage) rmSync(stage, { recursive: true, force: true });
}
