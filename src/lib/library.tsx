import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, OfflineError } from "./api";
import { activeStatuses, type Category, type Job, type Library, type Playlist, type Song, type Tools } from "./types";

type Toast = { id: number; text: string; tone: "ok" | "error" };

type LibraryCtx = {
  lib: Library | null;
  loadError: string;
  // 보관함을 연 뒤 엔진(휴대폰에서는 PC)과 연결이 끊겨 다시 붙는 중이다.
  disconnected: boolean;
  jobs: Job[];
  // 유튜브가 막아서 받기를 쉬는 중이면 다시 시작할 때(ms), 아니면 0.
  pausedUntil: number;
  // 유튜브 로그인 정보를 쓰는 방식: "" | "browser" | "file"
  loginMode: string;
  tools: Tools | null;
  toast: Toast | null;
  notify: (text: string, tone?: Toast["tone"]) => void;
  refresh: () => Promise<void>;
  addLinks: (text: string, quality: string, categoryId: string, playlistId?: string) => Promise<number>;
  createCategory: (name: string) => Promise<Category>;
  updateCategory: (id: string, patch: { name?: string; color?: string }) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  createPlaylist: (name: string, songIds?: string[]) => Promise<Playlist>;
  updatePlaylist: (id: string, patch: { name?: string; songIds?: string[] }) => Promise<void>;
  addToPlaylist: (id: string, songIds: string[]) => Promise<number>;
  deletePlaylist: (id: string) => Promise<void>;
  updateSong: (id: string, patch: { title?: string; artist?: string; categoryId?: string }) => Promise<void>;
  moveSongs: (ids: string[], categoryId: string) => Promise<void>;
  deleteSongs: (ids: string[]) => Promise<void>;
  installTools: () => Promise<void>;
  updateTools: () => Promise<Tools>;
  retryJob: (id: string) => Promise<void>;
  removeJob: (id: string) => Promise<void>;
  clearJobs: () => Promise<void>;
  resumeJobs: () => Promise<void>;
  songById: Map<string, Song>;
};

const Ctx = createContext<LibraryCtx | null>(null);

