import { Loader2, Music2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { isStandalone } from "../lib/save";

const show = (digits: string) => (digits.length > 4 ? `${digits.slice(0, 4)} ${digits.slice(4)}` : digits);

// 휴대폰에서 처음 열면 보이는 화면: PC의 연결 번호를 넣어 짝을 짓는다. QR로 열었으면 번호가 주소에 실려 와 바로 연결한다.
export function PairScreen({ qrCode, onPaired }: { qrCode: string; onPaired: () => void }) {
  const [code, setCode] = useState(qrCode);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const standalone = isStandalone();

  const pair = async (digits: string) => {
    if (digits.length !== 8) {
      setError("연결 번호 8자리를 모두 넣어 주세요.");
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/pair", { method: "POST", body: { code: digits, standalone } });
      onPaired();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      input.current?.focus();
    }
  };

  useEffect(() => {
    if (tried.current || qrCode.length !== 8) return;
    tried.current = true;
    void pair(qrCode);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void pair(code);
  };

  return (
    <div className="min-h-dvh px-5 pb-10 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <div className="mx-auto flex max-w-sm flex-col gap-6">
        <div className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
          <span className="grid size-9 place-items-center rounded-lg bg-deck text-brass-hi">
            <Music2 size={19} />
          </span>
          사운드박스
        </div>

        <form onSubmit={submit} className="rounded-xl bg-paper p-5 shadow-sm ring-1 ring-line/60" noValidate>
          <div className="plate">
            <h1 className="text-xl font-bold tracking-[-0.02em]">PC와 연결하기</h1>
          </div>
          <p className="mt-4 text-[15px] text-mute">
            PC의 사운드박스에서 「휴대폰 연결」을 열면 QR과 연결 번호가 보여요. 휴대폰 카메라로 QR을 찍거나, 번호 8자리를 넣어 주세요.
          </p>

          <label htmlFor="pair-code" className="mt-5 block text-sm font-semibold">
            연결 번호
          </label>
          <input
            ref={input}
            id="pair-code"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="go"
            placeholder="0000 0000"
            value={show(code)}
            onChange={e => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, 8));
              setError("");
            }}
            aria-invalid={!!error}
            aria-describedby={error ? "pair-error" : undefined}
            className={`mt-1.5 h-14 w-full rounded-lg border bg-paper px-4 text-center text-2xl font-semibold tabular-nums tracking-[0.2em] outline-none placeholder:text-line focus:border-ink ${
              error ? "border-danger" : "border-line"
            }`}
          />
          {error && (
            <p id="pair-error" role="alert" className="mt-2 text-sm text-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-ink font-semibold text-on-ink hover:bg-ink/90 disabled:opacity-60"
          >
            {busy && <Loader2 size={17} className="animate-spin" />}
            {busy ? "연결하는 중…" : "연결하기"}
          </button>
        </form>

        <ul className="space-y-2 px-1 text-sm text-mute">
          <li>처음 한 번만 연결하면 다음부터는 바로 열려요.</li>
          <li>PC에서 사운드박스가 켜져 있고, 휴대폰이 같은 와이파이에 있어야 해요.</li>
          {standalone && <li>홈 화면에서 연 사운드박스는 브라우저와 따로 기억해서, 여기서 한 번 더 연결해야 해요.</li>}
        </ul>
      </div>
    </div>
  );
}
