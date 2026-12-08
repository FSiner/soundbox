import { useEffect, useState } from "react";
import { api } from "./api";
import type { Song } from "./types";

// 가사: LRCLIB(무료 가사 모음, 열쇠 없이 씀)에서 곡 제목·가수·길이로 찾아, 엔진에 맡겨 보관함에 둔다.
// 한 번 찾은 곡은 인터넷 없이도 보인다. 못 찾은 곡도 「없음」으로 적어 두고 일주일 뒤에 다시 찾아본다.

export type LyricsSource = { id: number; track: string; artist: string; duration: number };

export type LyricsDoc = {
  status: "found" | "none" | "instrumental" | "unknown";
  synced?: string;
  plain?: string;
  source?: LyricsSource;
  /** 가사 시간을 이만큼(초) 늦춘다. 영상 앞부분이 음원보다 길 때 맞춘다. */
  offset?: number;
  /** 영상 길이가 음원과 달라 시간이 어긋날 수 있다. */
  approx?: boolean;
  manual?: boolean;
  at?: number;
  /** 찾은 방법의 판(LOOKUP_V). */
  v?: number;
};

export type LrcLine = { t: number; text: string };

type Record = {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
};

const BASE = "https://lrclib.net";
const CLIENT = "Soundbox (https://github.com/FSiner/soundbox)";
const RETRY_NONE = 7 * 24 * 3600 * 1000;

/** [mm:ss.xx] 줄을 시간순으로. 한 줄에 시간이 여럿이면 각각 넣고, 낱말 시간 <mm:ss.xx> 은 지운다. */
export function parseLrc(text: string): LrcLine[] {
  const out: LrcLine[] = [];
  const tag = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
  for (const raw of text.split(/\r?\n/)) {
    const times: number[] = [];
    let m: RegExpExecArray | null;
    let last = 0;
    tag.lastIndex = 0;
    while ((m = tag.exec(raw)) && m.index === last) {
      times.push(Number(m[1]) * 60 + Number(m[2].replace(":", ".")));
      last = tag.lastIndex;
    }
    if (!times.length) continue;
    const words = raw.slice(last).replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, "").trim();
    for (const t of times) out.push({ t, text: words });
  }
  out.sort((a, b) => a.t - b.t);
  // 맨 끝의 빈 줄(곡 끝 표시)은 남겨 둬서 마지막 가사가 끝까지 켜져 있지 않게 한다.
  return out;
}

