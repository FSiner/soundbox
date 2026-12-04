import { CalendarHeart, ChevronLeft, ChevronRight, Disc3, Flame, Headphones, ListPlus, Loader2, Moon, Play, Sparkles, Sun, Sunrise, Sunset } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { Cover } from "../components/Cover";
import { Page, PageHeader } from "../components/Page";
import { api } from "../lib/api";
import { useLibrary } from "../lib/library";
import { usePlayer } from "../lib/player";
import type { Song } from "../lib/types";
import { durKo } from "./StatsPage";

type YearData = { days: Record<string, number>; hours: number[]; songs: Record<string, number>; first: string; years: string[] };

const WD = ["일", "월", "화", "수", "목", "금", "토"];
const MIN_DAY = 60; // 1분 넘게 들은 날만 「들은 날」

// 시간대별 성격: 가장 많이 들은 여섯 시간 묶음
const MOODS = [
  { from: 0, name: "새벽 감성파", note: "모두 잠든 새벽에 가장 많이 들었어요", Icon: Moon },
  { from: 6, name: "아침형 리스너", note: "하루를 노래로 여는 편이에요", Icon: Sunrise },
  { from: 12, name: "한낮의 리스너", note: "일하거나 공부할 때 곁에 두는 편이에요", Icon: Sun },
  { from: 18, name: "저녁의 리스너", note: "하루를 마치고 노래로 쉬는 편이에요", Icon: Sunset },
];

function useCountUp(target: number, on: boolean, ms = 1100) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!on) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return void setV(target);
    let raf = 0;
    const t0 = performance.now();
    const f = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      setV(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [target, on, ms]);
  return v;
}

function Big({ children }: { children: ReactNode }) {
  return <p className="text-5xl font-black tracking-tight text-brass-hi tabular-nums sm:text-6xl">{children}</p>;
}
function Kicker({ children }: { children: ReactNode }) {
  return <p className="text-sm font-semibold text-deck-mute">{children}</p>;
}

