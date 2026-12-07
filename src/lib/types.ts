export type Category = { id: string; name: string; color: string; createdAt: number };

export type Song = {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  duration: number;
  format: string; // 파일 확장자: mp3·wav·opus·m4a
  file: string;
  cover: string;
  categoryId: string;
  sourceUrl: string;
  size: number;
  addedAt: number;
  missing: boolean;
  hasCover: boolean;
  /** 소리 크기(LUFS). 아직 안 쟀으면 없다. */
  loudness?: number;
  loudFail?: boolean;
  /** 소리가 실제로 나는 구간 [시작, 끝](초). 앞뒤 무음 건너뛰기에 쓴다. */
  edges?: [number, number];
};

export type Playlist = { id: string; name: string; songIds: string[]; createdAt: number };

export type Library = {
  categories: Category[];
  songs: Song[];
  playlists: Playlist[];
  dataDir: string;
  songsDir: string;
  pcName: string;
  /** 휴대폰에서 같은 와이파이로 열었으면 true */
  remote: boolean;
  /** 안드로이드 앱 안에서 연 화면이면 true: 받기·보관 모두 이 휴대폰에서 */
  android?: boolean;
  device?: { id: string; name: string };
  rev: number;
};

export type Health = { app: string; version: string; dev: boolean; remote: boolean; paired: boolean; android?: boolean };

/** PC 프로그램 창에서만 되는 일(폴더 열기, 휴대폰 연결, 작은 창, 알람, 유튜브 로그인). */
export const onPc = (lib: Library | null | undefined) => !!lib && !lib.remote && !lib.android;

export type PhoneDevice = { id: string; name: string; createdAt: number; lastSeen: number };

export type PhoneStatus = {
  enabled: boolean;
  running: boolean;
  port: number;
  error: string;
  addresses: string[];
  code: string;
  devices: PhoneDevice[];
  canFixFirewall: boolean;
  dev: boolean;
};

export type JobStatus = "queued" | "starting" | "tools" | "fetching" | "downloading" | "converting" | "done" | "skipped" | "error" | "canceled";

export type Job = {
  id: string;
  url: string;
  format: "mp3" | "original";
  quality: string;
  categoryId: string;
  playlistId: string;
  status: JobStatus;
  progress: number;
  title: string;
  message: string;
  songId: string;
  createdAt: number;
};

export type Tools = {
  ready: boolean;
  ytDlp: boolean;
  ffmpeg: boolean;
  deno: boolean;
  ytDlpVersion: string;
  busy: boolean;
  stage: string;
  progress: number;
  error: string;
  dir: string;
};

export const activeStatuses: JobStatus[] = ["queued", "starting", "tools", "fetching", "downloading", "converting"];
