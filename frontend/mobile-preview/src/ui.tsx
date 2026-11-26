import { useEffect, useId, useRef, type ReactNode } from "react";
import { type Individual } from "./demo";
import { type Navigation, type Route } from "./navigation";

export type Glyph = "home" | "library" | "plus" | "settings" | "back" | "more" | "chat" | "book" | "leaf" | "spark" | "send" | "threads" | "close" | "next" | "search" | "clock" | "calendar" | "link" | "check" | "pause" | "play" | "retry" | "moon" | "info" | "shield";

const paths: Record<Glyph, ReactNode> = {
  home: <><path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/></>,
  library: <><circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2 5.6-5.6 2 2-5.6z"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  settings: <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.4" fill="var(--button-bg, #f7f7fc)"/><circle cx="15" cy="17" r="2.4" fill="var(--button-bg, #f7f7fc)"/></>,
  back: <path d="m15 5-7 7 7 7"/>,
  more: <g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.65"/><circle cx="12" cy="12" r="1.65"/><circle cx="19" cy="12" r="1.65"/></g>,
  chat: <><path d="M21 11.5a8.6 8.6 0 0 1-8.9 8.1c-1.1 0-2.2-.2-3.2-.6L4 21l1.1-4.6A7.7 7.7 0 0 1 3 11.5a9 8.1 0 0 1 18 0Z"/><path d="M8.5 11.5h.05m3.45 0h.05m3.45 0h.05" strokeWidth="2.7"/></>,
  book: <path d="M12 6.5V21m0-14.5C9 4.1 5.2 4 2.7 5v14.5c3-1.3 6.4-.8 9.3 1.5 2.9-2.3 6.3-2.8 9.3-1.5V5c-2.5-1-6.3-.9-9.3 1.5Z"/>,
  leaf: <><path d="M12 21v-9c0-5 3-8 9-9-.1 6.3-3.2 9.5-9 9.5"/><path d="M12 16c-5.5 0-8-3.1-9-8.1 5.6 0 9 2.7 9 8.1Z"/></>,
  spark: <path d="M12 2.8c0 5.1 3.6 9.2 8.4 9.2-4.8 0-8.4 4.1-8.4 9.2 0-5.1-3.6-9.2-8.4-9.2 4.8 0 8.4-4.1 8.4-9.2ZM20 3v4m-2-2h4"/>,
  send: <path d="m4 10 16-6-6 16-2.9-7.1L4 10Zm7.1 2.9L20 4"/>,
  threads: <><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9h8m-8 5h6"/></>,
  close: <path d="m6.5 6.5 11 11m0-11-11 11"/>,
  next: <path d="m9 6 6 6-6 6"/>,
  search: <><circle cx="10.7" cy="10.7" r="5.8"/><path d="m15 15 4.4 4.4"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  calendar: <><rect x="4" y="6" width="16" height="15" rx="3"/><path d="M4 11h16M8 3v5m8-5v5"/></>,
  link: <><path d="M14 4h6v6m0-6-9 9"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></>,
  check: <path d="m5 12 4.4 4.4L19 7"/>,
  pause: <path d="M9 5v14m6-14v14" strokeWidth="2.5"/>,
  play: <path d="m8 5 12 7-12 7z"/>,
  retry: <><path d="M4 11a8 8 0 1 1 1.6 6M4 5v6h6"/></>,
  moon: <path d="M20.8 14.2A8.9 8.9 0 0 1 9.8 3.3 9 9 0 1 0 20.8 14.2Z"/>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01" strokeWidth="2"/></>,
  shield: <><path d="M12 3 4.5 6v5.4c0 4.3 2.8 7.6 7.5 9.6 4.7-2 7.5-5.3 7.5-9.6V6Z"/><path d="m8.8 12 2 2 4.4-4.4"/></>,
};