/** 지금 재생 위치에서 켜야 할 줄 번호(-1: 첫 줄 전). */
export function lineAt(lines: LrcLine[], t: number) {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

const NOISE =
  /(official|music\s*video|m\/?v|lyrics?|audio|video|visuali[sz]er|가사|뮤직\s*비디오|뮤비|live|라이브|performance|teaser|special|clip|4k|hd|color\s*coded|eng|han|rom|sub|자막|full\s*ver|ver\.?|version|pre-?release)/i;

function stripNoise(t: string) {
  return t
    .replace(/【[^】]*】|\[[^\]]*\]|〖[^〗]*〗/g, " ")
    .replace(/\(([^)]*)\)/g, (all, inner: string) => (NOISE.test(inner) ? " " : all))
    .replace(/\b(official\s*(music\s*)?(video|audio|mv)|lyrics?\s*video|m\/v|mv)\b/gi, " ")
    .replace(/\s(?:[|｜/]|l\s).*$/, " ")
    .replace(/^\s*\d{1,3}\.\s+/, "")
    .replace(/#\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanArtist(a: string) {
  return a
    .replace(/\s*-\s*topic$/i, "")
    .replace(/vevo$/i, "")
    .replace(/\b(official|오피셜)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** 유튜브 제목에서 노래 제목과 가수를 짐작한다. */
export function guessTrack(song: Pick<Song, "title" | "artist">): { track: string; artist: string } {
  const t = stripNoise(song.title);
  let artist = "";
  let track = t;
  const quoted = t.match(/^(.+?)\s*['‘"“「『]([^'’"”」』]+)['’"”」』]/);
  const dashed = t.match(/^(.+?)\s+[-–—_]\s+(.+)$/);
  if (dashed) {
    artist = dashed[1];
    track = dashed[2];
  } else if (quoted) {
    artist = quoted[1];
    track = quoted[2];
  }
  track = track.replace(/\s*\((?:feat|ft|with)\.?[^)]*\)/i, "").replace(/['‘’"“”]/g, "").trim();
  artist = cleanArtist(artist || song.artist || "");
  return { track: track || t, artist };
}

const norm = (s: string) => s.toLowerCase().replace(/[\s()[\]'"’‘.,!?·\-_~&:/]/g, "");

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
let queue: Promise<unknown> = Promise.resolve();

// LRCLIB 은 짧은 시간에 많이 물으면 429(잠깐 기다리라)를 돌려준다. 한 번에 하나씩 묻고, 429 면 조금 쉬었다 다시 묻는다.
function search(params: { [k: string]: string }): Promise<Record[]> {
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${BASE}/api/search?${new URLSearchParams(params)}`, { headers: { "Lrclib-Client": CLIENT } });
      if (res.status === 404) return [];
      if ((res.status === 429 || res.status >= 500) && attempt < 3) {
        const after = Number(res.headers.get("Retry-After"));
        await wait(after > 0 && after < 30 ? after * 1000 : 1500 * 2 ** attempt);
        continue;
      }
      if (!res.ok) throw new Error(`lrclib ${res.status}`);
      const out = (await res.json()) as Record[];
      await wait(200);
      return out;
    }
  };
  const job = queue.then(run, run);
  queue = job.catch(() => {});
  return job;
}

export async function searchLyrics(q: string): Promise<Record[]> {
  return q.trim() ? search({ q: q.trim() }) : [];
}

function toDoc(r: Record, approx: boolean, manual = false): LyricsDoc {
  return {
    status: r.instrumental ? "instrumental" : "found",
    synced: r.syncedLyrics || undefined,
    plain: r.plainLyrics || undefined,
    source: { id: r.id, track: r.trackName, artist: r.artistName, duration: r.duration },
    approx: approx || undefined,
    manual: manual || undefined,
    offset: 0,
    at: Date.now(),
  };
}

/** 고른 검색 결과를 이 곡의 가사로. */
export function docFromRecord(r: Record, songDuration: number): LyricsDoc {
  return toDoc(r, Math.abs(r.duration - songDuration) > 4, true);
}

/** 이름 하나를 비교할 열쇠 여러 개로: 「아이유(IU)」→ 아이유·iu, 「aespa 에스파」→ aespa·에스파. */
function keys(name: string): string[] {
  const out = new Set<string>();
  const add = (x: string) => {
    const n = norm(x);
    if (n.length >= 2 || /[^\x00-\x7f]/.test(n)) out.add(n);
  };
  add(name);
  const outside = name.replace(/\([^)]*\)/g, " ");
  add(outside);
  for (const m of name.matchAll(/\(([^)]+)\)/g)) add(m[1]);
  // 한글과 로마자가 섞여 있으면 따로도 본다.
  for (const part of outside.match(/[\p{Script=Hangul}\s]+|[^\p{Script=Hangul}]+/gu) ?? []) if (part.trim()) add(part);
  return [...out].filter(Boolean);
}

const overlap = (a: string[], b: string[]) => a.some(x => b.some(y => x === y || (Math.min(x.length, y.length) >= 2 && (x.includes(y) || y.includes(x)))));

// 원곡이 아닌 판(일본어판·연주곡·리믹스 등). 유튜브 제목에도 같은 말이 없으면 뒤로 미룬다.
const VARIANT = /(japanese|jpn?\s*ver|日本語|english\s*ver|chinese|inst|instrumental|\bmr\b|karaoke|remix|sped\s*up|slowed|acoustic|live|cover|nightcore|8d|연주|반주)/i;

/** 이름이 맞는 기록 가운데 길이가 가깝고(±4초) 시간이 붙은 가사를 먼저 고른다. 길이가 많이 다르면 「어긋날 수 있음」. */
function pick(records: Record[], song: Song, track: string, artist: string): { doc: LyricsDoc; tier: number } | null {
  const wantsInst = /(inst|instrumental|\bmr\b|연주|반주|bgm)/i.test(song.title);
  const tk = keys(track);
  const ak = artist ? keys(artist) : [];
  const titleN = norm(song.title);
  const cands = records
    .filter(r => r.syncedLyrics || r.plainLyrics || (r.instrumental && wantsInst))
    .map(r => {
      const close = Math.abs(r.duration - song.duration) <= 4;
      const tOk = overlap(tk, keys(r.trackName));
      const rk = keys(r.artistName);
      const aOk = !ak.length || overlap(ak, rk) || rk.some(k => k.length >= 2 && titleN.includes(k));
      // 가수가 다른 같은 제목 노래보다, 가수가 맞고 길이만 다른 기록(영상 앞뒤가 긴 뮤직비디오)이 낫다.
      const tier = tOk && aOk && close ? 0 : tOk && aOk ? 1 : tOk && close ? 2 : aOk && close ? 3 : 9;
      const variant = VARIANT.test(`${r.trackName} ${r.albumName ?? ""}`) && !VARIANT.test(song.title) ? 1 : 0;
      return { r, close, tier, variant };
    })
    .filter(c => c.tier < 9)
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        a.variant - b.variant ||
        Number(!!b.r.syncedLyrics) - Number(!!a.r.syncedLyrics) ||
        Math.abs(a.r.duration - song.duration) - Math.abs(b.r.duration - song.duration),
    );
  return cands.length ? { doc: toDoc(cands[0].r, !cands[0].close), tier: cands[0].tier } : null;
}

/** 찾는 방법을 고치면 올린다. 예전 방법으로 못 찾았거나 자동으로 고른 가사는 한 번 다시 찾아본다. */
const LOOKUP_V = 2;

export async function lookup(song: Song): Promise<LyricsDoc> {
  const { track, artist } = guessTrack(song);
  const bare = (x: string) => x.replace(/\s*\([^)]*\)/g, "").trim() || x;
  const inner = track.match(/\(([^)]+)\)/)?.[1]?.trim();
  const artistAlt = artist.match(/\(([^)]+)\)/)?.[1]?.trim();
  const tries: { [k: string]: string }[] = [];
  if (artist) tries.push({ track_name: bare(track), artist_name: bare(artist) });
  tries.push({ q: artist ? `${bare(track)} ${bare(artist)}` : track });
  if (artistAlt) tries.push({ q: `${bare(track)} ${artistAlt}` });
  tries.push({ track_name: bare(track) });
  if (inner) tries.push({ track_name: inner });
  const seen = new Set<string>();
  let best: { doc: LyricsDoc; tier: number } | null = null;
  for (const p of tries) {
    const key = JSON.stringify(p);
    if (seen.has(key)) continue;
    seen.add(key);
    const got = pick(await search(p), song, track, artist);
    if (got && (!best || got.tier < best.tier)) best = got;
    if (best?.tier === 0) break;
  }
  return best ? { ...best.doc, v: LOOKUP_V } : { status: "none", at: Date.now(), v: LOOKUP_V };
}

// 화면이 여러 곳에서 같은 곡을 물어도 한 번만 찾는다.
const cache = new Map<string, LyricsDoc>();
const inflight = new Map<string, Promise<LyricsDoc>>();
const subs = new Set<(id: string) => void>();

export async function saveLyrics(songId: string, doc: LyricsDoc) {
  cache.set(songId, doc);
  subs.forEach(f => f(songId));
  await api(`/api/songs/${songId}/lyrics`, { method: "PUT", body: doc }).catch(() => {});
}

/** 보관함에 있는 가사를 읽고, 없으면 인터넷에서 찾아 맡긴다. 인터넷이 안 되면 저장하지 않고 다음에 다시 찾는다. */
export function ensureLyrics(song: Song, opts: { refresh?: boolean } = {}): Promise<LyricsDoc> {
  const hit = cache.get(song.id);
  if (hit && !opts.refresh && hit.status !== "unknown") return Promise.resolve(hit);
  const running = inflight.get(song.id);
  if (running) return running;
  const job = (async () => {
    let doc: LyricsDoc = { status: "unknown" };
    if (!opts.refresh) {
      doc = await api<LyricsDoc>(`/api/songs/${song.id}/lyrics`).catch(() => ({ status: "unknown" }) as LyricsDoc);
      const stale =
        (doc.status === "none" && Date.now() - (doc.at ?? 0) > RETRY_NONE) ||
        (doc.status !== "unknown" && !doc.manual && (doc.v ?? 1) < LOOKUP_V);
      if (doc.status !== "unknown" && !stale) {
        cache.set(song.id, doc);
        subs.forEach(f => f(song.id));
        return doc;
      }
    }
    try {
      let found = await lookup(song);
      // 다시 찾았는데 못 찾으면 예전 가사를 그대로 두고 판만 올린다(시간 맞춤도 지킨다).
      if (found.status === "none" && doc.status === "found") found = { ...doc, v: LOOKUP_V };
      else if (found.status === "found" && doc.status === "found" && doc.source?.id === found.source?.id) found = { ...found, offset: doc.offset };
      await saveLyrics(song.id, found);
      return found;
    } catch {
      return doc.status === "unknown" ? ({ status: "unknown" } as LyricsDoc) : doc;
    }
  })().finally(() => inflight.delete(song.id));
  inflight.set(song.id, job);
  return job;
}

export function useLyrics(song: Song | null) {
  const id = song?.id ?? "";
  const [doc, setDoc] = useState<LyricsDoc | null>(() => (id ? cache.get(id) ?? null : null));
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const f = (changed: string) => changed === id && setDoc(cache.get(id) ?? null);
    subs.add(f);
    return () => void subs.delete(f);
  }, [id]);

  useEffect(() => {
    if (!song) return void setDoc(null);
    let alive = true;
    setDoc(cache.get(song.id) ?? null);
    setOffline(false);
    setLoading(true);
    ensureLyrics(song)
      .then(d => {
        if (!alive) return;
        setDoc(d);
        setOffline(d.status === "unknown");
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [song?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return { doc, loading, offline };
}
