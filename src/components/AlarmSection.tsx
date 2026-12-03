import { AlarmClock, BellRing, Calculator, ChevronDown, Keyboard, Plus, SkipForward, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { spanKo, timeKo, whenKo } from "../lib/format";
import { useLibrary } from "../lib/library";
import { usePlayer } from "../lib/player";
import { useSleep, type Alarm, type AlarmMission } from "../lib/sleep";

const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // 월요일부터 보여 준다

export function daysKo(days: number[]) {
  const s = [...days].sort().join("");
  if (!days.length) return "한 번";
  if (s === "0123456") return "매일";
  if (s === "12345") return "평일";
  if (s === "06") return "주말";
  return WEEK.filter(d => days.includes(d)).map(d => DAY_NAMES[d]).join(" ");
}

const missions: { id: AlarmMission; label: string; hint: string }[] = [
  { id: "none", label: "바로 끄기", hint: "단추를 누르면 꺼져요." },
  { id: "math", label: "암산 3문제", hint: "덧셈·뺄셈 세 문제를 맞혀야 꺼져요. 잠이 확 깨요." },
  { id: "type", label: "문장 따라 쓰기", hint: "화면에 나온 문장을 똑같이 써야 꺼져요." },
];

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-brass" : "bg-mute/45"}`}
    >
      <span className={`absolute left-1 top-1 size-5 rounded-full bg-paper shadow transition-transform ${on ? "translate-x-5" : ""}`} />
    </button>
  );
}

const hm = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return { ampm: h < 12 ? "오전" : "오후", clock: `${h % 12 || 12}:${String(m).padStart(2, "0")}` };
};

// 잠들기 · 알람 칸의 알람 부분: 알람 여러 개, 누르면 그 알람의 설정이 펼쳐진다.
export function AlarmSection() {
  const s = useSleep();
  const { lib } = useLibrary();
  const [open, setOpen] = useState<string | null>(null);

  const add = () => {
    const id = s.addAlarm();
    setOpen(id);
  };

  return (
    <section aria-labelledby="alarm-title" className="border-t border-line px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <h3 id="alarm-title" className="flex items-center gap-2 font-semibold">
          <AlarmClock size={16} className="text-brass-ink" aria-hidden /> 기상 알람
        </h3>
        {s.alarmSupported && (
          <button
            type="button"
            onClick={add}
            className="flex items-center gap-1 rounded-full border border-line px-3 py-1 text-sm font-semibold hover:border-mute/60"
          >
            <Plus size={15} aria-hidden /> 알람 추가
          </button>
        )}
      </div>

      {!s.alarmSupported ? (
        <p className="mt-2 text-sm text-mute">
          알람은 PC의 사운드박스나 안드로이드 사운드박스 앱에서 맞춰요. 휴대폰 브라우저는 화면이 꺼지면 시간을 세지 못해서요.
        </p>
      ) : (
        <>
          {s.nextAlarm ? (
            <p className="mt-1 text-sm" role="status">
              다음 알람은 <span className="font-semibold text-brass-ink">{whenKo(s.nextAlarm.nextAt, s.now)}</span>
              <span className="text-mute"> · {spanKo(s.nextAlarm.nextAt - s.now)} 뒤</span>
            </p>
          ) : (
            <p className="mt-1 text-sm text-mute" role="status">
              {s.alarms.length ? "켜진 알람이 없어요." : "알람을 추가해 보세요. 요일마다 다른 시각도 맞출 수 있어요."}
            </p>
          )}

          <ul className="mt-3 flex flex-col gap-2">
            {s.alarms.map(a => (
              <AlarmRow key={a.id} a={a} open={open === a.id} onOpen={() => setOpen(open === a.id ? null : a.id)} lib={lib} />
            ))}
          </ul>

          <p className="mt-4 rounded-md bg-well px-3 py-2 text-xs text-mute">
            {lib?.android
              ? "휴대폰의 알람 시계에 맡겨 두어서 앱을 닫아도 시각이 되면 사운드박스가 열리며 울려요. 무음 모드여도 미디어 음량으로 울리니 음량을 확인해 주세요."
              : "PC와 사운드박스를 켜 둔 채로 주무세요. 알람이 켜져 있는 동안은 PC가 절전 모드로 들어가지 않아요(화면은 꺼져도 돼요). 스피커 음량도 확인해 주세요."}
          </p>
        </>
      )}
    </section>
  );
}

