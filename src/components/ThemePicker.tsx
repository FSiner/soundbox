import { Check, Moon, Sun } from "lucide-react";
import { accentSwatches, presets, resolve, setTheme, useTheme, type Custom } from "../lib/theme";
import { Card } from "./Page";

// 테마 미리보기: 바탕·카드·글자·강조·재생 바 색을 작은 서랍 그림으로 보여 준다.
function Swatch({ vars }: { vars: ReturnType<typeof resolve>["vars"] }) {
  return (
    <span className="block overflow-hidden rounded-md ring-1 ring-black/10" style={{ background: vars.fog }} aria-hidden>
      <span className="flex gap-1.5 p-2">
        <span className="h-9 w-5 rounded-sm" style={{ background: vars.line }} />
        <span className="flex-1 rounded-sm p-1.5" style={{ background: vars.paper }}>
          <span className="block h-1.5 w-3/4 rounded-full" style={{ background: vars.ink }} />
          <span className="mt-1.5 block h-1.5 w-1/2 rounded-full" style={{ background: vars.brass }} />
        </span>
      </span>
      <span className="flex h-4 items-center gap-1 px-2" style={{ background: vars.deck }}>
        <span className="size-2 rounded-full" style={{ background: vars["brass-hi"] }} />
        <span className="h-0.5 flex-1 rounded-full" style={{ background: vars["deck-mute"] }} />
      </span>
    </span>
  );
}

export function ThemePicker() {
  const theme = useTheme();
  const custom = theme.custom;
  const setCustom = (c: Partial<Custom>) => setTheme({ id: "custom", custom: { ...custom, ...c } });
  const tile = (on: boolean) =>
    `relative flex flex-col gap-2 rounded-lg border p-2 text-left transition-colors ${on ? "border-brass ring-2 ring-brass/40" : "border-line hover:border-mute/50"}`;

  return (
    <Card title="테마">
      <p className="text-sm text-mute">화면 색을 고르세요. 이 기기에서만 바뀌어요.</p>
      <div role="radiogroup" aria-label="테마" className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {presets.map(p => {
          const on = theme.id === p.id;
          return (
            <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setTheme({ ...theme, id: p.id })} className={tile(on)}>
              <Swatch vars={p.vars} />
              <span className="px-0.5">
                <span className="flex items-center gap-1 text-sm font-semibold">
                  {p.dark && <Moon size={13} className="text-mute" aria-hidden />}
                  {p.name}
                </span>
                <span className="block text-xs text-mute">{p.note}</span>
              </span>
              {on && (
                <span className="absolute right-3 top-3 grid size-5 place-items-center rounded-full bg-brass text-on-brass">
                  <Check size={13} strokeWidth={3} aria-hidden />
                </span>
              )}
            </button>
          );
        })}
        <button type="button" role="radio" aria-checked={theme.id === "custom"} onClick={() => setCustom({})} className={tile(theme.id === "custom")}>
          <Swatch vars={resolve({ id: "custom", custom }).vars} />
          <span className="px-0.5">
            <span className="block text-sm font-semibold">내 테마</span>
            <span className="block text-xs text-mute">바탕과 포인트 색을 직접</span>
          </span>
          {theme.id === "custom" && (
            <span className="absolute right-3 top-3 grid size-5 place-items-center rounded-full bg-brass text-on-brass">
              <Check size={13} strokeWidth={3} aria-hidden />
            </span>
          )}
        </button>
      </div>

      {theme.id === "custom" && (
        <div className="mt-5 grid gap-5 rounded-lg bg-well p-4 sm:grid-cols-[auto_1fr]">
          <div>
            <p id="base-label" className="text-sm font-semibold">바탕</p>
            <div role="radiogroup" aria-labelledby="base-label" className="mt-2 flex rounded-md border border-line bg-paper p-0.5">
              {(["light", "dark"] as const).map(b => (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={custom.base === b}
                  onClick={() => setCustom({ base: b })}
                  className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-semibold ${custom.base === b ? "bg-ink text-on-ink" : "text-mute hover:text-ink"}`}
                >
                  {b === "light" ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />}
                  {b === "light" ? "밝게" : "어둡게"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p id="accent-label" className="text-sm font-semibold">포인트 색</p>
            <div role="radiogroup" aria-labelledby="accent-label" className="mt-2 flex flex-wrap items-center gap-2">
              {accentSwatches.map(c => {
                const on = custom.accent.toLowerCase() === c;
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`포인트 색 ${c}`}
                    onClick={() => setCustom({ accent: c })}
                    className={`grid size-8 place-items-center rounded-full ring-offset-2 ring-offset-well ${on ? "ring-2 ring-ink" : "hover:scale-110"}`}
                    style={{ background: c }}
                  >
                    {on && <Check size={15} strokeWidth={3} className="text-white drop-shadow" aria-hidden />}
                  </button>
                );
              })}
              <label className="ml-1 flex cursor-pointer items-center gap-2 rounded-full border border-line bg-paper py-1 pl-1 pr-3 text-sm font-semibold hover:border-mute/50">
                <input
                  type="color"
                  value={custom.accent}
                  onChange={e => setCustom({ accent: e.target.value })}
                  className="size-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                />
                직접 고르기
              </label>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
