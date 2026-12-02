import { ListPlus, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useDialogs } from "../components/Dialogs";
import { Intake } from "../components/Intake";
import type { MenuItem } from "../components/Menu";
import { EmptyState, Missing, Page, PageHeader } from "../components/Page";
import { SaveToPhone } from "../components/SaveToPhone";
import { SongList } from "../components/SongList";
import { SongPicker } from "../components/SongPicker";
import { useLibrary } from "../lib/library";
import type { Song } from "../lib/types";
import { summary } from "./Home";

export default function PlaylistPage() {
  const { id = "" } = useParams();
  const { lib, songById, updatePlaylist, deletePlaylist, notify } = useLibrary();
  const dialogs = useDialogs();
  const navigate = useNavigate();
  const [picking, setPicking] = useState(false);
  const p = lib?.playlists.find(x => x.id === id);
  if (!p) return <Missing what="재생목록" />;

  const songs = p.songIds.map(sid => songById.get(sid)).filter((s): s is Song => !!s);
  const oops = (e: unknown) => notify((e as Error).message, "error");
  const addButton = (
    <button
      type="button"
      onClick={() => setPicking(true)}
      className="flex h-10 items-center gap-2 rounded-full border border-line bg-paper px-4 text-sm font-semibold hover:border-ink/40"
    >
      <ListPlus size={16} /> 노래 더하기
    </button>
  );

  const menu: MenuItem[] = [
    { label: "보관함에서 노래 더하기", icon: <ListPlus size={16} />, onSelect: () => setPicking(true) },
    {
      label: "이름 바꾸기",
      icon: <Pencil size={16} />,
      onSelect: async () => {
        const v = await dialogs.prompt({ title: "재생목록 이름 바꾸기", label: "새 이름", initial: p.name, confirm: "바꾸기" });
        if (v && v !== p.name) await updatePlaylist(p.id, { name: v }).catch(oops);
      },
    },
    "divider",
    {
      label: "재생목록 지우기",
      icon: <Trash2 size={16} />,
      danger: true,
      onSelect: async () => {
        const ok = await dialogs.confirm({
          title: `'${p.name}' 재생목록을 지울까요?`,
          body: "목록만 지워지고 노래 파일은 보관함에 그대로 남아요.",
          confirm: "지우기",
          danger: true,
        });
        if (!ok) return;
        try {
          await deletePlaylist(p.id);
          notify(`'${p.name}' 재생목록을 지웠어요.`);
          navigate("/");
        } catch (e) {
          oops(e);
        }
      },
    },
  ];

  return (
    <Page>
      <Intake playlist={p} />
      <PageHeader title={p.name} meta={`재생목록 · ${summary(songs)}`} menu={menu}>
        <SaveToPhone songs={songs} pack={{ kind: "playlist", id: p.id, name: p.name }} />
      </PageHeader>
      <SongList
        songs={songs}
        label={p.name}
        playlist={p}
        tools={addButton}
        empty={
          <EmptyState title="재생목록이 비어 있어요" action={addButton}>
            보관함에 있는 노래를 골라 담거나, 위 칸에 링크를 넣어 받으면 이 재생목록에 바로 들어와요.
          </EmptyState>
        }
      />
      {picking && <SongPicker playlist={p} onClose={() => setPicking(false)} />}
    </Page>
  );
}
