import { CircleAlert, Loader2, Menu as MenuIcon, Music2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { DialogProvider } from "./components/Dialogs";
import { PairScreen } from "./components/PairScreen";
import { PlayerBar } from "./components/PlayerBar";
import { ShareSheet } from "./components/ShareSheet";
import { Sidebar } from "./components/Sidebar";
import { AlarmRinging, MiniPlayer } from "./components/SleepPanel";
import { TitleBar } from "./components/TitleBar";
import { api, setRemote, UNPAIRED_EVENT } from "./lib/api";
import { LibraryProvider, useLibrary } from "./lib/library";
import { MiniWindowProvider, useMiniWindow } from "./lib/miniWindow";
import { PlayerProvider } from "./lib/player";
import { SleepProvider, useSleep } from "./lib/sleep";
import { onPc, type Health } from "./lib/types";

export default function App() {
  return (
    <ConnectionGate>
      <LibraryProvider>
        <PlayerProvider>
          <SleepProvider>
            <MiniWindowProvider>
              <DialogProvider>
                <Shell />
              </DialogProvider>
            </MiniWindowProvider>
          </SleepProvider>
        </PlayerProvider>
      </LibraryProvider>
    </ConnectionGate>
  );
}

// QR로 열면 주소 끝에 #pair=연결번호 가 붙어 온다. 번호는 한 번 꺼내 쓰고 주소에서 지운다(홈 화면 아이콘에 남지 않게).
function takeQrCode() {
  const m = location.hash.match(/pair=(\d{8})/);
  if (m) history.replaceState(history.state, "", location.pathname + location.search);
  return m?.[1] ?? "";
}

// 휴대폰에서 열었는데 아직 짝을 짓지 않았으면 연결 화면을, 아니면 보관함을 보여 준다.
function ConnectionGate({ children }: { children: ReactNode }) {
  const [qrCode, setQrCode] = useState(takeQrCode);
  const [conn, setConn] = useState<{ remote: boolean; paired: boolean } | null>(null);
  const [error, setError] = useState("");

  const check = useCallback(async () => {
    try {
      const h = await api<Health>("/api/health");
      setRemote(h.remote);
      setConn({ remote: h.remote, paired: h.paired });
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // 와이파이 주소(192.168.…)로 열렸으면 휴대폰이다: 첫 확인이 실패해도 알맞은 안내를 보인다.
    setRemote(/^\d+\.\d+\.\d+\.\d+$/.test(location.hostname) && location.hostname !== "127.0.0.1");
    void check();
  }, [check]);

  useEffect(() => {
    if (conn || !error) return;
    const t = setInterval(() => void check(), 2500);
    return () => clearInterval(t);
  }, [conn, error, check]);

  useEffect(() => {
    // PC에서 이 휴대폰을 끊었으면 처음 QR 번호로 몰래 다시 붙지 않는다: 번호를 새로 넣어야 한다.
    const unpaired = () => {
      setQrCode("");
      setConn(c => (c?.remote ? { ...c, paired: false } : c));
    };
    window.addEventListener(UNPAIRED_EVENT, unpaired);
    return () => window.removeEventListener(UNPAIRED_EVENT, unpaired);
  }, []);

  if (!conn) return <Boot error={error} retry={check} />;
  if (conn.remote && !conn.paired)
    return (
      <PairScreen
        qrCode={qrCode}
        onPaired={() => {
          setQrCode("");
          setConn({ remote: true, paired: true });
        }}
      />
    );
  return <>{children}</>;
}

function Shell() {
  const { lib, loadError, disconnected, refresh, toast } = useLibrary();
  const [navOpen, setNavOpen] = useState(false);
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const { mini, setMini } = useMiniWindow();
  const { ringing } = useSleep();

  // 알람이 울리면 작은 창을 크게 펴서 끄기 단추가 잘 보이게 한다.
  useEffect(() => {
    if (ringing && mini) setMini(false);
  }, [ringing, mini, setMini]);

  useEffect(() => {
    main.current?.scrollTo(0, 0);
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  // 칸에 글을 쓰려고 누를 때 등 브라우저가 문서 자체를 밀어 올리면 바로 제자리로.
  useEffect(() => {
    const back = () => {
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    };
    window.addEventListener("scroll", back);
    return () => window.removeEventListener("scroll", back);
  }, []);

  if (!lib) return <Boot error={loadError} retry={refresh} />;
  if (mini) return <MiniPlayer />;

  // 앱 틀은 창에 못 박는다(fixed). 화면 높이 단위(dvh)는 S펜·터치 키보드가 떴다 사라진 뒤 줄어든 채 남을 수 있고,
  // 그러면 문서 전체가 스크롤돼 위 바가 밀려 올라간다. 스크롤은 안쪽 목록만 한다.
  return (
    <div className="fixed inset-0 flex flex-col">
      {onPc(lib) && <TitleBar className="hidden md:grid" />}
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 border-r border-line md:block">
          <Sidebar hideBrand={onPc(lib)} />
        </aside>

        {navOpen && (
          <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="보관함 메뉴">
            <div className="absolute inset-0 bg-ink/45" onClick={() => setNavOpen(false)} />
            <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-fog shadow-2xl">
              <button
                type="button"
                aria-label="메뉴 닫기"
                onClick={() => setNavOpen(false)}
                className="absolute right-3 top-4 z-10 grid size-9 place-items-center rounded-md text-mute hover:bg-paper hover:text-ink"
              >
                <X size={18} />
              </button>
              <Sidebar onNavigate={() => setNavOpen(false)} />
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center gap-2 border-b border-line px-2 py-1.5 md:hidden">
            <button type="button" aria-label="메뉴 열기" onClick={() => setNavOpen(true)} className="grid size-10 place-items-center rounded-md hover:bg-paper">
              <MenuIcon size={20} />
            </button>
            <span className="font-bold tracking-tight">사운드박스</span>
            {lib.remote && (
              <Link to="/phone" className="ml-auto mr-1 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-mute hover:bg-paper">
                <span className={`size-1.5 rounded-full ${disconnected ? "bg-[#B4532A]" : "bg-[#3F7D55]"}`} aria-hidden />
                {disconnected ? "연결 끊김" : "PC에 연결됨"}
              </Link>
            )}
          </header>
          {disconnected && (
            <p role="status" className="flex items-start gap-2 border-b border-brass/40 bg-hl px-4 py-2.5 text-sm text-brass-ink">
              <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin" aria-hidden />
              <span>
                {lib.remote
                  ? "PC와 연결이 끊겼어요. PC에서 사운드박스가 켜져 있고 휴대폰이 같은 와이파이에 있는지 확인해 주세요."
                  : "사운드박스 엔진과 연결이 끊겼어요."}{" "}
                다시 연결하는 중이에요…
              </span>
            </p>
          )}
          <main ref={main} className="scroll-thin min-h-0 flex-1 overflow-y-auto">
            <Outlet />
          </main>
        </div>
      </div>

      <PlayerBar />
      <AlarmRinging />
      {lib.android && <ShareSheet />}

      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[70] flex justify-center px-4">
        {toast && (
          <p
            key={toast.id}
            className={`pointer-events-auto flex max-w-lg items-start gap-2 rounded-lg px-4 py-2.5 text-sm shadow-lg ${
              toast.tone === "error" ? "bg-[#8F3229] text-white" : "bg-ink text-on-ink"
            }`}
          >
            {toast.tone === "error" && <CircleAlert size={17} className="mt-0.5 shrink-0" aria-hidden />}
            {toast.text}
          </p>
        )}
      </div>
    </div>
  );
}

function Boot({ error, retry }: { error: string; retry: () => unknown }) {
  return (
    <div className="fixed inset-0 grid place-items-center p-6">
      <div className="flex max-w-sm flex-col items-center text-center">
        <span className="grid size-14 place-items-center rounded-xl bg-deck text-brass-hi">
          <Music2 size={26} />
        </span>
        <p className="mt-4 text-xl font-bold tracking-tight">사운드박스</p>
        {error ? (
          <>
            <p className="mt-3 text-mute">{error}</p>
            <button type="button" onClick={() => void retry()} className="mt-5 rounded-md bg-ink px-5 py-2.5 font-semibold text-on-ink hover:bg-ink/90">
              다시 연결하기
            </button>
          </>
        ) : (
          <p className="mt-3 flex items-center gap-2 text-mute">
            <Loader2 size={16} className="animate-spin" /> 보관함을 여는 중…
          </p>
        )}
      </div>
    </div>
  );
}
