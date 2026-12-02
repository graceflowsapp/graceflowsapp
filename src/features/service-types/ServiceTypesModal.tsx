"use client";

/**
 * Admin → Kalender → Jenis ibadah: the church's regular service types ("Umum 1", "Umum 2", "Youth"…).
 * Each type holds the defaults for new services, and members can switch a whole type OFF in Ketersediaan.
 * Existing services are linked once, automatically, by name + session ("Buat & hubungkan otomatis").
 */
import { useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronUp, Layers, Link2, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/components/providers";
import { MinistryPicker } from "@/components/MinistryPicker";
import { Select } from "@/components/Select";
import { Button, Card, Field, Modal, cn, inputCls, toast } from "@/components/ui";
import { applyTypePlan, deleteServiceType, reorderServiceTypes, saveServiceType } from "@/backend/church";
import { todayISO } from "@/lib/dates";
import { ask, celebrate } from "@/lib/feedback";
import { tr } from "@/lib/i18n";
import { WEEKDAYS, planTypesFromServices, typeSchedule } from "@/lib/serviceTypes";
import type { ServiceType } from "@/lib/types";

const newId = () => `type-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;

export function ServiceTypesModal({ onClose }: { onClose: () => void }) {
  const { serviceTypes, services, ministries } = useApp();
  const [editing, setEditing] = useState<ServiceType | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const today = todayISO();

  // services not linked to an existing type yet → offer to create/link types automatically
  const plan = useMemo(() => planTypesFromServices(services, serviceTypes, newId), [services, serviceTypes]);
  const upcomingOf = (id: string) => services.filter((s) => s.typeId === id && s.date >= today).length;

  const runPlan = async () => {
    const names = plan.newTypes.map((t) => `• ${t.name} (${typeSchedule(t)})`).join("\n");
    const ok = await ask({
      title: tr("Buat & hubungkan jenis ibadah?"),
      message:
        (plan.newTypes.length ? tr("Jenis baru:") + "\n" + names + "\n\n" : "") +
        tr("{n} ibadah akan dihubungkan ke jenisnya (berdasarkan nama + sesi). Ibadahnya sendiri tidak berubah.", { n: plan.links.length }),
      confirmText: tr("Ya, buat"),
    });
    if (!ok) return;
    setBusy(true);
    try {
      await applyTypePlan(plan);
      celebrate(tr("{n} ibadah dihubungkan", { n: plan.links.length }));
    } catch (e) {
      toast(tr("Gagal: {message}", { message: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  const move = async (i: number, d: -1 | 1) => {
    const next = [...serviceTypes];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    await reorderServiceTypes(next);
  };

  if (editing) {
    return <TypeForm type={editing === "new" ? undefined : editing} nextOrder={serviceTypes.length + 1} onBack={() => setEditing(null)} onClose={onClose} />;
  }

  return (
    <Modal open onClose={onClose} title={tr("Jenis ibadah")} stableHeight>
      <p className="text-[length:calc(13px*var(--fs))] text-ink-soft mb-3">
        {tr("Ibadah rutin gereja, mis. Umum 1, Umum 2, Youth. Dipakai untuk mengisi data saat membuat ibadah, dan pelayan bisa mematikan (OFF) satu jenis ibadah sekaligus di Ketersediaan.")}
      </p>

      {plan.links.length > 0 && (
        <Card className="p-3 mb-3 border-brand/40 bg-brand-soft/50">
          <p className="text-[length:calc(13px*var(--fs))] font-medium flex items-start gap-1.5">
            <Link2 size={15} className="shrink-0 mt-0.5 text-brand" />
            <span>
              {tr("{n} ibadah belum terhubung ke jenis ibadah.", { n: plan.links.length })}
              {plan.newTypes.length > 0 && <> {tr("Bisa dibuat otomatis dari nama + sesinya ({n} jenis).", { n: plan.newTypes.length })}</>}
            </span>
          </p>
          <Button size="sm" className="mt-2.5" disabled={busy} onClick={runPlan}>
            <Layers size={15} /> {plan.newTypes.length ? tr("Buat & hubungkan otomatis") : tr("Hubungkan otomatis")}
          </Button>
        </Card>
      )}

      {serviceTypes.length === 0 ? (
        <p className="text-[length:calc(14px*var(--fs))] text-ink-soft rounded-xl bg-surface px-3 py-2.5 mb-3">{tr("Belum ada jenis ibadah.")}</p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line mb-3">
          {serviceTypes.map((t, i) => (
            <li key={t.id} className="flex items-center gap-2 pl-3 pr-1.5 py-2">
              <button type="button" onClick={() => setEditing(t)} className="flex-1 min-w-0 text-left py-1">
                <span className="block font-semibold truncate">{t.name}</span>
                <span className="block text-[length:calc(12px*var(--fs))] text-ink-soft truncate">{typeSchedule(t) || "—"}</span>
                <span className="mt-0.5 flex items-center gap-1 text-[length:calc(12px*var(--fs))] text-ink-soft">
                  {t.ministries.map((id) => (
                    <span key={id} className="h-2 w-2 rounded-full" style={{ background: ministries.find((m) => m.id === id)?.color }} />
                  ))}
                  <span className="ml-1">{tr("{n} ibadah mendatang", { n: upcomingOf(t.id) })}</span>
                </span>
              </button>
              {serviceTypes.length > 1 && (
                <span className="flex flex-col">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={tr("Naikkan {name}", { name: t.name })} className="h-8 w-8 grid place-items-center rounded-lg text-brand disabled:opacity-25 hover:bg-brand-soft">
                    <ChevronUp size={16} />
                  </button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === serviceTypes.length - 1} aria-label={tr("Turunkan {name}", { name: t.name })} className="h-8 w-8 grid place-items-center rounded-lg text-brand disabled:opacity-25 hover:bg-brand-soft">
                    <ChevronDown size={16} />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <Button variant="secondary" className="w-full" onClick={() => setEditing("new")}>
        <Plus size={16} /> {tr("Tambah jenis ibadah")}
      </Button>
    </Modal>
  );
}

function TypeForm({ type, nextOrder, onBack, onClose }: { type?: ServiceType; nextOrder: number; onBack: () => void; onClose: () => void }) {
  const { ministries, services } = useApp();
  const [form, setForm] = useState<ServiceType>(
    type ?? {
      id: newId(),
      name: "",
      title: tr("Ibadah Umum"),
      session: tr("Sesi 1"),
      weekday: 0,
      time: "09:00",
      briefingTime: "07:30",
      location: tr("Ruang Ibadah Utama"),
      ministries: ministries.map((m) => m.id),
      order: nextOrder,
    },
  );
  const set = (p: Partial<ServiceType>) => setForm((f) => ({ ...f, ...p }));
  const linked = type ? services.filter((s) => s.typeId === type.id) : [];
  const name = form.name.trim() || [form.title, form.session].filter(Boolean).join(" · ");

  const save = async () => {
    await saveServiceType({ ...form, name });
    celebrate(tr("Jenis ibadah disimpan"));
    onBack();
  };
  const remove = async () => {
    if (!type) return;
    const ok = await ask({
      title: tr("Hapus jenis {name}?", { name: type.name }),
      message: tr("{n} ibadah dengan jenis ini tetap ada, hanya tidak terhubung lagi. Pelayan yang mematikan jenis ini akan bisa dijadwalkan lagi di ibadah tersebut.", { n: linked.length }),
      confirmText: tr("Hapus"),
      tone: "danger",
    });
    if (!ok) return;
    await deleteServiceType(type.id, linked.map((s) => s.id));
    toast(tr("Jenis ibadah dihapus"));
    onBack();
  };

  return (
    <Modal open onClose={onClose} title={type ? tr("Ubah jenis ibadah") : tr("Tambah jenis ibadah")}>
      <button type="button" onClick={onBack} className="mb-3 -ml-1 inline-flex items-center gap-1 text-[length:calc(13px*var(--fs))] font-medium text-brand">
        <ChevronLeft size={16} /> {tr("Semua jenis ibadah")}
      </button>
      <Field label={tr("Nama jenis")} hint={tr("Yang dilihat pelayan di Ketersediaan, mis. Umum 1. Kosongkan untuk memakai nama + sesi.")}>
        <input className={inputCls} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder={[form.title, form.session].filter(Boolean).join(" · ")} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={tr("Nama ibadah")}>
          <input className={inputCls} value={form.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label={tr("Sesi")}>
          <input className={inputCls} value={form.session ?? ""} onChange={(e) => set({ session: e.target.value })} />
        </Field>
      </div>
      <Field label={tr("Hari")}>
        <Select
          value={form.weekday == null ? "" : String(form.weekday)}
          onChange={(v) => set({ weekday: v === "" ? null : Number(v) })}
          ariaLabel={tr("Hari")}
          options={[
            ...WEEKDAYS.map((d, i) => ({ value: String(i), label: `${tr("Setiap")} ${tr(d)}` })),
            { value: "", label: tr("Tidak tentu") },
          ]}
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={tr("Jam ibadah")}>
          <input type="time" className={inputCls} value={form.time} onChange={(e) => set({ time: e.target.value })} />
        </Field>
        <Field label={tr("Doa/briefing")}>
          <input type="time" className={inputCls} value={form.briefingTime ?? ""} onChange={(e) => set({ briefingTime: e.target.value })} />
        </Field>
      </div>
      <Field label={tr("Lokasi / ruangan")}>
        <input className={inputCls} value={form.location ?? ""} onChange={(e) => set({ location: e.target.value })} />
      </Field>
      <div className="mb-3">
        <span className="block text-sm font-medium text-ink-soft mb-2">{tr("Komisi yang bertugas")}</span>
        <MinistryPicker value={form.ministries} onChange={(v) => set({ ministries: v })} />
      </div>
      {type && (
        <p className="text-[length:calc(12px*var(--fs))] text-ink-soft mb-3">
          {tr("Mengubah jenis ini tidak mengubah ibadah yang sudah dibuat ({n}); hanya dipakai untuk ibadah baru.", { n: linked.length })}
        </p>
      )}
      <div className={cn("flex gap-2")}>
        {type && (
          <Button variant="danger" onClick={remove} aria-label={tr("Hapus jenis ibadah")}>
            <Trash2 size={15} />
          </Button>
        )}
        <Button className="flex-1" onClick={save} disabled={!form.title.trim() || !form.time}>
          {tr("Simpan")}
        </Button>
      </div>
    </Modal>
  );
}
