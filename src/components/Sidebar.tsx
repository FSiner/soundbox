import {
  ChartNoAxesColumn,
  FolderOpen,
  Library as LibraryIcon,
  ListMusic,
  Music2,
  Plus,
  Settings,
  Smartphone,
  Wrench,
} from "lucide-react";
import { NavLink, useNavigate } from "react-router";
import { api } from "../lib/api";
import { useLibrary } from "../lib/library";
import { useDialogs } from "./Dialogs";

const row = "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left";
const navClass = ({ isActive }: { isActive: boolean }) =>
  `${row} ${isActive ? "bg-paper font-semibold shadow-sm" : "hover:bg-paper/60"}`;

export function Sidebar({
  onNavigate,
  hideBrand = false,
}: {
  onNavigate?: () => void;
  hideBrand?: boolean;
}) {
  const { lib, tools, disconnected, createCategory, createPlaylist, notify } =
    useLibrary();
  const dialogs = useDialogs();
  const navigate = useNavigate();
  const songs = lib?.songs ?? [];
  const uncategorized = songs.filter((s) => !s.categoryId).length;

  const newCategory = async () => {
    const name = await dialogs.prompt({
      title: "새 카테고리",
      label: "카테고리 이름",
      placeholder: "예: 발라드, 운동할 때",
      confirm: "만들기",
    });
    if (!name) return;
    try {
      const c = await createCategory(name);
      navigate(`/c/${c.id}`);
      onNavigate?.();
    } catch (e) {
      notify((e as Error).message, "error");
    }
  };
  const newPlaylist = async () => {
    const name = await dialogs.prompt({
      title: "새 재생목록",
      label: "재생목록 이름",
      placeholder: "예: 출근길, 주말 드라이브",
      confirm: "만들기",
    });
    if (!name) return;
    try {
      const p = await createPlaylist(name);
      navigate(`/p/${p.id}`);
      onNavigate?.();
    } catch (e) {
      notify((e as Error).message, "error");
    }
  };

  return (
    <nav
      aria-label="보관함"
      className="scroll-thin flex h-full flex-col gap-6 overflow-y-auto p-4"
      onClick={(e) => (e.target as HTMLElement).closest("a") && onNavigate?.()}
    >
      {!hideBrand && (
        <div className="flex items-center gap-2.5 px-1 pt-1 text-xl font-bold tracking-tight">
          <span className="grid size-8 place-items-center rounded-md bg-deck text-brass-hi">
            <Music2 size={18} />
          </span>
          사운드박스
        </div>
      )}

      <div className="space-y-0.5">
        <NavLink to="/" end className={navClass}>
          <LibraryIcon size={17} className="text-mute" />
          <span className="flex-1">모든 노래</span>
          <span className="text-sm tabular-nums text-mute">{songs.length}</span>
        </NavLink>
        <NavLink to="/stats" className={navClass}>
          <ChartNoAxesColumn size={17} className="text-mute" />
          <span className="flex-1">듣기 기록</span>
        </NavLink>
      </div>

      <section aria-labelledby="nav-cats">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 id="nav-cats" className="text-sm font-semibold text-mute">
            카테고리
          </h2>
          <button
            type="button"
            onClick={newCategory}
            aria-label="새 카테고리"
            className="grid size-7 place-items-center rounded-md text-mute hover:bg-paper hover:text-ink"
          >
            <Plus size={16} />
          </button>
        </div>
        <ul className="space-y-1.5">
          {lib?.categories.map((c) => (
            <li key={c.id}>
              <NavLink
                to={`/c/${c.id}`}
                className={({ isActive }) =>
                  `group flex items-center gap-3 overflow-hidden rounded-md border py-2 pr-3 ${isActive ? "border-ink/25 bg-paper font-semibold shadow-sm" : "border-line bg-well hover:bg-paper"}`
                }
              >
                <span
                  className="h-7 w-1.5 shrink-0 rounded-r"
                  style={{ background: c.color }}
                />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span
                  className="size-1.5 shrink-0 rounded-full bg-brass group-hover:bg-brass-hi"
                  aria-hidden
                />
                <span className="w-6 text-right text-sm tabular-nums text-mute">
                  {songs.filter((s) => s.categoryId === c.id).length}
                </span>
              </NavLink>
            </li>
          ))}
          {uncategorized > 0 && (
            <li>
              <NavLink
                to="/c/none"
                className={({ isActive }) =>
                  `flex items-center gap-3 overflow-hidden rounded-md border border-dashed py-2 pr-3 ${isActive ? "border-ink/30 bg-paper font-semibold" : "border-line hover:bg-paper/60"}`
                }
              >
                <span className="h-7 w-1.5 shrink-0 rounded-r bg-[#B7C0C7]" />
                <span className="flex-1">미분류</span>
                <span className="w-6 text-right text-sm tabular-nums text-mute">
                  {uncategorized}
                </span>
              </NavLink>
            </li>
          )}
        </ul>
        {lib && lib.categories.length === 0 && (
          <button
            type="button"
            onClick={newCategory}
            className="mt-1 w-full rounded-md border border-dashed border-line px-3 py-3 text-left text-sm text-mute hover:bg-paper/60"
          >
            장르나 기분별로 서랍을 만들어 노래를 나눠 담아 보세요.
          </button>
        )}
      </section>

      <section aria-labelledby="nav-lists">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 id="nav-lists" className="text-sm font-semibold text-mute">
            재생목록
          </h2>
          <button
            type="button"
            onClick={newPlaylist}
            aria-label="새 재생목록"
            className="grid size-7 place-items-center rounded-md text-mute hover:bg-paper hover:text-ink"
          >
            <Plus size={16} />
          </button>
        </div>
        <ul className="space-y-0.5">
          {lib?.playlists.map((p) => (
            <li key={p.id}>
              <NavLink to={`/p/${p.id}`} className={navClass}>
                <ListMusic size={17} className="shrink-0 text-mute" />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="text-sm tabular-nums text-mute">
                  {p.songIds.length}
                </span>
              </NavLink>
            </li>
          ))}
        </ul>
        {lib && lib.playlists.length === 0 && (
          <p className="px-3 text-sm text-mute">아직 재생목록이 없어요.</p>
        )}
      </section>

      <div className="mt-auto space-y-0.5 border-t border-line pt-3">
        {lib?.remote ? (
          <NavLink to="/phone" className={navClass}>
            <Smartphone size={17} className="text-mute" />
            <span className="flex-1">이 휴대폰</span>
            <span
              className={`size-2 rounded-full ${disconnected ? "bg-[#B4532A]" : "bg-[#3F7D55]"}`}
              role="img"
              aria-label={disconnected ? "PC와 연결 끊김" : "PC에 연결됨"}
            />
          </NavLink>
        ) : (
          <>
            {!lib?.android && (
              <>
                <button
                  type="button"
                  className={`${row} hover:bg-paper/60`}
                  onClick={() =>
                    api("/api/open-folder", { method: "POST" }).catch((e) =>
                      notify(e.message, "error"),
                    )
                  }
                >
                  <FolderOpen size={17} className="text-mute" /> 노래 폴더 열기
                </button>
                <NavLink to="/phone" className={navClass}>
                  <Smartphone size={17} className="text-mute" />
                  <span className="flex-1">휴대폰 연결</span>
                </NavLink>
              </>
            )}
            <NavLink to="/settings" className={navClass}>
              {tools && !tools.ready ? (
                <Wrench size={17} className="text-brass-ink" />
              ) : (
                <Settings size={17} className="text-mute" />
              )}
              <span className="flex-1">설정 · 도구</span>
              {tools?.busy && (
                <span
                  className="size-2 animate-pulse rounded-full bg-brass"
                  aria-label="준비 중"
                />
              )}
            </NavLink>
          </>
        )}
      </div>
    </nav>
  );
}
