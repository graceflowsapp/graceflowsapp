"use client";

import { cn } from "@/components/ui";
import { type AvailabilityNote } from "@/lib/scheduling";
import { CalendarClock, Info, Moon, UserX } from "lucide-react";

const NOTE_STYLE: Record<AvailabilityNote["kind"], { cls: string; Icon: typeof Info }> = {
  conflict: { cls: "text-danger-ink", Icon: CalendarClock },
  declined: { cls: "text-warning-ink", Icon: UserX },
  off: { cls: "text-ink-soft", Icon: Moon },
  info: { cls: "text-ink-soft", Icon: Info },
};

/** Small explanation lines under a person: where they're already booked / why they're unavailable. */
export function NoteLines({ notes, compact }: { notes: AvailabilityNote[]; compact?: boolean }) {
  if (!notes.length) return null;
  return (
    <ul className="mt-0.5 space-y-0.5">
      {notes.map((n, i) => {
        const { cls, Icon } = NOTE_STYLE[n.kind];
        return (
          <li key={i} className={cn("flex items-start gap-1 text-[length:calc(11px*var(--fs))] leading-snug", cls)}>
            <Icon size={11} className="mt-[2px] shrink-0" aria-hidden />
            <span className={cn(compact && "truncate")}>{n.text}</span>
          </li>
        );
      })}
    </ul>
  );
}
