import { X } from "lucide-react";
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

type PromptOpts = { title: string; label: string; initial?: string; confirm: string; placeholder?: string };
type ConfirmOpts = { title: string; body: string; confirm: string; danger?: boolean };
type ChoiceOpts = { title: string; options: { value: string; label: string; color?: string }[]; confirm: string; initial?: string; extra?: { label: string; value: string } };
type FormField = { name: string; label: string; initial?: string; placeholder?: string; required?: boolean };
type FormOpts = { title: string; fields: FormField[]; confirm: string };

type Dialog =
  | ({ kind: "prompt"; resolve: (v: string | null) => void } & PromptOpts)
  | ({ kind: "confirm"; resolve: (v: boolean) => void } & ConfirmOpts)
  | ({ kind: "choice"; resolve: (v: string | null) => void } & ChoiceOpts)
  | ({ kind: "form"; resolve: (v: Record<string, string> | null) => void } & FormOpts);

type DialogApi = {
  prompt: (o: PromptOpts) => Promise<string | null>;
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  choose: (o: ChoiceOpts) => Promise<string | null>;
  form: (o: FormOpts) => Promise<Record<string, string> | null>;
};

const Ctx = createContext<DialogApi | null>(null);

export function useDialogs() {
  const c = use(Ctx);
  if (!c) throw new Error("DialogProvider 밖에서 쓰였어요");
  return c;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const prompt = useCallback((o: PromptOpts) => new Promise<string | null>(resolve => setDialog({ kind: "prompt", resolve, ...o })), []);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>(resolve => setDialog({ kind: "confirm", resolve, ...o })), []);
  const choose = useCallback((o: ChoiceOpts) => new Promise<string | null>(resolve => setDialog({ kind: "choice", resolve, ...o })), []);
  const form = useCallback((o: FormOpts) => new Promise<Record<string, string> | null>(resolve => setDialog({ kind: "form", resolve, ...o })), []);
  const [api] = useState<DialogApi>(() => ({ prompt, confirm, choose, form }));

  const close = (v: unknown) => {
    if (!dialog) return;
    if (dialog.kind === "confirm") dialog.resolve(v === true);
    else if (dialog.kind === "form") dialog.resolve(v && typeof v === "object" ? (v as Record<string, string>) : null);
    else dialog.resolve(typeof v === "string" ? v : null);
    setDialog(null);
  };

  return (
    <Ctx value={api}>
      {children}
      {dialog && <DialogView dialog={dialog} close={close} />}
    </Ctx>
  );
}

const FOCUSABLE = "input:not([disabled]), select, textarea, button:not([disabled]), [href], [tabindex]:not([tabindex='-1'])";

// 화면 가운데 뜨는 창. Esc·바깥 누르기로 닫히고, Tab 은 창 안에서만 돈다. 닫히면 원래 자리로 초점을 돌려준다.
export function Modal({ title, onClose, children, footer, wide = false, onSubmit }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  onSubmit?: () => void;
}) {
  const box = useRef<HTMLFormElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = box.current?.querySelector<HTMLElement>("[data-autofocus], input:not([type=checkbox]):not([type=radio]), button[data-primary]");
    el?.focus();
    if (el instanceof HTMLInputElement) el.select();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === "Tab" && box.current) {
        const els = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x => x.offsetParent !== null);
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      prev?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dlg-title"
        className={`flex max-h-[min(88dvh,720px)] w-full flex-col rounded-xl bg-paper shadow-2xl ${wide ? "max-w-xl" : "max-w-sm"}`}
        onSubmit={e => {
          e.preventDefault();
          onSubmit?.();
        }}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <h2 id="dlg-title" className="text-lg font-bold tracking-tight">{title}</h2>
          {wide && (
            <button type="button" aria-label="닫기" onClick={onClose} className="-mr-2 -mt-1 grid size-9 place-items-center rounded-md text-mute hover:bg-fog hover:text-ink">
              <X size={18} />
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 px-5">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 px-5 pb-5 pt-4">{footer}</div>}
      </form>
    </div>
  );
}

