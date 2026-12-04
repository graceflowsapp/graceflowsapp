"use client";

import { useMemo, useState } from "react";
import { Check, Clock, MapPin, Music2, Repeat2, Sparkles, Users, X } from "lucide-react";
import { useApp } from "./providers";
import { Avatar, Badge, Button, Card, Field, Modal, cn, inputCls, toast } from "./ui";
import { cancelSwap, requestSwap, respondAttendance } from "@/backend/actions";
import { formatDateLong, formatDateTimeLocal, parseISODate, relativeDay, todayISO } from "@/lib/dates";
import { slotsForService, sortServices, swapCandidates } from "@/lib/scheduling";
import type { Assignment, AttendanceStatus, Ministry, Service } from "@/lib/types";
import { ask, celebrate, haptic } from "@/lib/feedback";
import { locale, tr } from "@/lib/i18n";

export interface Duty {
  assignment: Assignment;
  service: Service;
  ministry: Ministry;
}

/** The signed-in user's duties, sorted by date. */
export function useMyDuties() {
  const { me, assignments, services, ministries } = useApp();
  return useMemo(() => {
    if (!me) return { all: [] as Duty[], upcoming: [] as Duty[], past: [] as Duty[] };
    const sById = new Map(services.map((s) => [s.id, s]));
    const mById = new Map(ministries.map((m) => [m.id, m]));
    const today = todayISO();
    const all: Duty[] = assignments
      .filter((a) => a.userId === me.id && sById.has(a.serviceId) && mById.has(a.ministryId))
      .map((a) => ({ assignment: a, service: sById.get(a.serviceId)!, ministry: mById.get(a.ministryId)! }))
      .sort((a, b) => sortServices(a.service, b.service));
    return {
      all,
      upcoming: all.filter((d) => d.service.date >= today),
      past: all.filter((d) => d.service.date < today).reverse(),
    };
  }, [me, assignments, services, ministries]);
}

export function ServiceLabel({ label }: { label?: string }) {
  if (!label) return null;
  return (
    <Badge className="bg-warning-soft text-warning-ink">
      <Sparkles size={11} /> {label}
    </Badge>
  );
}

/** "Ibadah Umum · Sesi 1 · 09:00" */
export function serviceLine(s: Service) {
  return [s.title, s.session, s.time].filter(Boolean).join(" · ");
}

export function StatusBadge({ status }: { status?: AttendanceStatus }) {
  if (status === "confirmed")
    return (
      <Badge className="bg-success-soft text-success">
        <Check size={11} /> {tr("Hadir")}
      </Badge>
    );
  if (status === "declined")
    return (
      <Badge className="bg-danger-soft text-danger-ink">
        <X size={11} /> {tr("Berhalangan")}
      </Badge>
    );
  return <Badge className="bg-surface text-ink-soft">{tr("Belum konfirmasi")}</Badge>;
}

/** Small calendar tile: "MIN / 6 / DES". */
export function DateTile({ date, muted, className }: { date: string; muted?: boolean; className?: string }) {
  const d = parseISODate(date);
  return (
    <div className={cn("w-11 shrink-0 self-start rounded-xl border py-1 text-center leading-tight", muted ? "border-line text-ink-soft" : "border-line bg-card", className)}>
      <div className="text-[length:calc(10px*var(--fs))] uppercase text-ink-soft">{d.toLocaleDateString(locale(), { weekday: "short" })}</div>
      <div className="text-base font-bold">{d.getDate()}</div>
      <div className="text-[length:calc(10px*var(--fs))] uppercase text-ink-soft">{d.toLocaleDateString(locale(), { month: "short" })}</div>
    </div>
  );
}

