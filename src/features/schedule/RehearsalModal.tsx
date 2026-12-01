"use client";

import { setRehearsal } from "@/backend/church";
import { Button, Field, Modal, inputCls } from "@/components/ui";
import { celebrate } from "@/lib/feedback";
import { tr } from "@/lib/i18n";
import type { Service } from "@/lib/types";
import { useState } from "react";

export function RehearsalModal({ service, ministryId, onClose }: { service: Service; ministryId: string; onClose: () => void }) {
  const cur = service.rehearsals?.[ministryId];
  const [at, setAt] = useState(cur?.at ?? `${service.date}T19:00`);
  const [place, setPlace] = useState(cur?.place ?? "");
  return (
    <Modal open onClose={onClose} title={tr("Jadwal latihan")}>
      <Field label={tr("Waktu latihan")}>
        <input type="datetime-local" className={inputCls} value={at} onChange={(e) => setAt(e.target.value)} />
      </Field>
      <Field label={tr("Tempat")}>
        <input className={inputCls} value={place} onChange={(e) => setPlace(e.target.value)} placeholder={tr("Ruang Musik")} />
      </Field>
      <div className="flex gap-2">
        {cur && (
          <Button
            variant="danger"
            onClick={async () => {
              await setRehearsal(service, ministryId, null);
              onClose();
            }}
          >
            {tr("Hapus")}
          </Button>
        )}
        <Button
          className="flex-1"
          onClick={async () => {
            await setRehearsal(service, ministryId, { at, place });
            celebrate(tr("Jadwal latihan disimpan"));
            onClose();
          }}
        >
          {tr("Simpan")}
        </Button>
      </div>
    </Modal>
  );
}
