"use client";

/** View of Atur Jadwal (state & logic: useScheduleBoard). */
import { CoordHeader } from "./CoordHeader";
import { GroupsModal } from "@/components/groups";
import { LegendDot, MonthCalendar } from "@/components/MonthCalendar";
import { Button, Card, Empty, SectionTitle, cn } from "@/components/ui";
import { formatDateLong, formatMonth } from "@/lib/dates";
import { tr } from "@/lib/i18n";
import { AlertTriangle, MessageCircle, Music2, Users, Wand2 } from "lucide-react";
import { AssignModal } from "./AssignModal";
import { ExportModal } from "./ExportModal";
import { KomisiPicker } from "./KomisiPicker";
import { ServiceSection } from "./ServiceSection";
import { SmartFillModal } from "./SmartFillModal";
import { useScheduleBoard } from "./useScheduleBoard";

export function ScheduleBoard() {
  const {
    users,
    mine,
    ministryId,
    setMinistryId,
    cursor,
    setCursor,
    selected,
    setSelected,
    assigning,
    setAssigning,
    fillScope,
    setFillScope,
    exportOpen,
    setExportOpen,
    view,
    setView,
    groupsOpen,
    setGroupsOpen,
    isAll,
    ministry,
    ids,
    pickerOptions,
    monthServices,
    dayServices,
    marks,
    upcomingServices,
  } = useScheduleBoard();

  if (!mine.length) {
    return (
      <Card>
        <Empty
          icon={<AlertTriangle size={20} />}
          title={tr("Belum ada komisi yang kamu koordinasi")}
          body={tr("Minta Superadmin memberi akses koordinator.")}
        />
      </Card>
    );
  }

  return (
    <div>
      <CoordHeader tab="jadwal" />

      {/* desktop: tools + calendar stay on the left, the services fill the wide right column */}
      <div className="lg:grid lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-12 xl:gap-16 lg:items-start">
        <div className="lg:sticky lg:top-20">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 mb-3">
            <KomisiPicker options={pickerOptions} value={ministryId} onChange={setMinistryId} />
            {ministry && (
              <button
                onClick={() => setGroupsOpen(true)}
                aria-label={tr("Grup {name}, kelola", { name: ministry.name })}
                className="flex items-center gap-2.5 rounded-2xl border border-line bg-card pl-2.5 pr-3.5 py-2.5 text-left shadow-[0_1px_2px_rgba(0,0,0,.04)] transition hover:border-brand active:scale-[.98]"
              >
                <span className="h-9 w-9 shrink-0 rounded-xl grid place-items-center bg-brand-soft text-brand">
                  <Users size={18} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[length:calc(12px*var(--fs))] text-ink-soft">{tr("Grup")}</span>
                  <span className="block text-[length:calc(15px*var(--fs))] font-semibold text-brand whitespace-nowrap">
                    {ministry.groups?.length ? tr("{n} grup", { n: ministry.groups.length }) : tr("Kelola")}
                  </span>
                </span>
              </button>
            )}
          </div>
          {groupsOpen && ministry && <GroupsModal ministry={ministry} onClose={() => setGroupsOpen(false)} />}

          <div className="grid grid-cols-2 bg-card border border-line rounded-xl p-1 mb-3">
            {[
              ["calendar", tr("Kalender")],
              ["list", tr("Daftar ibadah")],
            ].map(([k, label]) => (
              <button
                key={k}
                onClick={() => setView(k as typeof view)}
                className={cn("rounded-lg py-2 text-sm font-medium", view === k ? "bg-brand text-white" : "text-ink-soft")}
              >
                {label}
              </button>
            ))}
          </div>

          {view === "calendar" && (
            <MonthCalendar
              year={cursor.y}
              month={cursor.m}
              selected={selected}
              onSelect={setSelected}
              onMonthChange={(y, m) => setCursor({ y, m })}
              marks={marks}
              legend={
                <>
                  <LegendDot color="#27856f">{tr("Lengkap")}</LegendDot>
                  <LegendDot color="#d59b3c">{tr("Sebagian / ada yang berhalangan")}</LegendDot>
                  <LegendDot color="#dc5b5b">{tr("Kosong")}</LegendDot>
                </>
              }
            />
          )}

          <div className="grid grid-cols-2 gap-2 mt-3">
            <Button onClick={() => setFillScope("month")} disabled={!monthServices.length}>
              <Wand2 size={16} /> {tr("Smart Fill bulan ini")}
            </Button>
            <Button variant="whatsapp" onClick={() => setExportOpen(true)} disabled={!monthServices.length}>
              <MessageCircle size={16} /> {tr("Ekspor WhatsApp")}
            </Button>
          </div>
        </div>
        <div className="mt-2 lg:mt-0">
          {view === "calendar" ? (
            <>
              <SectionTitle
                action={
                  dayServices.length > 0 && (
                    <button className="text-xs text-brand font-medium flex items-center gap-1" onClick={() => setFillScope("day")}>
                      <Wand2 size={13} /> {tr("Smart Fill tanggal ini")}
                    </button>
                  )
                }
              >
                {formatDateLong(selected)}
              </SectionTitle>
              {dayServices.length === 0 ? (
                <Card>
                  <Empty
                    icon={<Music2 size={20} />}
                    title={tr("Tidak ada ibadah untuk komisi ini")}
                    body={tr("Pilih tanggal yang memiliki titik di kalender.")}
                  />
                </Card>
              ) : (
                <div className="space-y-3">
                  {dayServices.map((s) => (
                    <ServiceSection key={s.id} service={s} ministryIds={ids} onPick={setAssigning} />
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <SectionTitle>
                {tr("Ibadah mendatang ·")} {isAll ? tr("Semua komisi") : ministry?.name}
              </SectionTitle>
              {upcomingServices.length === 0 ? (
                <Card>
                  <Empty
                    icon={<Music2 size={20} />}
                    title={tr("Belum ada ibadah mendatang")}
                    body={tr("Superadmin perlu membuat jadwal ibadah terlebih dahulu.")}
                  />
                </Card>
              ) : (
                <div className="space-y-3">
                  {upcomingServices.map((s) => (
                    <ServiceSection key={s.id} service={s} ministryIds={ids} onPick={setAssigning} showDate />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {assigning && <AssignModal slot={assigning} onClose={() => setAssigning(null)} />}
      {fillScope && ids.length > 0 && (
        <SmartFillModal
          scope={fillScope}
          targets={fillScope === "day" ? dayServices : monthServices}
          ministryIds={ids}
          label={fillScope === "day" ? formatDateLong(selected) : formatMonth(cursor.y, cursor.m)}
          onClose={() => setFillScope(null)}
        />
      )}
      {exportOpen && ids.length > 0 && (
        <ExportModal
          monthServices={monthServices}
          dayServices={dayServices}
          ministryIds={ids}
          monthLabel={formatMonth(cursor.y, cursor.m)}
          selected={selected}
          onClose={() => setExportOpen(false)}
          users={users}
        />
      )}
    </div>
  );
}
