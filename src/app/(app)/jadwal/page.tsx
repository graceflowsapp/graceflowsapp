"use client";

import { useMemo, useState } from "react";
import { CalendarCheck, CalendarDays, ChevronDown, ChevronRight } from "lucide-react";
import { useApp } from "@/components/providers";
import { Collapse, Empty, PageHeader, SectionTitle, cn } from "@/components/ui";
import { DateTile, DutyCard, ServiceLabel, StatusBadge, TeamModal, dayMonth, serviceLine, useMyDuties, type Duty } from "@/components/duty";
import { LegendDot, MonthCalendar, type DayMark } from "@/components/MonthCalendar";
import { formatDateShort, formatMonth, monthKey, todayISO } from "@/lib/dates";
import type { Service } from "@/lib/types";
import { tr } from "@/lib/i18n";

type View = "agenda" | "month";

/**
 * Agenda (a plain list of my duties, grouped by month) is the default on phones; the month calendar is the default on
 * wide screens. Both are one tap apart.
 */
export default function SchedulePage() {
  const { upcoming, past } = useMyDuties();
  const [view, setView] = useState<View>(() => (typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches ? "month" : "agenda"));

  const byMonth = useMemo(() => {
    const m = new Map<string, Duty[]>();
    for (const d of upcoming) {
      const k = monthKey(d.service.date);
      m.set(k, [...(m.get(k) ?? []), d]);
    }
    return [...m.entries()];
  }, [upcoming]);

  return (
    <div>
      <PageHeader
        title={tr("Jadwal")}
        description={upcoming.length ? tr("{n} tugas mendatang, dari yang terdekat.", { n: upcoming.length }) : tr("Belum ada tugas mendatang.")}
        action={
          <div className="flex shrink-0 rounded-lg border border-line p-0.5 text-[length:calc(13px*var(--fs))]" role="tablist" aria-label={tr("Tampilan")}>
            {(
              [
                ["agenda", tr("Agenda")],
                ["month", tr("Bulan")],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={cn("rounded-md px-3 py-1.5 font-medium transition-colors", view === v ? "bg-ink text-surface" : "text-ink-soft hover:text-ink")}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {view === "agenda" ? (
        <div className="lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-16 xl:gap-24">
          <div>
            {byMonth.length === 0 && (
              <Empty
                icon={<CalendarCheck size={22} strokeWidth={1.5} />}
                title={tr("Belum ada tugas mendatang")}
                body={tr("Waktunya istirahat dan menikmati ibadah.")}
              />
            )}
            {byMonth.map(([month, duties], i) => {
              const [y, m] = month.split("-").map(Number);
              return (
                <section key={month} className={i > 0 ? "mt-10" : undefined}>
                  <SectionTitle>
                    <span className="capitalize">{formatMonth(y, m - 1)}</span>
                  </SectionTitle>
                  <ul className="divide-y divide-line">
                    {duties.map((d, j) => (
                      <AgendaRow key={d.assignment.id} duty={d} defaultOpen={i === 0 && j === 0} />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          <aside>{past.length > 0 && <History past={past} />}</aside>
        </div>
      ) : (
        <CalendarSection />
      )}
    </div>
  );
}

/** One duty in the agenda: date, posisi, service; tap to open the details and actions. */
function AgendaRow({ duty: d, defaultOpen }: { duty: Duty; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [seen, setSeen] = useState(!!defaultOpen); // stay mounted after the first open so closing animates
  return (
    <li>
      <button onClick={() => (setOpen(!open), setSeen(true))} className="w-full text-left py-4 flex items-center gap-4" aria-expanded={open}>
        <DateTile date={d.service.date} />
        <div className="flex-1 min-w-0">
          <p className="text-[length:calc(15px*var(--fs))] font-semibold truncate">{d.assignment.position}</p>
          <p className="flex items-center gap-1.5 text-[length:calc(13px*var(--fs))] text-ink-soft truncate">
            <span className="h-2 w-2 rounded-full shrink-0" style={{ background: d.ministry.color }} />
            {d.ministry.name} · {serviceLine(d.service)}
          </p>
        </div>
        <StatusBadge status={d.assignment.status} />
        <ChevronDown size={16} className={cn("text-ink-soft transition-transform duration-200 shrink-0", open && "rotate-180")} />
      </button>
      <Collapse open={open}>
        <div className="pb-5 pl-[3.75rem]">{seen && <DutyCard duty={d} bare />}</div>
      </Collapse>
    </li>
  );
}

function History({ past }: { past: Duty[] }) {
  // open by default where there is room next to the agenda
  const [open, setOpen] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  return (
    <section className="mt-12 lg:mt-0">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between border-b border-line pb-2 text-left" aria-expanded={open}>
        <span className="text-[length:calc(12px*var(--fs))] font-semibold uppercase tracking-[0.08em] text-ink-soft">
          {tr("Riwayat pelayanan ({n})", { n: past.length })}
        </span>
        <ChevronDown size={16} className={cn("text-ink-soft transition-transform duration-200", open && "rotate-180")} />
      </button>
      <Collapse open={open}>
        <ul className="divide-y divide-line">
          {past.slice(0, 30).map((d) => (
            <li key={d.assignment.id} className="py-2.5 flex items-center gap-3 text-[length:calc(14px*var(--fs))]">
              <span className="h-2 w-2 rounded-full shrink-0" style={{ background: d.ministry.color }} />
              <span className="truncate">{d.assignment.position}</span>
              <span className="ml-auto text-[length:calc(12px*var(--fs))] text-ink-soft whitespace-nowrap">
                {formatDateShort(d.service.date)} · {d.service.title}
              </span>
            </li>
          ))}
        </ul>
      </Collapse>
    </section>
  );
}

function CalendarSection() {
  const { services } = useApp();
  const { all } = useMyDuties();
  const today = todayISO();
  // open on my next duty (today if I have none) so the day panel isn't empty
  const [selected, setSelected] = useState(() => all.find((d) => d.service.date >= today)?.service.date ?? today);
  const [cursor, setCursor] = useState(() => {
    const d = new Date(`${selected}T00:00`);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [teamOf, setTeamOf] = useState<Service | null>(null);
  const month = `${cursor.y}-${String(cursor.m + 1).padStart(2, "0")}`;

  const marks = useMemo(() => {
    const m = new Map<string, DayMark>();
    for (const s of services) if (monthKey(s.date) === month) m.set(s.date, { dots: ["#b9b4ab"] });
    const mine = new Map<string, string[]>();
    for (const d of all) {
      if (monthKey(d.service.date) !== month) continue;
      mine.set(d.service.date, [...(mine.get(d.service.date) ?? []), d.ministry.color]);
    }
    for (const [date, colors] of mine) m.set(date, { dots: colors, highlight: true });
    return m;
  }, [services, all, month]);

  const dayDuties = all.filter((d) => d.service.date === selected);
  const myServiceIds = new Set(dayDuties.map((d) => d.service.id));
  const otherServices = services.filter((s) => s.date === selected && !myServiceIds.has(s.id));

  return (
    <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-16 xl:gap-24">
      <MonthCalendar
        year={cursor.y}
        month={cursor.m}
        selected={selected}
        onSelect={setSelected}
        onMonthChange={(y, m) => setCursor({ y, m })}
        marks={marks}
        legend={
          <>
            <span className="flex items-center gap-1">
              <span className="h-3 w-3 rounded-full bg-brand-soft ring-1 ring-brand/30" /> {tr("Kamu bertugas")}
            </span>
            <LegendDot color="#b9b4ab">{tr("Ada ibadah")}</LegendDot>
          </>
        }
      />

      <div className="mt-8 md:mt-0">
        <SectionTitle>{dayMonth(selected)}</SectionTitle>
        {dayDuties.length === 0 && otherServices.length === 0 && (
          <Empty icon={<CalendarDays size={22} strokeWidth={1.5} />} title={tr("Tidak ada ibadah di hari ini")} />
        )}
        <div className="divide-y divide-line">
          {dayDuties.map((d) => (
            <div key={d.assignment.id} className="py-4">
              <DutyCard duty={d} />
            </div>
          ))}
        </div>
        {otherServices.length > 0 && (
          <ul className="divide-y divide-line border-t border-line">
            {otherServices.map((s) => (
              <li key={s.id}>
                <button onClick={() => setTeamOf(s)} className="w-full text-left py-3.5 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-[length:calc(15px*var(--fs))] font-medium flex flex-wrap items-center gap-1.5">
                      {serviceLine(s)} <ServiceLabel label={s.label} />
                    </p>
                    <p className="text-[length:calc(13px*var(--fs))] text-ink-soft">{tr("Lihat tim")}</p>
                  </div>
                  <ChevronRight size={16} className="text-ink-soft" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {teamOf && <TeamModal open onClose={() => setTeamOf(null)} service={teamOf} />}
    </div>
  );
}
