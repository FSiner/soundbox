import { ArrowDown, ArrowUp, Download, FileAudio, Flag, ExternalLink, FolderInput, FolderOpen, GripVertical, ListEnd, ListMinus, ListPlus, Pencil, Play, Search, Shuffle, Trash2, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { clock, fileSize, josa } from "../lib/format";
import { useLibrary } from "../lib/library";
import { usePlayer } from "../lib/player";
import { onPc, type Category, type Playlist, type Song } from "../lib/types";
import { Cover } from "./Cover";
import { RaceDialog } from "./Race";
import { Menu, type MenuItem } from "./Menu";
import { useSongActions } from "./songActions";

type Sort = "recent" | "title" | "artist" | "length";
const SORTS: { value: Sort; label: string; fn: (a: Song, b: Song) => number }[] = [
  { value: "recent", label: "최근 받은 순", fn: (a, b) => b.addedAt - a.addedAt },
  { value: "title", label: "제목 순", fn: (a, b) => a.title.localeCompare(b.title, "ko") },
  { value: "artist", label: "채널 순", fn: (a, b) => a.artist.localeCompare(b.artist, "ko") || a.title.localeCompare(b.title, "ko") },
  { value: "length", label: "긴 곡 순", fn: (a, b) => b.duration - a.duration },
];

function savedSort(): Sort {
  const v = localStorage.getItem("ns.sort");
  return SORTS.some(s => s.value === v) ? (v as Sort) : "recent";
}

// 노래 목록 한 벌: 재생 단추, 찾기·정렬, 여러 곡 고르기, 곡마다 메뉴. 재생목록 안에서는 순서를 끌어서 바꾼다.
export function SongList({ songs, label, playlist, showCategory = true, empty, tools }: {
  songs: Song[];
  label: string;
  playlist?: Playlist;
  showCategory?: boolean;
  empty: ReactNode;
  tools?: ReactNode;
}) {
  const { lib, updatePlaylist, notify } = useLibrary();
  const player = usePlayer();
  const act = useSongActions();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>(savedSort);
  const [race, setRace] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [drag, setDrag] = useState<{ id: string; over: string | null } | null>(null);

  const cats = useMemo(() => new Map((lib?.categories ?? []).map(c => [c.id, c])), [lib]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? songs.filter(s => `${s.title} ${s.artist}`.toLowerCase().includes(needle)) : songs;
    if (playlist) return list;
    return [...list].sort(SORTS.find(s => s.value === sort)!.fn);
  }, [songs, q, sort, playlist]);

  const selected = songs.filter(s => picked.has(s.id));
  const selectedIds = selected.map(s => s.id);
  const allShownPicked = shown.length > 0 && shown.every(s => picked.has(s.id));
  const playable = shown.some(s => !s.missing);
  const canDrag = !!playlist && !q.trim();
  const remote = !!lib?.remote;
  const oops = (e: unknown) => notify((e as Error).message, "error");

  const togglePick = (id: string) =>
    setPicked(p => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const clearPick = () => setPicked(new Set());
  const play = (id?: string, shuffle?: boolean) =>
    player.playList(shown.map(s => s.id), id, label, shuffle === undefined ? undefined : { shuffle });

  const saveOrder = (ids: string[]) => playlist && void updatePlaylist(playlist.id, { songIds: ids }).catch(oops);
  const moveBy = (id: string, d: number) => {
    if (!playlist) return;
    const ids = [...playlist.songIds];
    const i = ids.indexOf(id);
    const j = Math.max(0, Math.min(ids.length - 1, i + d));
    if (i < 0 || i === j) return;
    ids.splice(i, 1);
    ids.splice(j, 0, id);
    saveOrder(ids);
  };
  const dropOn = (onto: string) => {
    const from = drag?.id;
    setDrag(null);
    if (!playlist || !from || from === onto) return;
    const ids = [...playlist.songIds];
    const a = ids.indexOf(from);
    const b = ids.indexOf(onto);
    if (a < 0 || b < 0) return;
    ids.splice(a, 1);
    ids.splice(b, 0, from);
    saveOrder(ids);
  };
  const removeFromList = (ids: string[]) => {
    if (!playlist) return;
    void updatePlaylist(playlist.id, { songIds: playlist.songIds.filter(x => !ids.includes(x)) })
      .then(() => notify(`${ids.length > 1 ? `${ids.length}곡을` : "노래를"} 재생목록에서 뺐어요. 파일은 그대로 있어요.`))
      .catch(oops);
  };

  const rowMenu = (s: Song, i: number): MenuItem[] => {
    const items: MenuItem[] = [
      {
        label: "다음에 재생",
        icon: <ListEnd size={16} />,
        disabled: s.missing,
        onSelect: () => {
          player.playNext(s.id);
          notify(`'${s.title}'${josa(s.title, "을", "를")} 다음 곡으로 넣었어요.`);
        },
      },
      ...(remote ? [{ label: "휴대폰에 저장", icon: <Download size={16} />, disabled: s.missing, onSelect: () => void act.save([s]) }] : []),
      { label: "재생목록에 담기", icon: <ListPlus size={16} />, onSelect: () => void act.addToPlaylist([s.id]) },
      { label: "카테고리 옮기기", icon: <FolderInput size={16} />, onSelect: () => void act.moveToCategory([s.id], s.categoryId) },
      { label: "정보 고치기", icon: <Pencil size={16} />, onSelect: () => void act.edit(s) },
      ...(s.format === "mp3" || s.format === "wav" ? [] : [{ label: "MP3로 바꾸기", icon: <FileAudio size={16} />, disabled: s.missing, onSelect: () => void act.toMp3([s]) }]),
    ];
    if (playlist) {
      items.push(
        "divider",
        { label: "위로 올리기", icon: <ArrowUp size={16} />, disabled: i === 0 || !canDrag, onSelect: () => moveBy(s.id, -1) },
        { label: "아래로 내리기", icon: <ArrowDown size={16} />, disabled: i === shown.length - 1 || !canDrag, onSelect: () => moveBy(s.id, 1) },
        { label: "재생목록에서 빼기", icon: <ListMinus size={16} />, onSelect: () => removeFromList([s.id]) },
      );
    }
    items.push(
      "divider",
      ...(!onPc(lib) ? [] : [{ label: "폴더에서 보기", icon: <FolderOpen size={16} />, onSelect: () => act.reveal(s.id) }]),
      { label: "유튜브에서 열기", icon: <ExternalLink size={16} />, disabled: !s.sourceUrl, onSelect: () => act.openSource(s.sourceUrl) },
      "divider",
      { label: "노래 지우기", icon: <Trash2 size={16} />, danger: true, onSelect: () => void act.remove([s]).then(ok => ok && setPicked(p => (p.delete(s.id) ? new Set(p) : p))) },
    );
    return items;
  };

  if (!songs.length) return <>{empty}</>;

  return (
    <section aria-label={`${label} 노래 목록`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => play(undefined, false)}
          disabled={!playable}
          className="flex h-10 items-center gap-2 rounded-full bg-ink pl-4 pr-5 font-semibold text-on-ink hover:bg-ink/90 disabled:opacity-40"
        >
          <Play size={16} fill="currentColor" /> 모두 재생
        </button>
        <button
          type="button"
          onClick={() => play(undefined, true)}
          disabled={!playable}
          aria-label="섞어서 재생"
          title="섞어서 재생"
          className="grid size-10 place-items-center rounded-full border border-line bg-paper text-ink hover:border-ink/40 disabled:opacity-40"
        >
          <Shuffle size={16} />
        </button>
        <button
          type="button"
          onClick={() => setRace(true)}
          disabled={shown.filter(s => !s.missing).length < 2}
          title="노래 레이스: 결승선에 들어온 순서대로 듣기"
          className="flex h-10 items-center gap-1.5 rounded-full border border-line bg-paper pl-3 pr-3.5 text-sm font-semibold text-ink hover:border-brass hover:text-brass-ink disabled:opacity-40"
        >
          <Flag size={15} /> 레이스
        </button>
        {race && <RaceDialog songs={shown} label={label} onClose={() => setRace(false)} />}
        {tools}
        <div className="flex w-full min-w-0 items-center gap-2 sm:ml-auto sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" aria-hidden />
            <input
              type="search"
              aria-label="노래 찾기"
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="제목·채널 찾기"
              className="h-10 w-full rounded-full border border-line bg-paper pl-9 pr-3 text-sm outline-none placeholder:text-mute/80 focus:border-ink sm:w-56"
            />
          </div>
          {!playlist && (
            <select
              aria-label="정렬"
              value={sort}
              onChange={e => {
                setSort(e.target.value as Sort);
                localStorage.setItem("ns.sort", e.target.value);
              }}
              className="h-10 shrink-0 rounded-full border border-line bg-paper px-3 text-sm"
            >
              {SORTS.map(s => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="rounded-xl bg-paper shadow-sm ring-1 ring-line/60">
        <div className="flex items-center gap-3 border-b border-line/70 px-3 py-2 text-xs font-semibold text-mute sm:px-4">
          <input
            type="checkbox"
            aria-label="보이는 노래 모두 고르기"
            checked={allShownPicked}
            onChange={() =>
              setPicked(p => {
                const n = new Set(p);
                shown.forEach(s => (allShownPicked ? n.delete(s.id) : n.add(s.id)));
                return n;
              })
            }
            className="size-4 shrink-0 accent-ink"
          />
          {canDrag && <span className="hidden w-2 sm:block" />}
          <span className="flex-1 pl-14">제목</span>
          {showCategory && <span className="hidden w-32 lg:block">카테고리</span>}
          <span className="hidden w-12 sm:block">형식</span>
          <span className="w-12 text-right">길이</span>
          <span className="w-8" />
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-mute">'{q.trim()}'{josa(q.trim(), "과", "와")} 맞는 노래가 없어요.</p>
        ) : (
          <ul>
            {shown.map((s, i) => (
              <SongRow
                key={s.id}
                song={s}
                cat={cats.get(s.categoryId)}
                showCategory={showCategory}
                current={player.current?.id === s.id}
                playing={player.playing}
                picked={picked.has(s.id)}
                onPick={() => togglePick(s.id)}
                onPlay={() => play(s.id)}
                menu={rowMenu(s, i)}
                drag={
                  canDrag
                    ? {
                        over: drag?.over === s.id && drag.id !== s.id,
                        start: () => setDrag({ id: s.id, over: null }),
                        enter: () => setDrag(d => (d && d.over !== s.id ? { ...d, over: s.id } : d)),
                        drop: () => dropOn(s.id),
                        end: () => setDrag(null),
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        )}
      </div>

      {selected.length > 0 && (
        <div
          role="toolbar"
          aria-label="고른 노래로 할 일"
          className="sticky bottom-4 z-20 mx-auto flex max-w-full flex-wrap items-center gap-1 rounded-2xl bg-ink px-2 py-1.5 text-sm text-on-ink shadow-xl"
        >
          <span className="px-2 font-semibold tabular-nums">{selected.length}곡 고름</span>
          <span className="mx-1 h-4 w-px bg-on-ink/25" aria-hidden />
          <BarButton icon={<Play size={15} />} onClick={() => player.playList(shown.filter(s => picked.has(s.id)).map(s => s.id), undefined, label)}>재생</BarButton>
          {remote && <BarButton icon={<Download size={15} />} onClick={() => void act.save(shown.filter(s => picked.has(s.id)))}>휴대폰에 저장</BarButton>}
          <BarButton icon={<ListPlus size={15} />} onClick={() => void act.addToPlaylist(selectedIds)}>재생목록에 담기</BarButton>
          <BarButton icon={<FolderInput size={15} />} onClick={() => void act.moveToCategory(selectedIds)}>카테고리 옮기기</BarButton>
          {selected.some(s => s.format !== "mp3" && s.format !== "wav") && (
            <BarButton icon={<FileAudio size={15} />} onClick={() => void act.toMp3(selected)}>MP3로 바꾸기</BarButton>
          )}
          {playlist && (
            <BarButton
              icon={<ListMinus size={15} />}
              onClick={() => {
                removeFromList(selectedIds);
                clearPick();
              }}
            >
              목록에서 빼기
            </BarButton>
          )}
          <BarButton icon={<Trash2 size={15} />} danger onClick={() => void act.remove(selected).then(ok => ok && clearPick())}>지우기</BarButton>
          <button type="button" aria-label="고르기 취소" onClick={clearPick} className="grid size-8 place-items-center rounded-full hover:bg-on-ink/15">
            <X size={16} />
          </button>
        </div>
      )}
    </section>
  );
}

function BarButton({ icon, children, onClick, danger = false }: { icon: ReactNode; children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium hover:bg-on-ink/15 ${danger ? "text-[#F2A79F]" : ""}`}>
      {icon}
      {children}
    </button>
  );
}

type DragProps = { over: boolean; start: () => void; enter: () => void; drop: () => void; end: () => void };

function SongRow({ song: s, cat, showCategory, current, playing, picked, onPick, onPlay, menu, drag }: {
  song: Song;
  cat?: Category;
  showCategory: boolean;
  current: boolean;
  playing: boolean;
  picked: boolean;
  onPick: () => void;
  onPlay: () => void;
  menu: MenuItem[];
  drag?: DragProps;
}) {
  return (
    <li
      data-song-row
      draggable={!!drag}
      onDragStart={
        drag &&
        (e => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", s.id);
          drag.start();
        })
      }
      onDragEnter={drag && (() => drag.enter())}
      onDragOver={drag && (e => e.preventDefault())}
      onDrop={
        drag &&
        (e => {
          e.preventDefault();
          drag.drop();
        })
      }
      onDragEnd={drag && (() => drag.end())}
      onDoubleClick={e => !s.missing && !(e.target as HTMLElement).closest("input,button") && onPlay()}
      className={`row-cv group relative flex items-center gap-3 border-b border-line/60 px-3 py-2 last:rounded-b-xl last:border-0 sm:px-4 ${
        current ? "bg-hl" : picked ? "bg-well" : "hover:bg-well"
      } ${drag?.over ? "shadow-[inset_0_2px_0_var(--color-brass)]" : ""}`}
    >
      {current && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r bg-brass" aria-hidden />}
      <input type="checkbox" checked={picked} onChange={onPick} aria-label={`${s.title} 고르기`} className="size-4 shrink-0 accent-ink" />
      {drag && <GripVertical size={16} className="-mx-1.5 hidden shrink-0 cursor-grab text-mute/50 group-hover:text-mute sm:block" aria-hidden />}
      <div className={`relative shrink-0 ${s.missing ? "" : "cursor-pointer"}`} onClick={() => !s.missing && onPlay()}>
        <Cover song={s} />
        {!s.missing && (
          <span
            className={`absolute inset-0 grid place-items-center rounded bg-black/55 text-white transition-opacity ${current ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
            aria-hidden
          >
            {current && playing ? (
              <span className="eq text-brass-hi">
                <i />
                <i />
                <i />
              </span>
            ) : (
              <Play size={16} fill="currentColor" />
            )}
          </span>
        )}
      </div>
      <div className={`min-w-0 flex-1 ${s.missing ? "opacity-60" : ""}`}>
        <button
          type="button"
          onClick={onPlay}
          disabled={s.missing}
          aria-label={`${s.title} 재생`}
          aria-current={current ? "true" : undefined}
          className={`block max-w-full truncate text-left font-semibold hover:underline disabled:no-underline ${current ? "text-brass-ink" : ""}`}
        >
          {s.title}
        </button>
        <p className="truncate text-sm text-mute">
          {s.missing && <span className="font-semibold text-danger">파일이 없어요 · </span>}
          {s.artist || "알 수 없는 채널"}
        </p>
      </div>
      {showCategory && (
        <span className="hidden w-32 min-w-0 items-center gap-1.5 text-sm lg:flex">
          <span className="size-2 shrink-0 rounded-full" style={{ background: cat?.color ?? "#B7C0C7" }} aria-hidden />
          <span className={`truncate ${cat ? "" : "text-mute"}`}>{cat?.name ?? "미분류"}</span>
        </span>
      )}
      <span className="hidden w-12 sm:block">
        <span title={fileSize(s.size)} className="rounded border border-line px-1.5 py-px text-[11px] font-bold tracking-wide text-mute">
          {s.format.toUpperCase()}
        </span>
      </span>
      <span className="w-12 shrink-0 text-right text-sm tabular-nums text-mute">{clock(s.duration)}</span>
      <Menu items={menu} label={`${s.title} 메뉴`} />
    </li>
  );
}
