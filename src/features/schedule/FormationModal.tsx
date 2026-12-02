"use client";

/**
 * "Formasi khusus" of one komisi for one service, from Atur Jadwal (coordinators and admins).
 * Only this service changes; the komisi's normal posisi (Peran / Admin → Komisi) stay as they are.
 */
import { useState } from "react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { useApp } from "@/components/providers";
import { PositionsEditor } from "@/components/PositionsEditor";
import { Button, Modal, toast } from "@/components/ui";
import { assignSlot } from "@/backend/actions";
import { setServicePositions } from "@/backend/church";
import { formatDateLong } from "@/lib/dates";
import { ask, celebrate } from "@/lib/feedback";
import { tr } from "@/lib/i18n";
import { positionsOf } from "@/lib/scheduling";
import type { Ministry, Service } from "@/lib/types";

export function FormationModal({ service, ministry, onClose }: { service: Service; ministry: Ministry; onClose: () => void }) {
  const { assignments, users } = useApp();
  const isCustom = !!service.customPositions?.[ministry.id];
  const [positions, setPositions] = useState<string[]>(positionsOf(service, ministry));
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const typed = draft.trim();
  const final = typed && !positions.some((p) => p.toLowerCase() === typed.toLowerCase()) ? [...positions, typed] : positions;
  const sameAsTemplate = final.length === ministry.positions.length && final.every((p, i) => p === ministry.positions[i]);

  const apply = async (list: string[] | null) => {
    const effective = list ?? ministry.positions;
    // people scheduled in a posisi that no longer exists in this service
    const dropped = assignments.filter((a) => a.serviceId === service.id && a.ministryId === ministry.id && a.userId && !effective.includes(a.position));
    if (dropped.length) {
      const names = dropped.map((a) => `${users.find((u) => u.id === a.userId)?.name ?? "?"} (${a.position})`).join(", ");
      const ok = await ask({
        title: tr("Ubah formasi ibadah ini?"),
        message: tr("{names} akan dikeluarkan dari ibadah ini karena posisinya dihapus, dan diberi notifikasi.", { names }),
        confirmText: tr("Ya, simpan"),
        tone: "warning",
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      await setServicePositions(service, ministry.id, list);
      const next: Service = { ...service, customPositions: { ...(service.customPositions ?? {}) } };
      if (list) next.customPositions![ministry.id] = list;
      else delete next.customPositions![ministry.id];
      for (const a of dropped) {
        await assignSlot({ id: a.id, service: next, ministryId: a.ministryId, position: a.position, userId: null, previousUserId: a.userId });
      }
      celebrate(list ? tr("Formasi khusus disimpan") : tr("Kembali ke posisi biasa"));
      onClose();
    } catch (e) {
      toast(tr("Gagal menyimpan: {message}", { message: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={tr("Formasi {name}", { name: ministry.name })}>
      <p className="text-[length:calc(13px*var(--fs))] text-ink-soft mb-3 flex items-start gap-1.5">
        <SlidersHorizontal size={15} className="shrink-0 mt-0.5 text-brand" />
        <span>
          {tr("Hanya untuk {service} · {date}. Posisi {name} untuk ibadah lain tidak berubah.", {
            service: service.title,
            date: formatDateLong(service.date),
            name: ministry.name,
          })}
        </span>
      </p>
      <PositionsEditor value={positions} onChange={setPositions} original={[]} draft={draft} setDraft={setDraft} />
      <p className="text-[length:calc(12px*var(--fs))] text-ink-soft mt-2">
        {tr("Biasanya: {list}", { list: ministry.positions.join(", ") || "—" })}
      </p>
      <div className="flex gap-2 mt-4">
        {isCustom && (
          <Button variant="secondary" disabled={busy} onClick={() => apply(null)}>
            <RotateCcw size={15} /> {tr("Kembalikan ke biasa")}
          </Button>
        )}
        <Button className="flex-1" disabled={busy || final.length === 0} onClick={() => apply(sameAsTemplate ? null : final)}>
          {tr("Simpan")}
        </Button>
      </div>
      {final.length === 0 && <p className="text-[length:calc(12px*var(--fs))] text-danger-ink mt-2">{tr("Minimal satu posisi.")}</p>}
    </Modal>
  );
}
