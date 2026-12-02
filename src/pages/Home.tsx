import { Intake } from "../components/Intake";
import { Page, PageHeader } from "../components/Page";
import { SongList } from "../components/SongList";
import { fileSize, totalLength } from "../lib/format";
import { useLibrary } from "../lib/library";
import type { Song } from "../lib/types";

export function summary(songs: Song[]) {
  if (!songs.length) return "아직 비어 있어요";
  const sec = songs.reduce((a, s) => a + (s.duration || 0), 0);
  const bytes = songs.reduce((a, s) => a + (s.size || 0), 0);
  return `${songs.length}곡 · ${totalLength(sec)} · ${fileSize(bytes)}`;
}

const steps = [
  { title: "유튜브 링크 복사", body: "듣고 싶은 영상의 주소를 복사해요. 재생목록 주소를 넣으면 들어 있는 곡을 모두 받아요." },
  { title: "붙여 넣고 가져오기", body: "MP3 또는 WAV를 고르고, 담을 카테고리를 정한 뒤 가져오기를 눌러요." },
  { title: "인터넷 없이 듣기", body: "받은 노래는 이 PC에 저장돼요. 인터넷이 끊겨도 카테고리와 재생목록 그대로 들을 수 있어요." },
];

// 휴대폰에서 본 빈 보관함: 받는 곳은 PC, 휴대폰에는 「휴대폰에 저장」으로 담는다.
const phoneSteps = [
  { title: "유튜브 링크 복사", body: "유튜브 앱에서 공유를 누르고 링크를 복사해요. 재생목록 주소를 넣으면 들어 있는 곡을 모두 받아요." },
  { title: "링크로 받기", body: "위 「유튜브 링크로 받기」를 눌러 붙여 넣고 가져오기를 눌러요. 노래는 PC가 받아 PC 보관함에 담아요." },
  { title: "휴대폰에 저장", body: "다 받은 노래는 여기서 바로 듣고, 「휴대폰에 저장」으로 휴대폰에 담으면 PC 없이도 들을 수 있어요." },
];

// 안드로이드 앱: 받기도 보관도 이 휴대폰에서.
const androidSteps = [
  { title: "유튜브에서 공유", body: "유튜브 앱에서 듣고 싶은 영상의 「공유」를 누르고 사운드박스를 골라요. 링크를 복사해 위 칸에 붙여 넣어도 돼요." },
  { title: "형식 고르고 받기", body: "MP3 또는 WAV와 담을 카테고리를 고르고 가져오기를 눌러요. 화면을 꺼도 계속 받아요." },
  { title: "인터넷 없이 듣기", body: "받은 노래는 휴대폰의 음악 > 사운드박스 폴더에 저장돼요. 화면을 꺼도, 잠금 화면에서도 들을 수 있어요." },
];

function FirstSteps() {
  const { lib } = useLibrary();
  const list = lib?.android ? androidSteps : lib?.remote ? phoneSteps : steps;
  return (
    <section aria-labelledby="first-title" className="rounded-xl border border-dashed border-mute/35 bg-paper/60 p-6 md:p-8">
      <h2 id="first-title" className="text-lg font-bold tracking-tight">아직 받은 노래가 없어요</h2>
      <p className="mt-1 text-mute">세 단계면 첫 노래가 서랍에 들어가요.</p>
      <ol className="mt-6 grid gap-5 sm:grid-cols-3">
        {list.map((s, i) => (
          <li key={s.title} className="flex gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-brass-hi">{i + 1}</span>
            <div>
              <p className="font-semibold">{s.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-mute">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function Home() {
  const { lib } = useLibrary();
  const songs = lib?.songs ?? [];
  return (
    <Page>
      <Intake />
      <PageHeader title="모든 노래" meta={summary(songs)} />
      <SongList songs={songs} label="모든 노래" empty={<FirstSteps />} />
    </Page>
  );
}
