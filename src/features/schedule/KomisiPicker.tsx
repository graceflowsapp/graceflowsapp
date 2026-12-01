"use client";

import { cn } from "@/components/ui";
import { tr } from "@/lib/i18n";
import { Check, ChevronDown, Layers } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Komisi switcher: a card-style button that opens a small list with each komisi's colour. */
export function KomisiPicker({ options, value, onChange }: { options: { id: string; name: string; color: string }[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.id === value);
  const single = options.length < 2;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        disabled={single}
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "w-full h-full flex items-center gap-2.5 rounded-2xl border bg-card px-3 py-2.5 text-left shadow-[0_1px_2px_rgba(0,0,0,.04)] transition active:scale-[.98] disabled:active:scale-100",
          open ? "border-brand ring-2 ring-brand/20" : "border-line hover:border-brand",
        )}
      >
        <span className="h-9 w-9 shrink-0 rounded-xl grid place-items-center text-white transition-colors" style={{ background: current?.color ?? "#9aa" }}>
          <Layers size={18} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-[length:calc(12px*var(--fs))] text-ink-soft">{tr("Komisi@@label")}</span>
          <span className="block text-[length:calc(15px*var(--fs))] font-semibold leading-snug line-clamp-2">{current?.name ?? tr("Pilih komisi")}</span>
        </span>
        {!single && <ChevronDown size={18} className={cn("shrink-0 text-ink-soft transition-transform duration-200", open && "rotate-180")} />}
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={tr("Pilih komisi")}
          className="absolute left-0 top-full z-30 mt-2 w-[min(19rem,calc(100vw-2rem))] max-h-[60vh] overflow-y-auto origin-top-left rounded-2xl border border-line bg-card p-1.5 shadow-xl animate-[gf-drop_.18s_ease-out]"
        >
          {options.map((m) => {
            const selected = m.id === value;
            return (
              <li key={m.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(m.id);
                    setOpen(false);
                  }}
                  className={cn("w-full flex items-center gap-3 rounded-xl px-3 py-3 text-left text-[length:calc(15px*var(--fs))] transition-colors", selected ? "bg-brand-soft font-semibold" : "hover:bg-surface")}
                >
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: m.color }} />
                  <span className="flex-1 min-w-0 truncate">{m.name}</span>
                  {selected && <Check size={18} className="shrink-0 text-brand" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
