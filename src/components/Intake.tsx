import { ChevronRight, CircleAlert, CircleCheck, CircleX, Clock, Download, Loader2, Play, RotateCw, Wrench, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useLibrary } from "../lib/library";
import { usePlayer } from "../lib/player";
import { activeStatuses, onPc, type Job, type Tools } from "../lib/types";
import { AddBar } from "./AddBar";

// 화면 맨 위: 링크 넣는 칸, 처음 쓸 때 도구 안내, 받는 중인 노래 목록.
// 휴대폰에서는 노래 목록이 먼저 보이도록 링크 칸을 한 줄로 접어 둔다. 받은 노래는 PC 보관함에 들어간다.
export function Intake({ defaultCategory = "", playlist }: { defaultCategory?: string; playlist?: { id: string; name: string } }) {
  const { lib } = useLibrary();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {(lib?.remote || lib?.android) && !open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-12 items-center gap-2.5 rounded-xl bg-paper px-4 text-left shadow-sm ring-1 ring-line/60 hover:ring-ink/30"
        >
          <Download size={17} className="shrink-0 text-brass-ink" aria-hidden />
          <span className="flex-1 font-semibold">유튜브 링크로 받기</span>
          <span className="text-sm text-mute">{lib?.android ? "이 휴대폰에 저장돼요" : "PC에 저장돼요"}</span>
          <ChevronRight size={16} className="text-mute" aria-hidden />
        </button>
      ) : (
        <AddBar defaultCategory={defaultCategory} playlist={playlist} autoFocus={open} />
      )}
      <ToolsBanner />
      <JobList />
    </div>
  );
}

function Progress({ pct }: { pct: number | null }) {
  return (
    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-fog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
      {pct === null ? <div className="stripes h-full w-full" /> : <div className="h-full rounded-full bg-brass transition-[width] duration-300" style={{ width: `${pct}%` }} />}
    </div>
  );
}

export function ToolsBanner() {
  const { lib, tools, installTools, notify } = useLibrary();
  const [starting, setStarting] = useState(false);
  if (!tools || (tools.ready && !tools.busy)) return null;
  const pct = tools.progress > 0 && tools.progress < 100 ? tools.progress : null;

  // 안드로이드 앱은 도구가 앱 안에 들어 있다. 없으면 받을 곳이 없으니 다시 설치를 안내한다.
  if (lib?.android && !tools.busy) {
    return (
      <div className="flex items-center gap-4 rounded-xl border border-brass/45 bg-hl px-4 py-3" role="status">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-paper text-brass-ink">
          <Wrench size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">받기 도구를 찾지 못했어요</p>
          <p className="text-sm text-mute">앱을 껐다 켜 보고, 그래도 같으면 앱을 다시 설치해 주세요. 받아 둔 노래는 그대로 들을 수 있어요.</p>
        </div>
      </div>
    );
  }

  const start = async () => {
    setStarting(true);
    try {
      await installTools();
    } catch (e) {
      notify((e as Error).message, "error");
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-brass/45 bg-hl px-4 py-3" role="status">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-paper text-brass-ink">
        <Wrench size={17} />
      </span>
      <div className="min-w-0 flex-1 basis-64">
        {tools.busy ? (
          <>
            <p className="text-sm font-semibold">{tools.stage || "변환 도구를 준비하는 중"}</p>
            <Progress pct={pct} />
          </>
        ) : (
          <>
            <p className="text-sm font-semibold">{tools.error ? "변환 도구를 받지 못했어요" : "처음 한 번은 변환 도구를 받아야 해요"}</p>
            <p className="text-sm text-mute">
              {tools.error
                ? "인터넷 연결을 확인하고 다시 받아 주세요."
                : `유튜브에서 받고 MP3로 바꾸는 도구(약 160MB)를 ${lib?.remote ? "PC" : "이 PC"}에 넣어 둬요. 링크를 넣어도 자동으로 시작돼요.`}
            </p>
          </>
        )}
      </div>
      {!tools.busy && (
        <button
          type="button"
          onClick={start}
          disabled={starting}
          className="flex items-center gap-2 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-on-ink hover:bg-ink/90 disabled:opacity-50"
        >
          {starting && <Loader2 size={15} className="animate-spin" />}
          {tools.error ? "다시 받기" : "지금 받기"}
        </button>
      )}
    </div>
  );
}

function statusText(j: Job, tools: Tools | null) {
  switch (j.status) {
    case "queued":
      return j.message || "차례를 기다리는 중";
    case "starting":
      return "준비하는 중";
    case "tools":
      return tools?.busy && tools.stage ? `변환 도구 준비 중 · ${tools.stage}` : "변환 도구 준비 중";
    case "fetching":
      return "영상 정보를 읽는 중";
    case "downloading":
      return `받는 중 ${Math.floor(j.progress)}%`;
    case "converting":
      return j.format === "original" ? "파일로 정리하는 중" : `${j.format.toUpperCase()}로 바꾸는 중`;
    case "done":
      return j.message || "보관함에 담았어요";
    case "skipped":
      return j.message || "이미 보관함에 있어요";
    case "error":
      return j.message || "받지 못했어요";
    case "canceled":
      return "취소했어요";
  }
}

function StatusIcon({ status }: { status: Job["status"] }) {
  if (status === "queued") return <Clock size={18} className="text-mute" aria-hidden />;
  if (status === "done") return <CircleCheck size={18} className="text-ok" aria-hidden />;
  if (status === "skipped") return <CircleCheck size={18} className="text-mute" aria-hidden />;
  if (status === "error") return <CircleAlert size={18} className="text-danger" aria-hidden />;
  if (status === "canceled") return <CircleX size={18} className="text-mute" aria-hidden />;
  return <Loader2 size={18} className="animate-spin text-brass-ink" aria-hidden />;
}

const shortUrl = (u: string) => u.replace(/^https?:\/\/(www\.|m\.)?/, "");
const iconBtn = "grid size-8 shrink-0 place-items-center rounded-md text-mute hover:bg-fog hover:text-ink";
const LIMIT = 5;

// 유튜브가 "봇이 아닌지 확인" 하며 막았을 때: 언제 다시 받는지, 지금 다시 해 볼지, 로그인 정보를 넣을지.
function PausedNotice() {
  const { lib, pausedUntil, loginMode, resumeJobs, notify } = useLibrary();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!pausedUntil) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [pausedUntil]);
  if (!pausedUntil || pausedUntil <= now) return null;
  const mins = Math.max(1, Math.ceil((pausedUntil - now) / 60000));
  const at = new Date(pausedUntil).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
  return (
    <div role="status" className="border-t border-line/70 bg-hl px-4 py-3 text-sm text-brass-ink">
      <p className="flex items-start gap-2">
        <Clock size={16} className="mt-0.5 shrink-0" aria-hidden />
        <span>
          유튜브가 잠시 요청을 막아서 쉬고 있어요. <span className="font-semibold">{at}</span>(약 {mins}분 뒤)에 남은 노래를 저절로 다시 받아요.
        </span>
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 pl-6">
        <button
          type="button"
          onClick={() => void resumeJobs().catch(e => notify((e as Error).message, "error"))}
          className="rounded-md border border-brass/60 bg-paper px-3 py-1.5 text-sm font-semibold text-ink hover:border-brass"
        >
          지금 다시 받기
        </button>
        {onPc(lib) && !loginMode && (
          <Link to="/settings#youtube-login" className="rounded-md px-3 py-1.5 text-sm font-semibold text-brass-ink underline-offset-2 hover:underline">
            자꾸 막히면 유튜브 로그인 정보 넣기
          </Link>
        )}
      </div>
    </div>
  );
}

