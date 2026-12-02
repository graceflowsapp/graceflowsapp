"use client";

import { Check } from "lucide-react";
import { useApp } from "./providers";
import { cn } from "./ui";

/** Tick the komisi that serve (Admin: ibadah, jenis ibadah, accounts). */
export function MinistryPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { ministries } = useApp();
  return (
    <div className="flex flex-wrap gap-2.5">
      {ministries.map((m) => {
        const on = value.includes(m.id);
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => onChange(on ? value.filter((x) => x !== m.id) : [...value, m.id])}
            aria-pressed={on}
            className={cn(
              "inline-flex items-center gap-1.5 min-h-10 rounded-full border px-4 py-2 text-[length:calc(15px*var(--fs))] font-medium active:scale-[.97] transition",
              on ? "text-white border-transparent shadow-sm" : "bg-card border-line text-ink",
            )}
            style={on ? { background: m.color } : undefined}
          >
            {on ? <Check size={16} strokeWidth={3} aria-hidden /> : <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: m.color }} aria-hidden />}
            {m.name}
          </button>
        );
      })}
    </div>
  );
}
