import { CircleCheck, FileUp, Globe, Loader2, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { api } from "../lib/api";
import { useLibrary } from "../lib/library";
import { Card } from "./Page";

type Login = { mode: "" | "browser" | "file"; browser: string; browserName: string; at: number };

const browsers = [
  { id: "firefox", name: "Firefox (가장 잘 돼요)" },
  { id: "whale", name: "네이버 웨일" },
  { id: "edge", name: "Microsoft Edge" },
  { id: "chrome", name: "Chrome" },
  { id: "brave", name: "Brave" },
  { id: "opera", name: "Opera" },
  { id: "vivaldi", name: "Vivaldi" },
];

// 설정 > 유튜브 로그인: 유튜브가 "봇이 아닌지 확인" 하며 막을 때 브라우저의 로그인 정보를 빌려 받는다. PC에서만 보인다.
export function YouTubeLogin() {
  const { notify, refresh } = useLibrary();
  const [login, setLogin] = useState<Login | null>(null);
  const [browser, setBrowser] = useState("firefox");
  const [busy, setBusy] = useState<"" | "browser" | "file" | "clear">("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const { hash } = useLocation();

  useEffect(() => {
    api<Login>("/api/youtube-login")
      .then(setLogin)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (hash === "#youtube-login") document.getElementById("youtube-login")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash]);

  const save = async (kind: "browser" | "file", body: { browser?: string; cookies?: string }) => {
    setBusy(kind);
    setError("");
    try {
      const r = await api<{ login: Login; warning: string }>("/api/youtube-login", { method: "POST", body });
      setLogin(r.login);
      if (r.warning) setError(r.warning);
      else notify("유튜브 로그인 정보를 넣었어요. 이제 이 정보로 받아요.");
      void refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const pickFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 900_000) {
      setError("파일이 너무 커요. youtube.com 쿠키만 저장한 파일을 넣어 주세요.");
      return;
    }
    await save("file", { cookies: await f.text() });
    if (fileRef.current) fileRef.current.value = "";
  };

  const clear = async () => {
    setBusy("clear");
    setError("");
    try {
      setLogin((await api<{ login: Login }>("/api/youtube-login", { method: "DELETE" })).login);
      notify("유튜브 로그인 정보를 지웠어요.");
    } catch (e) {
      notify((e as Error).message, "error");
    } finally {
      setBusy("");
    }
  };

  const using = login?.mode
    ? login.mode === "browser"
      ? `${login.browserName} 브라우저의 로그인 정보로 받고 있어요.`
      : "넣어 둔 쿠키 파일의 로그인 정보로 받고 있어요."
    : "";

  return (
    <Card id="youtube-login" title="유튜브 로그인">
      <p className="text-sm">
        유튜브가 「봇이 아닌지 확인」하며 받기를 자꾸 막을 때만 쓰세요. 브라우저에 로그인된 유튜브 정보를 빌려 받으면 풀리는 경우가 많아요.
      </p>

      {using && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-ok-bg px-4 py-3">
          <CircleCheck size={18} className="shrink-0 text-ok" aria-hidden />
          <p className="min-w-0 flex-1 text-sm font-semibold text-ok-ink">{using}</p>
          <button
            type="button"
            onClick={clear}
            disabled={!!busy}
            className="flex items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-1.5 text-sm font-semibold hover:border-ink/40 disabled:opacity-50"
          >
            {busy === "clear" ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} 로그인 정보 지우기
          </button>
        </div>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-line p-4">
          <p className="flex items-center gap-2 font-semibold">
            <Globe size={16} className="text-brass-ink" aria-hidden /> 브라우저에서 가져오기
          </p>
          <label htmlFor="yt-browser" className="mt-3 block text-sm font-semibold">
            유튜브에 로그인해 둔 브라우저
          </label>
          <select
            id="yt-browser"
            value={browser}
            onChange={e => setBrowser(e.target.value)}
            className="mt-1.5 w-full rounded-md border border-line bg-paper px-3 py-2 text-sm"
          >
            {browsers.map(b => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void save("browser", { browser })}
            disabled={!!busy}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-ink px-4 py-2.5 text-sm font-semibold text-on-ink hover:bg-ink/90 disabled:opacity-50"
          >
            {busy === "browser" && <Loader2 size={15} className="animate-spin" />}
            {busy === "browser" ? "확인하는 중…" : "이 브라우저에서 가져오기"}
          </button>
          <p className="mt-2 text-xs text-mute">
            누르기 전에 그 브라우저 창을 모두 닫아 주세요. Chrome·Edge는 보안 때문에 안 될 때가 많아요. 그럴 땐 Firefox나 쿠키 파일을 쓰세요.
          </p>
        </div>

        <div className="rounded-lg border border-line p-4">
          <p className="flex items-center gap-2 font-semibold">
            <FileUp size={16} className="text-brass-ink" aria-hidden /> 쿠키 파일 넣기
          </p>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
            <li>브라우저에 확장 프로그램 「Get cookies.txt LOCALLY」(Chrome·Edge·웨일) 또는 「cookies.txt」(Firefox)를 설치해요.</li>
            <li>유튜브에 로그인한 탭에서 확장 프로그램을 눌러 youtube.com 쿠키를 저장해요.</li>
            <li>저장한 파일을 여기에 넣어요.</li>
          </ol>
          <input ref={fileRef} type="file" accept=".txt,text/plain" className="sr-only" id="yt-cookies" onChange={e => void pickFile(e.target.files?.[0])} />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={!!busy}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-line px-4 py-2.5 text-sm font-semibold hover:border-ink/40 disabled:opacity-50"
          >
            {busy === "file" && <Loader2 size={15} className="animate-spin" />}
            {busy === "file" ? "확인하는 중…" : "쿠키 파일 고르기"}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-md bg-danger-bg px-3 py-2 text-sm text-danger-ink">
          {error}
        </p>
      )}

      <p className="mt-4 text-xs text-mute">
        로그인 정보는 이 PC에만 저장되고 유튜브에서 받을 때만 써요. 한 계정으로 너무 많이 받으면 유튜브가 그 계정을 제한할 수 있으니, 가능하면 노래 받기용 계정을 따로 쓰세요.
        VPN을 켜 두면 더 자주 막혀요.
      </p>
    </Card>
  );
}
