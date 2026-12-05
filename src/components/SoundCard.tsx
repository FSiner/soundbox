import { useMemo } from "react";
import { useLibrary } from "../lib/library";
import { BANDS, CROSSFADE_MAX, EQ_MAX, EQ_PRESETS, eqGains, setSound, useSound, volumeWorks } from "../lib/sound";
import { onPc } from "../lib/types";
import { Switch } from "./AlarmSection";
import { Card } from "./Page";

// 이퀄라이저 곡선: 실제 필터와 같은 계산으로 20Hz~20kHz 응답을 그린다.
function useCurve(gains: number[]) {
  return useMemo(() => {
    if (typeof OfflineAudioContext === "undefined") return null;
    const ctx = new OfflineAudioContext(1, 1, 44100);
    const N = 96;
    const freqs = new Float32Array(N).map((_, i) => 20 * Math.pow(1000, i / (N - 1)));
    const total = new Float32Array(N);
    BANDS.forEach((b, i) => {
      const f = ctx.createBiquadFilter();
      f.type = i === 0 ? "lowshelf" : i === BANDS.length - 1 ? "highshelf" : "peaking";
      f.frequency.value = b.hz;
      f.Q.value = 1;
      f.gain.value = gains[i] ?? 0;
      const mag = new Float32Array(N);
      f.getFrequencyResponse(freqs, mag, new Float32Array(N));
      mag.forEach((m, k) => (total[k] += 20 * Math.log10(Math.max(1e-6, m))));
    });
    return Array.from(total);
  }, [gains]);
}