export function useLibrary() {
  const c = use(Ctx);
  if (!c) throw new Error("LibraryProvider 밖에서 쓰였어요");
  return c;
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [lib, setLib] = useState<Library | null>(null);
  const [loadError, setLoadError] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [tools, setTools] = useState<Tools | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  // 연달아 닿지 못한 횟수. 한 번은 조용히 다시 묻고, 두 번째부터 화면에 알린다.
  const [misses, setMisses] = useState(0);
  const [pausedUntil, setPausedUntil] = useState(0);
  const [loginMode, setLoginMode] = useState("");
  const finished = useRef<Set<string> | null>(null);

  const notify = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.tone === "error" ? 6000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const libRev = useRef(0);
  const refresh = useCallback(async () => {
    try {
      const l = await api<Library>("/api/library");
      libRev.current = l.rev;
      setLib(l);
      setLoadError("");
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

  const applyJobs = useCallback(
    (list: Job[]) => {
      setJobs(list);
      // 새로 끝난 노래가 있으면 보관함을 다시 읽는다.
      const done = new Set(list.filter(j => j.status === "done" && j.songId).map(j => j.id));
      const prev = finished.current;
      finished.current = done;
      if (prev && [...done].some(id => !prev.has(id))) void refresh();
    },
    [refresh],
  );

  const pollJobs = useCallback(async () => {
    try {
      const r = await api<{ jobs: Job[]; tools: Tools; rev: number; pausedUntil?: number; login?: string }>("/api/jobs");
      setMisses(0);
      setPausedUntil(r.pausedUntil ?? 0);
      setLoginMode(r.login ?? "");
      applyJobs(r.jobs);
      setTools(r.tools);
      // PC 창과 휴대폰 가운데 다른 쪽에서 보관함을 바꿨으면 다시 읽는다.
      if (libRev.current && r.rev !== libRev.current) {
        libRev.current = r.rev;
        void refresh();
      }
    } catch (e) {
      // 다음 차례에 다시 묻는다. 끊긴 것만 센다(연결 해제는 연결 화면으로 따로 돌아간다).
      if (e instanceof OfflineError) setMisses(m => m + 1);
    }
  }, [applyJobs, refresh]);

  useEffect(() => {
    void refresh();
    void pollJobs();
  }, [refresh, pollJobs]);

  // 휴대폰에서 다른 앱을 보다 돌아오면(또는 PC 창을 다시 열면) 바로 새로 읽는다.
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== "visible") return;
      void refresh();
      void pollJobs();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [refresh, pollJobs]);

  // 엔진이 아직 안 떴거나 잠깐 끊겼으면 알아서 다시 붙는다.
  // 화면이 가려진 동안(다른 창·잠금 화면)은 묻지 않는다. 돌아오면 위에서 바로 한 번 묻는다.
  useEffect(() => {
    if (lib || !loadError) return;
    const t = setInterval(() => document.visibilityState !== "hidden" && void refresh(), 2500);
    return () => clearInterval(t);
  }, [lib, loadError, refresh]);

  const busy = (!pausedUntil && jobs.some(j => activeStatuses.includes(j.status))) || !!tools?.busy;
  const retrying = misses > 0;
  useEffect(() => {
    const t = setInterval(() => document.visibilityState !== "hidden" && void pollJobs(), retrying ? 2000 : busy ? 800 : 5000);
    return () => clearInterval(t);
  }, [busy, retrying, pollJobs]);
  const disconnected = !!lib && misses >= 2;

  const value = useMemo<LibraryCtx>(() => {
    const songById = new Map((lib?.songs ?? []).map(s => [s.id, s]));
    const after = async <T,>(p: Promise<T>) => {
      const r = await p;
      await refresh();
      return r;
    };
    return {
      lib, loadError, disconnected, jobs, pausedUntil, loginMode, tools, toast, notify, refresh, songById,
      addLinks: async (text, quality, categoryId, playlistId = "") => {
        const r = await api<{ added: number; jobs: Job[] }>("/api/jobs", { method: "POST", body: { text, format: quality === "original" ? "original" : "mp3", quality: quality === "original" ? "" : quality, categoryId, playlistId } });
        applyJobs(r.jobs);
        void pollJobs();
        return r.added;
      },
      createCategory: name => after(api<Category>("/api/categories", { method: "POST", body: { name } })),
      updateCategory: (id, patch) => after(api<void>(`/api/categories/${id}`, { method: "PATCH", body: patch })),
      deleteCategory: id => after(api<void>(`/api/categories/${id}`, { method: "DELETE" })),
      createPlaylist: (name, songIds = []) => after(api<Playlist>("/api/playlists", { method: "POST", body: { name, songIds } })),
      updatePlaylist: (id, patch) => after(api<void>(`/api/playlists/${id}`, { method: "PATCH", body: patch })),
      addToPlaylist: async (id, songIds) => (await after(api<{ added: number }>(`/api/playlists/${id}/songs`, { method: "POST", body: { songIds } }))).added,
      deletePlaylist: id => after(api<void>(`/api/playlists/${id}`, { method: "DELETE" })),
      updateSong: (id, patch) => after(api<void>(`/api/songs/${id}`, { method: "PATCH", body: patch })),
      moveSongs: async (ids, categoryId) => {
        try {
          for (const id of ids) await api(`/api/songs/${id}`, { method: "PATCH", body: { categoryId } });
        } finally {
          await refresh();
        }
      },
      // 재생이 막 끝난 파일은 Windows가 잠깐 잡고 있을 수 있어, 못 지운 곡이 있어도 나머지는 지운다.
      deleteSongs: async ids => {
        let failed = 0;
        let msg = "";
        for (const id of ids) {
          try {
            await api(`/api/songs/${id}`, { method: "DELETE" });
          } catch (e) {
            failed++;
            msg = (e as Error).message;
          }
        }
        await refresh();
        if (failed) throw new Error(ids.length > 1 ? `${failed}곡을 지우지 못했어요. ${msg}` : msg);
      },
      installTools: async () => setTools(await api<Tools>("/api/tools/install", { method: "POST" })),
      updateTools: async () => {
        const t = await api<Tools>("/api/tools/update", { method: "POST" });
        setTools(t);
        return t;
      },
      retryJob: async id => applyJobs((await api<{ jobs: Job[] }>(`/api/jobs/${id}/retry`, { method: "POST" })).jobs),
      removeJob: async id => applyJobs((await api<{ jobs: Job[] }>(`/api/jobs/${id}`, { method: "DELETE" })).jobs),
      clearJobs: async () => applyJobs((await api<{ jobs: Job[] }>("/api/jobs/clear", { method: "POST" })).jobs),
      resumeJobs: async () => {
        applyJobs((await api<{ jobs: Job[] }>("/api/jobs/resume", { method: "POST" })).jobs);
        setPausedUntil(0);
      },
    };
  }, [lib, loadError, disconnected, jobs, pausedUntil, loginMode, tools, toast, notify, refresh, applyJobs, pollJobs]);

  return <Ctx value={value}>{children}</Ctx>;
}
