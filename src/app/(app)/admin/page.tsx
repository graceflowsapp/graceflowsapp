"use client";

import { typeSchedule, matchType } from "@/lib/serviceTypes";
import { ServiceTypesModal } from "@/features/service-types/ServiceTypesModal";
import { MinistryPicker } from "@/components/MinistryPicker";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  GripVertical,
  Copy,
  HeartHandshake,
  LayoutGrid,
  Lock,
  LockOpen,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  SlidersHorizontal,
  Layers,
} from "lucide-react";
import { useApp } from "@/components/providers";
import { PageHeader, Avatar, Badge, Button, Card, Empty, Field, Modal, SectionTitle, cn, inputCls, toast } from "@/components/ui";
import { ServiceLabel, serviceLine } from "@/components/duty";
import { createAccount, deleteAccount, setAccountActive, updateMember } from "@/backend/accounts";
import { createServices, deleteMinistry, deleteService, reorderMinistries, saveMinistry, saveService } from "@/backend/church";
import { assignSlot } from "@/backend/actions";
import { INVITE_DURATIONS, closeInviteCode, inviteIsOpen, inviteLink, openInviteCode, updateChurch } from "@/backend/tenancy";
import { ACCENT_PRESETS } from "@/lib/theme";
import { formatDateLong, formatMonth, monthKey, todayISO, weekdaysInMonth } from "@/lib/dates";
import { isAvailableNow, isSpecial, positionsOf } from "@/lib/scheduling";
import type { Church, Ministry, Role, Service, UserProfile } from "@/lib/types";
import { ask, celebrate } from "@/lib/feedback";
import { authErrorMessage, displayLogin, usernameError } from "@/backend/username";
import { UsernameField } from "@/components/UsernameField";
import { PositionsEditor } from "@/components/PositionsEditor";
import { SortableList } from "@/components/SortableList";
import { locale, tr } from "@/lib/i18n";
import { Select } from "@/components/Select";

/** Access-level options for the styled dropdown (built at render time so they follow the language). */
function roleOptions() {
  return [
    { value: "servant" as Role, label: tr("Servant"), description: tr("Melayani dan melihat jadwalnya sendiri"), icon: <HeartHandshake size={18} /> },
    { value: "coordinator" as Role, label: tr("Coordinator"), description: tr("Mengatur jadwal komisi yang dikoordinasi"), icon: <LayoutGrid size={18} /> },
    {
      value: "superadmin" as Role,
      label: tr("Superadmin"),
      description: tr("Mengelola seluruh gereja: ibadah, pelayan, komisi"),
      icon: <ShieldCheck size={18} />,
    },
  ];
}

const SESSIONS = ["Sesi 1", "Sesi 2", "Sesi 3", "Sesi Pagi", "Sesi Sore"];
const LOCATIONS = ["Ruang Ibadah Utama", "Aula Lt. 2", "Ruang Youth", "Online / Live Streaming"];
const LABELS = ["Perjamuan Kudus", "HUT Gereja", "Natal", "Paskah", "Jumat Agung", "Pentakosta", "Baptisan", "Ibadah Gabungan"];

export default function AdminPage() {
  const { me } = useApp();
  const [tab, setTab] = useState<"calendar" | "servants" | "ministries" | "church">("calendar");
  if (me?.role !== "superadmin") {
    return (
      <Card>
        <Empty icon={<Lock size={20} />} title={tr("Khusus Superadmin")} />
      </Card>
    );
  }
  return (
    <div>
      <PageHeader title={tr("Admin Gereja")} description={tr("Ibadah, pelayan, komisi, dan pengaturan gereja.")} />
      <nav className="-mt-2 mb-6 flex gap-6 border-b border-line overflow-x-auto scrollbar-none" aria-label={tr("Admin Gereja")}>
        {[
          ["calendar", tr("Kalender")],
          ["servants", tr("Pelayan")],
          ["ministries", tr("Komisi")],
          ["church", tr("Gereja")],
        ].map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k as typeof tab)}
            aria-current={tab === k ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 pb-2.5 text-[length:calc(15px*var(--fs))] transition-colors",
              tab === k ? "border-brand text-ink font-semibold" : "border-transparent text-ink-soft hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "calendar" && <CalendarAdmin />}
      {tab === "servants" && <ServantsAdmin />}
      {/* forms read best at a comfortable width, even on a wide screen */}
      {tab === "ministries" && (
        <div className="max-w-3xl">
          <MinistriesAdmin />
        </div>
      )}
      {tab === "church" && (
        <div className="max-w-3xl">
          <ChurchSettings />
        </div>
      )}
    </div>
  );
}

/* ---------------- Calendar ---------------- */

