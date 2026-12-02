import { MoreHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type MenuItem = { label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean } | "divider";

// 점 세 개 버튼을 누르면 펼쳐지는 작은 메뉴. 목록 칸에 잘리지 않게 화면 맨 위에 띄우고,
// 바깥을 누르거나 Esc·Tab·스크롤하면 닫힌다.
export function Menu({ items, label, dark = false, icon }: { items: MenuItem[]; label: string; dark?: boolean; icon?: ReactNode }) {
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const open = pos !== null;

  useEffect(() => {
    if (!open) return;
    const close = () => setPos(null);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !btn.current?.contains(t)) close();
    };
    const onScroll = (e: Event) => !box.current?.contains(e.target as Node) && close();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    box.current?.querySelector<HTMLElement>("[role=menuitem]:not(:disabled)")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const toggle = () => {
    if (open) return setPos(null);
    const r = btn.current!.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - r.right);
    setPos(window.innerHeight - r.bottom < 320 ? { bottom: window.innerHeight - r.top + 4, right } : { top: r.bottom + 4, right });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      setPos(null);
      btn.current?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const els = [...(box.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    els[(i + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length]?.focus();
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={e => {
          e.stopPropagation();
          toggle();
        }}
        onDoubleClick={e => e.stopPropagation()}
        className={`grid size-8 shrink-0 place-items-center rounded-md ${
          dark ? "text-deck-mute hover:bg-deck-2 hover:text-white" : `text-mute hover:bg-fog hover:text-ink ${open ? "bg-fog text-ink" : ""}`
        }`}
      >
        {icon ?? <MoreHorizontal size={18} />}
      </button>
      {open &&
        createPortal(
          <div
            ref={box}
            role="menu"
            aria-label={label}
            style={{ position: "fixed", ...pos }}
            onKeyDown={onKeyDown}
            className="z-[60] min-w-52 rounded-lg border border-line bg-paper py-1 text-ink shadow-xl"
          >
            {items.map((it, i) =>
              it === "divider" ? (
                <div key={i} className="my-1 border-t border-line" role="separator" />
              ) : (
                <button
                  key={i}
                  role="menuitem"
                  type="button"
                  disabled={it.disabled}
                  onClick={() => {
                    setPos(null);
                    btn.current?.focus();
                    it.onSelect();
                  }}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-fog focus:bg-fog focus:outline-none disabled:opacity-40 disabled:hover:bg-transparent ${it.danger ? "text-danger" : ""}`}
                >
                  {it.icon && <span className={`shrink-0 ${it.danger ? "" : "text-mute"}`}>{it.icon}</span>}
                  {it.label}
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