function AlarmRow({ a, open, onOpen, lib }: { a: Alarm; open: boolean; onOpen: () => void; lib: ReturnType<typeof useLibrary>["lib"] }) {
  const s = useSleep();
  const set = (patch: Parameters<typeof s.updateAlarm>[1]) => s.updateAlarm(a.id, patch);
  const t = hm(a.time);
  const chip = (on: boolean) =>
    `grid h-9 min-w-9 place-items-center rounded-full border px-2 text-sm font-semibold ${on ? "border-brass bg-hl text-brass-ink" : "border-line text-mute hover:border-mute/60"}`;
  const toggleDay = (d: number) => set({ days: a.days.includes(d) ? a.days.filter(x => x !== d) : [...a.days, d], on: true });
  const sub = [daysKo(a.days), a.label, a.mission !== "none" ? missions.find(m => m.id === a.mission)?.label : ""].filter(Boolean).join(" · ");

  return (
    <li className={`rounded-lg border ${open ? "border-brass/60 bg-hl/40" : "border-line"}`}>
      <div className="flex items-center gap-3 px-3 py-2.5">
        <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className={`min-w-0 flex-1 ${a.on ? "" : "opacity-50"}`}>
            <span className="flex items-baseline gap-1.5">
              <span className="text-sm font-semibold text-mute">{t.ampm}</span>
              <span className="text-2xl font-bold tabular-nums tracking-tight">{t.clock}</span>
            </span>
            <span className="block truncate text-xs text-mute">
              {sub}
              {a.on && a.snoozed > 0 && a.nextAt ? ` · ${timeKo(a.nextAt)}에 다시 울려요` : ""}
            </span>
          </span>
          <ChevronDown size={16} className={`shrink-0 text-mute transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        <Switch on={a.on} onChange={on => set({ on })} label={`${t.ampm} ${t.clock} 알람`} />
      </div>

      {open && (
        <div className="border-t border-line px-3 pb-3 pt-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor={`t-${a.id}`} className="block text-xs font-semibold text-mute">
                시각
              </label>
              <input
                id={`t-${a.id}`}
                type="time"
                value={a.time}
                onChange={e => e.target.value && set({ time: e.target.value, on: true })}
                className="mt-1 rounded-md border border-line bg-paper px-3 py-1.5 text-xl font-bold tabular-nums"
              />
            </div>
            <div className="min-w-0 flex-1">
              <label htmlFor={`l-${a.id}`} className="block text-xs font-semibold text-mute">
                이름 <span className="font-normal">(선택)</span>
              </label>
              <input
                id={`l-${a.id}`}
                value={a.label}
                maxLength={30}
                placeholder="예: 출근"
                onChange={e => set({ label: e.target.value })}
                className="mt-1 w-full rounded-md border border-line bg-paper px-3 py-2 text-sm"
              />
            </div>
          </div>

          <p id={`d-${a.id}`} className="mt-4 text-xs font-semibold text-mute">
            요일 <span className="font-normal">(고르지 않으면 한 번만)</span>
          </p>
          <div role="group" aria-labelledby={`d-${a.id}`} className="mt-1.5 flex flex-wrap gap-1.5">
            {WEEK.map(d => (
              <button key={d} type="button" aria-pressed={a.days.includes(d)} onClick={() => toggleDay(d)} className={chip(a.days.includes(d))}>
                <span className={d === 0 ? "text-danger" : d === 6 ? "text-[#3b6fb6]" : ""}>{DAY_NAMES[d]}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-1.5 text-xs">
            {[
              ["매일", [0, 1, 2, 3, 4, 5, 6]],
              ["평일", [1, 2, 3, 4, 5]],
              ["주말", [0, 6]],
              ["한 번", []],
            ].map(([label, days]) => (
              <button
                key={label as string}
                type="button"
                onClick={() => set({ days: days as number[], on: true })}
                className="rounded px-2 py-1 font-semibold text-mute hover:bg-fog hover:text-ink"
              >
                {label as string}
              </button>
            ))}
          </div>

          <label htmlFor={`s-${a.id}`} className="mt-4 block text-xs font-semibold text-mute">
            울릴 소리
          </label>
          <select id={`s-${a.id}`} value={a.sound} onChange={e => set({ sound: e.target.value })} className="mt-1 w-full rounded-md border border-line bg-paper px-3 py-2 text-sm">
            <option value="chime">기본 알람음 (종소리)</option>
            <option value="all">모든 노래 섞어서</option>
            {!!lib?.playlists.length && (
              <optgroup label="재생목록">
                {lib.playlists.map(pl => (
                  <option key={pl.id} value={`pl:${pl.id}`}>
                    {pl.name}
                  </option>
                ))}
              </optgroup>
            )}
            {!!lib?.categories.length && (
              <optgroup label="카테고리">
                {lib.categories.map(c => (
                  <option key={c.id} value={`cat:${c.id}`}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <p id={`m-${a.id}`} className="mt-4 text-xs font-semibold text-mute">
            끄는 방법
          </p>
          <div role="radiogroup" aria-labelledby={`m-${a.id}`} className="mt-1 flex rounded-md border border-line p-0.5">
            {missions.map(m => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={a.mission === m.id}
                onClick={() => set({ mission: m.id })}
                className={`flex-1 rounded px-1.5 py-1.5 text-sm font-semibold ${a.mission === m.id ? "bg-ink text-on-ink" : "text-mute hover:text-ink"}`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-mute">{missions.find(m => m.id === a.mission)?.hint}</p>

          <div className="mt-4 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3">
            <label htmlFor={`v-${a.id}`} className="text-sm font-semibold">
              음량 <span className="ml-1 font-normal tabular-nums text-mute">{Math.round(a.volume * 100)}%</span>
            </label>
            <input
              id={`v-${a.id}`}
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={a.volume}
              onChange={e => set({ volume: Number(e.target.value) })}
              className="w-32 accent-brass"
            />
            <label htmlFor={`f-${a.id}`} className="text-sm font-semibold">
              작게 시작해서 점점 크게
            </label>
            <input id={`f-${a.id}`} type="checkbox" checked={a.fadeIn} onChange={e => set({ fadeIn: e.target.checked })} className="size-4 justify-self-end accent-brass" />
            <label htmlFor={`z-${a.id}`} className="text-sm font-semibold">
              다시 알림
            </label>
            <div className="flex gap-1.5">
              <select
                id={`z-${a.id}`}
                value={a.snooze}
                onChange={e => set({ snooze: Number(e.target.value) })}
                className="rounded-md border border-line bg-paper px-2 py-1 text-sm"
              >
                <option value={0}>안 함</option>
                {[5, 10, 15].map(m => (
                  <option key={m} value={m}>
                    {m}분 뒤
                  </option>
                ))}
              </select>
              {a.snooze > 0 && (
                <select
                  aria-label="다시 알림 횟수"
                  value={a.snoozeMax}
                  onChange={e => set({ snoozeMax: Number(e.target.value) })}
                  className="rounded-md border border-line bg-paper px-2 py-1 text-sm"
                >
                  {[1, 3, 5, 10].map(n => (
                    <option key={n} value={n}>
                      {n}번까지
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {a.on && a.days.length > 0 && a.nextAt > 0 && (
              <button
                type="button"
                onClick={() => s.skipNext(a.id)}
                className="flex items-center gap-1 rounded-md border border-line px-3 py-1.5 text-sm font-semibold hover:border-mute/60"
              >
                <SkipForward size={14} aria-hidden /> {new Date(a.nextAt).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric", weekday: "short" })} 한 번 건너뛰기
              </button>
            )}
            <button
              type="button"
              onClick={() => s.removeAlarm(a.id)}
              className="ml-auto flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-semibold text-danger hover:bg-danger-bg"
            >
              <Trash2 size={14} aria-hidden /> 지우기
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

const PHRASES = ["오늘도 좋은 하루", "나는 지금 일어났다", "물 한 잔 마시기", "창문 열고 기지개", "다시 눕지 않기"];

function makeProblems() {
  return Array.from({ length: 3 }, () => {
    const add = Math.random() < 0.6;
    const x = 12 + Math.floor(Math.random() * 78);
    const y = 6 + Math.floor(Math.random() * (add ? 70 : x - 6));
    return add ? { q: `${x} + ${y}`, a: x + y } : { q: `${x} − ${y}`, a: x - y };
  });
}

// 알람이 울리는 동안 화면 전체를 덮는다. 끄는 방법이 정해져 있으면 그 문제를 풀어야 꺼진다.
export function AlarmRinging() {
  const s = useSleep();
  const p = usePlayer();
  const [mission, setMission] = useState(false);
  const a = s.ringingAlarm;
  useEffect(() => {
    if (!s.ringing) setMission(false);
  }, [s.ringing]);
  if (!s.ringing) return null;
  const now = new Date(s.now);
  const canSnooze = !!a && a.snooze > 0 && a.snoozed < a.snoozeMax;
  const left = a ? a.snoozeMax - a.snoozed : 0;
  const needMission = !!a && a.mission !== "none";

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="ring-title" className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-deck p-6 text-white">
      <div className="ring-glow pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative flex w-full max-w-sm flex-col items-center text-center">
        {!mission && (
          <span className="ring-bell grid size-16 place-items-center rounded-full bg-deck-2 text-brass-hi">
            <BellRing size={30} aria-hidden />
          </span>
        )}
        <p className={`font-bold tabular-nums tracking-tight ${mission ? "text-3xl" : "mt-6 text-6xl"}`}>
          {now.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false })}
        </p>
        <h2 id="ring-title" className="mt-3 text-xl font-bold">
          {a?.label || "일어날 시간이에요"}
        </h2>
        <p className="mt-1 min-h-5 w-full truncate text-sm text-deck-mute">{p.current && p.playing ? `${p.current.title}` : "기본 알람음"}</p>

        {mission && a ? (
          <Mission kind={a.mission} onDone={s.dismiss} />
        ) : (
          <>
            <button
              type="button"
              autoFocus
              onClick={() => {
                if (needMission) {
                  s.hush();
                  setMission(true);
                } else s.dismiss();
              }}
              className="mt-8 flex h-14 w-full items-center justify-center gap-2 rounded-full bg-brass-hi text-lg font-bold text-on-brass hover:brightness-110"
            >
              {a?.mission === "math" ? <Calculator size={19} aria-hidden /> : a?.mission === "type" ? <Keyboard size={19} aria-hidden /> : null}
              {needMission ? "문제 풀고 끄기" : "알람 끄기"}
            </button>
            {canSnooze && (
              <button type="button" onClick={s.snooze} className="mt-3 h-12 w-full rounded-full border border-deck-mute/50 font-semibold text-white hover:bg-deck-2">
                {a.snooze}분 더 자기 <span className="font-normal text-deck-mute">(남은 {left}번)</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Mission({ kind, onDone }: { kind: AlarmMission; onDone: () => void }) {
  const s = useSleep();
  const problems = useMemo(makeProblems, []);
  const phrase = useMemo(() => PHRASES[Math.floor(Math.random() * PHRASES.length)], []);
  const [step, setStep] = useState(0);
  const [val, setVal] = useState("");
  const [wrong, setWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), [step]);

  const total = kind === "math" ? problems.length : 1;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    s.hush();
    const ok = kind === "math" ? Number(val.trim()) === problems[step].a : val.replace(/\s+/g, " ").trim() === phrase;
    if (!ok) {
      setWrong(true);
      setVal("");
      return;
    }
    setWrong(false);
    setVal("");
    if (step + 1 >= total) onDone();
    else setStep(step + 1);
  };

  return (
    <form onSubmit={submit} className="mt-6 w-full">
      <div className="flex justify-center gap-1.5" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-1.5 w-8 rounded-full ${i < step ? "bg-brass-hi" : i === step ? "bg-white" : "bg-deck-2"}`} />
        ))}
      </div>
      <label htmlFor="mission-input" className="mt-5 block text-4xl font-bold tabular-nums tracking-tight">
        {kind === "math" ? `${problems[step].q} = ?` : <span className="text-2xl">「{phrase}」</span>}
      </label>
      {kind === "type" && <p className="mt-1 text-sm text-deck-mute">위 문장을 똑같이 써 주세요</p>}
      <input
        ref={input}
        id="mission-input"
        value={val}
        onChange={e => {
          setVal(e.target.value);
          setWrong(false);
        }}
        inputMode={kind === "math" ? "numeric" : "text"}
        autoComplete="off"
        className={`mt-4 h-14 w-full rounded-xl border-2 bg-deck-2 px-4 text-center text-2xl font-bold text-white outline-none focus:border-brass-hi ${wrong ? "border-danger" : "border-deck-mute/40"}`}
        aria-invalid={wrong}
        aria-describedby="mission-msg"
      />
      <p id="mission-msg" className="mt-2 min-h-5 text-sm text-[#f0a49b]" role="alert">
        {wrong ? "틀렸어요. 다시 해 보세요." : ""}
      </p>
      <button type="submit" className="mt-2 h-14 w-full rounded-full bg-brass-hi text-lg font-bold text-on-brass hover:brightness-110">
        {step + 1 >= total ? "맞히고 끄기" : "다음 문제"}
      </button>
      <p className="mt-3 text-xs text-deck-mute">푸는 동안 30초씩 소리가 작아져요</p>
    </form>
  );
}
