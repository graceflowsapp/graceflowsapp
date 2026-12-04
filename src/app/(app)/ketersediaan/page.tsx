"use client";

import { typeKey, typeSchedule } from "@/lib/serviceTypes";
import { useMemo, useState, type ReactNode } from "react";
import { CalendarOff, Check, ChevronDown, MapPin, Moon, X } from "lucide-react";
import { useApp } from "@/components/providers";
import { Card, Collapse, Empty, Field, PageHeader, SectionTitle, Toggle, cn, inputCls, toast } from "@/components/ui";
import { DateTile, ServiceLabel } from "@/components/duty";
import { respondAttendance, updateProfile } from "@/backend/actions";
import { formatDateShort, toISODate, todayISO } from "@/lib/dates";
import { isAvailableNow, isAvailableOn, isPositionOn, positionKey, rolesFor, isTypeOff } from "@/lib/scheduling";
import type { Service, ServiceType } from "@/lib/types";
import { ask } from "@/lib/feedback";
import { tr } from "@/lib/i18n";

const SEASONS = ["Ujian Kampus", "Cuti", "Di Luar Kota", "Sakit / Pemulihan", "Fokus Keluarga", "Istirahat Pelayanan"];
const WEEKS_AHEAD = 8;

/** One collapsible group on the page: a service type (with its switch) or a set of untyped services with the same name. */
type Group = { key: string; type: ServiceType | null; title: string; subtitle: string; services: Service[] };