export default function YearPage() {
  const { lib, songById, createPlaylist, notify } = useLibrary();
  const player = usePlayer();
  const [year, setYear] = useState(() => String(new Date().getFullYear()));
  const [data, setData] = useState<YearData | null>(null);
  const [err, setErr] = useState("");
  const [slide, setSlide] = useState(0);
  const [saving, setSaving] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    setSlide(0);
    api<YearData>(`/api/listen/year?year=${year}`)
      .then(d => live && (setData(d), setErr("")))
      .catch(e => live && setErr((e as Error).message));
    return () => {
      live = false;
    };
  }, [year]);

  const r = useMemo(() => {
    if (!data) return null;
    const dayKeys = Object.keys(data.days).sort();
    const total = dayKeys.reduce((a, k) => a + data.days[k], 0);
    const listenedDays = dayKeys.filter(k => data.days[k] >= MIN_DAY);
    // 곡: 보관함에 남아 있는 곡만(지운 곡은 표지·제목이 없어서)
    const top = Object.entries(data.songs)
      .map(([id, sec]) => ({ song: songById.get(id), sec }))
      .filter((x): x is { song: Song; sec: number } => !!x.song && x.sec >= 30)
      .sort((a, b) => b.sec - a.sec);
    const songCount = Object.keys(data.songs).length;
    // 카테고리
    const cats = new Map<string, number>();
    for (const x of top) cats.set(x.song.categoryId || "", (cats.get(x.song.categoryId || "") ?? 0) + x.sec);
    const catTotal = [...cats.values()].reduce((a, b) => a + b, 0);
    const catList = [...cats.entries()]
      .map(([id, sec]) => {
        const c = lib?.categories.find(c => c.id === id);
        return { id, name: c?.name ?? "미분류", color: c?.color ?? "var(--color-deck-mute)", sec, pct: catTotal ? sec / catTotal : 0 };
      })
      .sort((a, b) => b.sec - a.sec);
    // 달·요일·날
    const months = Array.from({ length: 12 }, (_, i) => dayKeys.filter(k => +k.slice(5, 7) === i + 1).reduce((a, k) => a + data.days[k], 0));
    const bestMonth = months.reduce((b, v, i) => (v > months[b] ? i : b), 0);
    const weekdays = Array(7).fill(0) as number[];
    for (const k of dayKeys) weekdays[new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)).getDay()] += data.days[k];
    const bestWd = weekdays.reduce((b, v, i) => (v > weekdays[b] ? i : b), 0);
    const bestDay = dayKeys.reduce((b, k) => (!b || data.days[k] > data.days[b] ? k : b), "");
    // 시간대
    const quarters = MOODS.map(m => data.hours.slice(m.from, m.from + 6).reduce((a, b) => a + b, 0));
    const mood = MOODS[quarters.reduce((b, v, i) => (v > quarters[b] ? i : b), 0)];
    const peakHour = data.hours.reduce((b, v, i) => (v > data.hours[b] ? i : b), 0);
    // 가장 길게 이어 들은 날
    let streak = 0;
    let streakEnd = "";
    let run = 0;
    let prev = 0;
    for (const k of listenedDays) {
      const t = Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
      run = prev && t - prev === 86400000 ? run + 1 : 1;
      prev = t;
      if (run > streak) {
        streak = run;
        streakEnd = k;
      }
    }
    const added = (lib?.songs ?? []).filter(s => new Date(s.addedAt).getFullYear() === +year).length;
    const avgLen = (() => {
      const d = (lib?.songs ?? []).map(s => s.duration).filter(d => d > 0);
      return d.length ? d.reduce((a, b) => a + b, 0) / d.length : 210;
    })();
    return { total, listenedDays: listenedDays.length, top, songCount, catList, months, bestMonth, weekdays, bestWd, bestDay, mood, peakHour, quarters, streak, streakEnd, added, avgLen, firstDay: dayKeys[0] ?? "" };
  }, [data, songById, lib, year]);

  const slides = r && r.total >= MIN_DAY ? ["total", "song", "cat", "month", "time", "streak", "end"] : [];
  const n = slides.length;
  const go = (d: number) => setSlide(s => Math.max(0, Math.min(n - 1, s + d)));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation(); // 앞뒤 화살표는 원래 곡 넘기기 단축키라 여기서 멈춘다
      go(e.key === "ArrowRight" ? 1 : -1);
    }
  };

  const totalUp = useCountUp(r?.total ?? 0, slides[slide] === "total");
  const topIds = r?.top.slice(0, 30).map(x => x.song.id) ?? [];
  const playTop = () => topIds.length && player.playList(topIds, topIds[0], `${year} 올해의 노래`);
  const saveTop = async () => {
    if (!topIds.length) return;
    setSaving(true);
    try {
      await createPlaylist(`${year} 올해의 노래`, topIds);
      notify(`「${year} 올해의 노래」 재생목록에 ${topIds.length}곡을 담았어요.`);
    } catch (e) {
      notify((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  const years = data?.years.length ? data.years : [year];
  const yi = years.indexOf(year);
  const where = lib?.android ? "이 휴대폰에서" : lib?.remote ? "PC 보관함에서" : "이 PC에서";
  const fmtDay = (k: string) => (k ? `${+k.slice(5, 7)}월 ${+k.slice(8, 10)}일` : "");
  const lateStart = r?.firstDay && r.firstDay > `${year}-01-07`;

  const body = (() => {
    if (!r) return null;
    const k = slides[slide];
    if (k === "total") {
      const h = Math.floor(totalUp / 3600);
      const m = Math.floor((totalUp % 3600) / 60);
      return (
        <>
          <Kicker>{year}년, 사운드박스와 함께한 시간</Kicker>
          <Big>{h ? `${h}시간 ${m}분` : `${m}분`}</Big>
          <p className="max-w-sm text-deck-mute">
            노래 <b className="text-on-ink">약 {Math.max(1, Math.round(r.total / r.avgLen)).toLocaleString()}곡</b> 분량이에요. {r.listenedDays}일 동안 {r.songCount.toLocaleString()}곡을 들었어요.
          </p>
          <Headphones className="mt-4 text-brass-hi/30" size={96} strokeWidth={1.2} aria-hidden />
        </>
      );
    }
    if (k === "song") {
      const [first, ...rest] = r.top;
      if (!first) return <Kicker>보관함에 남아 있는 곡 가운데 들은 기록이 없어요.</Kicker>;
      return (
        <>
          <Kicker>올해의 노래</Kicker>
          <div className="flex items-center gap-4">
            <Cover song={first.song} className="size-24 shadow-xl ring-2 ring-brass-hi sm:size-28" dark />
            <div className="min-w-0 text-left">
              <p className="line-clamp-2 text-2xl font-black tracking-tight text-on-ink sm:text-3xl">{first.song.title}</p>
              <p className="truncate text-deck-mute">{first.song.artist}</p>
              <p className="mt-1 text-sm font-semibold text-brass-hi">
                {durKo(first.sec)}
                {first.song.duration > 0 && ` · 약 ${Math.max(1, Math.round(first.sec / first.song.duration))}번`}
              </p>
            </div>
          </div>
          {rest.length > 0 && (
            <ol className="mt-2 w-full max-w-sm space-y-1.5 text-left">
              {rest.slice(0, 4).map((x, i) => (
                <li key={x.song.id} className="flex items-center gap-3 rounded-lg bg-black/15 px-3 py-1.5">
                  <span className="w-4 text-sm font-black text-brass-hi tabular-nums">{i + 2}</span>
                  <Cover song={x.song} className="size-8" dark />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-on-ink">{x.song.title}</span>
                  <span className="shrink-0 text-xs text-deck-mute tabular-nums">{durKo(x.sec)}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      );
    }
    if (k === "cat") {
      const best = r.catList[0];
      return (
        <>
          <Kicker>가장 자주 연 서랍</Kicker>
          <p className="text-4xl font-black tracking-tight text-on-ink sm:text-5xl">{best?.name ?? "—"}</p>
          {best && <p className="text-brass-hi">들은 시간의 {Math.round(best.pct * 100)}%가 이 카테고리였어요</p>}
          <ul className="mt-3 w-full max-w-sm space-y-2.5 text-left">
            {r.catList.slice(0, 5).map((c, i) => (
              <li key={c.id || "none"}>
                <div className="flex justify-between text-sm">
                  <span className="font-semibold text-on-ink">{c.name}</span>
                  <span className="text-deck-mute tabular-nums">{Math.round(c.pct * 100)}%</span>
                </div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-black/25">
                  <div className="year-grow h-full rounded-full" style={{ width: `${Math.max(2, c.pct * 100)}%`, background: c.color, animationDelay: `${i * 0.08}s` }} />
                </div>
              </li>
            ))}
          </ul>
        </>
      );
    }
    if (k === "month") {
      const max = Math.max(...r.months, 1);
      const bd = r.bestDay;
      const bdDate = bd ? new Date(+bd.slice(0, 4), +bd.slice(5, 7) - 1, +bd.slice(8, 10)) : null;
      return (
        <>
          <Kicker>가장 많이 들은 달</Kicker>
          <p className="text-4xl font-black tracking-tight text-on-ink sm:text-5xl">{r.bestMonth + 1}월</p>
          <p className="text-brass-hi">{durKo(r.months[r.bestMonth])} 들었어요</p>
          <div className="mt-3 flex h-32 w-full max-w-sm items-end gap-1" role="img" aria-label={`달마다 들은 시간, 가장 많은 달은 ${r.bestMonth + 1}월`}>
            {r.months.map((v, i) => (
              <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <div
                  className={`year-rise w-full rounded-t ${i === r.bestMonth ? "bg-brass-hi" : "bg-deck-mute/35"}`}
                  style={{ height: `${v ? Math.max(4, (v / max) * 100) : 1.5}%`, animationDelay: `${i * 0.04}s` }}
                />
                <span className={`text-[10px] tabular-nums ${i === r.bestMonth ? "font-bold text-brass-hi" : "text-deck-mute"}`}>{i + 1}</span>
              </div>
            ))}
          </div>
          {bdDate && (
            <p className="mt-2 max-w-sm text-sm text-deck-mute">
              하루 중에선 <b className="text-on-ink">{fmtDay(bd)} {WD[bdDate.getDay()]}요일</b>에 가장 많이, {durKo(data!.days[bd])} 들었어요.
            </p>
          )}
        </>
      );
    }
    if (k === "time") {
      const M = r.mood;
      const max = Math.max(...data!.hours, 1);
      return (
        <>
          <Kicker>당신은</Kicker>
          <M.Icon className="text-brass-hi" size={44} aria-hidden />
          <p className="text-4xl font-black tracking-tight text-on-ink sm:text-5xl">{M.name}</p>
          <p className="max-w-sm text-deck-mute">
            {M.note}. 가장 많이 들은 때는 <b className="text-on-ink">{r.peakHour}시</b>, 요일로는 <b className="text-on-ink">{WD[r.bestWd]}요일</b>이에요.
          </p>
          <div className="mt-3 flex h-20 w-full max-w-sm items-end gap-[3px]" role="img" aria-label={`시간대별 들은 시간, 가장 많은 때는 ${r.peakHour}시`}>
            {data!.hours.map((v, h) => (
              <div key={h} className={`year-rise flex-1 rounded-t-sm ${h === r.peakHour ? "bg-brass-hi" : "bg-deck-mute/35"}`} style={{ height: `${v ? Math.max(5, (v / max) * 100) : 2}%`, animationDelay: `${h * 0.02}s` }} />
            ))}
          </div>
          <div className="flex w-full max-w-sm justify-between text-[10px] text-deck-mute tabular-nums">
            <span>0시</span>
            <span>6시</span>
            <span>12시</span>
            <span>18시</span>
            <span>24시</span>
          </div>
        </>
      );
    }
    if (k === "streak") {
      const startK = (() => {
        if (!r.streakEnd) return "";
        const d = new Date(+r.streakEnd.slice(0, 4), +r.streakEnd.slice(5, 7) - 1, +r.streakEnd.slice(8, 10) - (r.streak - 1));
        return `${d.getMonth() + 1}월 ${d.getDate()}일`;
      })();
      return (
        <>
          <Kicker>가장 길게 이어 들은 기록</Kicker>
          <Flame className="text-brass-hi" size={44} aria-hidden />
          <Big>{r.streak}일 연속</Big>
          {r.streak > 1 && (
            <p className="text-deck-mute">
              {startK} ~ {fmtDay(r.streakEnd)}
            </p>
          )}
          <div className="mt-4 grid w-full max-w-sm grid-cols-2 gap-2 text-left">
            <div className="rounded-lg bg-black/15 px-3 py-2.5">
              <p className="text-xs text-deck-mute">들은 날</p>
              <p className="text-xl font-black text-on-ink">{r.listenedDays}일</p>
            </div>
            <div className="rounded-lg bg-black/15 px-3 py-2.5">
              <p className="text-xs text-deck-mute">올해 새로 받은 노래</p>
              <p className="text-xl font-black text-on-ink">{r.added.toLocaleString()}곡</p>
            </div>
          </div>
        </>
      );
    }
    // 마무리: 한 장 요약
    const first = r.top[0];
    return (
      <>
        <Kicker>{year}년 나의 사운드박스</Kicker>
        <div className="grid w-full max-w-sm grid-cols-2 gap-2 text-left">
          {[
            ["들은 시간", durKo(r.total)],
            ["들은 날", `${r.listenedDays}일`],
            ["올해의 노래", first?.song.title ?? "—"],
            ["가장 자주 연 서랍", r.catList[0]?.name ?? "—"],
            ["가장 많이 들은 달", `${r.bestMonth + 1}월`],
            ["리스너 유형", r.mood.name],
          ].map(([a, b]) => (
            <div key={a} className="min-w-0 rounded-lg bg-black/15 px-3 py-2.5">
              <p className="text-xs text-deck-mute">{a}</p>
              <p className="truncate font-black text-on-ink">{b}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={playTop} disabled={!topIds.length} className="flex h-10 items-center gap-2 rounded-full bg-brass-hi px-4 text-sm font-bold text-on-brass hover:brightness-105 disabled:opacity-40">
            <Play size={16} fill="currentColor" aria-hidden />
            올해의 노래 듣기
          </button>
          <button
            type="button"
            onClick={saveTop}
            disabled={!topIds.length || saving}
            className="flex h-10 items-center gap-2 rounded-full border border-deck-mute/40 px-4 text-sm font-semibold text-on-ink hover:border-brass-hi hover:text-brass-hi disabled:opacity-40"
          >
            {saving ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <ListPlus size={16} aria-hidden />}
            재생목록으로 저장
          </button>
        </div>
        <p className="text-xs text-deck-mute">많이 들은 순서로 {topIds.length}곡</p>
      </>
    );
  })();

  return (
    <Page>
      <PageHeader title={`${year}년 결산`} meta={`${where} 들은 기록으로 만든 올해의 요약이에요`}>
        <div className="flex items-center gap-2">
          {years.length > 1 && (
            <div className="flex items-center gap-1 rounded-full bg-paper p-1 shadow-sm ring-1 ring-line/60">
              <button type="button" aria-label="지난해" disabled={yi <= 0} onClick={() => setYear(years[yi - 1])} className="grid size-8 place-items-center rounded-full text-mute hover:bg-fog hover:text-ink disabled:opacity-30">
                <ChevronLeft size={17} />
              </button>
              <span className="min-w-[4rem] text-center text-sm font-semibold tabular-nums">{year}년</span>
              <button type="button" aria-label="다음 해" disabled={yi < 0 || yi >= years.length - 1} onClick={() => setYear(years[yi + 1])} className="grid size-8 place-items-center rounded-full text-mute hover:bg-fog hover:text-ink disabled:opacity-30">
                <ChevronRight size={17} />
              </button>
            </div>
          )}
          <Link to="/stats" className="rounded-full border border-line bg-paper px-3.5 py-2 text-sm font-semibold hover:border-brass hover:text-brass-ink">
            듣기 기록
          </Link>
        </div>
      </PageHeader>

      {err && <p className="rounded-lg bg-danger-bg px-4 py-3 text-sm text-danger-ink">{err}</p>}

      {!data && !err && (
        <div className="grid h-72 place-items-center text-mute">
          <Loader2 className="animate-spin" aria-label="불러오는 중" />
        </div>
      )}

      {data && !n && (
        <div className="grid place-items-center gap-3 rounded-xl bg-paper px-6 py-16 text-center shadow-sm ring-1 ring-line/60">
          <CalendarHeart size={40} className="text-brass" aria-hidden />
          <p className="font-bold">{year}년에는 아직 들은 기록이 없어요</p>
          <p className="max-w-sm text-sm text-mute">노래를 틀면 들은 시간이 쌓이고, 여기에서 한 해를 돌아볼 수 있어요.</p>
        </div>
      )}

      {n > 0 && (
        <div
          ref={panel}
          tabIndex={0}
          onKeyDown={onKey}
          role="group"
          aria-roledescription="넘겨 보는 카드"
          aria-label={`${year}년 결산 ${slide + 1}/${n}`}
          className="year-card relative mx-auto flex w-full max-w-xl flex-col overflow-hidden rounded-2xl text-on-ink shadow-xl outline-none ring-1 ring-black/10 focus-visible:ring-2 focus-visible:ring-brass-hi"
        >
          <div className="flex gap-1.5 px-5 pt-4" aria-hidden>
            {slides.map((s, i) => (
              <button key={s} type="button" tabIndex={-1} onClick={() => setSlide(i)} className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                <span className={`block h-full rounded-full bg-brass-hi transition-[width] duration-300 ${i <= slide ? "w-full" : "w-0"}`} />
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between px-5 pt-3 text-xs font-semibold text-deck-mute">
            <span className="flex items-center gap-1.5">
              <Disc3 size={14} aria-hidden /> 사운드박스 {year}
            </span>
            <span className="tabular-nums">
              {slide + 1} / {n}
            </span>
          </div>

          <div key={`${year}-${slide}`} className="year-slide flex min-h-[26rem] flex-col items-center justify-center gap-3 px-6 py-8 text-center" aria-live="polite">
            {body}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-white/10 px-4 py-3">
            <button type="button" onClick={() => go(-1)} disabled={slide === 0} className="flex h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-deck-mute hover:text-on-ink disabled:opacity-30">
              <ChevronLeft size={18} aria-hidden /> 이전
            </button>
            {slide < n - 1 ? (
              <button type="button" onClick={() => go(1)} className="flex h-10 items-center gap-1 rounded-full bg-brass-hi pl-4 pr-3 text-sm font-bold text-on-brass hover:brightness-105">
                다음 <ChevronRight size={18} aria-hidden />
              </button>
            ) : (
              <button type="button" onClick={() => setSlide(0)} className="flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-deck-mute hover:text-on-ink">
                <Sparkles size={16} aria-hidden /> 처음부터
              </button>
            )}
          </div>
        </div>
      )}

      {n > 0 && lateStart && <p className="text-center text-xs text-mute">듣기 기록은 {fmtDay(r!.firstDay)}부터 쌓였어요. 그 전에 들은 시간은 들어 있지 않아요.</p>}
    </Page>
  );
}
