import type { CSSProperties } from "react";
import type { Song } from "../lib/types";

// 비스듬히 내려다본 3D 턴테이블. 재생 중이면 판이 돌고 톤암이 판 위로 내려온다.
// 크기는 width 하나로 정한다(안쪽은 모두 그 폭에 맞춰 줄고 는다). 판을 누르면 onToggle.
// 가볍게 그린다: 몸체는 한 장으로 기울이고(겹친 3D 면 없음), 홈은 둥글게 같은 무늬라 돌려도 같아 보이니 가운데 라벨만 돌린다.
export function Turntable({ song, playing, width, onToggle }: { song: Song | null; playing: boolean; width: number; onToggle?: () => void }) {
  const cover = song?.hasCover ? `url(/media/cover/${song.id})` : undefined;
  return (
    <div className="tt-scene shrink-0" style={{ width, height: width * 0.78 } as CSSProperties} data-playing={playing ? "1" : "0"}>
      <div className="tt-front" aria-hidden />
      <div className="tt-body">
        <div className="tt-platter" aria-hidden />
        <button
          type="button"
          className="tt-record"
          onClick={onToggle}
          disabled={!song}
          aria-label={playing ? "일시정지" : "재생"}
          title={playing ? "일시정지" : "재생"}
        >
          <span className="tt-grooves" />
          <span className="tt-sheen" />
          <span className="tt-spin">
            <span className="tt-label" style={cover ? { backgroundImage: cover } : undefined}>
              {!cover && <span className="tt-label-mark" />}
            </span>
          </span>
          <span className="tt-spindle" />
        </button>
        <div className="tt-arm-base" aria-hidden />
        <div className="tt-arm" aria-hidden>
          <span className="tt-arm-rod" />
          <span className="tt-arm-weight" />
          <span className="tt-arm-head" />
        </div>
        <div className="tt-led" aria-hidden />
        <div className="tt-speed" aria-hidden>
          33<span>45</span>
        </div>
        <div className="tt-knob" aria-hidden />
      </div>
    </div>
  );
}
