"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { X } from "lucide-react";
import { haptic } from "@/lib/feedback";
import { tr } from "@/lib/i18n";

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type Variant = "primary" | "success" | "secondary" | "ghost" | "danger" | "dangerSolid" | "warningSolid" | "whatsapp";

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: "sm" | "md" }) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition duration-150 active:scale-[.97] active:brightness-95 outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-50 disabled:pointer-events-none select-none",
        size === "sm" ? "px-3 py-2 text-sm" : "px-4 py-2.5 text-sm",
        variant === "primary" && "bg-brand text-white hover:bg-brand-dark",
        variant === "success" && "bg-ink text-surface hover:brightness-110",
        variant === "secondary" && "bg-card text-ink border border-line hover:bg-surface",
        variant === "ghost" && "text-ink-soft hover:bg-surface",
        variant === "danger" && "bg-danger-soft text-danger-ink hover:bg-danger-soft",
        variant === "dangerSolid" && "bg-danger text-white hover:brightness-95",
        variant === "warningSolid" && "bg-warning text-white hover:brightness-95",
        variant === "whatsapp" && "bg-[#25D366] text-white hover:bg-[#1ebe5b]",
        className,
      )}
    />
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  // Only apply the default background when the caller doesn't pass its own bg-* class.
  const customBg = /(^|\s)bg-/.test(className ?? "");
  return <div className={cn("rounded-xl border border-line", !customBg && "bg-card", className)}>{children}</div>;
}

/** Editorial page heading: large display title + one short line of context. */
export function PageHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-6 md:mb-8 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-[length:calc(34px*var(--fs))] md:text-[length:calc(44px*var(--fs))] leading-[1.05] tracking-[-0.01em]">{title}</h1>
        {description && <p className="mt-1.5 text-[length:calc(14px*var(--fs))] text-ink-soft max-w-prose">{description}</p>}
      </div>
      {action}
    </header>
  );
}

/** Section label with a thin rule under it (structure without boxes). */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2 mb-1 mt-8 first:mt-0">
      <h2 className="text-[length:calc(12px*var(--fs))] font-semibold uppercase tracking-[0.08em] text-ink-soft">{children}</h2>
      {action}
    </div>
  );
}

export function Avatar({ name, src, size = 40, className }: { name?: string; src?: string; size?: number; className?: string }) {
  const initials = (name ?? "?")
    .replace(/^(Pdt|Ev|Bpk|Ibu)\.?\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  const hue = [...(name ?? "")].reduce((h, c) => h + c.charCodeAt(0), 0) % 360;
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={name ?? ""}
      width={size}
      height={size}
      crossOrigin="anonymous"
      className={cn("rounded-full object-cover shrink-0 bg-surface", className)}
      style={{ width: size, height: size }}
    />
  ) : (
    <div
      className={cn("rounded-full shrink-0 grid place-items-center font-semibold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `hsl(${hue} 55% 55%)` }}
      aria-label={name}
    >
      {initials}
    </div>
  );
}

export function Badge({ children, color, className }: { children: ReactNode; color?: string; className?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[length:calc(11px*var(--fs))] font-medium", !color && "bg-surface text-ink-soft", className)}
      style={color ? { background: `${color}1f`, color } : undefined}
    >
      {children}
    </span>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        haptic("select");
        onChange(!checked);
      }}
      className={cn("relative h-7 w-12 rounded-full transition-colors duration-200 shrink-0 active:scale-95", checked ? "bg-brand" : "bg-ink-soft/30")}
    >
      <span
        className={cn(
          "absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all duration-300 ease-[cubic-bezier(.3,1.5,.5,1)]",
          checked ? "left-[22px]" : "left-0.5",
        )}
      />
    </button>
  );
}

/**
 * Keeps a sheet from shrinking while it is open (e.g. while a search filters its list), so the top — and the search
 * field in it — stays where it was instead of dropping down. It may still grow. Capped to 90dvh so it fits with the
 * keyboard open.
 */
export function useStableHeight<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);
  const [h, setH] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setH(null);
      return;
    }
    const el = ref.current;
    if (!el) return;
    // remember the tallest the sheet has been while open: it may grow (e.g. "show all"), never shrink
    const grow = () => setH((prev) => Math.max(prev ?? 0, el.offsetHeight));
    grow();
    const ro = new ResizeObserver(grow);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);
  return { ref, style: h ? { minHeight: `min(${h}px, 90dvh)` } : undefined };
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  stableHeight,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
  /** don't shrink while open (lists with a search field) */
  stableHeight?: boolean;
}) {
  const stable = useStableHeight<HTMLDivElement>(open && !!stableHeight);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/35 animate-[gf-fade_.2s_ease-out]" onClick={onClose}>
      <div
        ref={stable.ref}
        style={stable.style}
        className={cn(
          "w-full bg-card rounded-t-2xl sm:rounded-2xl max-h-[90dvh] flex flex-col shadow-[0_-8px_30px_rgba(0,0,0,.08)] animate-[gf-sheet_.32s_cubic-bezier(.2,.9,.3,1)] sm:animate-[gf-pop_.24s_ease-out]",
          wide ? "sm:max-w-2xl" : "sm:max-w-md",
        )}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="sm:hidden mx-auto mt-2 h-1 w-9 rounded-full bg-line" aria-hidden />
        <div className="flex items-center justify-between px-5 pt-3 sm:pt-4 pb-3 border-b border-line">
          <h3 className="font-display text-[length:calc(22px*var(--fs))] leading-tight text-ink">{title}</h3>
          <button onClick={onClose} className="p-1.5 -mr-1.5 rounded-lg hover:bg-surface" aria-label={tr("Tutup")}>
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}

/** Height-animated open/close body (grid 0fr → 1fr follows the content's real height). */
export function Collapse({ open, children, className }: { open: boolean; children: ReactNode; className?: string }) {
  return (
    <div
      className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-out)] motion-reduce:transition-none", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0", className)}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block mb-3">
      <span className="block text-xs font-medium text-ink-soft mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[length:calc(11px*var(--fs))] text-ink-soft mt-1">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "w-full rounded-lg border border-line bg-card px-3 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";

export function Empty({ icon, title, body }: { icon: ReactNode; title: string; body?: string }) {
  return (
    <div className="text-center py-7 px-6">
      <div className="mx-auto mb-2 grid place-items-center text-ink-soft/70">{icon}</div>
      <p className="font-display text-[length:calc(20px*var(--fs))] text-ink">{title}</p>
      {body && <p className="text-sm text-ink-soft mt-1">{body}</p>}
    </div>
  );
}

/** Fire-and-forget toast: toast("Tersimpan") */
export function toast(message: string) {
  window.dispatchEvent(new CustomEvent("gf-toast", { detail: message }));
}

export function Toaster() {
  const [msg, setMsg] = useState<{ id: number; text: string } | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      setMsg({ id: Date.now(), text: (e as CustomEvent<string>).detail });
      clearTimeout(t);
      t = setTimeout(() => setMsg(null), 2600);
    };
    window.addEventListener("gf-toast", on);
    return () => window.removeEventListener("gf-toast", on);
  }, []);
  if (!msg) return null;
  return (
    <div className="fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 pointer-events-none">
      <div key={msg.id} className="rounded-full bg-ink text-card text-sm px-4 py-2 shadow-lg max-w-[90vw] text-center animate-[gf-toast_2.6s_ease-in-out_forwards]" role="status">
        {msg.text}
      </div>
    </div>
  );
}
