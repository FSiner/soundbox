// Go 준비: PATH 의 go 를 쓰고, 없으면 desktop/go.mod 의 버전을 ~/.cache/go 에 한 번 받아 둔다.
// 미리보기(dev.mjs)와 Windows 프로그램 빌드(build-win.mjs)가 함께 쓴다. 캐시는 프로젝트 밖(~/.cache)에 둔다.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

const cache = join(homedir(), ".cache");
const pathKey = Object.keys(process.env).find(k => k.toUpperCase() === "PATH") ?? "PATH";

export const goEnv = {
  ...process.env,
  GOPATH: process.env.GOPATH || join(cache, "gopath"),
  GOCACHE: process.env.GOCACHE || join(cache, "gocache"),
  [pathKey]: `${join(cache, "go", "bin")}${delimiter}${process.env[pathKey] ?? ""}`,
};

const haveGo = () => spawnSync("go", ["version"], { env: goEnv }).status === 0;

export function ensureGo() {
  if (haveGo()) return true;
  const ver = readFileSync(new URL("../desktop/go.mod", import.meta.url), "utf8").match(/^go (\S+)/m)?.[1] ?? "1.27.4";
  const os = { linux: "linux", darwin: "darwin", win32: "windows" }[process.platform];
  const arch = { x64: "amd64", arm64: "arm64" }[process.arch];
  if (os && arch) {
    const ext = os === "windows" ? "zip" : "tar.gz";
    const file = join(cache, `go${ver}.${os}-${arch}.${ext}`);
    console.log(`[go] Go ${ver} 를 ${join(cache, "go")} 에 받는 중…`);
    mkdirSync(cache, { recursive: true });
    const got = spawnSync("curl", ["-fsSL", "-o", file, `https://go.dev/dl/go${ver}.${os}-${arch}.${ext}`], { stdio: "inherit" });
    if (got.status === 0) spawnSync("tar", ["-xf", file, "-C", cache], { stdio: "inherit" });
    rmSync(file, { force: true });
  }
  if (haveGo()) return true;
  console.error("[go] Go 를 준비하지 못했어요. https://go.dev/dl/ 에서 설치한 뒤 다시 실행해 주세요.");
  return false;
}