export function JobList() {
  const { lib, jobs, tools, songById, retryJob, removeJob, clearJobs, notify } = useLibrary();
  const player = usePlayer();
  const [expanded, setExpanded] = useState(false);
  if (!jobs.length) return null;

  const active = jobs.filter(j => activeStatuses.includes(j.status));
  const failed = jobs.filter(j => j.status === "error");
  const ended = jobs.filter(j => !activeStatuses.includes(j.status) && j.status !== "error").reverse();
  const ordered = [...active, ...failed, ...ended];
  const visible = expanded ? ordered : ordered.slice(0, LIMIT);
  const run = (p: Promise<unknown>) => void p.catch(e => notify((e as Error).message, "error"));

  return (
    <section aria-labelledby="jobs-title" className="rounded-xl bg-paper shadow-sm ring-1 ring-line/60">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
        <h2 id="jobs-title" className="text-sm font-bold">받기 목록</h2>
        <p className="text-sm text-mute" aria-live="polite">
          {active.length > 0 && <span className="font-semibold text-brass-ink">진행 {active.length}</span>}
          {active.length > 0 && " · "}
          완료 {ended.filter(j => j.status !== "canceled").length}
          {failed.length > 0 && <span className="text-danger"> · 실패 {failed.length}</span>}
        </p>
        {ordered.length > active.length && (
          <button type="button" onClick={() => run(clearJobs())} className="ml-auto text-sm font-semibold text-mute hover:text-ink">
            끝난 항목 지우기
          </button>
        )}
      </div>
      <PausedNotice />
      <ul className="border-t border-line/70">
        {visible.map(j => {
          const busy = activeStatuses.includes(j.status);
          const song = j.songId ? songById.get(j.songId) : undefined;
          const pct = j.status === "downloading" && j.progress > 0 ? j.progress : null;
          return (
            <li key={j.id} className="flex items-center gap-3 border-b border-line/50 px-4 py-2.5 last:border-0">
              <StatusIcon status={j.status} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{j.title || shortUrl(j.url)}</p>
                <p className={`truncate text-xs ${j.status === "error" ? "text-danger" : "text-mute"}`}>{statusText(j, tools)}</p>
                {busy && j.status !== "queued" && <Progress pct={pct} />}
              </div>
              <span className="rounded border border-line px-1.5 py-px text-[11px] font-bold tracking-wide text-mute">{j.format === "original" ? "원본" : j.format.toUpperCase()}</span>
              {song && !song.missing && (
                <button type="button" className={iconBtn} aria-label={`${song.title} 듣기`} title="듣기" onClick={() => player.playList([song.id], song.id, "방금 받은 노래")}>
                  <Play size={15} fill="currentColor" />
                </button>
              )}
              {j.status === "error" && onPc(lib) && j.message.includes("유튜브 로그인") && (
                <Link to="/settings#youtube-login" className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-brass-ink hover:bg-fog">
                  로그인 정보 넣기
                </Link>
              )}
              {j.status === "error" && (
                <button type="button" className={iconBtn} aria-label="다시 시도" title="다시 시도" onClick={() => run(retryJob(j.id))}>
                  <RotateCw size={15} />
                </button>
              )}
              <button type="button" className={iconBtn} aria-label={busy ? "받기 취소" : "목록에서 지우기"} title={busy ? "취소" : "지우기"} onClick={() => run(removeJob(j.id))}>
                <X size={16} />
              </button>
            </li>
          );
        })}
      </ul>
      {ordered.length > LIMIT && (
        <button type="button" onClick={() => setExpanded(e => !e)} className="w-full border-t border-line/70 py-2 text-sm font-semibold text-mute hover:text-ink">
          {expanded ? "접기" : `${ordered.length - LIMIT}개 더 보기`}
        </button>
      )}
    </section>
  );
}
