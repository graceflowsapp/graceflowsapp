"use client";

/** View of the pick-a-person pop-up (logic: useAssignSlot). */
import { SearchField } from "@/components/SearchField";
import { Avatar, Badge, Button, Modal, cn } from "@/components/ui";
import { formatDateLong } from "@/lib/dates";
import { ask } from "@/lib/feedback";
import { tr } from "@/lib/i18n";
import type { Slot } from "@/lib/types";
import { Search, UserMinus } from "lucide-react";
import { NoteLines } from "./NoteLines";
import { useAssignSlot } from "./useAssignSlot";

export function AssignModal({ slot, onClose }: { slot: Slot; onClose: () => void }) {
  const {
    users, showAll, setShowAll, searchOpen, setSearchOpen, q, setQ, searching, current, sub, decliner, rows,
    pick,
  } = useAssignSlot(slot, onClose);

  return (
    <Modal open onClose={onClose} title={`${slot.position} · ${slot.service.title}`} stableHeight>
      {/* date + search stay pinned at the top while the list scrolls */}
      <div className="sticky -top-5 z-10 -mx-5 -mt-5 px-5 pt-5 pb-1 bg-card">
      <div className="flex items-start gap-2 mb-3">
        <p className="flex-1 text-[length:calc(13px*var(--fs))] text-ink-soft">{formatDateLong(slot.service.date)} {tr("· diurutkan dari yang tersedia & paling jarang melayani bulan ini.")}</p>
        {!searchOpen && (
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label={tr("Cari anggota {name}", { name: slot.ministry.name })}
            className="h-10 w-10 shrink-0 grid place-items-center rounded-xl border border-line bg-card text-ink hover:border-brand hover:text-brand active:scale-95 transition"
          >
            <Search size={18} />
          </button>
        )}
      </div>
      {searchOpen && (
        <div className="mb-3 animate-[gf-drop_.18s_ease-out]">
          <SearchField
            value={q}
            onChange={setQ}
            autoFocus
            placeholder={tr("Cari di {name}…", { name: slot.ministry.name })}
            onClear={() => {
              setQ("");
              setSearchOpen(false);
            }}
          />
          {searching && <p className="text-[length:calc(12px*var(--fs))] text-ink-soft mt-1.5">{tr("Mencari di semua anggota")} {slot.ministry.name}.</p>}
        </div>
      )}
      </div>
      {sub && !current && (
        <div className="rounded-xl bg-warning-soft text-warning-ink text-[length:calc(13px*var(--fs))] px-3 py-2 mb-3">
          <b>{decliner?.name ?? tr("Pelayan")}</b> {tr("berhalangan")}{sub.reason ? ` (“${sub.reason}”)` : ""} {tr("dan sudah dikeluarkan dari slot ini. Pilih pengganti yang tersedia. Dia akan diminta konfirmasi.")}
        </div>
      )}
      <ul className="space-y-1 -mx-2">
        {rows.map(({ u, load, notes, blockers, free, skilled }) => (
          <li key={u.id}>
            <button
              onClick={async () => {
                if (
                  blockers.length &&
                  u.id !== current &&
                  !(await ask({
                    title: blockers.some((n) => n.kind === "conflict") ? tr("Jadwal bentrok") : tr("{name} sedang tidak tersedia", { name: u.name }),
                    message: tr("{p}\n\nTetap jadwalkan {name}?", { p: blockers.map((n) => "• " + n.text).join("\n"), name: u.name }),
                    confirmText: tr("Tetap jadwalkan"),
                    tone: "warning",
                  }))
                )
                  return;
                // replacing someone who is already scheduled here
                if (
                  current &&
                  u.id !== current &&
                  !blockers.length &&
                  !(await ask({
                    title: tr("Ganti {p}?", { p: users.find((x) => x.id === current)?.name ?? tr("pelayan") }),
                    message: tr("{name} akan menggantikannya sebagai {position}. Keduanya akan diberi notifikasi.", { name: u.name, position: slot.position }),
                    confirmText: tr("Ganti"),
                  }))
                )
                  return;
                pick(u.id);
              }}
              className={cn("w-full flex items-start gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface", u.id === current && "bg-brand-soft")}
            >
              <Avatar name={u.name} src={u.photoUrl} size={36} className={cn(!free && "opacity-60")} />
              <div className="flex-1 min-w-0">
                <div className={cn("text-sm font-medium truncate", !free && "text-ink-soft")}>{u.name}</div>
                <div className="text-[length:calc(11px*var(--fs))] text-ink-soft">
                  {load}{tr("× bulan ini")}{free && <span className="text-success font-medium"> {tr("· Tersedia")}</span>}
                </div>
                <NoteLines notes={notes} />
              </div>
              {u.id === current && <Badge className="bg-brand text-white">{tr("Saat ini")}</Badge>}
              {!skilled && <Badge>{tr("Bukan posisinya")}</Badge>}
            </button>
          </li>
        ))}
        {rows.length === 0 && (
          <p className="text-sm text-ink-soft px-2 py-4">{searching ? tr("Tidak ada anggota {name} bernama “{p}”.", { name: slot.ministry.name, p: q.trim() }) : tr("Belum ada pelayan di komisi ini untuk posisi tersebut.")}</p>
        )}
      </ul>
      <div className="flex gap-2 mt-4">
        <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
          {showAll ? tr("Hanya yang sesuai posisi") : tr("Tampilkan semua anggota komisi")}
        </Button>
        {current && (
          <Button variant="danger" size="sm" className="ml-auto" onClick={async () => {
              if (!(await ask({ title: tr("Kosongkan slot ini?"), message: tr("{p} tidak lagi bertugas sebagai {position} dan akan diberi notifikasi.", { p: users.find((x) => x.id === current)?.name ?? tr("Pelayan"), position: slot.position }), confirmText: tr("Kosongkan"), tone: "danger" }))) return;
              pick(null);
            }}>
            <UserMinus size={14} /> {tr("Kosongkan")}
          </Button>
        )}
      </div>
    </Modal>
  );
}
