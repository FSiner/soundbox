import { CircleCheck, CircleDashed, FolderOpen, Loader2, RefreshCw } from "lucide-react";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { ToolsBanner } from "../components/Intake";
import { Card, Page, PageHeader } from "../components/Page";
import { SoundCard } from "../components/SoundCard";
import { ThemePicker } from "../components/ThemePicker";
import { api } from "../lib/api";
import { useLibrary } from "../lib/library";
import { onPc } from "../lib/types";

// 유튜브 로그인(브라우저 쿠키)은 PC 전용. 안드로이드 앱 빌드에는 아예 넣지 않는다(Play 프로텍트 오탐 줄이기).
const YouTubeLogin = import.meta.env.VITE_TARGET === "android" ? null : lazy(() => import("../components/YouTubeLogin").then(m => ({ default: m.YouTubeLogin })));

function Key({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line border-b-2 bg-fog px-1.5 py-0.5 font-sans text-xs font-semibold">{children}</kbd>;
}

export default function Settings() {
  const { lib, tools, updateTools, notify } = useLibrary();
  const [version, setVersion] = useState("");
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    api<{ version: string }>("/api/health")
      .then(h => setVersion(h.version))
      .catch(() => {});
  }, []);

  const update = async () => {
    setUpdating(true);
    try {
      const t = await updateTools();
      notify(`yt-dlp를 최신으로 맞췄어요${t.ytDlpVersion ? ` (${t.ytDlpVersion})` : ""}.`);
    } catch (e) {
      notify((e as Error).message, "error");
    } finally {
      setUpdating(false);
    }
  };
  const openFolder = () => void api("/api/open-folder", { method: "POST" }).catch(e => notify((e as Error).message, "error"));

  const rows = [
    { name: "yt-dlp", role: "유튜브에서 소리를 받아요", ok: tools?.ytDlp, note: tools?.ytDlpVersion },
    { name: "FFmpeg", role: "MP3·WAV로 바꾸고 표지를 붙여요", ok: tools?.ffmpeg },
    { name: lib?.android ? "QuickJS" : "Deno", role: "유튜브 영상 정보를 풀어 읽을 때 써요", ok: tools?.deno },
  ];

  return (
    <Page>
      <PageHeader title="설정 · 도구" meta="소리, 테마, 받기 도구, 노래가 저장되는 곳" />

      <SoundCard />

      <ThemePicker />

      <Card
        title="변환 도구"
        footer={
          tools?.ready ? (
            <>
              <button
                type="button"
                onClick={update}
                disabled={updating || tools.busy}
                className="flex items-center gap-2 rounded-md border border-line px-4 py-2 text-sm font-semibold hover:border-ink/40 disabled:opacity-50"
              >
                {updating ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
                yt-dlp 업데이트
              </button>
              <p className="min-w-0 flex-1 basis-64 text-sm text-mute">
                유튜브가 바뀌면 받기가 갑자기 안 될 수 있어요. 그럴 때 눌러 보세요. 받을 때 2주가 넘은 버전이면 알아서 업데이트해요.
              </p>
            </>
          ) : undefined
        }
      >
        <ul className="space-y-3">
          {rows.map(r => (
            <li key={r.name} className="flex items-center gap-3">
              {r.ok ? <CircleCheck size={18} className="shrink-0 text-ok" aria-hidden /> : <CircleDashed size={18} className="shrink-0 text-mute" aria-hidden />}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {r.name}
                  {r.note && <span className="ml-2 text-sm font-normal tabular-nums text-mute">{r.note}</span>}
                </p>
                <p className="text-sm text-mute">{r.role}</p>
              </div>
              <span className={`text-sm font-semibold ${r.ok ? "text-ok" : "text-mute"}`}>{r.ok ? "준비됨" : "아직 없음"}</span>
            </li>
          ))}
        </ul>
        {tools && (!tools.ready || tools.busy) && (
          <div className="mt-4">
            <ToolsBanner />
          </div>
        )}
        <p className="mt-4 text-sm text-mute">
          {lib?.android
            ? "받기 도구는 앱 안에 들어 있어요. 받아 둔 노래를 듣는 데는 인터넷이 필요 없어요."
            : "도구는 처음 한 번만 인터넷으로 받아요. 받아 둔 노래를 듣는 데는 인터넷이 필요 없어요."}
        </p>
      </Card>

      {YouTubeLogin && onPc(lib) && (
        <Suspense fallback={null}>
          <YouTubeLogin />
        </Suspense>
      )}

      {!lib?.remote && (
      <Card
        title="보관함"
        footer={
          lib?.android ? undefined : <button type="button" onClick={openFolder} className="flex items-center gap-2 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-on-ink hover:bg-ink/90">
            <FolderOpen size={15} /> 노래 폴더 열기
          </button>
        }
      >
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="font-semibold">노래 파일</dt>
            <dd className="mt-0.5 break-all font-mono text-[13px] text-mute">{lib?.songsDir}</dd>
          </div>
          <div>
            <dt className="font-semibold">{lib?.android ? "정리 정보 (목록·표지, 앱 안)" : "보관함 폴더 (목록·표지 포함)"}</dt>
            <dd className="mt-0.5 break-all font-mono text-[13px] text-mute">{lib?.dataDir}</dd>
          </div>
        </dl>
        {lib?.android ? (
        <p className="mt-4 text-sm text-mute">
          노래 파일은 휴대폰의 음악 앱·파일 앱에서도 보여요. 카테고리·재생목록은 이 앱 안에만 있어서, 앱을 지우면 정리 정보는 사라지고 노래 파일만 남아요.
        </p>
        ) : (
        <p className="mt-4 text-sm text-mute">
          보관함 폴더를 통째로 복사해 두면 카테고리·재생목록까지 함께 백업돼요. 노래 파일은 다른 음악 프로그램에서도 그대로 열려요.
        </p>
        )}
      </Card>
      )}

      {onPc(lib) && (
      <Card title="단축키">
        <ul className="grid gap-2.5 text-sm sm:grid-cols-2">
          <li className="flex items-center gap-2"><Key>Space</Key> 재생 · 일시정지</li>
          <li className="flex items-center gap-2"><Key>←</Key><Key>→</Key> 5초 뒤로 · 앞으로</li>
          <li className="flex items-center gap-2"><Key>Enter</Key> 링크 칸에서 바로 가져오기</li>
          <li className="flex items-center gap-2"><Key>Shift</Key>+<Key>Enter</Key> 링크 칸에서 줄 바꾸기</li>
          <li className="flex items-center gap-2 sm:col-span-2">키보드의 재생 · 다음 곡 버튼과 Windows 소리 조절 창에서도 조작할 수 있어요.</li>
        </ul>
      </Card>
      )}

      <Card title="정보">
        <p className="text-sm">
          <span className="font-semibold">사운드박스</span>
          {version && <span className="ml-2 tabular-nums text-mute">{version}</span>}
        </p>
        <p className="mt-2 text-sm text-mute">
          노래와 목록은 이 PC에만 저장돼요. 인터넷은 유튜브에서 받을 때와 도구를 받을 때만 써요. 휴대폰 연결을 켜면 같은 와이파이의 휴대폰과만 주고받아요.
        </p>
        <p className="mt-2 text-sm text-mute">직접 만들었거나 허락받은 영상만, 개인 감상용으로 받아 주세요.</p>
      </Card>
    </Page>
  );
}