export function Icon({ name, size = 22 }: { name: Glyph; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function IconButton({ icon, label, onClick, className = "" }: {
  icon: Glyph; label: string; onClick: () => void; className?: string;
}) {
  return <button type="button" className={`mp-icon-button ${className}`} onClick={onClick} aria-label={label}>
    <Icon name={icon} />
  </button>;
}

export function Back({ nav }: { nav: Navigation }) {
  return <IconButton icon="back" label="返回" onClick={nav.back} />;
}

export function PageHeader({ nav, title, subtitle, action }: {
  nav: Navigation; title: string; subtitle?: string; action?: ReactNode;
}) {
  return <header className="mp-page-header">
    <Back nav={nav} />
    <div className="mp-heading"><h1 tabIndex={-1}>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
    {action && <div className="mp-page-action">{action}</div>}
  </header>;
}

export function DemoTag({ children = "示例数据" }: { children?: ReactNode }) {
  return <span className="mp-demo-tag">{children}</span>;
}

export function Avatar({ individual, size = 42 }: { individual: Individual; size?: number }) {
  return <span className={`mp-avatar mp-tone-${individual.tone}`} style={{ width: size, height: size }} aria-hidden="true">
    {individual.kind === "available"
      ? <img src={individual.portrait} alt="" draggable={false} />
      : <Icon name={individual.motif} size={size * 0.48} />}
  </span>;
}

export function Empty({ icon, title, children }: { icon: Glyph; title: string; children?: ReactNode }) {
  return <div className="mp-empty">
    <span className="mp-empty-icon"><Icon name={icon} size={26} /></span>
    <h2>{title}</h2>
    {children && <p>{children}</p>}
  </div>;
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <p className={`mp-notice ${error ? "mp-notice-error" : ""}`} role={error ? "alert" : "status"}>
    <Icon name="info" size={17} />{children}
  </p>;
}

export function Segments<T extends string>({ value, options, onChange, label }: {
  value: T; options: { id: T; label: string }[]; onChange: (value: T) => void; label: string;
}) {
  return <div className="mp-segments" role="group" aria-label={label}>
    {options.map((option) => <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}>
      {option.label}
    </button>)}
  </div>;
}

export function BottomNav({ nav, scope }: { nav: Navigation; scope: "platform" | "individual" }) {
  const items: { route: Route; icon: Glyph; label: string }[] = scope === "individual"
    ? [...(nav.route === "room" ? [] : [{ route: "room", icon: "home", label: "空间" } as const]),
      { route: "life", icon: "book", label: "生活" }, { route: "chat", icon: "chat", label: "对话" },
      { route: "moments", icon: "clock", label: "经历" }, { route: "growth", icon: "leaf", label: "成长" },
      { route: "explore", icon: "spark", label: "探索" }]
    : [{ route: "home", icon: "home", label: "首页" }, { route: "library", icon: "library", label: "数字个体" },
      { route: "create", icon: "plus", label: "创建" }, { route: "settings", icon: "settings", label: "设置" }];
  return <footer className="mp-dock"><nav aria-label={nav.route === "room" ? "个人空间入口" : scope === "individual" ? "个体导航" : "平台导航"}>
    {items.map(({ route, icon, label }) => <a key={route} {...nav.link(route)} aria-current={nav.route === route ? "page" : undefined}>
      <span><Icon name={icon} size={21} /></span>{label}
    </a>)}
  </nav></footer>;
}

export function Sheet({ title, children, onClose, closeLabel = "关闭弹层", restoreFocus }: {
  title: string; children: ReactNode; onClose: () => void; closeLabel?: string; restoreFocus?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const dragStart = useRef<number | null>(null);
  useEffect(() => {
    const target = dialog.current;
    if (!target) return;
    const opener = document.activeElement;
    target.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => {
      target.close();
      if (restoreFocus) restoreFocus();
      else if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return <dialog className="mp-sheet" ref={dialog} aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="mp-sheet-panel">
      <div className="mp-drag" aria-hidden="true"
        onPointerDown={(event) => {
          dragStart.current = event.clientY;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => {
          if (dragStart.current !== null && event.clientY - dragStart.current > 55) onClose();
          dragStart.current = null;
        }}
        onPointerCancel={() => { dragStart.current = null; }}><span /></div>
      <header><h2 id={id} ref={heading} tabIndex={-1}>{title}</h2><IconButton icon="close" label={closeLabel} onClick={onClose} /></header>
      <div className="mp-sheet-content">{children}</div>
    </section>
  </dialog>;
}
