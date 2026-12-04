import { ChevronLeft, ChevronRight, Clock3, Flame, Headphones, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { Link } from "react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Cover } from "../components/Cover";
import { Page, PageHeader } from "../components/Page";
import { api } from "../lib/api";
import { useLibrary } from "../lib/library";
import { monthKey } from "../lib/listening";
import { usePlayer } from "../lib/player";

type Stats = { days: Record<string, number>; hours: number[]; top: { id: string; seconds: number }[]; prevTotal: number; first: string };

/** 초 → "3시간 20분" */
export function durKo(sec: number) {
  const m = Math.round(sec / 60);
  if (sec > 0 && m < 1) return "1분 미만";
  const h = Math.floor(m / 60);
  if (!h) return `${m}분`;
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`;
}
const shortDur = (sec: number) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${(m / 60).toFixed(m >= 600 ? 0 : 1).replace(/\.0$/, "")}시간` : `${m}분`;
};

const WD = ["일", "월", "화", "수", "목", "금", "토"];

// 한 달 동안 들은 시간: 날마다 막대, 시간대별 막대, 많이 들은 곡.
export default function StatsPage() {
  const { lib } = useLibrary();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [data, setData] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  const key = monthKey(month);
  const prevMonth = new Date(month.getFullYear(), month.getMonth() - 1, 1);
  const thisMonth = monthKey(new Date()) === key;

  useEffect(() => {
    let live = true;
    const load = () =>
      api<Stats>(`/api/listen?month=${key}&prev=${monthKey(prevMonth)}`)
        .then(d => live && (setData(d), setErr("")))
        .catch(e => live && setErr((e as Error).message));
    void load();
    // 이번 달을 보고 있으면 듣는 동안 1분마다 새로 그린다.
    const id = thisMonth ? setInterval(load, 60_000) : 0;
    return () => {
      live = false;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, thisMonth]);

  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const series = useMemo(
    () => Array.from({ length: days }, (_, i) => ({ d: i + 1, sec: data?.days[`${key}-${String(i + 1).padStart(2, "0")}`] ?? 0 })),
    [data, key, days],
  );
  const total = series.reduce((a, x) => a + x.sec, 0);
  const today = new Date();
  const elapsed = thisMonth ? today.getDate() : days;
  const listened = series.filter(x => x.sec >= 60).length;
  const best = series.reduce((a, x) => (x.sec > a.sec ? x : a), { d: 0, sec: 0 });
  const streak = (() => {
    let n = 0;
    for (let i = elapsed - 1; i >= 0; i--) {
      if (series[i].sec >= 60) n++;
      else if (!(thisMonth && i === elapsed - 1)) break;
    }
    return n;
  })();
  const diff = data && data.prevTotal > 0 ? Math.round(((total - data.prevTotal) / data.prevTotal) * 100) : null;
  const canNext = !thisMonth;
  const firstMonth = data?.first ? data.first.slice(0, 7) : key;
  const canPrev = key > firstMonth;
  const label = `${month.getFullYear()}년 ${month.getMonth() + 1}월`;

  return (
    <Page>
      <PageHeader title="듣기 기록" meta={lib?.android ? "이 휴대폰에서 들은 시간이에요" : lib?.remote ? "PC 보관함에서 들은 시간이에요(PC와 휴대폰 화면 합계)" : "이 PC의 보관함에서 들은 시간이에요"}>
        <Link to="/stats/year" className="flex h-10 items-center gap-1.5 rounded-full bg-brass px-4 text-sm font-bold text-on-brass shadow-sm hover:brightness-105">
          <Sparkles size={15} aria-hidden />
          {new Date().getFullYear()}년 결산
        </Link>
        <div className="flex items-center gap-1 rounded-full bg-paper p-1 shadow-sm ring-1 ring-line/60">
          <button
            type="button"
            aria-label="지난달"
            disabled={!canPrev}
            onClick={() => setMonth(prevMonth)}
            className="grid size-8 place-items-center rounded-full text-mute hover:bg-fog hover:text-ink disabled:opacity-30"
          >
            <ChevronLeft size={17} />
          </button>
          <span className="min-w-[6.5rem] text-center text-sm font-semibold tabular-nums" aria-live="polite">
            {label}
          </span>
          <button
            type="button"
            aria-label="다음 달"
            disabled={!canNext}
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
            className="grid size-8 place-items-center rounded-full text-mute hover:bg-fog hover:text-ink disabled:opacity-30"
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </PageHeader>

      {err && <p className="rounded-lg bg-danger-bg px-4 py-3 text-sm text-danger-ink">{err}</p>}

      <section aria-label={`${label} 요약`} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<Headphones size={16} />} label="이번 달 들은 시간" value={durKo(total)} accent>
          {diff !== null ? (
            <span className={`inline-flex items-center gap-1 ${diff >= 0 ? "text-ok-ink" : "text-mute"}`}>
              {diff >= 0 ? <TrendingUp size={13} aria-hidden /> : <TrendingDown size={13} aria-hidden />}
              지난달보다 {Math.abs(diff)}% {diff >= 0 ? "더" : "덜"}
            </span>
          ) : (
            <span>지난달 기록 없음</span>
          )}
        </Stat>
        <Stat icon={<Clock3 size={16} />} label="하루 평균" value={durKo(elapsed ? total / elapsed : 0)}>
          {elapsed}일 기준
        </Stat>
        <Stat icon={<Flame size={16} />} label={thisMonth ? "연속으로 들은 날" : "들은 날"} value={thisMonth ? `${streak}일` : `${listened}일`}>
          {thisMonth ? `이번 달 ${listened}일 들었어요` : `${days}일 가운데`}
        </Stat>
        <Stat icon={<TrendingUp size={16} />} label="가장 많이 들은 날" value={best.sec ? `${month.getMonth() + 1}월 ${best.d}일` : "—"}>
          {best.sec ? `${WD[new Date(month.getFullYear(), month.getMonth(), best.d).getDay()]}요일 · ${durKo(best.sec)}` : "아직 없어요"}
        </Stat>
      </section>

      <section aria-labelledby="daily-title" className="rounded-xl bg-paper p-5 shadow-sm ring-1 ring-line/60">
        <h2 id="daily-title" className="font-bold">
          날마다 들은 시간
        </h2>
        {total === 0 && data ? (
          <p className="mt-6 pb-6 text-center text-mute">
            {thisMonth ? "이번 달은 아직 들은 기록이 없어요. 노래를 틀면 여기에 쌓여요." : "이 달에는 들은 기록이 없어요."}
          </p>
        ) : (
          <DailyChart series={series} month={month} todayD={thisMonth ? today.getDate() : 0} avg={elapsed ? total / elapsed : 0} />
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
        <section aria-labelledby="hour-title" className="rounded-xl bg-paper p-5 shadow-sm ring-1 ring-line/60">
          <h2 id="hour-title" className="font-bold">
            언제 주로 들었나요
          </h2>
          <HourChart hours={data?.hours ?? Array(24).fill(0)} />
        </section>
        <section aria-labelledby="top-title" className="rounded-xl bg-paper p-5 shadow-sm ring-1 ring-line/60">
          <h2 id="top-title" className="font-bold">
            많이 들은 노래
          </h2>
          <TopSongs top={data?.top ?? []} />
        </section>
      </div>
    </Page>
  );
}

function Stat({ icon, label, value, children, accent }: { icon: ReactNode; label: string; value: string; children?: ReactNode; accent?: boolean }) {
  return (
    <div className={`rounded-xl p-4 shadow-sm ring-1 ${accent ? "bg-deck text-white ring-deck" : "bg-paper ring-line/60"}`}>
      <p className={`flex items-center gap-1.5 text-xs font-semibold ${accent ? "text-brass-hi" : "text-mute"}`}>
        {icon}
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight">{value}</p>
      <p className={`mt-1 text-xs ${accent ? "text-deck-mute" : "text-mute"}`}>{children}</p>
    </div>
  );
}

// 눈금: 가장 긴 날에 맞춰 15분·30분·1시간·2시간… 단위로 끊는다.
function niceMax(sec: number) {
  const steps = [15, 30, 60, 120, 180, 240, 360, 480, 720, 1440].map(m => m * 60);
  return steps.find(s => s >= sec) ?? Math.ceil(sec / 3600) * 3600;
}

function DailyChart({ series, month, todayD, avg }: { series: { d: number; sec: number }[]; month: Date; todayD: number; avg: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...series.map(x => x.sec), 60));
  const H = 180;
  const ticks = [0, 0.5, 1].map(f => f * max);
  const cur = hover !== null ? series[hover] : null;
  const wd = (d: number) => new Date(month.getFullYear(), month.getMonth(), d).getDay();

  return (
    <div className="mt-4">
      <div className="mb-2 h-5 text-sm" aria-live="polite">
        {cur ? (
          <span>
            <b className="font-semibold">
              {month.getMonth() + 1}월 {cur.d}일 ({WD[wd(cur.d)]})
            </b>
            <span className="text-mute"> · {cur.sec ? durKo(cur.sec) : "안 들었어요"}</span>
          </span>
        ) : (
          <span className="text-mute">막대를 누르거나 올려 보면 그날 들은 시간이 나와요</span>
        )}
      </div>
      <div className="relative flex gap-2">
        <div className="relative w-10 shrink-0 text-right text-[11px] tabular-nums text-mute" style={{ height: H }} aria-hidden>
          {ticks.map(t => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: H - (t / max) * H }}>
              {t ? shortDur(t) : "0"}
            </span>
          ))}
          {avg > 0 && (
            <span className="absolute right-0 -translate-y-1/2 rounded bg-hl px-1 font-semibold text-brass-ink" style={{ top: H - (Math.min(avg, max) / max) * H }}>
              평균
            </span>
          )}
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height: H }} aria-hidden>
            {ticks.map(t => (
              <div key={t} className={`absolute inset-x-0 border-t ${t ? "border-dashed border-line" : "border-line"}`} style={{ top: H - (t / max) * H }} />
            ))}
            {avg > 0 && (
              <div className="absolute inset-x-0 z-10 border-t-2 border-dashed border-brass" style={{ top: H - (Math.min(avg, max) / max) * H }} />
            )}
          </div>
          <ol className="relative flex items-end gap-[3px]" style={{ height: H }} onMouseLeave={() => setHover(null)}>
            {series.map((x, i) => {
              const h = x.sec ? Math.max(3, (x.sec / max) * H) : 0;
              const future = todayD > 0 && x.d > todayD;
              const isToday = x.d === todayD;
              return (
                <li key={x.d} className="flex h-full min-w-0 flex-1 items-end">
                  <button
                    type="button"
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onClick={() => setHover(i)}
                    aria-label={`${month.getMonth() + 1}월 ${x.d}일 ${x.sec ? durKo(x.sec) : "안 들음"}`}
                    className="group flex h-full w-full items-end"
                  >
                    <span
                      className={`stat-bar block w-full rounded-t-[3px] transition-colors ${
                        hover === i ? "bg-brass-ink" : isToday ? "bg-brass" : "bg-deck-2/85 group-hover:bg-deck"
                      }`}
                      style={{ height: h, animationDelay: `${i * 12}ms` }}
                    />
                    {!x.sec && !future && <span className="mb-0 block h-[3px] w-full rounded-full bg-line" />}
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-1.5 flex gap-[3px] text-[10px] tabular-nums text-mute" aria-hidden>
            {series.map(x => {
              const w = wd(x.d);
              const show = x.d === 1 || x.d % 5 === 0;
              return (
                <span key={x.d} className={`min-w-0 flex-1 whitespace-nowrap text-center ${x.d === todayD ? "font-bold text-brass-ink" : w === 0 ? "text-danger" : ""}`}>
                  {show ? x.d : ""}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

const hourName = (h: number) => (h === 0 ? "자정" : h === 12 ? "정오" : h < 12 ? `오전 ${h}시` : `오후 ${h - 12}시`);

function HourChart({ hours }: { hours: number[] }) {
  const max = Math.max(...hours, 1);
  const total = hours.reduce((a, b) => a + b, 0);
  const peak = hours.indexOf(Math.max(...hours));
  const parts = [
    { name: "새벽", from: 0, to: 6 },
    { name: "아침", from: 6, to: 12 },
    { name: "오후", from: 12, to: 18 },
    { name: "저녁·밤", from: 18, to: 24 },
  ].map(p => ({ ...p, sec: hours.slice(p.from, p.to).reduce((a, b) => a + b, 0) }));
  const top = parts.reduce((a, p) => (p.sec > a.sec ? p : a), parts[0]);

  if (!total) return <p className="mt-6 pb-6 text-center text-mute">아직 기록이 없어요.</p>;
  return (
    <div className="mt-2">
      <p className="text-sm text-mute">
        주로 <b className="font-semibold text-ink">{top.name}</b>에 들었어요. 가장 많이 들은 때는 {hourName(peak)} 무렵이에요.
      </p>
      <div className="mt-4 flex h-28 items-end gap-[3px]" role="img" aria-label={`시간대별 들은 시간, ${hourName(peak)}이 가장 많아요`}>
        {hours.map((s, h) => (
          <span
            key={h}
            title={`${hourName(h)} · ${durKo(s)}`}
            className={`stat-bar block min-w-0 flex-1 rounded-t-[3px] ${h === peak ? "bg-brass" : "bg-deck-2/70"}`}
            style={{ height: s ? Math.max(3, (s / max) * 112) : 2, animationDelay: `${h * 15}ms` }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-mute" aria-hidden>
        <span>0시</span>
        <span>6시</span>
        <span>12시</span>
        <span>18시</span>
        <span>24시</span>
      </div>
      <div className="mt-4 grid grid-cols-4 gap-2 text-center">
        {parts.map(p => (
          <div key={p.name} className={`rounded-lg px-1 py-2 ${p === top ? "bg-hl" : "bg-well"}`}>
            <p className="text-xs text-mute">{p.name}</p>
            <p className="text-sm font-bold tabular-nums">{Math.round((p.sec / total) * 100)}%</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function TopSongs({ top }: { top: { id: string; seconds: number }[] }) {
  const { lib } = useLibrary();
  const p = usePlayer();
  const rows = top.flatMap(t => {
    const s = lib?.songs.find(x => x.id === t.id);
    return s ? [{ s, sec: t.seconds }] : [];
  });
  if (!rows.length) return <p className="mt-6 pb-6 text-center text-mute">아직 기록이 없어요.</p>;
  const max = rows[0].sec;
  return (
    <ol className="mt-3 flex flex-col gap-1">
      {rows.slice(0, 7).map(({ s, sec }, i) => (
        <li key={s.id}>
          <button
            type="button"
            onClick={() => p.playList(rows.map(r => r.s.id).filter(id => !lib?.songs.find(x => x.id === id)?.missing), s.id, "많이 들은 노래")}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-fog"
          >
            <span className={`w-5 shrink-0 text-center text-sm font-bold tabular-nums ${i < 3 ? "text-brass-ink" : "text-mute"}`}>{i + 1}</span>
            <Cover song={s} className="size-10 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{s.title}</span>
              <span className="mt-1 flex items-center gap-2">
                <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-well">
                  <span className="block h-full rounded-full bg-brass" style={{ width: `${(sec / max) * 100}%` }} />
                </span>
                <span className="shrink-0 text-xs tabular-nums text-mute">{durKo(sec)}</span>
              </span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
