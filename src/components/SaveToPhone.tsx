import { Download } from "lucide-react";
import { useLibrary } from "../lib/library";
import type { Song } from "../lib/types";
import { useSongActions, type Pack } from "./songActions";

// 재생목록·카테고리 화면 제목 옆 단추. 휴대폰에서 열었을 때만 보인다.
export function SaveToPhone({ songs, pack }: { songs: Song[]; pack: Pack }) {
  const { lib } = useLibrary();
  const act = useSongActions();
  if (!lib?.remote || !songs.length) return null;
  return (
    <button
      type="button"
      onClick={() => void act.save(songs, pack)}
      className="flex h-9 items-center gap-1.5 rounded-full border border-line bg-paper px-3.5 text-sm font-semibold hover:border-ink/40"
    >
      <Download size={15} /> 휴대폰에 저장
    </button>
  );
}
