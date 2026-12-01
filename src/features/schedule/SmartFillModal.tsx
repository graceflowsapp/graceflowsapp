"use client";

import { saveAssignments } from "@/backend/actions";
import { useApp } from "@/components/providers";
import { Avatar, Button, Modal, toast } from "@/components/ui";
import { ask, celebrate } from "@/lib/feedback";
import { tr } from "@/lib/i18n";
import { slotsForService, smartFill } from "@/lib/scheduling";
import type { Assignment, Service } from "@/lib/types";
import { Wand2 } from "lucide-react";
import { useState } from "react";

export function SmartFillModal({ scope, targets, ministryIds, label, onClose }: { scope: "day" | "month"; targets: Service[]; ministryIds: string[]; label: string; onClose: () => void }) {
  const { ministries, users, services, assignments } = useApp();
  const [result, setResult] = useState<Assignment[]>(() =>
    smartFill({ targetServices: targets, ministryIds, ministries, users, allServices: services, assignments }),
  );
  const [busy, setBusy] = useState(false);
  const sById = new Map(services.map((s) => [s.id, s]));
  const map = new Map(assignments.map((a) => [a.id, a]));
  const empty = targets.flatMap((s) => slotsForService(s, ministries, map, ministryIds)).filter((x) => !x.assignment?.userId).length;

  return (
    <Modal open onClose={onClose} title={tr("Smart Fill · {label}", { label })}>
      <p className="text-[length:calc(13px*var(--fs))] text-ink-soft mb-3">
        {scope === "month"
          ? tr("Semua slot kosong diisi berdasarkan ketersediaan (status ON), kecocokan posisi, tanpa bentrok, dan pemerataan jumlah tugas bulan ini.")
          : tr("Slot kosong diisi berdasarkan ketersediaan (status ON), kecocokan posisi, tanpa bentrok, dan pemerataan jumlah tugas bulan ini.")}
      </p>
      <div className="rounded-xl bg-surface px-3 py-2 text-sm mb-3">
        <b>{result.length}</b> {tr("dari")} {empty} {tr("slot kosong bisa diisi.")}
        {result.length < empty && <span className="text-warning-ink"> {tr("Sisanya tidak memiliki kandidat yang tersedia.")}</span>}
      </div>
      <ul className="max-h-72 overflow-y-auto divide-y divide-line mb-4">
        {result.map((a) => {
          const u = users.find((x) => x.id === a.userId);
          const s = sById.get(a.serviceId)!;
          return (
            <li key={a.id} className="py-2 flex items-center gap-3 text-sm">
              <Avatar name={u?.name} src={u?.photoUrl} size={30} />
              <div className="flex-1 min-w-0">
                <div className="truncate font-medium">{u?.name}</div>
                <div className="text-[length:calc(11px*var(--fs))] text-ink-soft">
                  {a.position} · {s.date.slice(8)}/{s.date.slice(5, 7)} {s.title}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          onClick={() => setResult(smartFill({ targetServices: targets, ministryIds, ministries, users, allServices: services, assignments }))}
        >
          {tr("Acak ulang")}
        </Button>
        <Button
          className="flex-1"
          disabled={!result.length || busy}
          onClick={async () => {
            if (!(await ask({ title: tr("Terapkan Smart Fill?"), message: tr("{n} slot akan diisi dan setiap pelayan yang dijadwalkan diberi notifikasi.", { n: result.length }), confirmText: tr("Terapkan") }))) return;
            setBusy(true);
            await saveAssignments(result);
            celebrate(tr("{n} slot terisi", { n: result.length }));
            toast(tr("Pelayan sudah diberi notifikasi"));
            onClose();
          }}
        >
          <Wand2 size={16} /> {tr("Terapkan")}
        </Button>
      </div>
    </Modal>
  );
}