export default function AvailabilityPage() {
  const { me, services, ministries, assignments, users, serviceTypes } = useApp();
  const [busyId, setBusyId] = useState<string | null>(null);
  const today = todayISO();

  const upcoming = useMemo(() => {
    if (!me) return [];
    const until = new Date();
    until.setDate(until.getDate() + WEEKS_AHEAD * 7);
    const limit = toISODate(until);
    return services
      .filter((s) => s.date >= today && s.date <= limit && s.ministries.some((m) => me.ministries.includes(m)))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }, [me, services, today]);

  const groups = useMemo<Group[]>(() => {
    if (!me) return [];
    const typed = serviceTypes
      .filter((t) => t.ministries.some((m) => me.ministries.includes(m)) || upcoming.some((s) => s.typeId === t.id))
      .map<Group>((t) => ({ key: t.id, type: t, title: t.name, subtitle: typeSchedule(t), services: upcoming.filter((s) => s.typeId === t.id) }));
    const others = new Map<string, Group>();
    for (const s of upcoming) {
      if (s.typeId && serviceTypes.some((t) => t.id === s.typeId)) continue;
      const k = typeKey(s.title, s.session);
      const g = others.get(k) ?? { key: `x:${k}`, type: null, title: [s.title, s.session].filter(Boolean).join(" · "), subtitle: "", services: [] };
      g.services.push(s);
      others.set(k, g);
    }
    for (const g of others.values()) g.subtitle = tr("{n} ibadah dalam {w} minggu ke depan", { n: g.services.length, w: WEEKS_AHEAD });
    return [...typed, ...others.values()];
  }, [me, serviceTypes, upcoming]);

  if (!me) return null;

  if (me.ministries.length === 0) {
    return (
      <Card>
        <Empty
          icon={<CalendarOff size={20} />}
          title={tr("Kamu belum terdaftar di bidang pelayanan")}
          body={tr("Minta Superadmin menambahkanmu ke bidang pelayanan terlebih dahulu.")}
        />
      </Card>
    );
  }

  const offServices = me.unavailableServices ?? [];
  const offTypes = me.unavailableTypes ?? [];
  const disabled = me.disabledPositions ?? [];
  const generalOn = isAvailableNow(me);
  const roles = rolesFor(me, ministries);

  const myDutiesIn = (s: Service) => assignments.filter((a) => a.serviceId === s.id && a.userId === me.id);
  const serviceOn = (s: Service) => isAvailableOn(me, s.date) && !isTypeOff(me, s) && !offServices.includes(s.id);

  const toggleType = async (typeId: string, on: boolean) => {
    // upcoming duties in services of this type
    const duties = assignments.filter((a) => {
      const s = services.find((x) => x.id === a.serviceId);
      return a.userId === me.id && s?.typeId === typeId && s.date >= today && a.status !== "declined";
    });
    if (!on && duties.length) {
      const ok = await ask({
        title: tr("Kamu sudah dijadwalkan"),
        message: tr(
          "Kamu punya {n} tugas mendatang di jenis ibadah ini. Mematikan berarti kamu berhalangan di tugas-tugas itu, dan koordinator akan diberi tahu.",
          { n: duties.length },
        ),
        confirmText: tr("Ya, berhalangan"),
        cancelText: tr("Tetap ON"),
        tone: "warning",
      });
      if (!ok) return;
    }
    setBusyId(typeId);
    try {
      await updateProfile(me.id, { unavailableTypes: on ? offTypes.filter((x) => x !== typeId) : [...new Set([...offTypes, typeId])] });
      if (!on) {
        for (const a of duties) {
          const s = services.find((x) => x.id === a.serviceId)!;
          await respondAttendance({ a, me, service: s, status: "declined", reason: tr("OFF untuk jenis ibadah ini"), users });
        }
      }
      toast(on ? tr("ON — bisa melayani") : duties.length ? tr("OFF — koordinator sudah diberi tahu") : tr("OFF — kamu tidak akan dijadwalkan"));
    } finally {
      setBusyId(null);
    }
  };

  const toggleService = async (s: Service, on: boolean) => {
    const duties = myDutiesIn(s);
    if (!on && duties.length) {
      const ok = await ask({
        title: tr("Kamu sudah dijadwalkan"),
        message: tr("Kamu bertugas sebagai {p} di ibadah ini. Mematikan berarti kamu berhalangan, dan koordinator akan diberi tahu.", {
          p: duties.map((d) => d.position).join(", "),
        }),
        confirmText: tr("Ya, berhalangan"),
        cancelText: tr("Tetap ON"),
        tone: "warning",
      });
      if (!ok) return;
    }
    setBusyId(s.id);
    try {
      await updateProfile(me.id, { unavailableServices: on ? offServices.filter((x) => x !== s.id) : [...new Set([...offServices, s.id])] });
      if (!on) {
        for (const a of duties.filter((d) => d.status !== "declined")) {
          await respondAttendance({ a, me, service: s, status: "declined", reason: tr("OFF di halaman ketersediaan"), users });
        }
      }
      toast(on ? tr("ON — bisa melayani") : duties.length ? tr("OFF — koordinator sudah diberi tahu") : tr("OFF — kamu tidak akan dijadwalkan"));
    } finally {
      setBusyId(null);
    }
  };

  const toggleRole = async (key: string, on: boolean) => {
    await updateProfile(me.id, { disabledPositions: on ? disabled.filter((x) => x !== key) : [...new Set([...disabled, key])] });
  };

  const setGeneral = async (on: boolean) => {
    if (on) await updateProfile(me.id, { available: true, unavailableReason: "", unavailableUntil: "" });
    else await updateProfile(me.id, { available: false, unavailableReason: me.unavailableReason || tr(SEASONS[0]) });
  };

  const offDates = upcoming.filter((s) => !serviceOn(s)).length;
  const offRoles = roles.reduce((n, r) => n + r.positions.filter((p) => !isPositionOn(me, r.ministry.id, p)).length, 0);

  return (
    <div>
      <PageHeader title={tr("Ketersediaan")} description={tr("Kapan kamu bisa melayani. Koordinator dan Smart Fill mengikuti pengaturan ini.")} />

      <div className="lg:grid lg:grid-cols-2 lg:gap-16 xl:gap-24 lg:items-start">
        <div>
          {/* General / season status */}
          <div className={cn("border-y border-line py-4", !generalOn && "border-l-2 border-l-warning pl-3")}>
            <div className="flex items-center gap-3">
              {!generalOn && <Moon size={18} strokeWidth={1.6} className="text-warning-ink shrink-0" />}
              <div className="flex-1 min-w-0">
                <div className="text-[length:calc(16px*var(--fs))] font-semibold">{tr("Status umum")}</div>
                <div className="text-[length:calc(12px*var(--fs))] text-ink-soft">
                  {generalOn
                    ? tr("Siap dijadwalkan di semua ibadah")
                    : tr("Sedang rehat · {p}{p2}", {
                        p: me.unavailableReason || tr("tidak tersedia"),
                        p2: me.unavailableUntil ? ` s/d ${formatDateShort(me.unavailableUntil)}` : "",
                      })}
                </div>
              </div>
              <Toggle checked={generalOn} onChange={setGeneral} label={tr("Status umum")} />
            </div>
            {!generalOn && (
              <div className="mt-4 pt-4 border-t border-line">
                <p className="text-xs font-medium text-ink-soft mb-2">{tr("Musim hidup")}</p>
                <div className="flex flex-wrap gap-2 mb-3">
                  {SEASONS.map((x) => tr(x)).map((s) => (
                    <button
                      key={s}
                      onClick={() => updateProfile(me.id, { unavailableReason: s })}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-xs",
                        me.unavailableReason === s ? "border-brand bg-brand-soft text-brand" : "border-line bg-card",
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <Field label={tr("Aktif kembali otomatis setelah")} hint={tr("Kosongkan jika belum tahu.")}>
                  <input
                    type="date"
                    className={inputCls}
                    value={me.unavailableUntil ?? ""}
                    onChange={(e) => updateProfile(me.id, { unavailableUntil: e.target.value })}
                  />
                </Field>
              </div>
            )}
          </div>

          {/* Services, grouped per jenis ibadah */}
          <div className="mt-10" />
          <SectionTitle action={offDates > 0 && <Chip tone="danger">{tr("{n} OFF", { n: offDates })}</Chip>}>{tr("Jadwal Ibadah")}</SectionTitle>
          {groups.length === 0 ? (
            <Card>
              <Empty icon={<CalendarOff size={20} />} title={tr("Belum ada ibadah mendatang")} />
            </Card>
          ) : (
            <div>
              {groups.map((g) => {
                const typeOff = !!g.type && offTypes.includes(g.type.id);
                const off = g.services.filter((s) => !serviceOn(s)).length;
                const duties = g.services.reduce((n, s) => n + myDutiesIn(s).length, 0);
                const chip = typeOff ? (
                  <Chip tone="danger">{tr("OFF setiap minggu")}</Chip>
                ) : off > 0 ? (
                  <Chip tone="warning">{tr("{n} dari {total} OFF", { n: off, total: g.services.length })}</Chip>
                ) : null;
                return (
                  <Collapsible
                    key={g.key}
                    header={
                      <>
                        <div className={cn("font-semibold", typeOff && "text-ink-soft")}>{g.title}</div>
                        <div className="text-[length:calc(12px*var(--fs))] text-ink-soft">
                          {g.subtitle}
                          {duties > 0 && <span className="text-brand font-medium"> · {tr("{n} tugas", { n: duties })}</span>}
                        </div>
                        {!g.type && (
                          <div className="text-[length:calc(11px*var(--fs))] text-ink-soft italic">
                            {tr("Switch semua muncul setelah Admin mengatur jenis ibadah ini")}
                          </div>
                        )}
                        {chip && <div className="mt-1">{chip}</div>}
                      </>
                    }
                    action={
                      g.type && (
                        <div className={cn("flex flex-col items-center gap-0.5", busyId === g.type.id && "opacity-50 pointer-events-none")}>
                          <Toggle checked={!typeOff} onChange={(v) => toggleType(g.type!.id, v)} label={g.title} />
                          <span className="text-[length:calc(10px*var(--fs))] text-ink-soft">{tr("Semua")}</span>
                        </div>
                      )
                    }
                  >
                    {typeOff && (
                      <p className="mb-2 border-l-2 border-danger pl-3 text-[length:calc(13px*var(--fs))] text-danger-ink">
                        {tr("Kamu OFF untuk semua jadwal {p}. Nyalakan switch di atas untuk mengatur per tanggal.", { p: g.title })}
                      </p>
                    )}
                    {g.services.length === 0 ? (
                      <p className="py-2 text-[length:calc(13px*var(--fs))] text-ink-soft">
                        {tr("Belum ada jadwal dalam {w} minggu ke depan.", { w: WEEKS_AHEAD })}
                      </p>
                    ) : (
                      <ul className="divide-y divide-line">
                        {g.services.map((s) => (
                          <DateRow
                            key={s.id}
                            service={s}
                            duties={myDutiesIn(s).map((d) => d.position)}
                            on={serviceOn(s)}
                            lockedReason={!isAvailableOn(me, s.date) ? tr("OFF (Status umum)") : isTypeOff(me, s) ? tr("OFF (Jenis ibadah)") : null}
                            busy={busyId === s.id}
                            showTitle={!!g.type && (s.title !== g.type.title || (s.session ?? "") !== (g.type.session ?? ""))}
                            onChange={(v) => toggleService(s, v)}
                          />
                        ))}
                      </ul>
                    )}
                  </Collapsible>
                );
              })}
            </div>
          )}

          {/* Per role */}
        </div>
        <div>
          <div className="mt-10 lg:hidden" />
          <SectionTitle action={offRoles > 0 && <Chip tone="danger">{tr("{n} OFF", { n: offRoles })}</Chip>}>{tr("Peran")}</SectionTitle>
          <div>
            {roles.map(({ ministry, positions }) => {
              const onCount = positions.filter((p) => isPositionOn(me, ministry.id, p)).length;
              return (
                <Collapsible
                  key={ministry.id}
                  defaultOpen={roles.length === 1}
                  header={
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: ministry.color }} />
                      <span className="font-semibold">{ministry.name}</span>
                      {onCount === positions.length ? (
                        <span className="ml-auto text-[length:calc(12px*var(--fs))] text-ink-soft">
                          {tr("{n}/{total} siap", { n: onCount, total: positions.length })}
                        </span>
                      ) : (
                        <span className="ml-auto">
                          <Chip tone={onCount === 0 ? "danger" : "warning"}>{tr("{n}/{total} siap", { n: onCount, total: positions.length })}</Chip>
                        </span>
                      )}
                    </div>
                  }
                >
                  <div className="flex flex-wrap gap-2 pb-4">
                    {positions.map((p) => {
                      const on = isPositionOn(me, ministry.id, p);
                      return (
                        <button
                          key={p}
                          type="button"
                          role="switch"
                          aria-checked={on}
                          onClick={() => toggleRole(positionKey(ministry.id, p), !on)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[length:calc(13px*var(--fs))] font-medium transition active:scale-95",
                            on ? "border-success/40 bg-success-soft text-success" : "border-line bg-surface text-ink-soft line-through",
                          )}
                        >
                          {on ? <Check size={14} /> : <X size={14} />}
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </Collapsible>
              );
            })}
          </div>
          <p className="text-[length:calc(12px*var(--fs))] text-ink-soft mt-3">
            {tr("Tugas yang sudah dijadwalkan tetap berlaku. Jika berhalangan, gunakan tombol “Berhalangan” di tugas tersebut.")}
          </p>
        </div>
      </div>
    </div>
  );
}

function Chip({ tone, children }: { tone: "success" | "warning" | "danger" | "brand"; children: ReactNode }) {
  const cls = {
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning-ink",
    danger: "bg-danger-soft text-danger-ink",
    brand: "bg-brand-soft text-brand",
  }[tone];
  return <span className={cn("rounded-full px-2 py-0.5 text-[length:calc(11px*var(--fs))] font-semibold whitespace-nowrap", cls)}>{children}</span>;
}

/** A card whose body opens/closes; `action` (e.g. a switch) sits beside the header button, not inside it. */
function Collapsible({
  header,
  action,
  children,
  defaultOpen = false,
  className,
}: {
  header: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={cn("border-b border-line", className)}>
      <div className="flex items-center">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex-1 min-w-0 flex items-center gap-3 py-4 text-left">
          <ChevronDown
            size={16}
            className={cn("shrink-0 text-ink-soft transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")}
          />
          <div className="flex-1 min-w-0">{header}</div>
        </button>
        {action && <div className="pl-2">{action}</div>}
      </div>
      <Collapse open={open}>
        <div className="pl-7 pb-3">{children}</div>
      </Collapse>
    </div>
  );
}

/** One date of a service: date tile, time/place, my duty, and its own switch. */
function DateRow({
  service: s,
  duties,
  on,
  lockedReason,
  busy,
  showTitle,
  onChange,
}: {
  service: Service;
  duties: string[];
  on: boolean;
  lockedReason: string | null;
  busy: boolean;
  showTitle: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <li className="flex items-center gap-4 py-3">
      <DateTile date={s.date} muted={!on} />
      <div className="flex-1 min-w-0">
        {(showTitle || s.label) && (
          <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
            {showTitle && [s.title, s.session].filter(Boolean).join(" · ")} <ServiceLabel label={s.label} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-2 text-[length:calc(12px*var(--fs))] text-ink-soft">
          <span>{s.time}</span>
          {s.location && (
            <span className="inline-flex items-center gap-0.5">
              <MapPin size={11} /> {s.location}
            </span>
          )}
        </div>
        {(!on || duties.length > 0) && (
          <div className="text-[length:calc(11px*var(--fs))] font-semibold">
            {!on && <span className="text-danger-ink">{lockedReason ?? tr("OFF (Berhalangan)")}</span>}
            {!on && duties.length > 0 && <span className="text-ink-soft"> · </span>}
            {duties.length > 0 && (
              <span className="text-brand">
                {tr("Bertugas:")} {duties.join(", ")}
              </span>
            )}
          </div>
        )}
      </div>
      <div className={cn((lockedReason || busy) && "opacity-50 pointer-events-none")}>
        <Toggle checked={on} onChange={onChange} label={formatDateShort(s.date)} />
      </div>
    </li>
  );
}
