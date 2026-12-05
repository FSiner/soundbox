// 안드로이드 앱 재료 만들기: 화면을 빌드해(dist) 엔진 안에 넣고, 휴대폰(arm64)용 엔진을
// android/app/src/main/jniLibs/arm64-v8a/libsoundbox.so 로 둔다. 그다음 android/ 에서 Gradle 이 APK 로 묶는다
// (GitHub 의 .github/workflows/android.yml). 작업은 임시 폴더에서 해서 desktop/web 의 자리표시 화면은 그대로 둔다.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ensureGo, goEnv } from "./go.mjs";

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const outDir = resolve("android/app/src/main/jniLibs/arm64-v8a");

function step(title, cmd, args, opts = {}) {
  console.log(`\n▸ ${title}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(`${title} 단계에서 멈췄어요.`);
}

let stage = "";
try {
  if (!ensureGo()) throw new Error("Go 가 있어야 안드로이드 엔진을 만들 수 있어요.");

  step("화면 검사", process.execPath, ["node_modules/typescript/bin/tsc", "-b"]);
  step("화면 빌드", process.execPath, ["node_modules/vite/bin/vite.js", "build"], { env: { ...process.env, VITE_TARGET: "android" } });

  stage = mkdtempSync(join(tmpdir(), "soundbox-android-"));
  for (const f of readdirSync("desktop")) {
    if (/\.go$|^go\.(mod|sum)$/.test(f)) cpSync(join("desktop", f), join(stage, f));
  }
  cpSync("dist", join(stage, "web"), { recursive: true });

  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, "libsoundbox.so");
  step("휴대폰용 엔진 묶기", "go", [
    "build", "-trimpath", "-buildvcs=false",
    "-ldflags", `-s -w -X main.appVersion=${version}`,
    "-o", out, ".",
  ], { cwd: stage, env: { ...goEnv, GOOS: "android", GOARCH: "arm64", CGO_ENABLED: "0" } });

  console.log(`\n✓ ${out} (${(statSync(out).size / 1048576).toFixed(1)}MB, 버전 ${version})`);
} catch (e) {
  console.error(`\n✗ ${e.message}`);
  process.exitCode = 1;
} finally {
  if (stage) rmSync(stage, { recursive: true, force: true });
}
