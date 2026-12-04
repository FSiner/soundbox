import { Check, Copy, Loader2, RefreshCw, ShieldCheck, Smartphone, Unlink } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Navigate } from "react-router";
import { useDialogs } from "../components/Dialogs";
import { Card, Page, PageHeader } from "../components/Page";
import { Qr } from "../components/Qr";
import { SoundCard } from "../components/SoundCard";
import { ThemePicker } from "../components/ThemePicker";
import { api, UNPAIRED_EVENT } from "../lib/api";
import { ago, dateKo } from "../lib/format";
import { useLibrary } from "../lib/library";
import { isStandalone, phoneKind, savedWhere } from "../lib/save";
import type { PhoneStatus } from "../lib/types";

// PC 창: 휴대폰 연결 켜기, QR·연결 번호, 연결된 휴대폰. 휴대폰: 이 휴대폰의 연결과 저장하는 법.
export default function PhonePage() {
  const { lib } = useLibrary();
  if (lib?.android) return <Navigate to="/settings" replace />;
  return lib?.remote ? <ThisPhone /> : <PcSide />;
}

const showCode = (c: string) => `${c.slice(0, 4)} ${c.slice(4)}`;
const errText = (e: unknown) => (e as Error).message;

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-3">
      {items.map((t, i) => (
        <li key={i} className="flex gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brass-hi text-xs font-bold text-on-brass">{i + 1}</span>
          <span className="min-w-0 pt-0.5">{t}</span>
        </li>
      ))}
    </ol>
  );
}

