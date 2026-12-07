"use client";

import { serviceLine } from "@/components/duty";
import { POSTER_H, POSTER_W, Poster, RosterPoster } from "@/components/Poster";
import { useApp } from "@/components/providers";
import { Select } from "@/components/Select";
import { Button, Modal, cn, inputCls, toast } from "@/components/ui";
import { formatDateLong, formatMonth, monthKey, parseISODate } from "@/lib/dates";
import { locale, tr } from "@/lib/i18n";
import { slotsForService, sortServices } from "@/lib/scheduling";
import type { Service } from "@/lib/types";
import { openWhatsApp, scheduleToWhatsAppText } from "@/lib/whatsapp";
import { toPng } from "html-to-image";
import { CalendarCheck, CalendarDays, CalendarRange, Copy, Download, ImageIcon, MessageCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export function ExportModal({
  monthServices,
  dayServices,
  ministryIds,
  selected,
  onClose,
  users,
}: {
  monthServices: Service[];
  dayServices: Service[];
  ministryIds: string[];
  monthLabel: string;
  selected: string;
  onClose: () => void;
  users: ReturnType<typeof useApp>["users"];
}) {
  const { ministries, assignments, church, services } = useApp();
  const many = ministryIds.length > 1;
  // the poster is per komisi; with "Semua komisi" the coordinator picks which one
  const [posterMinistryId, setPosterMinistryId] = useState(ministryIds[0]);
  const ministry = ministries.find((m) => m.id === posterMinistryId)!;
  const posterServices = monthServices.filter((s) => s.ministries.includes(posterMinistryId));
  const [tab, setTab] = useState<"text" | "poster">("text");
  const [scope, setScope] = useState<"day" | "month" | "range">(dayServices.length ? "day" : "month");
  // every service of these komisi (for "Bulan" and "Rentang", which may go beyond the month on screen)
  const mine = useMemo(() => services.filter((s) => s.ministries.some((id) => ministryIds.includes(id))), [services, ministryIds]);
  const boardMonth = monthServices[0] ? monthKey(monthServices[0].date) : monthKey(selected);
  const months = useMemo(() => [...new Set([boardMonth, ...mine.map((s) => monthKey(s.date))])].sort(), [mine, boardMonth]);
  const [month, setMonth] = useState(boardMonth);
  const [from, setFrom] = useState(`${boardMonth}-01`);
  const [to, setTo] = useState(() => {
    const [y, m] = boardMonth.split("-").map(Number);
    return `${boardMonth}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  });
  const rangeOk = from && to && from <= to;
  const dayMon = (d: string) => parseISODate(d).toLocaleDateString(locale(), { day: "numeric", month: "short" });
  const monthName = (k: string) => {
    const [y, m] = k.split("-").map(Number);
    return formatMonth(y, m - 1);
  };
  const inPeriod = (k: "month" | "range") =>
    k === "month" ? mine.filter((s) => monthKey(s.date) === month) : rangeOk ? mine.filter((s) => s.date >= from && s.date <= to) : [];
  const periodName = (k: "month" | "range") =>
    k === "month" ? monthName(month) : from === to ? formatDateLong(from) : `${dayMon(from)} – ${dayMon(to)} ${to.slice(0, 4)}`;
  const scoped = scope === "day" ? dayServices : inPeriod(scope);
  const period = scope === "day" ? formatDateLong(selected) : periodName(scope);
  const [posterService, setPosterService] = useState<Service | undefined>(
    dayServices.find((s) => s.ministries.includes(ministryIds[0])) ?? monthServices.find((s) => s.ministries.includes(ministryIds[0])),
  );
  const [posterScope, setPosterScope] = useState<"one" | "month" | "range">("one");
  const posterRef = useRef<HTMLDivElement>(null);
  const [posterH, setPosterH] = useState(POSTER_H);
  const [busy, setBusy] = useState(false);

  const text = scheduleToWhatsAppText({
    services: scoped,
    ministryIds,
    ministries,
    assignments,
    users,
    churchName: church?.name ?? "",
    heading: tr("Jadwal {name} — {p}", {
      name: many ? tr("Pelayanan") : (ministries.find((m) => m.id === ministryIds[0])?.name ?? ""),
      p: period,
    }),
  });

  const map = new Map(assignments.map((a) => [a.id, a]));
  const posterSlots = posterService ? slotsForService(posterService, ministries, map, [posterMinistryId]) : [];
  const rosterRows =
    posterScope === "one"
      ? []
      : inPeriod(posterScope)
          .filter((s) => s.ministries.includes(posterMinistryId))
          .sort(sortServices)
          .map((s) => ({ service: s, slots: slotsForService(s, ministries, map, [posterMinistryId]) }));
  const hasPoster = posterScope === "one" ? !!posterService : rosterRows.length > 0;
  const scale = 300 / POSTER_W;

  // the roster poster grows with the list; track its real height for the preview and the PNG
  useEffect(() => {
    const node = posterRef.current;
    if (!node) return;
    const ro = new ResizeObserver(() => setPosterH(node.offsetHeight));
    ro.observe(node);
    return () => ro.disconnect();
  }, [tab, posterScope, hasPoster]);

  const fileTag = posterScope === "one" ? posterService?.date : posterScope === "month" ? month : `${from}_${to}`;
  const makePng = async () => {
    const node = posterRef.current!;
    return toPng(node, { width: POSTER_W, height: node.offsetHeight, pixelRatio: 1, cacheBust: true });
  };

  // the period choice is one "Periode" dropdown; the month list or the Dari/Sampai fields appear under it
  const periodMeta: Record<string, { icon: React.ReactNode; hint: string }> = {
    day: { icon: <CalendarCheck size={17} />, hint: formatDateLong(selected) },
    one: { icon: <CalendarCheck size={17} />, hint: tr("Poster satu ibadah dengan foto besar") },
    month: { icon: <CalendarDays size={17} />, hint: tr("Semua ibadah dalam satu bulan") },
    range: { icon: <CalendarRange size={17} />, hint: tr("Pilih tanggal awal dan akhir") },
  };
  const periodSelect = <K extends string>(items: [K, string][], value: K, set: (k: K) => void) => (
    <div className="mb-3">
      <span className="block text-xs font-medium text-ink-soft mb-1">{tr("Periode")}</span>
      <Select
        value={value}
        ariaLabel={tr("Periode")}
        onChange={set}
        options={items.map(([k, label]) => ({ value: k, label, description: periodMeta[k].hint, icon: periodMeta[k].icon }))}
      />
    </div>
  );
  const periodPicker = (k: "month" | "range", count: number, pool: Service[]) =>
    k === "month" ? (
      <div className="mb-3">
        <Select
          value={month}
          ariaLabel={tr("Pilih bulan")}
          onChange={setMonth}
          options={months.map((m) => ({
            value: m,
            label: monthName(m),
            description: tr("{n} ibadah", { n: pool.filter((s) => monthKey(s.date) === m).length }),
            icon: <CalendarDays size={17} />,
          }))}
        />
      </div>
    ) : (
      <div className="mb-3">
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="block text-xs font-medium text-ink-soft mb-1">{tr("Dari")}</span>
            <input type="date" className={inputCls} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-ink-soft mb-1">{tr("Sampai")}</span>
            <input type="date" className={inputCls} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        <p className={cn("mt-1.5 text-[length:calc(12px*var(--fs))]", rangeOk ? "text-ink-soft" : "text-danger-ink")}>
          {rangeOk ? tr("{n} ibadah dalam rentang ini", { n: count }) : tr("Tanggal akhir harus sesudah tanggal awal")}
        </p>
      </div>
    );

  return (
    <Modal open onClose={onClose} title={tr("Ekspor ke WhatsApp")} wide>
      <div role="tablist" className="flex gap-6 border-b border-line mb-4 -mt-1">
        {(
          [
            ["text", tr("Teks rapi"), <MessageCircle key="t" size={16} />],
            ["poster", tr("Poster foto"), <ImageIcon key="p" size={16} />],
          ] as const
        ).map(([k, label, icon]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              "relative -mb-px flex items-center gap-2 border-b-2 pb-2.5 pt-1 text-sm font-semibold transition-colors",
              tab === k ? "border-brand text-ink" : "border-transparent text-ink-soft hover:text-ink",
            )}
          >
            <span className={tab === k ? "text-brand" : ""}>{icon}</span>
            {label}
          </button>
        ))}
      </div>

      {tab === "text" ? (
        <>
          {periodSelect<typeof scope>(
            [
              ...(dayServices.length ? ([["day", tr("Tanggal terpilih")]] as [typeof scope, string][]) : []),
              ["month", tr("Bulan")],
              ["range", tr("Rentang tanggal")],
            ],
            scope,
            setScope,
          )}
          {scope !== "day" && periodPicker(scope, scoped.length, mine)}
          <pre className="whitespace-pre-wrap text-[length:calc(12px*var(--fs))] bg-[#e7ffdb] text-[#1f2b1f] rounded-xl p-3 max-h-80 overflow-y-auto font-sans">
            {text}
          </pre>
          <div className="flex gap-2 mt-3">
            <Button
              variant="secondary"
              disabled={!scoped.length}
              onClick={async () => {
                await navigator.clipboard.writeText(text);
                toast(tr("Teks disalin"));
              }}
            >
              <Copy size={15} /> {tr("Salin")}
            </Button>
            <Button variant="whatsapp" className="flex-1" disabled={!scoped.length} onClick={() => openWhatsApp(text)}>
              <MessageCircle size={16} /> {tr("Buka WhatsApp")}
            </Button>
          </div>
        </>
      ) : (
        <>
          {many && (
            <div className="mb-2">
              <Select
                value={posterMinistryId}
                ariaLabel={tr("Pilih komisi")}
                onChange={(id) => {
                  setPosterMinistryId(id);
                  if (!posterService?.ministries.includes(id)) setPosterService(monthServices.find((s) => s.ministries.includes(id)));
                }}
                options={ministryIds.map((id) => {
                  const m = ministries.find((x) => x.id === id);
                  return { value: id, label: m?.name ?? id, color: m?.color };
                })}
              />
            </div>
          )}
          {periodSelect<typeof posterScope>(
            [
              ["one", tr("Satu ibadah")],
              ["month", tr("Bulan")],
              ["range", tr("Rentang tanggal")],
            ],
            posterScope,
            setPosterScope,
          )}
          {posterScope !== "one" &&
            periodPicker(
              posterScope,
              rosterRows.length,
              mine.filter((s) => s.ministries.includes(posterMinistryId)),
            )}
          {posterScope === "one" && (
            <div className="mb-3">
              <Select
                value={posterService?.id}
                ariaLabel={tr("Pilih ibadah")}
                placeholder={tr("Pilih ibadah")}
                onChange={(id) => setPosterService(posterServices.find((s) => s.id === id))}
                options={posterServices.map((s) => ({
                  value: s.id,
                  label: formatDateLong(s.date),
                  description: serviceLine(s) + (s.label ? ` · ${s.label}` : ""),
                  icon: <CalendarDays size={17} />,
                }))}
              />
            </div>
          )}
          {hasPoster ? (
            <div className="mx-auto overflow-hidden rounded-xl shadow max-h-[60vh] overflow-y-auto" style={{ width: POSTER_W * scale }}>
              <div style={{ height: posterH * scale }}>
                <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: POSTER_W }}>
                  {posterScope === "one" ? (
                    <Poster ref={posterRef} service={posterService!} ministry={ministry} slots={posterSlots} users={users} churchName={church?.name ?? ""} />
                  ) : (
                    <RosterPoster
                      ref={posterRef}
                      rows={rosterRows}
                      ministry={ministry}
                      users={users}
                      churchName={church?.name ?? ""}
                      period={periodName(posterScope)}
                    />
                  )}
                </div>
              </div>
            </div>
          ) : (
            posterScope !== "one" &&
            rangeOk && <p className="text-sm text-ink-soft text-center py-6">{tr("Tidak ada ibadah {name} di periode ini", { name: ministry.name })}</p>
          )}
          <div className="flex gap-2 mt-4">
            <Button
              variant="secondary"
              disabled={busy || !hasPoster}
              onClick={async () => {
                setBusy(true);
                try {
                  const url = await makePng();
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `jadwal-${ministry.id}-${fileTag}.png`;
                  a.click();
                } catch (e) {
                  toast(tr("Gagal membuat poster: {message}", { message: (e as Error).message }));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Download size={15} /> {tr("Unduh PNG")}
            </Button>
            <Button
              variant="whatsapp"
              className="flex-1"
              disabled={busy || !hasPoster}
              onClick={async () => {
                setBusy(true);
                try {
                  const url = await makePng();
                  const blob = await (await fetch(url)).blob();
                  const file = new File([blob], `jadwal-${ministry.id}-${fileTag}.png`, { type: "image/png" });
                  if (navigator.canShare?.({ files: [file] })) {
                    await navigator.share({ files: [file], title: tr("Jadwal {name}", { name: ministry.name }) });
                  } else {
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = file.name;
                    a.click();
                    toast(tr("Perangkat tidak mendukung share langsung — poster diunduh, kirim lewat WhatsApp."));
                  }
                } catch (e) {
                  if ((e as Error).name !== "AbortError") toast(tr("Gagal: {message}", { message: (e as Error).message }));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <ImageIcon size={16} /> {tr("Bagikan poster")}
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