function CalendarAdmin() {
  const { services, ministries, assignments } = useApp();
  const [cursor, setCursor] = useState(() => ({ y: new Date().getFullYear(), m: new Date().getMonth() }));
  const [editing, setEditing] = useState<Service | "new" | null>(null);
  const [bulk, setBulk] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const { serviceTypes } = useApp();
  const unlinked = services.filter((s) => !s.typeId || !serviceTypes.some((t) => t.id === s.typeId)).length;
  const month = `${cursor.y}-${String(cursor.m + 1).padStart(2, "0")}`;
  const list = services.filter((s) => monthKey(s.date) === month);
  const shift = (d: number) => {
    const n = new Date(cursor.y, cursor.m + d, 1);
    setCursor({ y: n.getFullYear(), m: n.getMonth() });
  };

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-12 xl:gap-16 lg:items-start">
      <div className="lg:sticky lg:top-20">
        <div className="flex items-center justify-between mb-3">
          <button className="p-1.5 rounded-lg hover:bg-card" onClick={() => shift(-1)} aria-label={tr("Bulan sebelumnya")}>
            <ChevronLeft size={18} />
          </button>
          <span className="font-semibold capitalize">{formatMonth(cursor.y, cursor.m)}</span>
          <button className="p-1.5 rounded-lg hover:bg-card" onClick={() => shift(1)} aria-label={tr("Bulan berikutnya")}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 mb-4">
          <Button onClick={() => setEditing("new")}>
            <Plus size={16} /> {tr("Tambah ibadah")}
          </Button>
          <Button variant="secondary" onClick={() => setBulk(true)}>
            <CalendarPlus size={16} /> {tr("Buat rutin bulanan")}
          </Button>
        </div>
        <button
          type="button"
          onClick={() => setTypesOpen(true)}
          className="w-full mb-4 flex items-center gap-3 rounded-2xl border border-line bg-card px-3.5 py-3 text-left hover:border-brand transition"
        >
          <span className="h-9 w-9 shrink-0 rounded-xl bg-brand-soft text-brand grid place-items-center">
            <Layers size={18} />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold">{tr("Jenis ibadah")}</span>
            <span className="block text-[length:calc(12px*var(--fs))] text-ink-soft truncate">
              {serviceTypes.length ? serviceTypes.map((t) => t.name).join(", ") : tr("Belum ada — atur jenis ibadah rutin")}
            </span>
          </span>
          {unlinked > 0 && (
            <span className="shrink-0 rounded-full bg-warning-soft text-warning-ink px-2 py-0.5 text-[length:calc(11px*var(--fs))] font-semibold">
              {tr("{n} belum terhubung", { n: unlinked })}
            </span>
          )}
          <ChevronRight size={18} className="shrink-0 text-ink-soft" />
        </button>
        {typesOpen && <ServiceTypesModal onClose={() => setTypesOpen(false)} />}
      </div>
      <div>
        {list.length === 0 ? (
          <Card>
            <Empty
              icon={<CalendarPlus size={20} />}
              title={tr("Belum ada ibadah bulan ini")}
              body={tr("Gunakan “Buat rutin bulanan” untuk membuat ibadah mingguan sekaligus.")}
            />
          </Card>
        ) : (
          <Card className="divide-y divide-line">
            {list.map((s) => {
              const filled = assignments.filter((a) => a.serviceId === s.id && a.userId).length;
              const total = ministries.filter((m) => s.ministries.includes(m.id)).reduce((n, m) => n + positionsOf(s, m).length, 0);
              return (
                <button key={s.id} onClick={() => setEditing(s)} className="w-full text-left px-4 py-3 hover:bg-surface flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium flex items-center gap-1.5">
                      {formatDateLong(s.date)}
                      {isSpecial(s) && <SlidersHorizontal size={13} className="text-brand" aria-label={tr("Formasi khusus")} />}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[length:calc(12px*var(--fs))] text-ink-soft mt-0.5">
                      {serviceLine(s)}
                      {s.location && <span>· {s.location}</span>}
                      {s.typeId && serviceTypes.find((t) => t.id === s.typeId) && (
                        <span className="rounded-full border border-line px-1.5 text-[length:calc(11px*var(--fs))]">
                          {serviceTypes.find((t) => t.id === s.typeId)!.name}
                        </span>
                      )}{" "}
                      <ServiceLabel label={s.label} />
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {s.ministries.map((id) => {
                        const m = ministries.find((x) => x.id === id);
                        return m ? <span key={id} className="h-1.5 w-5 rounded-full" style={{ background: m.color }} title={m.name} /> : null;
                      })}
                    </div>
                  </div>
                  <span className={cn("text-xs font-semibold", filled === total ? "text-success" : "text-warning-ink")}>
                    {filled}/{total}
                  </span>
                  <Pencil size={14} className="text-ink-soft" />
                </button>
              );
            })}
          </Card>
        )}
        {editing && <ServiceModal service={editing === "new" ? undefined : editing} defaultDate={`${month}-01`} onClose={() => setEditing(null)} />}
        {bulk && <BulkModal year={cursor.y} month={cursor.m} onClose={() => setBulk(false)} />}
      </div>
    </div>
  );
}

