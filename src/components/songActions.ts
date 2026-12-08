import { api } from "../lib/api";
import { openExternal } from "../lib/android";
import { fileSize, josa, ro } from "../lib/format";
import { useLibrary } from "../lib/library";
import { usePlayer } from "../lib/player";
import { download, savedWhere } from "../lib/save";
import type { Song } from "../lib/types";
import { useDialogs } from "./Dialogs";

/** 휴대폰에 묶어 저장할 묶음: 재생목록이면 순서대로 번호가 붙는다. */
export type Pack = { kind: "playlist" | "category"; id: string; name: string };

const NEW = "__new__";

// 곡 하나 또는 여러 곡에 쓰는 동작: 재생목록에 담기, 카테고리 옮기기, 정보 고치기, 지우기, 휴대폰에 저장.
export function useSongActions() {
  const { lib, createPlaylist, addToPlaylist, createCategory, moveSongs, deleteSongs, updateSong, notify, refresh } = useLibrary();
  const dialogs = useDialogs();
  const player = usePlayer();
  const oops = (e: unknown) => notify((e as Error).message, "error");
  const obj = (ids: string[]) => (ids.length > 1 ? `${ids.length}곡을` : "노래를");

  return {
    addToPlaylist: async (ids: string[]) => {
      const lists = lib?.playlists ?? [];
      let pid: string | null = NEW;
      if (lists.length) {
        pid = await dialogs.choose({
          title: `${obj(ids)} 담을 재생목록`,
          options: lists.map(p => ({ value: p.id, label: `${p.name} (${p.songIds.length})` })),
          confirm: "담기",
          extra: { label: "+ 새 재생목록 만들어 담기", value: NEW },
        });
        if (!pid) return;
      }
      try {
        if (pid === NEW) {
          const name = await dialogs.prompt({ title: "새 재생목록", label: "재생목록 이름", placeholder: "예: 출근길, 주말 드라이브", confirm: "만들고 담기" });
          if (!name) return;
          const p = await createPlaylist(name, ids);
          notify(`'${p.name}' 재생목록을 만들고 ${ids.length}곡을 담았어요.`);
        } else {
          const n = await addToPlaylist(pid, ids);
          const name = lists.find(p => p.id === pid)?.name ?? "";
          notify(n ? `'${name}'에 ${n}곡을 담았어요.` : `이미 '${name}'에 들어 있어요.`);
        }
      } catch (e) {
        oops(e);
      }
    },

    moveToCategory: async (ids: string[], current = "") => {
      const cats = lib?.categories ?? [];
      let cid = await dialogs.choose({
        title: `${obj(ids)} 옮길 카테고리`,
        options: [{ value: "", label: "미분류", color: "#B7C0C7" }, ...cats.map(c => ({ value: c.id, label: c.name, color: c.color }))],
        initial: current,
        confirm: "옮기기",
        extra: { label: "+ 새 카테고리 만들어 옮기기", value: NEW },
      });
      if (cid === null) return;
      try {
        let name = cid ? (cats.find(c => c.id === cid)?.name ?? "") : "미분류";
        if (cid === NEW) {
          const typed = await dialogs.prompt({ title: "새 카테고리", label: "카테고리 이름", placeholder: "예: 발라드, 운동할 때", confirm: "만들고 옮기기" });
          if (!typed) return;
          const c = await createCategory(typed);
          cid = c.id;
          name = c.name;
        }
        await moveSongs(ids, cid);
        notify(`${obj(ids)} '${name}'${ro(name)} 옮겼어요.`);
      } catch (e) {
        oops(e);
      }
    },

    edit: async (s: Song) => {
      const v = await dialogs.form({
        title: "노래 정보 고치기",
        confirm: "저장",
        fields: [
          { name: "title", label: "제목", initial: s.title, required: true },
          { name: "artist", label: "가수 · 채널", initial: s.artist, placeholder: "예: 아이유" },
        ],
      });
      if (!v) return;
      try {
        await updateSong(s.id, { title: v.title, artist: v.artist });
        notify("노래 정보를 저장했어요.");
      } catch (e) {
        oops(e);
      }
    },

    /** 원본(Opus·AAC)으로 받은 곡을 인터넷 없이 MP3 320kbps 로 바꾼다. */
    toMp3: async (songs: Song[]) => {
      const list = songs.filter(s => s.format !== "mp3" && s.format !== "wav" && !s.missing);
      if (!list.length) {
        notify(songs.length > 1 ? "고른 노래는 모두 이미 MP3예요." : "이미 MP3예요.");
        return;
      }
      const one = list.length === 1;
      const ok = await dialogs.confirm({
        title: one ? "MP3로 바꿀까요?" : `${list.length}곡을 MP3로 바꿀까요?`,
        body: `${one ? `'${list[0].title}'${josa(list[0].title, "을", "를")}` : "원본 파일을"} 이 PC에서 MP3 320kbps로 바꿔요. 인터넷은 필요 없고, 휴대폰·차·음악 앱 어디서나 열려요. 파일은 조금 커지고 소리는 귀로 구분하기 어려울 만큼 같아요.`,
        confirm: "MP3로 바꾸기",
      });
      if (!ok) return;
      try {
        await api("/api/convert", { method: "POST", body: { ids: list.map(s => s.id) } });
        notify(one ? `'${list[0].title}'${josa(list[0].title, "을", "를")} MP3로 바꾸는 중이에요.` : `${list.length}곡을 MP3로 바꾸는 중이에요.`);
        for (;;) {
          await new Promise(r => setTimeout(r, 1000));
          const st = await api<{ running: boolean; total: number; done: number; failed: number; error: string }>("/api/convert");
          if (st.running) continue;
          await refresh();
          if (st.failed) notify(st.error || `${st.failed}곡은 바꾸지 못했어요.`, "error");
          else notify(st.total > 1 ? `${st.total}곡을 MP3로 바꿨어요.` : "MP3로 바꿨어요.");
          return;
        }
      } catch (e) {
        oops(e);
      }
    },

    remove: async (songs: Song[]) => {
      if (!songs.length) return false;
      const one = songs.length === 1;
      const ok = await dialogs.confirm({
        title: one ? "노래를 지울까요?" : `${songs.length}곡을 지울까요?`,
        body: `${one ? `'${songs[0].title}' 파일이` : "노래 파일이"} PC에서 지워지고 모든 재생목록에서도 빠져요. 되돌릴 수 없어요.`,
        confirm: "지우기",
        danger: true,
      });
      if (!ok) return false;
      songs.forEach(s => player.release(s.id));
      try {
        await deleteSongs(songs.map(s => s.id));
        notify(one ? `'${songs[0].title}'${josa(songs[0].title, "을", "를")} 지웠어요.` : `${songs.length}곡을 지웠어요.`);
        return true;
      } catch (e) {
        oops(e);
        return false;
      }
    },

    reveal: (id: string) => void api(`/api/songs/${id}/reveal`, { method: "POST" }).catch(oops),
    // 휴대폰에서는 그 휴대폰에서 열고, PC 창에서는 PC의 기본 브라우저로 연다.
    openSource: (url: string) =>
      lib?.android ? openExternal(url) : lib?.remote ? void window.open(url, "_blank", "noopener") : void api("/api/open-url", { method: "POST", body: { url } }).catch(oops),

    // 휴대폰에 저장: 한 곡은 노래 파일 그대로, 여러 곡·재생목록·카테고리는 ZIP 하나로 받는다.
    save: async (songs: Song[], pack?: Pack) => {
      const ok = songs.filter(s => !s.missing);
      if (!ok.length) {
        notify("저장할 수 있는 노래가 없어요. PC에서 파일이 옮겨졌는지 확인해 주세요.", "error");
        return;
      }
      if (!pack && ok.length === 1) {
        download(`/download/song/${ok[0].id}`);
        notify(`'${ok[0].title}' 저장을 시작했어요. ${savedWhere()}에서 찾을 수 있어요.`);
        return;
      }
      const size = fileSize(ok.reduce((n, s) => n + s.size, 0));
      const skipped = songs.length - ok.length;
      const yes = await dialogs.confirm({
        title: pack ? `'${pack.name}'${josa(pack.name, "을", "를")} 휴대폰에 저장할까요?` : `${ok.length}곡을 휴대폰에 저장할까요?`,
        body:
          `${ok.length}곡(약 ${size})을 ZIP 파일 하나로 받아요. ` +
          (pack?.kind === "playlist" ? "파일 이름 앞 번호가 재생목록 순서예요. " : "") +
          (skipped ? `PC에 파일이 없는 ${skipped}곡은 빼요. ` : "") +
          `다 받으면 ${savedWhere()}에서 ZIP을 눌러 풀어 주세요.`,
        confirm: "저장하기",
      });
      if (!yes) return;
      download(pack ? `/download/${pack.kind}/${pack.id}` : `/download/songs?ids=${ok.map(s => s.id).join(",")}`);
      notify("저장을 시작했어요. 다 받을 때까지 와이파이를 끄지 말아 주세요.");
    },
  };
}