function Switch({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center gap-2.5 text-sm font-semibold">
      <span className={on ? "text-ink" : "text-mute"}>{on ? "켜짐" : "꺼짐"}</span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="휴대폰 연결"
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-ink" : "bg-[#9AA6AF]"}`}
      >
        <span className={`absolute left-1 top-1 size-5 rounded-full bg-paper shadow transition-transform ${on ? "translate-x-5" : ""}`} />
      </button>
    </label>
  );
}

const outline = "flex items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-1.5 text-sm font-semibold hover:border-ink/40 disabled:opacity-50";

function PcSide() {
  const { notify } = useLibrary();
  const dialogs = useDialogs();
  const [st, setSt] = useState<PhoneStatus | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [justOn, setJustOn] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fixing, setFixing] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const oops = (e: unknown) => notify(errText(e), "error");

  const load = useCallback(async () => {
    try {
      setSt(await api<PhoneStatus>("/api/phone"));
      setLoadErr("");
    } catch (e) {
      setLoadErr(errText(e));
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [load]);

  // 휴대폰이 새로 연결되면 PC 화면에도 알려 준다.
  useEffect(() => {
    if (!st) return;
    const prev = known.current;
    known.current = new Set(st.devices.map(d => d.id));
    const fresh = prev && st.devices.find(d => !prev.has(d.id));
    if (fresh) notify(`새 휴대폰을 연결했어요 (${fresh.name}).`);
  }, [st, notify]);

  const call = async (path: string, method: string, body?: unknown) => {
    setBusy(true);
    try {
      setSt(await api<PhoneStatus>(path, { method, body }));
      return true;
    } catch (e) {
      oops(e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (on: boolean) => {
    if (await call("/api/phone", "POST", { enabled: on })) setJustOn(on);
  };

  const newCode = async () => {
    const ok = await dialogs.confirm({
      title: "새 연결 번호로 바꿀까요?",
      body: "지금 번호와 QR로는 더 이상 새 휴대폰을 연결할 수 없어요. 이미 연결된 휴대폰은 그대로 쓸 수 있어요.",
      confirm: "새 번호로 바꾸기",
    });
    if (ok && (await call("/api/phone/code", "POST"))) notify("새 연결 번호를 만들었어요.");
  };

  const unpair = async (id: string, name: string) => {
    const ok = await dialogs.confirm({
      title: `'${name}' 연결을 끊을까요?`,
      body: "그 휴대폰에서 다시 쓰려면 연결 번호를 다시 넣어야 해요. 번호를 아는 사람이 다시 연결하지 못하게 하려면 「새 번호로 바꾸기」도 눌러 주세요.",
      confirm: "연결 끊기",
      danger: true,
    });
    if (ok && (await call(`/api/phone/devices/${id}`, "DELETE"))) notify(`'${name}' 연결을 끊었어요.`);
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify("복사하지 못했어요. 주소를 보고 직접 넣어 주세요.", "error");
    }
  };

  const fixFirewall = async () => {
    setFixing(true);
    try {
      await api("/api/phone/firewall", { method: "POST" });
      notify("방화벽에서 사운드박스를 허용했어요. 휴대폰에서 다시 열어 보세요.");
    } catch (e) {
      oops(e);
    } finally {
      setFixing(false);
    }
  };

  if (!st) {
    return (
      <Page>
        <PageHeader title="휴대폰 연결" />
        <p className="flex items-center gap-2 text-mute">
          {loadErr || (
            <>
              <Loader2 size={16} className="animate-spin" /> 연결 상태를 읽는 중…
            </>
          )}
        </p>
      </Page>
    );
  }

  const [main, ...others] = st.addresses;
  const url = main ? `http://${main}:${st.port}` : "";

  return (
    <Page>
      <PageHeader title="휴대폰 연결" meta="같은 와이파이의 휴대폰에서 이 PC의 노래를 듣고, 휴대폰에 저장해요" />

      <Card title="휴대폰 연결" action={<Switch on={st.enabled} onChange={v => void toggle(v)} disabled={busy} />}>
        {st.dev && (
          <p className="mb-4 rounded-lg bg-fog px-4 py-3 text-sm text-mute">
            미리보기에서는 실제 휴대폰이 들어올 수 없어요. Windows 프로그램에서 켜면 같은 와이파이의 휴대폰에서 열려요.
          </p>
        )}

        {!st.enabled ? (
          <div className="max-w-xl">
            <p>켜 두면 사운드박스가 열려 있는 동안, 같은 와이파이에 있는 휴대폰에서 이 PC의 노래를 듣고 휴대폰에 저장할 수 있어요.</p>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-mute">
              <li>처음 한 번 QR이나 연결 번호로 짝지은 휴대폰만 들어와요.</li>
              <li>노래는 집 와이파이 안에서만 오가고, 인터넷으로 나가지 않아요.</li>
              <li>휴대폰에 저장한 노래는 PC 없이도 들을 수 있어요.</li>
            </ul>
            <button
              type="button"
              onClick={() => void toggle(true)}
              disabled={busy}
              className="mt-5 flex items-center gap-2 rounded-md bg-ink px-5 py-2.5 font-semibold text-on-ink hover:bg-ink/90 disabled:opacity-60"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Smartphone size={16} />} 휴대폰 연결 켜기
            </button>
          </div>
        ) : !st.running ? (
          <div>
            <p className="text-danger">{st.error || "휴대폰 연결을 켜지 못했어요."}</p>
            <button type="button" onClick={() => void toggle(true)} disabled={busy} className={`${outline} mt-3`}>
              <RefreshCw size={15} /> 다시 켜기
            </button>
          </div>
        ) : !url ? (
          <p className="text-danger">이 PC가 와이파이나 랜에 연결돼 있지 않아요. 인터넷 연결을 확인하면 여기에 QR이 나타나요.</p>
        ) : (
          <>
            {justOn && st.canFixFirewall && (
              <p className="mb-4 rounded-lg bg-hl px-4 py-3 text-sm text-brass-ink ring-1 ring-brass/30">
                Windows 방화벽 창이 뜨면 「액세스 허용」을 눌러 주세요. 그래야 휴대폰이 이 PC에 들어올 수 있어요.
              </p>
            )}
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
              <div className="flex flex-col items-center gap-2 self-center sm:self-start">
                <Qr text={`${url}/#pair=${st.code}`} label="휴대폰 카메라로 찍으면 사운드박스가 열리는 QR" className="size-52" />
                <p className="text-xs text-mute">휴대폰 카메라로 찍어 주세요</p>
              </div>
              <div className="min-w-0 flex-1">
                <Steps
                  items={[
                    "휴대폰을 이 PC와 같은 와이파이에 연결해요.",
                    "휴대폰 카메라로 QR을 찍으면 사운드박스가 열리고 바로 연결돼요.",
                    "브라우저 메뉴의 「홈 화면에 추가」를 해 두면 다음부터 앱처럼 열려요.",
                  ]}
                />
                <div className="mt-5 rounded-lg bg-fog/70 p-4">
                  <p className="text-sm font-semibold">QR이 안 되면</p>
                  <p className="mt-0.5 text-sm text-mute">휴대폰 브라우저 주소창에 이 주소를 넣고, 연결 번호를 입력해 주세요.</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <code className="select-all rounded-md bg-paper px-3 py-1.5 font-mono text-[15px] font-semibold ring-1 ring-line">{url}</code>
                    <button type="button" onClick={() => void copy(url)} className={outline}>
                      {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "복사했어요" : "복사"}
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span className="text-sm font-semibold">연결 번호</span>
                    <span className="text-2xl font-bold tabular-nums tracking-[0.12em]">{showCode(st.code)}</span>
                    <button type="button" onClick={() => void newCode()} disabled={busy} className={outline}>
                      <RefreshCw size={15} /> 새 번호로 바꾸기
                    </button>
                  </div>
                  {others.length > 0 && (
                    <p className="mt-3 text-xs text-mute">
                      안 열리면 이 주소로도 해 보세요: {others.map(a => `http://${a}:${st.port}`).join(", ")}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </Card>

      <Card title={`연결된 휴대폰${st.devices.length ? ` ${st.devices.length}대` : ""}`}>
        {st.devices.length === 0 ? (
          <p className="text-mute">아직 연결한 휴대폰이 없어요.</p>
        ) : (
          <ul className="-my-1 divide-y divide-line/70">
            {st.devices.map(d => (
              <li key={d.id} className="flex items-center gap-3 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-fog">
                  <Smartphone size={18} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{d.name}</p>
                  <p className="text-sm text-mute">
                    {dateKo(d.createdAt)}에 연결 · 마지막 사용 {ago(d.lastSeen)}
                  </p>
                </div>
                <button type="button" onClick={() => void unpair(d.id, d.name)} disabled={busy} className={`${outline} hover:border-danger/50 hover:text-danger`}>
                  <Unlink size={15} /> 연결 끊기
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="휴대폰에서 안 열리면">
        <ul className="list-disc space-y-2 pl-5 text-[15px]">
          <li>휴대폰과 PC가 같은 와이파이에 있는지 확인해 주세요. 손님용·공용 와이파이는 기기끼리 막혀 있는 경우가 많아요.</li>
          <li>
            처음 켤 때 Windows 방화벽 창에서 「액세스 허용」을 눌러야 해요. 놓쳤거나 취소했다면 아래 단추로 다시 허용할 수 있어요(Windows가 한 번 더 물어요).
          </li>
          <li>휴대폰에 VPN이 켜져 있으면 끄고 다시 열어 보세요.</li>
          <li>공유기를 껐다 켜면 PC 주소가 바뀔 수 있어요. 그러면 예전 주소나 홈 화면 아이콘으로는 안 열리니, 이 화면의 QR을 다시 찍어 주세요.</li>
          <li>휴대폰으로 듣는 동안에는 PC가 절전 모드로 들어가지 않게 붙잡아 둬요. 노트북 덮개를 닫거나 PC를 끄면 끊겨요.</li>
        </ul>
        {st.canFixFirewall && (
          <button type="button" onClick={() => void fixFirewall()} disabled={fixing} className={`${outline} mt-4`}>
            {fixing ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} 방화벽에서 허용하기
          </button>
        )}
      </Card>
    </Page>
  );
}

function ThisPhone() {
  const { lib, notify } = useLibrary();
  const dialogs = useDialogs();
  const kind = phoneKind();
  const standalone = isStandalone();
  const pc = lib?.pcName ? `PC(${lib.pcName})` : "PC";

  const unpair = async () => {
    const ok = await dialogs.confirm({
      title: "이 휴대폰의 연결을 끊을까요?",
      body: "이 휴대폰에서 PC의 사운드박스를 열 수 없게 돼요. 휴대폰에 저장해 둔 노래는 그대로 남아요. 다시 쓰려면 연결 번호를 넣으면 돼요.",
      confirm: "연결 끊기",
      danger: true,
    });
    if (!ok) return;
    try {
      await api("/api/unpair", { method: "POST" });
      window.dispatchEvent(new Event(UNPAIRED_EVENT));
    } catch (e) {
      notify(errText(e), "error");
    }
  };

  const whereText =
    kind === "ios"
      ? "아이폰은 「파일」 앱 > 다운로드에 저장돼요. ZIP은 눌러서 풀면 폴더가 되고, 파일 앱에서 바로 들을 수 있어요."
      : kind === "android"
        ? "다운로드 폴더에 저장돼요. ZIP은 「내 파일」이나 「Files」 앱에서 눌러 풀어 주세요. 푼 노래는 휴대폰의 음악 앱에서 들을 수 있어요."
        : `${savedWhere()}에 저장돼요. ZIP은 눌러서 풀어 주세요.`;

  return (
    <Page>
      <PageHeader title="이 휴대폰" meta={`${pc}에 와이파이로 연결돼 있어요`} />

      <Card title="휴대폰에 저장하기">
        <Steps
          items={[
            <>
              <b>한 곡</b>: 노래 오른쪽 ⋯ 메뉴에서 「휴대폰에 저장」
            </>,
            <>
              <b>여러 곡</b>: 노래 앞 칸을 골라 아래 막대의 「휴대폰에 저장」
            </>,
            <>
              <b>재생목록·카테고리 통째로</b>: 그 화면 제목 옆 「휴대폰에 저장」. ZIP 파일 하나로 받고, 재생목록은 순서대로 번호가 붙어요.
            </>,
          ]}
        />
        <p className="mt-4 text-sm text-mute">{whereText}</p>
        {kind === "ios" && standalone && (
          <p className="mt-2 text-sm text-mute">홈 화면에서 연 사운드박스에서 저장이 시작되지 않으면, Safari에서 열어 저장해 주세요.</p>
        )}
        <p className="mt-2 text-sm text-mute">저장한 노래는 PC가 꺼져 있어도, 인터넷이 없어도 들을 수 있어요.</p>
      </Card>

      {!standalone && (
        <Card title="홈 화면에 추가">
          <p className="text-[15px]">
            {kind === "ios"
              ? "Safari 아래쪽의 공유 단추(네모에 위쪽 화살표)를 누르고 「홈 화면에 추가」를 고르세요."
              : kind === "android"
                ? "Chrome 오른쪽 위 ⋮ 메뉴(삼성 인터넷은 아래쪽 ≡ 메뉴)에서 「홈 화면에 추가」를 누르세요."
                : "브라우저 메뉴에서 「홈 화면에 추가」를 누르세요."}
          </p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-mute">
            <li>다음부터 아이콘을 누르면 앱처럼 열려요. 잠금화면에서도 재생·다음 곡을 조작할 수 있어요.</li>
            {kind === "ios" && <li>홈 화면에서 처음 열 때는 연결 번호를 한 번 더 넣어야 해요.</li>}
          </ul>
        </Card>
      )}

      <Card
        title="연결"
        footer={
          <button type="button" onClick={() => void unpair()} className={`${outline} hover:border-danger/50 hover:text-danger`}>
            <Unlink size={15} /> 이 휴대폰 연결 끊기
          </button>
        }
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
          <dt className="text-mute">이 휴대폰</dt>
          <dd className="font-semibold">{lib?.device?.name ?? "휴대폰"}</dd>
          <dt className="text-mute">연결된 PC</dt>
          <dd className="break-all font-semibold">{lib?.pcName || "PC"}</dd>
        </dl>
        <p className="mt-4 text-sm text-mute">
          PC가 꺼져 있거나 사운드박스가 닫혀 있으면, 또는 다른 와이파이에 있으면 이 화면이 열리지 않아요. 그럴 때는 휴대폰에 저장해 둔 노래를 들어 주세요.
        </p>
      </Card>

      <SoundCard />

      <ThemePicker />
    </Page>
  );
}