function ServiceModal({ service, defaultDate, onClose }: { service?: Service; defaultDate: string; onClose: () => void }) {
  const { ministries, assignments, serviceTypes } = useApp();
  const [form, setForm] = useState<Service>(
    service ?? {
      id: "",
      date: defaultDate,
      time: "09:00",
      title: tr("Ibadah Umum"),
      session: tr("Sesi 1"),
      location: tr("Ruang Ibadah Utama"),
      briefingTime: "07:30",
      ministries: ministries.map((m) => m.id),
    },
  );
  const set = (p: Partial<Service>) => setForm((f) => ({ ...f, ...p }));
  // "Formasi khusus" (for special occasions): the line-up may be changed per komisi for THIS service only — here by
  // Admin, or in Atur Jadwal by each komisi's coordinator. The komisi templates are never touched.
  const special = isSpecial(form);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const template = (id: string) => ministries.find((m) => m.id === id)?.positions ?? [];
  const toggleSpecial = (on: boolean) => set({ special: on || undefined, customPositions: on ? form.customPositions : undefined });
  const setMinistries = (ids: string[]) =>
    set({
      ministries: ids,
      // an unticked komisi loses its custom line-up
      ...(form.customPositions ? { customPositions: Object.fromEntries(Object.entries(form.customPositions).filter(([id]) => ids.includes(id))) } : {}),
    });
  const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  /** custom lists incl. a posisi typed but not yet added; only komisi that differ from their template are kept */
  const finalCustom = (): Record<string, string[]> | undefined => {
    if (!special) return undefined;
    const entries = form.ministries
      .map((id): [string, string[]] => {
        const list = form.customPositions?.[id] ?? template(id);
        const typed = (drafts[id] ?? "").trim();
        return [id, typed && !list.some((p) => p.toLowerCase() === typed.toLowerCase()) ? [...list, typed] : list];
      })
      .filter(([id, list]) => !sameList(list, template(id)));
    return entries.length ? Object.fromEntries(entries) : undefined;
  };
  const emptyKomisi = special ? form.ministries.filter((id) => (finalCustom()?.[id] ?? template(id)).length === 0) : [];

  const save = async () => {
    const id = service?.id ?? `svc-${form.date}-${form.time.replace(":", "")}-${Math.random().toString(36).slice(2, 6)}`;
    const next: Service = { ...form, id, special: special || undefined, customPositions: finalCustom() };
    // no type chosen at all, but the name + session match one → link it, so type-OFF members are respected.
    // "Tanpa jenis" picked on purpose (typeId === null) stays a one-off.
    next.typeId = form.typeId === null ? null : matchType(next, serviceTypes);
    const posOf = (mid: string) => next.customPositions?.[mid] ?? template(mid);
    // komisi unticked, or posisi removed from this ibadah: their people would stay scheduled but invisible (and still clash)
    const dropped = service
      ? assignments.filter(
          (a) => a.serviceId === service.id && a.userId && (!next.ministries.includes(a.ministryId) || !posOf(a.ministryId).includes(a.position)),
        )
      : [];
    if (dropped.length) {
      const names = [...new Set(dropped.map((a) => ministries.find((m) => m.id === a.ministryId)?.name ?? a.ministryId))].join(", ");
      const posisiDropped = dropped.some((a) => next.ministries.includes(a.ministryId));
      if (
        !(await ask({
          title: posisiDropped ? tr("Ubah formasi ibadah ini?") : tr("Hapus komisi dari ibadah ini?"),
          message: posisiDropped
            ? tr("{n} pelayan di {names} akan dikeluarkan dari ibadah ini karena komisi atau posisinya dihapus, dan diberi notifikasi.", {
                n: dropped.length,
                names,
              })
            : tr("{n} pelayan dari {names} akan dikeluarkan dari ibadah ini dan diberi notifikasi.", { n: dropped.length, names }),
          confirmText: tr("Ya, simpan"),
          tone: "warning",
        }))
      )
        return;
    }
    await saveService(next);
    for (const a of dropped) {
      await assignSlot({ id: a.id, service: next, ministryId: a.ministryId, position: a.position, userId: null, previousUserId: a.userId });
    }
    celebrate(tr("Ibadah disimpan"));
    onClose();
  };
  const remove = async () => {
    if (
      !service ||
      !(await ask({
        title: tr("Hapus ibadah ini?"),
        message: tr("Seluruh jadwal pelayan di ibadah ini ikut terhapus."),
        confirmText: tr("Hapus"),
        tone: "danger",
      }))
    )
      return;
    await deleteService(
      service.id,
      assignments.filter((a) => a.serviceId === service.id).map((a) => a.id),
    );
    toast(tr("Ibadah dihapus"));
    onClose();
  };

  return (
    <Modal open onClose={onClose} title={service ? tr("Ubah ibadah") : tr("Tambah ibadah")}>
      {serviceTypes.length > 0 && (
        <Field
          label={tr("Jenis ibadah")}
          hint={
            service
              ? tr("Menghubungkan ke jenis lain tidak mengubah isi ibadah ini.")
              : tr("Memilih jenis mengisi nama, sesi, jam, lokasi & komisi dari jenisnya.")
          }
        >
          <Select
            value={form.typeId ?? ""}
            ariaLabel={tr("Jenis ibadah")}
            onChange={(v) => {
              const t = serviceTypes.find((x) => x.id === v);
              if (!t) return set({ typeId: null });
              // a new service takes the type's defaults; an existing one is only linked
              if (service) return set({ typeId: t.id });
              set({
                typeId: t.id,
                title: t.title,
                session: t.session ?? "",
                time: t.time,
                briefingTime: t.briefingTime ?? "",
                location: t.location ?? "",
                ministries: t.ministries,
              });
            }}
            options={[
              ...serviceTypes.map((t) => ({ value: t.id, label: t.name, description: typeSchedule(t), icon: <Layers size={17} /> })),
              { value: "", label: tr("Tanpa jenis (ibadah sekali saja)") },
            ]}
          />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label={tr("Nama ibadah")}>
          <input className={inputCls} value={form.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label={tr("Sesi")}>
          <input
            className={inputCls}
            list="sessions"
            value={form.session ?? ""}
            onChange={(e) => set({ session: e.target.value })}
            placeholder={tr("Sesi 1")}
          />
          <datalist id="sessions">
            {SESSIONS.map((x) => tr(x)).map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </Field>
      </div>
      <Field label={tr("Tanggal")} hint={form.date ? formatDateLong(form.date) : undefined}>
        <input type="date" className={inputCls} value={form.date} onChange={(e) => set({ date: e.target.value })} />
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
        <input
          className={inputCls}
          list="locations"
          value={form.location ?? ""}
          onChange={(e) => set({ location: e.target.value })}
          placeholder={tr("Ruang Ibadah Utama")}
        />
        <datalist id="locations">
          {LOCATIONS.map((x) => tr(x)).map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
      </Field>
      <Field label={tr("Label acara")} hint={tr("Nama acaranya, mis. Natal atau Perjamuan Kudus. Tampil di jadwal semua pelayan & di ekspor WhatsApp.")}>
        <input
          className={inputCls}
          list="labels"
          value={form.label ?? ""}
          onChange={(e) => set({ label: e.target.value })}
          placeholder={tr("mis. Perjamuan Kudus")}
        />
        <datalist id="labels">
          {LABELS.map((x) => tr(x)).map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
      </Field>
      <div className="mb-3">
        <span className="block text-sm font-medium text-ink-soft mb-2">{tr("Komisi yang bertugas")}</span>
        <MinistryPicker value={form.ministries} onChange={setMinistries} />
      </div>
      <div className={cn("mb-3 rounded-2xl border p-3 transition-colors", special ? "border-brand/50 bg-brand-soft/50" : "border-line")}>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-brand)]"
            checked={special}
            onChange={(e) => toggleSpecial(e.target.checked)}
          />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 font-semibold">
              <SlidersHorizontal size={15} className="text-brand" /> {tr("Formasi khusus")}
            </span>
            <span className="block text-[length:calc(12px*var(--fs))] text-ink-soft mt-0.5">
              {tr(
                "Untuk acara khusus seperti Natal atau Paskah: posisi tiap komisi bisa diubah hanya untuk ibadah ini, di sini atau oleh koordinatornya di Atur Jadwal. Ibadah lain tidak berubah. Hanya terlihat oleh koordinator & admin.",
              )}
            </span>
          </span>
        </label>
        {special && (
          <div className="mt-3 space-y-2">
            {form.ministries.length === 0 && <p className="text-[length:calc(13px*var(--fs))] text-ink-soft">{tr("Pilih komisi yang bertugas dulu.")}</p>}
            {ministries
              .filter((m) => form.ministries.includes(m.id))
              .map((m) => (
                <FormationRow
                  key={m.id}
                  ministry={m}
                  value={form.customPositions?.[m.id] ?? m.positions}
                  onChange={(list) => set({ customPositions: { ...(form.customPositions ?? {}), [m.id]: list } })}
                  draft={drafts[m.id] ?? ""}
                  setDraft={(v) => setDrafts((d) => ({ ...d, [m.id]: v }))}
                />
              ))}
          </div>
        )}
      </div>
      <Field label={tr("Catatan")}>
        <textarea className={inputCls} rows={2} value={form.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      <div className="flex gap-2 mt-2">
        {service && (
          <Button variant="danger" onClick={remove} aria-label={tr("Hapus ibadah")}>
            <Trash2 size={15} />
          </Button>
        )}
        <Button className="flex-1" onClick={save} disabled={!form.title || !form.date || !form.ministries.length || emptyKomisi.length > 0}>
          {tr("Simpan")}
        </Button>
      </div>
      {emptyKomisi.length > 0 && (
        <p className="text-[length:calc(12px*var(--fs))] text-danger-ink mt-2">
          {tr("Setiap komisi butuh minimal satu posisi: {names}.", {
            names: emptyKomisi.map((id) => ministries.find((m) => m.id === id)?.name ?? id).join(", "),
          })}
        </p>
      )}
    </Modal>
  );
}

/** One komisi in "Formasi khusus": a summary row that opens the posisi editor for this service only. */
function FormationRow({
  ministry,
  value,
  onChange,
  draft,
  setDraft,
}: {
  ministry: Ministry;
  value: string[];
  onChange: (v: string[]) => void;
  draft: string;
  setDraft: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const same = value.length === ministry.positions.length && value.every((p, i) => p === ministry.positions[i]);
  return (
    <div className="rounded-xl border border-line bg-card">
      <div className="flex items-center gap-1.5 pr-2">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex-1 min-w-0 flex items-center gap-2.5 pl-3 py-2.5 text-left">
          <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: ministry.color }} />
          <span className="flex-1 min-w-0">
            <span className="block font-medium truncate">{ministry.name}</span>
            <span className="block text-[length:calc(12px*var(--fs))] text-ink-soft truncate">
              {tr("{n} posisi", { n: value.length })}
              {same ? ` · ${tr("sama dengan biasanya")}` : ` · ${tr("biasanya {n}", { n: ministry.positions.length })}`}
            </span>
          </span>
          <ChevronDown size={18} className={cn("shrink-0 text-ink-soft transition-transform", open && "rotate-180")} />
        </button>
        {!same && (
          <button
            type="button"
            onClick={() => onChange(ministry.positions)}
            className="shrink-0 text-[length:calc(12px*var(--fs))] font-medium text-brand px-2 py-1 rounded-lg hover:bg-brand-soft"
          >
            {tr("Kembalikan")}
          </button>
        )}
      </div>
      {open && (
        <div className="px-3 pb-3 animate-[gf-drop_.18s_ease-out]">
          {/* original=[]: removing is confirmed once, on Simpan, for people already scheduled */}
          <PositionsEditor value={value} onChange={onChange} original={[]} draft={draft} setDraft={setDraft} />
        </div>
      )}
    </div>
  );
}

function BulkModal({ year, month, onClose }: { year: number; month: number; onClose: () => void }) {
  const { ministries, services, serviceTypes } = useApp();
  const [typeId, setTypeId] = useState<string>("");
  const [weekday, setWeekday] = useState(0);
  const [title, setTitle] = useState(tr("Ibadah Umum"));
  const [time, setTime] = useState("09:00");
  const [briefing, setBriefing] = useState("07:30");
  const [session, setSession] = useState(tr("Sesi 1"));
  const [location, setLocation] = useState(tr("Ruang Ibadah Utama"));
  const [sel, setSel] = useState<string[]>(ministries.map((m) => m.id));
  const [firstLabel, setFirstLabel] = useState(tr("Perjamuan Kudus"));
  const dates = weekdaysInMonth(year, month, weekday);
  const existing = new Set(services.map((s) => `${s.date}|${s.time}`));
  const toCreate = dates.filter((d) => !existing.has(`${d}|${time}`));

  return (
    <Modal open onClose={onClose} title={tr("Ibadah rutin · {p}", { p: formatMonth(year, month) })}>
      {serviceTypes.length > 0 && (
        <Field label={tr("Jenis ibadah")} hint={tr("Memilih jenis mengisi hari, nama, sesi, jam, lokasi & komisi dari jenisnya.")}>
          <Select
            value={typeId}
            ariaLabel={tr("Jenis ibadah")}
            onChange={(v) => {
              setTypeId(v);
              const t = serviceTypes.find((x) => x.id === v);
              if (!t) return;
              if (t.weekday != null) setWeekday(t.weekday);
              setTitle(t.title);
              setSession(t.session ?? "");
              setTime(t.time);
              setBriefing(t.briefingTime ?? "");
              setLocation(t.location ?? "");
              setSel(t.ministries);
            }}
            options={[
              ...serviceTypes.map((t) => ({ value: t.id, label: t.name, description: typeSchedule(t), icon: <Layers size={17} /> })),
              { value: "", label: tr("Tanpa jenis") },
            ]}
          />
        </Field>
      )}
      <Field label={tr("Hari")}>
        <Select
          value={String(weekday)}
          onChange={(v) => setWeekday(Number(v))}
          ariaLabel={tr("Hari")}
          options={[tr("Minggu"), tr("Senin"), tr("Selasa"), tr("Rabu"), tr("Kamis"), tr("Jumat"), tr("Sabtu")].map((d, i) => ({
            value: String(i),
            label: `${tr("Setiap")} ${d}`,
            icon: <CalendarPlus size={17} />,
          }))}
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={tr("Nama ibadah")}>
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={tr("Sesi")}>
          <input className={inputCls} list="sessions-bulk" value={session} onChange={(e) => setSession(e.target.value)} />
          <datalist id="sessions-bulk">
            {SESSIONS.map((x) => tr(x)).map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </Field>
      </div>
      <Field label={tr("Lokasi / ruangan")}>
        <input className={inputCls} list="locations-bulk" value={location} onChange={(e) => setLocation(e.target.value)} />
        <datalist id="locations-bulk">
          {LOCATIONS.map((x) => tr(x)).map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={tr("Jam ibadah")}>
          <input type="time" className={inputCls} value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
        <Field label={tr("Doa/briefing")}>
          <input type="time" className={inputCls} value={briefing} onChange={(e) => setBriefing(e.target.value)} />
        </Field>
      </div>
      <Field label={tr("Label untuk minggu pertama (opsional)")}>
        <input className={inputCls} list="labels-bulk" value={firstLabel} onChange={(e) => setFirstLabel(e.target.value)} />
        <datalist id="labels-bulk">
          {LABELS.map((x) => tr(x)).map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
      </Field>
      <div className="mb-4">
        <span className="block text-sm font-medium text-ink-soft mb-2">{tr("Komisi yang bertugas")}</span>
        <MinistryPicker value={sel} onChange={setSel} />
      </div>
      <p className="text-[length:calc(13px*var(--fs))] text-ink-soft mb-3">
        {tr("Akan dibuat")} <b>{toCreate.length}</b> {tr("ibadah")}
        {dates.length > toCreate.length && tr(" ({p} sudah ada, dilewati)", { p: dates.length - toCreate.length })}.
      </p>
      <Button
        className="w-full"
        disabled={!toCreate.length || !sel.length}
        onClick={async () => {
          if (
            !(await ask({
              title: tr("Buat {n} ibadah?", { n: toCreate.length }),
              message: tr("{title} · {time}, {n} tanggal.", { title, time, n: toCreate.length }),
              confirmText: tr("Buat"),
            }))
          )
            return;
          const items: Service[] = toCreate.map((date) => ({
            id: `svc-${date}-${time.replace(":", "")}-${Math.random().toString(36).slice(2, 6)}`,
            date,
            time,
            title,
            session,
            location,
            briefingTime: briefing,
            ministries: sel,
            label: date === dates[0] ? firstLabel : "",
            typeId: typeId || matchType({ title, session }, serviceTypes),
          }));
          await createServices(items as Service[]);
          celebrate(tr("{n} ibadah dibuat", { n: items.length }));
          onClose();
        }}
      >
        {tr("Buat ibadah")}
      </Button>
    </Modal>
  );
}

/* ---------------- Servants ---------------- */

function ServantsAdmin() {
  const { users, ministries } = useApp();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [adding, setAdding] = useState(false);
  const list = useMemo(
    () =>
      users.filter(
        (u) =>
          (filter === "all" || u.ministries.includes(filter) || (filter === "coord" && u.role !== "servant")) && u.name.toLowerCase().includes(q.toLowerCase()),
      ),
    [users, q, filter],
  );

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-12 xl:gap-16 lg:items-start">
      <div className="lg:sticky lg:top-20">
        <Button className="w-full mb-3" onClick={() => setAdding(true)}>
          <UserPlus size={16} /> {tr("Tambah akun baru")}
        </Button>
        <div className="relative mb-3">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input className={cn(inputCls, "pl-9")} placeholder={tr("Cari pelayan…")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="mb-3">
          <Select
            value={filter}
            onChange={setFilter}
            ariaLabel={tr("Komisi")}
            options={[
              { value: "all", label: tr("Semua"), description: tr("{n} pelayan", { n: users.length }) },
              { value: "coord", label: tr("Koordinator/Admin"), description: tr("{n} pelayan", { n: users.filter((u) => u.role !== "servant").length }) },
              ...ministries.map((m) => ({
                value: m.id,
                label: m.name,
                color: m.color,
                description: tr("{n} pelayan", { n: users.filter((u) => u.ministries.includes(m.id)).length }),
              })),
            ]}
          />
        </div>
      </div>
      <div>
        <SectionTitle>
          {list.length} {tr("pelayan")}
        </SectionTitle>
        <Card className="divide-y divide-line">
          {list.map((u) => (
            <button key={u.id} onClick={() => setEditing(u)} className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-surface">
              <Avatar name={u.name} src={u.photoUrl} size={38} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate flex items-center gap-1.5">
                  {u.name}
                  {u.active === false ? (
                    <Badge className="bg-danger-soft text-danger-ink">{tr("Nonaktif")}</Badge>
                  ) : (
                    !isAvailableNow(u) && <Badge className="bg-surface text-ink-soft">{tr("OFF")}</Badge>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 mt-0.5">
                  {u.role !== "servant" && <Badge className="bg-brand-soft text-brand capitalize">{u.role}</Badge>}
                  {u.ministries.map((id) => {
                    const m = ministries.find((x) => x.id === id);
                    return m ? (
                      <Badge key={id} color={m.color}>
                        {m.name}
                      </Badge>
                    ) : null;
                  })}
                </div>
              </div>
              <Pencil size={14} className="text-ink-soft" />
            </button>
          ))}
        </Card>
        {!list.length && <Empty icon={<Search size={20} />} title={tr("Tidak ditemukan")} />}
      </div>
      {editing && <UserModal user={editing} onClose={() => setEditing(null)} />}
      {adding && <AddAccountModal onClose={() => setAdding(false)} />}
    </div>
  );
}

function UserModal({ user, onClose }: { user: UserProfile; onClose: () => void }) {
  const { ministries, me, assignments, services } = useApp();
  const sDate = (id: string) => services.find((s) => s.id === id)?.date ?? "";
  const isSelf = user.id === me?.id;
  const [form, setForm] = useState<UserProfile>(user);
  const set = (p: Partial<UserProfile>) => setForm((f) => ({ ...f, ...p }));
  const positions = ministries.filter((m) => form.ministries.includes(m.id)).flatMap((m) => m.positions);

  return (
    <Modal open onClose={onClose} title={tr("Kelola pelayan")}>
      <div className="flex items-center gap-3 mb-4">
        <Avatar name={form.name} src={form.photoUrl} size={48} />
        <div className="min-w-0">
          <div className="font-semibold truncate">{form.name}</div>
          <div className="text-xs text-ink-soft truncate">{displayLogin(form)}</div>
        </div>
      </div>
      <Field label={tr("Nama")}>
        <input className={inputCls} value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label={tr("No. WhatsApp")}>
        <input className={inputCls} value={form.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} />
      </Field>
      <Field label={tr("Hak akses")}>
        <Select value={form.role} onChange={(v) => set({ role: v })} options={roleOptions()} disabled={isSelf} ariaLabel={tr("Hak akses")} />
      </Field>
      <div className="mb-3">
        <span className="block text-sm font-medium text-ink-soft mb-2">{tr("Melayani di komisi")}</span>
        <MinistryPicker value={form.ministries} onChange={(v) => set({ ministries: v })} />
      </div>
      {form.role !== "servant" && (
        <div className="mb-3">
          <span className="block text-sm font-medium text-ink-soft mb-2">{tr("Otoritas koordinator (boleh mengatur jadwal)")}</span>
          <MinistryPicker value={form.coordinatorOf} onChange={(v) => set({ coordinatorOf: v })} />
        </div>
      )}
      {positions.length > 0 && (
        <div className="mb-4">
          <span className="block text-sm font-medium text-ink-soft mb-2">{tr("Posisi yang bisa diisi (kosong = semua)")}</span>
          <div className="flex flex-wrap gap-2">
            {[...new Set(positions)].map((p) => {
              const on = form.skills.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => set({ skills: on ? form.skills.filter((x) => x !== p) : [...form.skills, p] })}
                  aria-pressed={on}
                  className={cn(
                    "inline-flex items-center gap-1 min-h-9 rounded-full border px-3.5 py-1.5 text-[length:calc(14px*var(--fs))] font-medium active:scale-[.97] transition",
                    on ? "border-brand bg-brand-soft text-brand" : "border-line text-ink",
                  )}
                >
                  {on && <Check size={14} strokeWidth={3} aria-hidden />}
                  {p}
                </button>
              );
            })}
          </div>
          <p className="text-[length:calc(12px*var(--fs))] text-ink-soft mt-2">
            {tr("Koordinator bisa mengatur posisi per komisi di menu Peran. Pengaturan itu yang dipakai untuk komisinya.")}
          </p>
        </div>
      )}
      <Button
        className="w-full"
        onClick={async () => {
          const { id, ...rest } = form;
          await updateMember(id, rest);
          toast(tr("Data pelayan disimpan"));
          onClose();
        }}
      >
        {tr("Simpan")}
      </Button>
      {!isSelf && (
        <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-line">
          <Button
            variant="secondary"
            onClick={async () => {
              const on = user.active === false;
              if (
                !on &&
                !(await ask({
                  title: tr("Nonaktifkan {name}?", { name: user.name }),
                  message: tr("Ia tidak bisa masuk dan tugas mendatangnya dikosongkan. Bisa diaktifkan lagi kapan saja."),
                  confirmText: tr("Nonaktifkan"),
                  tone: "warning",
                }))
              )
                return;
              await setAccountActive(user, on, assignments, todayISO(), sDate);
              toast(on ? tr("Akun diaktifkan kembali") : tr("Akun dinonaktifkan"));
              onClose();
            }}
          >
            {user.active === false ? tr("Aktifkan") : tr("Nonaktifkan")}
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (
                !(await ask({
                  title: tr("Hapus akun {name}?", { name: user.name }),
                  message: tr("Tugas mendatangnya akan dikosongkan. Tindakan ini tidak bisa dibatalkan."),
                  confirmText: tr("Hapus akun"),
                  tone: "danger",
                }))
              )
                return;
              await deleteAccount(user, assignments, todayISO(), sDate);
              toast(tr("Akun dihapus"));
              onClose();
            }}
          >
            <Trash2 size={15} /> {tr("Hapus")}
          </Button>
        </div>
      )}
    </Modal>
  );
}

function AddAccountModal({ onClose }: { onClose: () => void }) {
  const { demo, church } = useApp();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>("servant");
  const [ministryIds, setMinistryIds] = useState<string[]>([]);
  const [coordOf, setCoordOf] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ name: string; username: string; password: string; phone: string } | null>(null);

  if (created) {
    const text = tr(
      "Halo {p}! Akun GraceFlow {p2} kamu sudah dibuat 🙏\n\nBuka: {origin}/login\nUsername: {username}\nKata sandi: {password}\n\nSetelah masuk, hubungkan emailmu di menu Profil → Akun & login.",
      { p: created.name.split(" ")[0], p2: church?.name ?? "", origin: window.location.origin, username: created.username, password: created.password },
    );
    const wa = created.phone.replace(/\D/g, "").replace(/^0/, "62");
    return (
      <Modal open onClose={onClose} title={tr("Akun berhasil dibuat")}>
        <p className="text-sm text-ink-soft mb-3">
          {tr("Berikan data masuk ini ke")} {created.name}
          {tr(". Emailnya bisa ia hubungkan sendiri nanti di Profil.")}
        </p>
        <div className="rounded-xl bg-brand-soft p-4 space-y-1.5 text-sm">
          <p>
            {tr("Username:")} <b className="font-mono">{created.username}</b>
          </p>
          <p>
            {tr("Kata sandi:")} <b className="font-mono">{created.password}</b>
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-4">
          <Button
            variant="secondary"
            onClick={async () => {
              await navigator.clipboard.writeText(text);
              toast(tr("Data masuk disalin"));
            }}
          >
            <Copy size={15} /> {tr("Salin")}
          </Button>
          <Button variant="whatsapp" onClick={() => window.open(`https://wa.me/${wa}?text=${encodeURIComponent(text)}`, "_blank", "noopener")}>
            <MessageCircle size={15} /> {tr("Kirim via WA")}
          </Button>
        </div>
        <Button variant="ghost" className="w-full mt-2" onClick={onClose}>
          {tr("Selesai")}
        </Button>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title={tr("Tambah akun baru")}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await createAccount(church!.id, {
              name: name.trim(),
              username,
              password,
              phone: phone.trim(),
              role,
              ministries: ministryIds,
              coordinatorOf: coordOf,
            });
            celebrate(tr("Akun {name} dibuat", { name }));
            setCreated({ name: name.trim(), username, password, phone: phone.trim() });
          } catch (err) {
            setError(authErrorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={tr("Nama lengkap")}>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <UsernameField value={username} onChange={setUsername} />
        <Field
          label={tr("Kata sandi awal")}
          hint={demo ? tr("Mode demo: kata sandi tidak dipakai.") : tr("Minimal 6 karakter. Akan ditampilkan setelah akun dibuat untuk diberikan ke pelayan.")}
        >
          <input
            type="text"
            className={inputCls}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            autoComplete="new-password"
          />
        </Field>
        <Field label={tr("No. WhatsApp")}>
          <input className={inputCls} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="08xxxxxxxxxx" />
        </Field>
        <Field label={tr("Hak akses")}>
          <Select value={role} onChange={setRole} options={roleOptions()} ariaLabel={tr("Hak akses")} />
        </Field>
        <div className="mb-3">
          <span className="block text-sm font-medium text-ink-soft mb-2">{tr("Melayani di bidang")}</span>
          <MinistryPicker value={ministryIds} onChange={setMinistryIds} />
        </div>
        {role !== "servant" && (
          <div className="mb-3">
            <span className="block text-sm font-medium text-ink-soft mb-2">{tr("Koordinator untuk bidang")}</span>
            <MinistryPicker value={coordOf} onChange={setCoordOf} />
          </div>
        )}
        {error && <p className="text-sm text-danger-ink mb-3">{error}</p>}
        <Button className="w-full" disabled={busy || !!usernameError(username) || password.length < 6}>
          <UserPlus size={16} /> {tr("Buat akun")}
        </Button>
        <p className="text-[length:calc(12px*var(--fs))] text-ink-soft text-center mt-2">{tr("Pelayan menghubungkan emailnya sendiri nanti di Profil.")}</p>
      </form>
    </Modal>
  );
}

/* ---------------- Ministries ---------------- */

function MinistriesAdmin() {
  const { ministries, users } = useApp();
  const [editing, setEditing] = useState<Ministry | "new" | null>(null);
  /** Reorder mode: a local copy of the list, saved only on "Simpan urutan". */
  const [order, setOrder] = useState<Ministry[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [announce, setAnnounce] = useState("");

  if (order) {
    const changed = order.some((m, i) => m.id !== ministries[i]?.id);
    return (
      <>
        <div className="rounded-2xl bg-brand-soft text-brand px-4 py-3 mb-4 flex items-start gap-3">
          <GripVertical size={20} className="shrink-0 mt-0.5" aria-hidden />
          <p className="text-[length:calc(14px*var(--fs))] leading-snug">
            <b>{tr("Tahan")}</b> {tr("kartu sebentar sampai terangkat, lalu")} <b>{tr("geser")}</b> {tr("ke posisi baru. Bisa juga pakai tombol panah.")}
          </p>
        </div>
        <SortableList
          items={order}
          getKey={(m) => m.id}
          className="space-y-2"
          label={tr("Urutan komisi")}
          onReorder={(next, { item, to }) => {
            setOrder(next);
            setAnnounce(tr("{name} dipindah ke urutan {p}", { name: item.name, p: to + 1 }));
          }}
          renderItem={(m, h) => (
            <Card className={cn("p-3 flex items-center gap-3", h.dragging ? "border-brand" : "")}>
              <GripVertical size={20} className="shrink-0 text-ink-soft" aria-hidden />
              <span className="h-3 w-3 rounded-full shrink-0" style={{ background: m.color }} aria-hidden />
              <div className="flex-1 min-w-0">
                <div className="font-semibold truncate">{m.name}</div>
                <div className="text-[length:calc(12px*var(--fs))] text-ink-soft">
                  {tr("Urutan")} {h.index + 1} · {m.positions.length} {tr("posisi")}
                </div>
              </div>
              <div className="flex gap-1 shrink-0">
                <button
                  type="button"
                  onClick={h.moveUp}
                  disabled={h.isFirst}
                  aria-label={tr("Naikkan {name}", { name: m.name })}
                  className="h-10 w-10 grid place-items-center rounded-xl border border-line bg-card text-ink disabled:opacity-30 active:scale-95"
                >
                  <ChevronUp size={18} />
                </button>
                <button
                  type="button"
                  onClick={h.moveDown}
                  disabled={h.isLast}
                  aria-label={tr("Turunkan {name}", { name: m.name })}
                  className="h-10 w-10 grid place-items-center rounded-xl border border-line bg-card text-ink disabled:opacity-30 active:scale-95"
                >
                  <ChevronDown size={18} />
                </button>
              </div>
            </Card>
          )}
        />
        <p className="sr-only" aria-live="polite">
          {announce}
        </p>
        <div className="sticky bottom-[max(1rem,env(safe-area-inset-bottom))] mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-surface/90 backdrop-blur p-1">
          <Button variant="secondary" onClick={() => setOrder(null)} disabled={saving}>
            {tr("Batal")}
          </Button>
          <Button
            disabled={saving || !changed}
            onClick={async () => {
              setSaving(true);
              try {
                await reorderMinistries(order);
                celebrate(tr("Urutan komisi disimpan"));
                setOrder(null);
              } catch (e) {
                toast(tr("Gagal menyimpan: {message}", { message: (e as Error).message }));
              } finally {
                setSaving(false);
              }
            }}
          >
            <Check size={16} /> {tr("Simpan urutan")}
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="grid grid-cols-[1fr_auto] gap-2 mb-4">
        <Button onClick={() => setEditing("new")}>
          <Plus size={16} /> {tr("Tambah komisi")}
        </Button>
        <Button variant="secondary" onClick={() => setOrder(ministries)} disabled={ministries.length < 2}>
          <ArrowUpDown size={16} /> {tr("Ubah urutan")}
        </Button>
      </div>
      <div className="space-y-2">
        {ministries.map((m) => {
          const members = users.filter((u) => u.ministries.includes(m.id)).length;
          const coords = users.filter((u) => u.role !== "servant" && u.coordinatorOf.includes(m.id) && u.role !== "superadmin");
          return (
            <button key={m.id} className="w-full text-left" onClick={() => setEditing(m)}>
              <Card className="p-4 hover:border-brand">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ background: m.color }} />
                  <span className="font-semibold flex-1">{m.name}</span>
                  <span className="text-xs text-ink-soft">
                    {members} {tr("anggota")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1 mt-2">
                  {m.positions.map((p) => (
                    <Badge key={p}>{p}</Badge>
                  ))}
                </div>
                <div className="text-[length:calc(12px*var(--fs))] text-ink-soft mt-2">
                  {tr("Koordinator:")} {coords.map((c) => c.name).join(", ") || "—"}
                </div>
              </Card>
            </button>
          );
        })}
      </div>
      {editing && <MinistryModal ministry={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function MinistryModal({ ministry, onClose }: { ministry?: Ministry; onClose: () => void }) {
  const { ministries } = useApp();
  const [name, setName] = useState(ministry?.name ?? "");
  const [color, setColor] = useState(ministry?.color ?? "#14a08f");
  const [positions, setPositions] = useState<string[]>(ministry?.positions ?? []);
  const [draft, setDraft] = useState("");
  const typed = draft.trim().replace(/s+/g, " ");
  const finalPositions = typed && !positions.some((p) => p.toLowerCase() === typed.toLowerCase()) ? [...positions, typed] : positions;

  return (
    <Modal open onClose={onClose} title={ministry ? tr("Ubah komisi") : tr("Tambah komisi")}>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Field label={tr("Nama komisi")}>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("mis. Sekolah Minggu")} />
        </Field>
        <Field label={tr("Warna")}>
          <input type="color" className="h-[42px] w-14 rounded-xl border border-line" value={color} onChange={(e) => setColor(e.target.value)} />
        </Field>
      </div>
      <PositionsEditor value={positions} onChange={setPositions} original={ministry?.positions ?? []} draft={draft} setDraft={setDraft} />
      <div className="flex gap-2">
        {ministry && (
          <Button
            variant="danger"
            aria-label={tr("Hapus komisi")}
            onClick={async () => {
              if (
                !(await ask({
                  title: tr("Hapus komisi {name}?", { name: ministry.name }),
                  message: tr("Posisi dan jadwal komisi ini tidak akan tampil lagi."),
                  confirmText: tr("Hapus"),
                  tone: "danger",
                }))
              )
                return;
              await deleteMinistry(ministry.id);
              onClose();
            }}
          >
            <Trash2 size={15} />
          </Button>
        )}
        <Button
          className="flex-1"
          disabled={!name.trim() || finalPositions.length === 0}
          onClick={async () => {
            const id =
              ministry?.id ??
              name
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "");
            const data: Ministry = {
              ...(ministry ?? {}), // keeps the coordinators' groups
              id,
              name: name.trim(),
              color,
              positions: finalPositions,
              order: ministry?.order ?? ministries.length + 1,
            };
            await saveMinistry(data);
            toast(tr("Komisi disimpan"));
            onClose();
          }}
        >
          {tr("Simpan")}
        </Button>
      </div>
    </Modal>
  );
}

/* ---------------- Church settings & invites ---------------- */

/** "4 jam lagi" style countdown for the invite code. */
function timeLeft(ms: number) {
  const min = Math.max(1, Math.ceil(ms / 60_000));
  if (min < 60) return tr("{n} menit lagi", { n: min });
  const h = Math.round(min / 60);
  if (h < 48) return tr("{n} jam lagi", { n: h });
  return tr("{n} hari lagi", { n: Math.round(h / 24) });
}

/**
 * Invite code with a time limit: closed by default, the Admin opens a fresh code for 1 hour / 1 day / 7 days
 * when someone wants to join, and can close it early. firestore.rules enforce the limit.
 */
function InviteCard({ church }: { church: Church }) {
  const [hours, setHours] = useState<number>(24);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // tick so the countdown updates and the card flips to "closed" when the time is up
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const open = inviteIsOpen(church, now);
  const expired = !!church.inviteCode && !open;
  const exp = church.inviteExpiresAtMs ?? null;
  const until = exp ? new Date(exp).toLocaleString(locale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast(done);
    } catch (e) {
      toast(tr("Gagal: {message}", { message: (e as Error).message }));
    } finally {
      setBusy(false);
      setNow(Date.now());
    }
  };

  if (!open) {
    return (
      <Card className="p-4">
        <div className="flex items-start gap-3">
          <span className="h-10 w-10 shrink-0 rounded-xl bg-surface text-ink-soft grid place-items-center">
            <Lock size={18} />
          </span>
          <div className="min-w-0">
            <p className="font-semibold">{expired ? tr("Kode undangan sudah habis waktunya") : tr("Kode undangan sedang ditutup")}</p>
            <p className="text-[length:calc(13px*var(--fs))] text-ink-soft mt-0.5">
              {tr("Buka kode saat ada yang mau bergabung. Kode tertutup otomatis setelah waktunya habis, jadi tidak bisa dipakai orang lain.")}
            </p>
          </div>
        </div>
        <p className="text-xs font-medium text-ink-soft mt-4 mb-2">{tr("Berlaku selama")}</p>
        <div className="grid grid-cols-3 gap-1 bg-surface rounded-xl p-1" role="radiogroup" aria-label={tr("Berlaku selama")}>
          {INVITE_DURATIONS.map((d) => (
            <button
              key={d.hours}
              role="radio"
              aria-checked={hours === d.hours}
              onClick={() => setHours(d.hours)}
              className={cn("rounded-lg py-2 text-sm font-medium transition", hours === d.hours ? "bg-card text-brand shadow-sm" : "text-ink-soft")}
            >
              {tr(d.label)}
            </button>
          ))}
        </div>
        <Button className="w-full mt-3" disabled={busy} onClick={() => run(() => openInviteCode(church, hours), tr("Kode undangan dibuka"))}>
          <LockOpen size={16} /> {tr("Buka kode undangan")}
        </Button>
      </Card>
    );
  }

  const link = inviteLink(church.inviteCode);
  const shareText =
    tr("Halo! Yuk gabung tim pelayanan {name} di GraceFlow 🙏\n\nBuka: {link}\nAtau masukkan kode undangan: *{inviteCode}*", {
      name: church.name,
      link,
      inviteCode: church.inviteCode,
    }) + (exp ? "\n" + tr("Kode berlaku sampai {until}.", { until }) : "");

  return (
    <Card className="p-4">
      <p className="text-[length:calc(13px*var(--fs))] text-ink-soft">
        {tr("Bagikan kode atau link ini. Orang yang bergabung masuk sebagai")} <b>{tr("Servant")}</b>
        {tr("; atur bidang & perannya di tab Pelayan.")}
      </p>
      <div className="mt-3 rounded-xl bg-brand-soft text-brand text-2xl font-bold tracking-[0.3em] text-center py-3 font-mono">{church.inviteCode}</div>
      <p className={cn("mt-2 flex items-center justify-center gap-1.5 text-[length:calc(13px*var(--fs))]", exp ? "text-ink-soft" : "text-warning-ink")}>
        <Clock size={14} className="shrink-0" />
        {exp ? (
          <span>
            {tr("Berlaku sampai {until}", { until })} · <b className="text-ink">{timeLeft(exp - now)}</b>
          </span>
        ) : (
          <span>{tr("Kode lama ini tidak punya batas waktu.")}</span>
        )}
      </p>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <Button
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            toast(tr("Link undangan disalin"));
          }}
        >
          <Copy size={15} /> {tr("Salin link")}
        </Button>
        <Button variant="whatsapp" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener")}>
          <MessageCircle size={15} /> {tr("Kirim via WA")}
        </Button>
      </div>
      <button
        className="mt-3 text-xs text-danger-ink flex items-center gap-1 disabled:opacity-50"
        disabled={busy}
        onClick={async () => {
          if (
            !(await ask({
              title: tr("Tutup kode undangan?"),
              message: tr("Kode ini langsung tidak berlaku. Anggota yang sudah bergabung tidak terpengaruh."),
              confirmText: tr("Tutup kode"),
              tone: "warning",
            }))
          )
            return;
          await run(() => closeInviteCode(church), tr("Kode undangan ditutup"));
        }}
      >
        <Lock size={12} /> {tr("Tutup kode sekarang")}
      </button>
    </Card>
  );
}

function ChurchSettings() {
  const { church, users } = useApp();
  const [name, setName] = useState(church?.name ?? "");
  const [city, setCity] = useState(church?.city ?? "");
  const [busy, setBusy] = useState(false);
  if (!church) return null;

  return (
    <>
      <SectionTitle>{tr("Undang anggota")}</SectionTitle>
      <InviteCard church={church} />

      <SectionTitle>{tr("Profil gereja")}</SectionTitle>
      <Card className="p-4">
        <Field label={tr("Nama gereja")}>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tr("Kota")}>
          <input className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} />
        </Field>
        <Button
          className="w-full"
          disabled={busy || !name.trim()}
          onClick={async () => {
            setBusy(true);
            await updateChurch(church.id, { name: name.trim(), city: city.trim() });
            setBusy(false);
            toast(tr("Profil gereja disimpan"));
          }}
        >
          {tr("Simpan")}
        </Button>
      </Card>

      <SectionTitle>{tr("Warna gereja")}</SectionTitle>
      <Card className="p-4">
        <p className="text-[length:calc(13px*var(--fs))] text-ink-soft mb-3">
          {tr("Warna aksen default untuk semua anggota. Anggota tetap bisa memilih warnanya sendiri di Profil.")}
        </p>
        <div className="flex flex-wrap gap-2.5">
          {ACCENT_PRESETS.map((a) => {
            const selected = (church.accent ?? null) === a.value;
            return (
              <button
                key={a.name}
                title={a.name}
                aria-label={a.name}
                aria-pressed={selected}
                onClick={() => updateChurch(church.id, { accent: a.value })}
                className={cn("h-9 w-9 rounded-full ring-offset-2 ring-offset-card", selected && "ring-2 ring-ink")}
                style={{ background: a.value ?? "#3d5a80" }}
              />
            );
          })}
          <label
            title={tr("Warna kustom")}
            className="relative h-9 w-9 rounded-full overflow-hidden border border-line cursor-pointer"
            style={{ background: "conic-gradient(#ef4444, #f59e0b, #22c55e, #06b6d4, #6366f1, #d946ef, #ef4444)" }}
          >
            <input
              type="color"
              className="absolute inset-0 opacity-0 cursor-pointer"
              value={church.accent ?? "#3d5a80"}
              onChange={(e) => updateChurch(church.id, { accent: e.target.value })}
              aria-label={tr("Warna kustom")}
            />
          </label>
        </div>
      </Card>

      <p className="text-[length:calc(12px*var(--fs))] text-ink-soft mt-4">
        {users.length} {tr("anggota · ID gereja:")} <span className="font-mono">{church.id}</span>
      </p>
    </>
  );
}