export function DutyCard({ duty, highlight }: { duty: Duty; highlight?: boolean }) {
  const { service, ministry, assignment } = duty;
  const { me, users } = useApp();
  const [showTeam, setShowTeam] = useState(false);
  const [showDecline, setShowDecline] = useState(false);
  const [busy, setBusy] = useState(false);
  const rehearsal = service.rehearsals?.[ministry.id];
  const status = assignment.status ?? "pending";
  const isPast = service.date < todayISO();
  const swapTo = assignment.swapRequest ? users.find((u) => u.id === assignment.swapRequest!.to) ?? { name: tr("pengganti") } : null;

  const confirm = async () => {
    if (!me) return;
    setBusy(true);
    try {
      await respondAttendance({ a: assignment, me, service, status: "confirmed", users });
      celebrate(tr("Siap melayani!"));
    } finally {
      setBusy(false);
    }
  };

  const meta = [
    service.location && { icon: <MapPin size={13} />, text: service.location },
    service.briefingTime && { icon: <Clock size={13} />, text: `${tr("Doa / briefing")} ${service.briefingTime}` },
    rehearsal && { icon: <Music2 size={13} />, text: `${tr("Latihan")} ${formatDateTimeLocal(rehearsal.at)}${rehearsal.place ? ` @ ${rehearsal.place}` : ""}` },
  ].filter(Boolean) as { icon: React.ReactNode; text: string }[];

  return (
    <Card className={cn("p-4", highlight && "border-brand/40")}>
      <div className="flex gap-3">
        <DateTile date={service.date} className={highlight ? "border-brand/40 bg-brand-soft" : undefined} />
        <div className="flex-1 min-w-0">
          <div className={cn("text-[length:calc(11px*var(--fs))] font-semibold", highlight ? "text-brand" : "text-ink-soft")}>
            {relativeDay(service.date)}
          </div>
          <div className="font-semibold leading-snug">{assignment.position}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[length:calc(13px*var(--fs))] text-ink-soft">
            <span className="h-2 w-2 rounded-full shrink-0" style={{ background: ministry.color }} />
            <span>{ministry.name}</span>
            <span aria-hidden>·</span>
            <span>{serviceLine(service)}</span>
            <ServiceLabel label={service.label} />
          </div>
        </div>
        {!highlight && (
          <div className="shrink-0 self-start">
            <StatusBadge status={status} />
          </div>
        )}
      </div>

      {meta.length > 0 && (
        <div className="mt-2.5 ml-14 grid gap-1 text-[length:calc(12px*var(--fs))] text-ink-soft">
          {meta.map((m) => (
            <div key={m.text} className="flex items-center gap-1.5 min-w-0">
              <span className="shrink-0">{m.icon}</span>
              <span className="truncate">{m.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* Attendance */}
      {!isPast && swapTo && (
        <div className="mt-3 rounded-xl bg-warning-soft text-warning-ink text-[length:calc(13px*var(--fs))] px-3 py-2 flex items-center gap-2">
          <Repeat2 size={15} className="shrink-0" />
          <span className="flex-1">
            {tr("Menunggu")} <b>{swapTo.name}</b> {tr("menerima permintaan tukar. Kamu masih terjadwal sampai dia menerima.")}
          </span>
          <button
            className="text-[length:calc(12px*var(--fs))] underline shrink-0"
            disabled={busy}
            onClick={async () => {
              if (!(await ask({ title: tr("Batalkan permintaan tukar?"), message: tr("{name} tidak jadi diminta menggantikan.", { name: swapTo.name }), confirmText: tr("Batalkan permintaan") }))) return;
              setBusy(true);
              try {
                await cancelSwap(assignment);
                toast(tr("Permintaan tukar dibatalkan"));
              } finally {
                setBusy(false);
              }
            }}
          >
            {tr("Batalkan")}
          </button>
        </div>
      )}
      {!isPast && !swapTo && status === "pending" && (
        <div className="mt-3 grid grid-cols-[1fr_1fr_auto] gap-2">
          <Button variant="success" size="sm" className="py-2" disabled={busy} onClick={confirm}>
            <Check size={15} /> {tr("Hadir")}
          </Button>
          <Button variant="secondary" size="sm" className="py-2" disabled={busy} onClick={() => setShowDecline(true)}>
            <X size={15} /> {tr("Berhalangan")}
          </Button>
          <Button variant="ghost" size="sm" className="py-2 px-2.5" onClick={() => setShowTeam(true)} aria-label={tr("Lihat tim")}>
            <Users size={16} />
          </Button>
        </div>
      )}
      {(isPast || swapTo || status !== "pending") && (
        <div className="mt-3 flex items-center gap-2 text-[length:calc(12px*var(--fs))]">
          {!isPast && !swapTo && status === "confirmed" && (
            <>
              <span className="inline-flex items-center gap-1 font-medium text-success animate-[gf-pop_.25s_var(--ease-spring)]">
                <Check size={14} /> {tr("Sudah konfirmasi")}
              </span>
              <button className="text-ink-soft underline" onClick={() => setShowDecline(true)}>
                {tr("Berhalangan?")}
              </button>
            </>
          )}
          {!isPast && !swapTo && status === "declined" && (
            <>
              <span className="text-warning-ink">
                {tr("Berhalangan · menunggu pengganti")}
                {assignment.subRequest?.reason && <i> · {assignment.subRequest.reason}</i>}
              </span>
              <button className="text-ink-soft underline shrink-0" disabled={busy} onClick={confirm}>
                {tr("Ternyata bisa")}
              </button>
            </>
          )}
          <button className="ml-auto inline-flex items-center gap-1 font-medium text-brand whitespace-nowrap" onClick={() => setShowTeam(true)}>
            <Users size={14} /> {tr("Lihat tim")}
          </button>
        </div>
      )}
      <TeamModal open={showTeam} onClose={() => setShowTeam(false)} service={service} focusMinistry={ministry.id} />
      <DeclineModal open={showDecline} onClose={() => setShowDecline(false)} duty={duty} />
    </Card>
  );
}

export function TeamModal({ open, onClose, service, focusMinistry }: { open: boolean; onClose: () => void; service: Service; focusMinistry?: string }) {
  const { ministries, assignments, users, me } = useApp();
  const slots = useMemo(() => {
    const map = new Map(assignments.map((a) => [a.id, a]));
    const all = slotsForService(service, ministries, map);
    return [...all.filter((s) => s.ministry.id === focusMinistry), ...all.filter((s) => s.ministry.id !== focusMinistry)];
  }, [service, ministries, assignments, focusMinistry]);
  const groups = slots.reduce<Record<string, typeof slots>>((acc, s) => ((acc[s.ministry.id] ??= []).push(s), acc), {});

  return (
    <Modal open={open} onClose={onClose} title={`${service.title} · ${formatDateLong(service.date)}`}>
      {(service.session || service.location) && (
        <p className="text-[length:calc(13px*var(--fs))] text-ink-soft -mt-1 mb-4 flex items-center gap-1.5">
          <MapPin size={13} /> {[service.session, service.time, service.location].filter(Boolean).join(" · ")}
        </p>
      )}
      {Object.values(groups).map((g) => (
        <div key={g[0].ministry.id} className="mb-5 last:mb-0">
          <div className="flex items-center gap-2 mb-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: g[0].ministry.color }} />
            <span className="text-sm font-semibold">{g[0].ministry.name}</span>
            {g[0].ministry.id === focusMinistry && <Badge>{tr("Tim kamu")}</Badge>}
          </div>
          <ul className="space-y-2">
            {g.map((s) => {
              const u = users.find((x) => x.id === s.assignment?.userId);
              return (
                <li key={s.assignmentId} className="flex items-center gap-3">
                  <Avatar name={u?.name ?? "—"} src={u?.photoUrl} size={34} className={!u ? "opacity-30" : ""} />
                  <div className="min-w-0 flex-1">
                    <div className={cn("text-sm truncate", !u && "text-ink-soft italic")}>
                      {u ? u.name : tr("Belum terisi")} {u?.id === me?.id && <span className="text-brand">{tr("(kamu)")}</span>}
                    </div>
                    <div className="text-[length:calc(11px*var(--fs))] text-ink-soft">{s.position}</div>
                  </div>
                  {u && s.assignment?.status === "confirmed" && <Check size={15} className="text-success" aria-label={tr("Hadir")} />}
                  {u?.phone && u.id !== me?.id && (
                    <a className="text-[length:calc(11px*var(--fs))] text-success font-medium" href={`https://wa.me/${u.phone.replace(/\D/g, "").replace(/^0/, "62")}`} target="_blank" rel="noreferrer">
                      {tr("Chat")}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </Modal>
  );
}

/**
 * "Berhalangan": the servant finds their own replacement — they pick an available teammate, who gets a swap
 * request to accept. Only if nobody can, they hand it to the coordinator (taken off the slot).
 */
function DeclineModal({ open, onClose, duty }: { open: boolean; onClose: () => void; duty: Duty }) {
  const { me, users, services, assignments } = useApp();
  const [reason, setReason] = useState("");
  const [pickId, setPickId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const presets = [tr("Sakit"), tr("Ujian / tugas kampus"), tr("Di luar kota"), tr("Acara keluarga"), tr("Pekerjaan")];
  const candidates = useMemo(
    () => (open ? swapCandidates(duty.assignment, duty.service, users, services, assignments) : []),
    [open, duty, users, services, assignments],
  );
  const picked = candidates.find((c) => c.u.id === pickId)?.u;

  const sendSwap = async () => {
    if (!me || !picked) return;
    setBusy(true);
    try {
      await requestSwap({ a: duty.assignment, me, to: picked, service: duty.service, reason: reason.trim() });
      haptic("success");
      toast(tr("Permintaan tukar dikirim ke {name}", { name: picked.name }));
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handToCoordinator = async () => {
    if (!me) return;
    if (!(await ask({ title: tr("Serahkan ke koordinator?"), message: tr("Kamu akan dikeluarkan dari tugas ini dan koordinator akan mencari pengganti."), confirmText: tr("Serahkan"), tone: "warning" }))) return;
    setBusy(true);
    try {
      await respondAttendance({ a: duty.assignment, me, service: duty.service, status: "declined", reason: reason.trim(), users });
      haptic("warning");
      toast(tr("Koordinator sudah diberi tahu"));
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={tr("Berhalangan hadir")}>
      <p className="text-sm text-ink-soft mb-4">
        {duty.assignment.position} · {formatDateLong(duty.service.date)}{tr(". Pilih pengganti yang tersedia. Kamu tetap terjadwal sampai dia menerima.")}
      </p>
      <div className="flex flex-wrap gap-2 mb-3">
        {presets.map((p) => (
          <button key={p} onClick={() => setReason(p)} className={cn("rounded-full border px-3 py-1.5 text-xs", reason === p ? "border-brand bg-brand-soft text-brand" : "border-line")}>
            {p}
          </button>
        ))}
      </div>
      <Field label={tr("Alasan (opsional)")}>
        <textarea className={inputCls} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr("Ceritakan singkat…")} />
      </Field>

      <p className="text-[length:calc(13px*var(--fs))] font-semibold mb-2 flex items-center gap-1.5">
        <Repeat2 size={14} /> {tr("Tukar dengan yang tersedia")}
      </p>
      {candidates.length ? (
        <ul className="space-y-1 -mx-1 mb-4 max-h-60 overflow-y-auto" role="radiogroup" aria-label={tr("Pilih pengganti")}>
          {candidates.map(({ u, load }) => (
            <li key={u.id}>
              <button
                role="radio"
                aria-checked={pickId === u.id}
                onClick={() => {
                  haptic("select");
                  setPickId(u.id);
                }}
                className={cn(
                  "w-full flex items-center gap-3 rounded-xl px-2 py-2 text-left border",
                  pickId === u.id ? "border-brand bg-brand-soft" : "border-transparent hover:bg-surface",
                )}
              >
                <Avatar name={u.name} src={u.photoUrl} size={34} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{u.name}</div>
                  <div className="text-[length:calc(11px*var(--fs))] text-ink-soft">
                    <span className="text-success font-medium">{tr("Tersedia")}</span> · {load}{tr("× bulan ini")}
                  </div>
                </div>
                <span className={cn("h-5 w-5 rounded-full border-2 grid place-items-center shrink-0", pickId === u.id ? "border-brand" : "border-line")}>
                  {pickId === u.id && <span className="h-2.5 w-2.5 rounded-full bg-brand" />}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[length:calc(13px*var(--fs))] text-ink-soft rounded-xl bg-surface px-3 py-2 mb-4">{tr("Tidak ada pelayan lain yang tersedia untuk posisi ini di jadwal tersebut.")}</p>
      )}

      {candidates.length > 0 && (
        <Button className="w-full" disabled={busy || !picked} onClick={sendSwap}>
          <Repeat2 size={16} /> {picked ? tr("Minta {p} menggantikan", { p: picked.name.split(" ")[0] }) : tr("Pilih pengganti dulu")}
        </Button>
      )}
      <button
        className={cn(
          "w-full text-center",
          candidates.length ? "mt-3 text-[length:calc(12px*var(--fs))] text-ink-soft underline" : "rounded-xl bg-warning text-white py-2.5 text-sm font-semibold",
        )}
        disabled={busy}
        onClick={handToCoordinator}
      >
        {candidates.length ? tr("Tidak ada yang bisa? Serahkan ke koordinator") : tr("Serahkan ke koordinator")}
      </button>
    </Modal>
  );
}