export const btnGhost = "rounded-md px-4 py-2 font-semibold text-mute hover:bg-fog hover:text-ink";
export const btnPrimary = "rounded-md bg-ink px-4 py-2 font-semibold text-on-ink hover:bg-ink/90 disabled:opacity-40";
const btnDanger = "rounded-md bg-[#B4443A] px-4 py-2 font-semibold text-white hover:bg-[#9E3A31]";

function DialogView({ dialog, close }: { dialog: Dialog; close: (v: unknown) => void }) {
  const [text, setText] = useState(dialog.kind === "prompt" ? dialog.initial ?? "" : "");
  const [pick, setPick] = useState(dialog.kind === "choice" ? dialog.initial ?? dialog.options[0]?.value ?? "" : "");
  const [values, setValues] = useState<Record<string, string>>(() =>
    dialog.kind === "form" ? Object.fromEntries(dialog.fields.map(f => [f.name, f.initial ?? ""])) : {},
  );
  const formReady = dialog.kind !== "form" || dialog.fields.every(f => !f.required || values[f.name]?.trim());

  const submit = () => {
    if (dialog.kind === "prompt") text.trim() && close(text.trim());
    else if (dialog.kind === "confirm") close(true);
    else if (dialog.kind === "choice") close(pick);
    else if (formReady) close(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()])));
  };

  return (
    <Modal
      title={dialog.title}
      onClose={() => close(null)}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className={btnGhost} onClick={() => close(null)}>취소</button>
          <button
            data-primary
            disabled={(dialog.kind === "prompt" && !text.trim()) || !formReady}
            className={dialog.kind === "confirm" && dialog.danger ? btnDanger : btnPrimary}
          >
            {dialog.confirm}
          </button>
        </>
      }
    >
      {dialog.kind === "prompt" && (
        <label className="mt-4 block">
          <span className="mb-1.5 block text-sm font-medium text-mute">{dialog.label}</span>
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={dialog.placeholder}
            maxLength={200}
            className="w-full rounded-md border border-line px-3 py-2.5 outline-none focus:border-ink"
          />
        </label>
      )}
      {dialog.kind === "form" && (
        <div className="mt-4 space-y-3">
          {dialog.fields.map(f => (
            <label key={f.name} className="block">
              <span className="mb-1.5 block text-sm font-medium text-mute">
                {f.label}
                {f.required && <span className="text-danger"> *</span>}
              </span>
              <input
                value={values[f.name] ?? ""}
                onChange={e => setValues(v => ({ ...v, [f.name]: e.target.value }))}
                placeholder={f.placeholder}
                maxLength={200}
                className="w-full rounded-md border border-line px-3 py-2.5 outline-none focus:border-ink"
              />
            </label>
          ))}
        </div>
      )}
      {dialog.kind === "confirm" && <p className="mt-3 text-mute">{dialog.body}</p>}
      {dialog.kind === "choice" && (
        <div className="scroll-thin -mx-1 mt-4 max-h-72 space-y-1 overflow-y-auto px-1" role="radiogroup" aria-label={dialog.title}>
          {dialog.options.map(o => (
            <label key={o.value} className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 ${pick === o.value ? "bg-fog font-semibold" : "hover:bg-fog/60"}`}>
              <input type="radio" name="choice" className="accent-ink" checked={pick === o.value} onChange={() => setPick(o.value)} />
              {o.color && <span className="size-2.5 shrink-0 rounded-full" style={{ background: o.color }} />}
              <span className="truncate">{o.label}</span>
            </label>
          ))}
          {dialog.extra && (
            <button type="button" className="w-full rounded-md px-3 py-2 text-left text-sm font-semibold text-brass-ink hover:bg-fog/60" onClick={() => close(dialog.extra!.value)}>
              {dialog.extra.label}
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
