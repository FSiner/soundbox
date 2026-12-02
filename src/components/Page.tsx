import type { ReactNode } from "react";
import { Link } from "react-router";
import { josa } from "../lib/format";
import { Menu, type MenuItem } from "./Menu";

export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pb-12 pt-5 md:px-8 md:pt-7">{children}</div>;
}

// 화면 제목: 서랍 이름표 틀 안에 이름, 아래에 곡 수 같은 설명, 오른쪽에 메뉴.
export function PageHeader({ title, color, meta, menu, children }: {
  title: string;
  color?: string;
  meta?: ReactNode;
  menu?: MenuItem[];
  children?: ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="plate">
          {color && <span className="h-6 w-1.5 shrink-0 rounded-sm" style={{ background: color }} aria-hidden />}
          <h1 className="truncate text-2xl font-bold tracking-[-0.02em] md:text-[1.75rem]">{title}</h1>
        </div>
        {meta && <p className="mt-2.5 text-sm text-mute">{meta}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2 pt-1">
        {children}
        {menu && <Menu items={menu} label={`${title} 메뉴`} />}
      </div>
    </header>
  );
}

// 설정 화면들의 카드: 제목 줄(오른쪽에 스위치 같은 것), 내용, 아래 단추 줄.
export function Card({ id, title, children, footer, action }: { id?: string; title: string; children: ReactNode; footer?: ReactNode; action?: ReactNode }) {
  return (
    <section id={id} aria-label={title} className="scroll-mt-4 rounded-xl bg-paper shadow-sm ring-1 ring-line/60">
      <div className="flex items-center justify-between gap-3 border-b border-line/70 px-5 py-3">
        <h2 className="font-bold">{title}</h2>
        {action}
      </div>
      <div className="px-5 py-4">{children}</div>
      {footer && <div className="flex flex-wrap items-center gap-3 border-t border-line/70 px-5 py-3">{footer}</div>}
    </section>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-mute/35 bg-paper/60 px-6 py-12 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-mute">{children}</div>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Missing({ what }: { what: string }) {
  return (
    <Page>
      <EmptyState
        title={`찾는 ${what}${josa(what, "이", "가")} 없어요`}
        action={
          <Link to="/" className="rounded-md bg-ink px-4 py-2 font-semibold text-on-ink hover:bg-ink/90">
            모든 노래로 가기
          </Link>
        }
      >
        이미 지워졌을 수 있어요.
      </EmptyState>
    </Page>
  );
}
