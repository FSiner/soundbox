import { Download, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLibrary } from "../lib/library";
import { useDialogs } from "./Dialogs";

const NEW = "__new__";

function remembered() {
  try {
    return JSON.parse(localStorage.getItem("ns.add") || "{}") as { format?: "mp3" | "wav"; quality?: string };
  } catch {
    return {};
  }
}

// 유튜브 링크를 붙여 넣고 형식·카테고리를 골라 받는 막대. 여러 줄로 여러 곡을 한 번에 넣을 수 있다.
export function AddBar({ defaultCategory = "", playlist, autoFocus = false, initialText = "", onDone }: {
  defaultCategory?: string;
  playlist?: { id: string; name: string };
  autoFocus?: boolean;
  /** 공유로 들어온 링크처럼 미리 채워 둘 글 */
  initialText?: string;
  /** 받기를 시작하면 부른다(공유 창 닫기) */
  onDone?: () => void;
}) {
  const { lib, addLinks, createCategory, notify } = useLibrary();
  const dialogs = useDialogs();
  const [text, setText] = useState(initialText);
  const [format, setFormat] = useState<"mp3" | "wav">(remembered().format ?? "mp3");
  const [quality, setQuality] = useState(remembered().quality ?? "192");
  const [categoryId, setCategoryId] = useState(defaultCategory);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => setCategoryId(defaultCategory), [defaultCategory]);
  useEffect(() => localStorage.setItem("ns.add", JSON.stringify({ format, quality })), [format, quality]);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  const pickCategory = async (v: string) => {
    if (v !== NEW) return setCategoryId(v);
    const name = await dialogs.prompt({ title: "새 카테고리", label: "카테고리 이름", placeholder: "예: 발라드", confirm: "만들기" });
    if (!name) return;
    try {
      setCategoryId((await createCategory(name)).id);
    } catch (e) {
      notify((e as Error).message, "error");
    }
  };

  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const n = await addLinks(text, format, quality, categoryId, playlist?.id);
      setText("");
      onDone?.();
      notify(n > 0 ? `${n}개를 받기 시작했어요. 다 받으면 목록에 나타나요.` : "이미 받는 중인 링크예요.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const seg = (on: boolean) => `whitespace-nowrap rounded px-3 py-1.5 text-sm font-semibold ${on ? "bg-ink text-on-ink" : "text-mute hover:text-ink"}`;

  return (
    <form
      className="rounded-xl bg-paper p-3 shadow-sm ring-1 ring-line/60"
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-2">
        <label htmlFor="links" className="sr-only">유튜브 링크</label>
        <textarea
          id="links"
          ref={area}
          autoFocus={autoFocus}
          rows={1}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder="유튜브 링크를 붙여 넣으세요 (여러 개는 줄을 바꿔서)"
          aria-describedby={error ? "links-error" : undefined}
          className="scroll-thin min-h-11 min-w-0 resize-none rounded-md border border-line px-3 py-2.5 leading-normal outline-none placeholder:text-mute/80 focus:border-ink sm:col-start-1 sm:row-start-1"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm sm:col-span-2 sm:row-start-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 whitespace-nowrap text-mute" id="fmt-label">저장 형식</span>
            <div role="radiogroup" aria-labelledby="fmt-label" className="flex shrink-0 rounded-md border border-line p-0.5">
              <button type="button" role="radio" aria-checked={format === "mp3"} className={seg(format === "mp3")} onClick={() => setFormat("mp3")}>MP3</button>
              <button type="button" role="radio" aria-checked={format === "wav"} className={seg(format === "wav")} onClick={() => setFormat("wav")}>WAV</button>
            </div>
            {format === "mp3" ? (
              <select aria-label="MP3 음질" value={quality} onChange={e => setQuality(e.target.value)} className="min-w-0 rounded-md border border-line bg-paper px-2 py-1.5">
                <option value="320">320kbps (최고)</option>
                <option value="192">192kbps (권장)</option>
                <option value="128">128kbps (작은 파일)</option>
              </select>
            ) : (
              <span className="whitespace-nowrap text-mute">무손실 · 파일이 커요</span>
            )}
          </div>
          <label className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 whitespace-nowrap text-mute">담을 카테고리</span>
            <select value={categoryId} onChange={e => void pickCategory(e.target.value)} className="min-w-0 max-w-48 rounded-md border border-line bg-paper px-2 py-1.5">
              <option value="">미분류</option>
              {lib?.categories.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              <option value={NEW}>+ 새 카테고리…</option>
            </select>
          </label>
          {playlist && <span className="w-full text-mute sm:w-auto">받은 노래는 '{playlist.name}'에도 담겨요</span>}
        </div>
        <button
          disabled={busy || !text.trim()}
          className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-brass px-5 font-semibold text-on-brass hover:bg-brass-hi disabled:opacity-50 sm:col-start-2 sm:row-start-1"
        >
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />} 가져오기
        </button>
      </div>
      {error && <p id="links-error" className="mt-2 text-sm text-danger">{error}</p>}
    </form>
  );
}