function Curve({ gains }: { gains: number[] }) {
  const db = useCurve(gains);
  if (!db) return null;
  const W = 300;
  const H = 72;
  const y = (v: number) => H / 2 - (Math.max(-EQ_MAX, Math.min(EQ_MAX, v)) / EQ_MAX) * (H / 2 - 4);
  const pts = db.map((v, i) => `${((i / (db.length - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[72px] w-full" preserveAspectRatio="none" aria-hidden>
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} className="stroke-line" strokeDasharray="3 4" />
      <polygon points={`0,${H / 2} ${pts} ${W},${H / 2}`} className="fill-brass/15" />
      <polyline points={pts} fill="none" className="stroke-brass" strokeWidth={2.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export function SoundCard() {
  const { lib } = useLibrary();
  const s = useSound();
  const pc = onPc(lib);
  const gains = eqGains(s);
  const songs = lib?.songs ?? [];
  const measured = songs.filter(x => (x.loudness != null && x.edges != null) || x.loudFail).length;

  const setBand = (i: number, v: number) => {
    const next = [...gains];
    next[i] = v;
    setSound({ eq: "custom", custom: next });
  };
  const tile = (on: boolean) =>
    `rounded-lg border px-3 py-2 text-left transition-colors ${on ? "border-brass bg-brass/10 ring-2 ring-brass/30" : "border-line hover:border-mute/50"}`;

  return (
    <Card title="소리">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">곡마다 소리 크기 맞추기</p>
          <p className="mt-1 text-sm text-mute">
            유튜브에서 받은 노래는 곡마다 소리 크기가 달라요. 켜 두면 비슷한 크기로 맞춰 들려줘서, 다음 곡에서 갑자기 커지거나 작아지지 않아요.
            {!pc && " 휴대폰에서는 큰 곡의 소리를 줄여서 맞춰요."}
          </p>
          {songs.length > 0 && measured < songs.length && (
            <p className="mt-1.5 text-xs font-semibold text-brass-ink" aria-live="polite">
              {lib?.remote ? "PC에서" : "뒤에서"} 곡마다 소리 크기와 앞뒤 무음을 재는 중이에요 ({measured.toLocaleString()}/{songs.length.toLocaleString()}곡)
            </p>
          )}
        </div>
        <Switch on={s.normalize} onChange={v => setSound({ normalize: v })} label="곡마다 소리 크기 맞추기" />
      </div>

      <div className="mt-5 border-t border-line/70 pt-4">
        <p className="font-semibold">곡 사이 부드럽게 넘기기</p>
        {volumeWorks ? (
          <>
            <p className="mt-1 text-sm text-mute">
              곡이 끝날 무렵 소리가 작아지는 동안 다음 곡이 겹쳐 시작돼요.
              {!pc && " 휴대폰에서는 화면이 켜져 있을 때만 겹치고, 꺼져 있으면 바로 이어서 틀어요."}
            </p>
            <div className="mt-3 flex max-w-md items-center gap-3">
              <input
                type="range"
                min={0}
                max={CROSSFADE_MAX}
                step={1}
                value={s.crossfade}
                onChange={e => setSound({ crossfade: Number(e.target.value) })}
                aria-label="겹쳐 넘기는 시간"
                aria-valuetext={s.crossfade ? `${s.crossfade}초` : "끔"}
                className="min-w-0 flex-1 accent-brass"
              />
              <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums">{s.crossfade ? `${s.crossfade}초` : "끔"}</span>
            </div>
          </>
        ) : (
          <p className="mt-1 text-sm text-mute">이 기기는 재생 음량을 바꿀 수 없어서 곡을 겹쳐 넘길 수 없어요. 앞뒤 무음 건너뛰기는 쓸 수 있어요.</p>
        )}
        <div className="mt-4 flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">앞뒤 무음 건너뛰기</p>
            <p className="mt-0.5 text-sm text-mute">곡 처음과 끝에 소리 없이 비어 있는 부분을 건너뛰어 바로 다음 곡으로 넘어가요.</p>
          </div>
          <Switch on={s.skipSilence} onChange={v => setSound({ skipSilence: v })} label="앞뒤 무음 건너뛰기" />
        </div>
      </div>

      <div className="mt-5 border-t border-line/70 pt-4">
        <p className="font-semibold">이퀄라이저</p>
        {pc ? (
          <>
            <p className="mt-1 text-sm text-mute">음역마다 소리를 키우거나 줄여요. 이 기기에서만 바뀌어요.</p>
            <div role="radiogroup" aria-label="이퀄라이저 프리셋" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {EQ_PRESETS.map(p => (
                <button key={p.id} type="button" role="radio" aria-checked={s.eq === p.id} onClick={() => setSound({ eq: p.id })} className={tile(s.eq === p.id)}>
                  <span className="block text-sm font-semibold">{p.name}</span>
                  <span className="block text-xs text-mute">{p.note}</span>
                </button>
              ))}
              <button type="button" role="radio" aria-checked={s.eq === "custom"} onClick={() => setSound({ eq: "custom" })} className={tile(s.eq === "custom")}>
                <span className="block text-sm font-semibold">직접 맞춤</span>
                <span className="block text-xs text-mute">아래 막대로 내 맘대로</span>
              </button>
            </div>

            <div className="mt-4 max-w-2xl rounded-lg bg-fog/60 p-3 ring-1 ring-line/60">
              <Curve gains={gains} />
              <div className="mt-2 grid grid-cols-5 gap-1">
                {BANDS.map((b, i) => {
                  const v = gains[i] ?? 0;
                  return (
                    <div key={b.hz} className="flex flex-col items-center gap-1.5">
                      <span className="text-xs font-semibold tabular-nums text-ink">
                        {v > 0 ? "+" : ""}
                        {v}dB
                      </span>
                      <input
                        type="range"
                        min={-EQ_MAX}
                        max={EQ_MAX}
                        step={1}
                        value={v}
                        onChange={e => setBand(i, Number(e.target.value))}
                        onDoubleClick={() => setBand(i, 0)}
                        aria-label={`${b.name} ${b.label}Hz`}
                        aria-valuetext={`${v > 0 ? "+" : ""}${v}dB`}
                        className="eq-slider accent-brass"
                      />
                      <span className="text-center text-[11px] leading-tight text-mute">
                        {b.name}
                        <br />
                        <span className="tabular-nums">{b.label}Hz</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            <p className="mt-2 text-xs text-mute">막대를 두 번 누르면 0으로 돌아가요. 크게 올려도 소리가 찢어지지 않게 끝에서 눌러 줘요.</p>
          </>
        ) : (
          <p className="mt-1 text-sm text-mute">이퀄라이저는 PC 프로그램에서 쓸 수 있어요. 휴대폰에서는 화면이 꺼져도 재생이 이어지도록 소리를 그대로 내보내요.</p>
        )}
      </div>
    </Card>
  );
}
