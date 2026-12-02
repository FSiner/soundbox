export function clock(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec % 60);
  const m = Math.floor(sec / 60) % 60;
  const h = Math.floor(sec / 3600);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export function totalLength(sec: number) {
  if (sec < 60) return `${Math.max(0, Math.round(sec))}초`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}분`;
  return `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}`;
}

export function fileSize(bytes: number) {
  if (bytes >= 1 << 30) return `${(bytes / (1 << 30)).toFixed(1)}GB`;
  if (bytes >= 1 << 20) return `${(bytes / (1 << 20)).toFixed(1)}MB`;
  return `${Math.max(1, Math.round(bytes / 1024))}KB`;
}

export function dateKo(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
}

export function ago(ms: number) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 2) return "방금";
  if (m < 60) return `${m}분 전`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? "어제" : `${d}일 전`;
  return dateKo(ms);
}

function finalOf(word: string) {
  const w = word.trim();
  const c = w.charCodeAt(w.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0;
}

// 받침에 맞는 조사만 돌려준다: josa("카테고리", "이", "가") → "가"
export function josa(word: string, withFinal: string, withoutFinal: string) {
  return finalOf(word) ? withFinal : withoutFinal;
}

// (으)로: 받침이 없거나 ㄹ 받침이면 "로"
export function ro(word: string) {
  const f = finalOf(word);
  return f && f !== 8 ? "으로" : "로";
}
