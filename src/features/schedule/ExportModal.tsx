"use client";

import { serviceLine } from "@/components/duty";
import { POSTER_H, POSTER_W, Poster } from "@/components/Poster";
import { useApp } from "@/components/providers";
import { Select } from "@/components/Select";
import { Button, Modal, cn, inputCls, toast } from "@/components/ui";
import { formatDateLong, formatMonth, monthKey, parseISODate } from "@/lib/dates";
import { locale, tr } from "@/lib/i18n";
import { slotsForService } from "@/lib/scheduling";
import type { Service } from "@/lib/types";
import { openWhatsApp, scheduleToWhatsAppText } from "@/lib/whatsapp";
import { toPng } from "html-to-image";
import { CalendarDays, Copy, Download, ImageIcon, MessageCircle } from "lucide-react";
import { useMemo, useRef, useState } from "react";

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
  const scoped =
    scope === "day"
      ? dayServices
      : scope === "month"
        ? mine.filter((s) => monthKey(s.date) === month)
        : rangeOk
          ? mine.filter((s) => s.date >= from && s.date <= to)
          : [];
  const period =
    scope === "day"
      ? formatDateLong(selected)
      : scope === "month"
        ? monthName(month)
        : from === to
          ? formatDateLong(from)
          : `${dayMon(from)} – ${dayMon(to)} ${to.slice(0, 4)}`;
  const [posterService, setPosterService] = useState<Service | undefined>(
    dayServices.find((s) => s.ministries.includes(ministryIds[0])) ?? monthServices.find((s) => s.ministries.includes(ministryIds[0])),
  );
  const posterRef = useRef<HTMLDivElement>(null);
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
  const scale = 300 / POSTER_W;

  const makePng = async () => {
    const node = posterRef.current!;
    return toPng(node, { width: POSTER_W, height: POSTER_H, pixelRatio: 1, cacheBust: true });
  };

  return (
    <Modal open onClose={onClose} title={tr("Ekspor ke WhatsApp")} wide>
      <div className="grid grid-cols-2 bg-surface rounded-xl p-1 mb-4">
        <button onClick={() => setTab("text")} className={cn("rounded-lg py-1.5 text-sm font-medium", tab === "text" ? "bg-card shadow-sm" : "text-ink-soft")}>
          {tr("Teks rapi")}
        </button>
        <button onClick={() => setTab("poster")} className={cn("rounded-lg py-1.5 text-sm font-medium", tab === "poster" ? "bg-card shadow-sm" : "text-ink-soft")}>
          {tr("Poster foto")}
        </button>
      </div>

      {tab === "text" ? (
        <>
          <div className="flex flex-wrap gap-2 mb-3">
            {(
              [
                ...(dayServices.length ? [["day", tr("Tanggal terpilih")]] : []),
                ["month", tr("Bulan")],
                ["range", tr("Rentang tanggal")],
              ] as [typeof scope, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setScope(k)}
                aria-pressed={scope === k}
                className={cn("rounded-full border px-3 py-1 text-xs", scope === k ? "border-brand bg-brand-soft text-brand" : "border-line")}
              >
                {label}
              </button>
            ))}
          </div>
          {scope === "month" && (
            <div className="mb-3">
              <Select
                value={month}
                ariaLabel={tr("Pilih bulan")}
                onChange={setMonth}
                options={months.map((k) => ({
                  value: k,
                  label: monthName(k),
                  description: tr("{n} ibadah", { n: mine.filter((s) => monthKey(s.date) === k).length }),
                  icon: <CalendarDays size={17} />,
                }))}
              />
            </div>
          )}
          {scope === "range" && (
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
                {rangeOk ? tr("{n} ibadah dalam rentang ini", { n: scoped.length }) : tr("Tanggal akhir harus sesudah tanggal awal")}
              </p>
            </div>
          )}
          <pre className="whitespace-pre-wrap text-[length:calc(12px*var(--fs))] bg-[#e7ffdb] text-[#1f2b1f] rounded-xl p-3 max-h-80 overflow-y-auto font-sans">{text}</pre>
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
          {posterService && (
            <div className="mx-auto overflow-hidden rounded-xl shadow" style={{ width: POSTER_W * scale, height: POSTER_H * scale }}>
              <div style={{ transform: `scale(${scale})`, transformOrigin: "top left" }}>
                <Poster ref={posterRef} service={posterService} ministry={ministry} slots={posterSlots} users={users} churchName={church?.name ?? ""} />
              </div>
            </div>
          )}
          <div className="flex gap-2 mt-4">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const url = await makePng();
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `jadwal-${ministry.id}-${posterService?.date}.png`;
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
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const url = await makePng();
                  const blob = await (await fetch(url)).blob();
                  const file = new File([blob], `jadwal-${ministry.id}.png`, { type: "image/png" });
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
