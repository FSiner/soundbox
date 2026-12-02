import { Palette, Pencil, Trash2 } from "lucide-react";
import { useNavigate, useParams } from "react-router";
import { useDialogs } from "../components/Dialogs";
import { Intake } from "../components/Intake";
import type { MenuItem } from "../components/Menu";
import { EmptyState, Missing, Page, PageHeader } from "../components/Page";
import { SaveToPhone } from "../components/SaveToPhone";
import { SongList } from "../components/SongList";
import { useLibrary } from "../lib/library";
import { summary } from "./Home";

const COLORS = [
  { value: "#7FA7C9", label: "하늘" },
  { value: "#8DB596", label: "풀잎" },
  { value: "#C9A3D9", label: "라벤더" },
  { value: "#E0A27A", label: "살구" },
  { value: "#D98C9A", label: "장미" },
  { value: "#6FB3AE", label: "청록" },
  { value: "#D6B85A", label: "겨자" },
  { value: "#9AA6C9", label: "제비꽃" },
];

export default function CategoryPage() {
  const { id = "" } = useParams();
  const { lib, updateCategory, deleteCategory, notify } = useLibrary();
  const dialogs = useDialogs();
  const navigate = useNavigate();
  const none = id === "none";
  const cat = lib?.categories.find(c => c.id === id);
  if (!none && !cat) return <Missing what="카테고리" />;

  const name = cat?.name ?? "미분류";
  const songs = (lib?.songs ?? []).filter(s => (none ? !s.categoryId : s.categoryId === id));
  const oops = (e: unknown) => notify((e as Error).message, "error");

  const menu: MenuItem[] | undefined = cat && [
    {
      label: "이름 바꾸기",
      icon: <Pencil size={16} />,
      onSelect: async () => {
        const v = await dialogs.prompt({ title: "카테고리 이름 바꾸기", label: "새 이름", initial: cat.name, confirm: "바꾸기" });
        if (v && v !== cat.name) await updateCategory(cat.id, { name: v }).catch(oops);
      },
    },
    {
      label: "색 바꾸기",
      icon: <Palette size={16} />,
      onSelect: async () => {
        const v = await dialogs.choose({ title: "카테고리 색", options: COLORS.map(c => ({ ...c, color: c.value })), initial: cat.color, confirm: "바꾸기" });
        if (v && v !== cat.color) await updateCategory(cat.id, { color: v }).catch(oops);
      },
    },
    "divider",
    {
      label: "카테고리 지우기",
      icon: <Trash2 size={16} />,
      danger: true,
      onSelect: async () => {
        const ok = await dialogs.confirm({
          title: `'${cat.name}' 카테고리를 지울까요?`,
          body: songs.length ? `안에 있던 ${songs.length}곡은 지워지지 않고 미분류로 옮겨져요.` : "비어 있는 카테고리예요.",
          confirm: "지우기",
          danger: true,
        });
        if (!ok) return;
        try {
          await deleteCategory(cat.id);
          notify(`'${cat.name}' 카테고리를 지웠어요.`);
          navigate("/");
        } catch (e) {
          oops(e);
        }
      },
    },
  ];

  return (
    <Page>
      <Intake defaultCategory={none ? "" : id} />
      <PageHeader title={name} color={cat?.color ?? "#B7C0C7"} meta={`카테고리 · ${summary(songs)}`} menu={menu}>
        <SaveToPhone songs={songs} pack={{ kind: "category", id: none ? "none" : id, name }} />
      </PageHeader>
      <SongList
        songs={songs}
        label={name}
        showCategory={false}
        empty={
          <EmptyState title={none ? "미분류 노래가 없어요" : "이 카테고리는 비어 있어요"}>
            {none
              ? "카테고리를 정하지 않고 받은 노래가 여기 모여요."
              : "위 칸에 링크를 넣으면 이 카테고리로 바로 담겨요. 이미 받은 노래는 ⋯ 메뉴의 '카테고리 옮기기'로 옮길 수 있어요."}
          </EmptyState>
        }
      />
    </Page>
  );
}
