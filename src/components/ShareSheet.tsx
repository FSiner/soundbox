import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { SHARED_EVENT, takeShared } from "../lib/android";
import { AddBar } from "./AddBar";

// 안드로이드: 유튜브 앱 「공유」로 사운드박스를 고르면 링크가 채워진 받기 창이 아래에서 올라온다.
export function ShareSheet() {
  const [link, setLink] = useState("");
  const [key, setKey] = useState(0);

  useEffect(() => {
    const take = () => {
      const t = takeShared().trim();
      if (!t) return;
      setLink(t);
      setKey(k => k + 1);
    };
    take();
    window.addEventListener(SHARED_EVENT, take);
    return () => window.removeEventListener(SHARED_EVENT, take);
  }, []);

  useEffect(() => {
    if (!link) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setLink("");
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [link]);

  if (!link) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/45 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="share-title">
      <div className="absolute inset-0" onClick={() => setLink("")} />
      <div className="relative w-full max-w-lg rounded-t-2xl bg-fog p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl">
        <div className="mb-3 flex items-center gap-2">
          <h2 id="share-title" className="flex-1 text-lg font-bold tracking-tight">공유한 링크 받기</h2>
          <button type="button" aria-label="닫기" onClick={() => setLink("")} className="grid size-9 place-items-center rounded-md text-mute hover:bg-paper hover:text-ink">
            <X size={18} />
          </button>
        </div>
        <p className="mb-3 text-sm text-mute">형식과 담을 카테고리를 고르고 가져오기를 눌러요. 이 휴대폰에 저장돼요.</p>
        <AddBar key={key} initialText={link} onDone={() => setLink("")} />
      </div>
    </div>
  );
}
