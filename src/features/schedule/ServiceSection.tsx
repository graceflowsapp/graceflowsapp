"use client";

/** A service as a collapsible section, and the slots of each komisi inside it. */
import { ServiceLabel, StatusBadge, serviceLine } from "@/components/duty";
import { GroupFillModal } from "@/components/groups";
import { useApp } from "@/components/providers";
import { Avatar, Badge, Card, cn } from "@/components/ui";
import { formatDateLong, formatDateTimeLocal } from "@/lib/dates";
import { tr } from "@/lib/i18n";
import { availabilityNotes, isSpecial, slotsForService } from "@/lib/scheduling";
import type { Service, Slot } from "@/lib/types";
import { ChevronDown, MapPin, Music2, UserX, Users, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { NoteLines } from "./NoteLines";
import { RehearsalModal } from "./RehearsalModal";
import { FormationModal } from "./FormationModal";

/**
 * One service as a section that opens and closes (Ibadah RBK, Ibadah PBK, …). Inside: every komisi that serves
 * in it (of the ones shown) with its slots. Starts closed; the header shows what still needs filling.
 */
export function ServiceSection({
  service,
  ministryIds,
  onPick,
  showDate,
}: {
  service: Service;
  ministryIds: string[];
  onPick: (s: Slot) => void;
  showDate?: boolean;
}) {
  const { ministries, assignments } = useApp();
  const map = useMemo(() => new Map(assignments.map((a) => [a.id, a])), [assignments]);
  const ids = ministryIds.filter((id) => service.ministries.includes(id));
  const slots = slotsForService(service, ministries, map, ids);
  const filled = slots.filter((x) => x.assignment?.userId).length;
  const subs = slots.filter((x) => x.assignment?.subRequest && !x.assignment.userId).length;
  const empty = slots.length - filled;
  const [open, setOpen] = useState(false);
  const status =
    subs > 0
      ? { cls: "bg-warning-soft text-warning-ink", text: tr("{n} butuh pengganti", { n: subs }) }
      : empty > 0
        ? { cls: "bg-danger-soft text-danger-ink", text: tr("{n} kosong", { n: empty }) }
        : { cls: "bg-success-soft text-success", text: tr("Lengkap") };

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-start gap-3 p-4 text-left hover:bg-surface/60 transition">
        <div className="flex-1 min-w-0">
          {showDate && <div className="text-[length:calc(12px*var(--fs))] font-medium text-ink-soft">{formatDateLong(service.date)}</div>}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold">{serviceLine(service)}</span>
            <ServiceLabel label={service.label} />
            {isSpecial(service) && <FormationBadge />}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:calc(12px*var(--fs))] text-ink-soft">
            {service.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} /> {service.location}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              {ids.map((id) => (
                <span key={id} className="h-2 w-2 rounded-full" style={{ background: ministries.find((m) => m.id === id)?.color }} />
              ))}
              {ids.length === 1 ? ministries.find((m) => m.id === ids[0])?.name : tr("{n} komisi", { n: ids.length })}
            </span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <span className={cn("rounded-full px-2 py-0.5 text-[length:calc(11px*var(--fs))] font-semibold whitespace-nowrap", status.cls)}>{status.text}</span>
          <span className="flex items-center gap-1 text-[length:calc(11px*var(--fs))] text-ink-soft">
            {filled}/{slots.length}
            <ChevronDown size={16} className={cn("transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
          </span>
        </div>
      </button>
      {/* grid 0fr→1fr animates to the content's real height */}
      <div
        className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="divide-y divide-line border-t border-line">
            {ids.map((id) => (
              <MinistrySlots key={id} service={service} ministryId={id} onPick={onPick} />
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

/** The slots of ONE komisi inside a service section: komisi name, rehearsal, "Isi dengan grup", people. */
function MinistrySlots({ service, ministryId, onPick }: { service: Service; ministryId: string; onPick: (s: Slot) => void }) {
  const { ministries, assignments, users, services } = useApp();
  const [editRehearsal, setEditRehearsal] = useState(false);
  const map = useMemo(() => new Map(assignments.map((a) => [a.id, a])), [assignments]);
  const slots = slotsForService(service, ministries, map, [ministryId]);
  const rehearsal = service.rehearsals?.[ministryId];
  const ministry = ministries.find((m) => m.id === ministryId);
  const groups = ministry?.groups ?? [];
  const [fillGroup, setFillGroup] = useState(false);
  const [formationOpen, setFormationOpen] = useState(false);
  const customHere = !!service.customPositions?.[ministryId];
  const filled = slots.filter((x) => x.assignment?.userId).length;
  const confirmed = slots.filter((x) => x.assignment?.userId && x.assignment.status === "confirmed").length;

  return (
    <div className="p-4">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[length:calc(12px*var(--fs))] font-semibold" style={{ background: `${ministry?.color ?? "#888888"}22`, color: ministry?.color }}>
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: ministry?.color }} />
          <span className="truncate">{ministry?.name}</span>
        </span>
        <span className="ml-auto shrink-0 text-[length:calc(11px*var(--fs))] text-ink-soft">
          {filled}/{slots.length} {tr("terisi ·")} {confirmed} {tr("hadir")}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {/* Latihan: a real button, showing the rehearsal when it is set */}
        <button
          onClick={() => setEditRehearsal(true)}
          aria-label={rehearsal ? tr("Ubah latihan {name}", { name: ministry?.name ?? "" }) : tr("Atur latihan {name}", { name: ministry?.name ?? "" })}
          className={cn(
            "min-w-0 max-w-full inline-flex items-center gap-1.5 min-h-9 rounded-full border px-3.5 text-[length:calc(14px*var(--fs))] font-semibold active:scale-[.97] transition",
            rehearsal ? "border-brand/40 bg-brand-soft text-brand" : "border-dashed border-line text-ink hover:border-brand hover:text-brand",
          )}
        >
          <Music2 size={15} className="shrink-0" />
          <span className="truncate">
            {rehearsal
              ? tr("Latihan · {when}{place}", { when: formatDateTimeLocal(rehearsal.at), place: rehearsal.place ? ` @ ${rehearsal.place}` : "" })
              : tr("Atur latihan")}
          </span>
        </button>
        {/* Formasi: only on special-occasion services */}
        {isSpecial(service) && (
          <button
            onClick={() => setFormationOpen(true)}
            aria-label={tr("Formasi {name}", { name: ministry?.name ?? "" })}
            className={cn(
              "shrink-0 inline-flex items-center gap-1.5 min-h-9 rounded-full border-2 px-3.5 text-[length:calc(14px*var(--fs))] font-semibold active:scale-[.97] transition",
              customHere ? "border-brand text-brand bg-card" : "border-dashed border-brand/60 text-brand hover:bg-brand-soft",
            )}
          >
            <SlidersHorizontal size={15} /> {customHere ? tr("Formasi khusus · Ubah") : tr("Atur formasi")}
          </button>
        )}
        {groups.length > 0 && (
          <button
            onClick={() => setFillGroup(true)}
            className="shrink-0 inline-flex items-center gap-1.5 min-h-9 rounded-full border border-brand/40 bg-brand-soft text-brand px-3.5 text-[length:calc(14px*var(--fs))] font-semibold active:scale-[.97] transition"
          >
            <Users size={15} /> {tr("Isi dengan grup")}
          </button>
        )}
      </div>
      <ul className="space-y-1">
        {slots.map((slot) => {
          const u = users.find((x) => x.id === slot.assignment?.userId);
          const sub = slot.assignment?.subRequest;
          const decliner = sub && !u ? users.find((x) => x.id === sub.requestedBy) : undefined;
          // already booked elsewhere at this time / OFF, for the person in this slot
          const notes = u
            ? availabilityNotes(u, service, { services, assignments, ministries, ignoreAssignmentId: slot.assignmentId }).filter((n) => n.kind === "conflict" || n.kind === "off")
            : [];
          return (
            <li key={slot.assignmentId}>
              <button onClick={() => onPick(slot)} className="w-full flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface text-left">
                <Avatar name={u?.name ?? "?"} src={u?.photoUrl} size={36} className={!u ? "opacity-25" : ""} />
                <div className="flex-1 min-w-0">
                  <div className="text-[length:calc(11px*var(--fs))] text-ink-soft">
                    {slot.position}
                    {u && slot.assignment?.groupId && groups.find((g) => g.id === slot.assignment!.groupId) && (
                      <span className="ml-1.5 font-semibold" style={{ color: ministry?.color }}>
                        · {groups.find((g) => g.id === slot.assignment!.groupId)!.name}
                      </span>
                    )}
                  </div>
                  <div className={cn("text-sm truncate", u ? "font-medium" : "text-danger italic")}>
                    {u?.name ?? (sub ? tr("Kosong — pilih pengganti") : tr("Kosong — ketuk untuk isi"))}
                  </div>
                  {sub && !u && (
                    <div className="text-[length:calc(11px*var(--fs))] text-warning-ink truncate">
                      {decliner?.name ?? tr("Pelayan")} {tr("berhalangan")}{sub.reason ? `: “${sub.reason}”` : ""}
                    </div>
                  )}
                  {u && slot.assignment?.swapRequest && (
                    <div className="text-[length:calc(11px*var(--fs))] text-warning-ink truncate">
                      {tr("Minta ditukar dengan")} {users.find((x) => x.id === slot.assignment!.swapRequest!.to)?.name ?? tr("pelayan lain")} {tr("· menunggu jawaban")}
                    </div>
                  )}
                  <NoteLines notes={notes} compact />
                </div>
                {u && <StatusBadge status={slot.assignment?.status} />}
                {sub && !u && (
                  <Badge className="bg-warning-soft text-warning-ink">
                    <UserX size={11} /> {tr("Butuh pengganti")}
                  </Badge>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {editRehearsal && <RehearsalModal service={service} ministryId={ministryId} onClose={() => setEditRehearsal(false)} />}
      {fillGroup && ministry && <GroupFillModal service={service} ministry={ministry} onClose={() => setFillGroup(false)} />}
      {formationOpen && ministry && <FormationModal service={service} ministry={ministry} onClose={() => setFormationOpen(false)} />}
    </div>
  );
}

/**
 * "Formasi khusus" (the line-up of this service was opened for changes). Deliberately unlike the event label
 * (amber ✨ "Natal" etc., which every servant sees): teal, outlined, sliders icon, only in Atur Jadwal / Admin.
 */
function FormationBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-brand/60 text-brand px-2 py-0.5 text-[length:calc(11px*var(--fs))] font-semibold">
      <SlidersHorizontal size={11} /> {tr("Formasi khusus")}
    </span>
  );
}
