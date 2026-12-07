"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CalendarDays, Camera, ChevronRight, Download, KeyRound, LogOut, Palette, Pencil } from "lucide-react";
import { IOSInstallSteps, useInstall } from "@/components/InstallPrompt";
import { serviceLine, useMyDuties } from "@/components/duty";
import { ThemeSettings } from "@/components/ThemeSettings";
import { AccountLoginSettings } from "@/components/AccountLoginSettings";
import { displayLogin } from "@/backend/username";
import { useApp } from "@/components/providers";
import { confirmLogout } from "@/lib/feedback";
import { Avatar, Badge, Button, Card, Field, Modal, SectionTitle, Toggle, cn, inputCls, toast } from "@/components/ui";
import { disablePush, enablePush, pushState, type PushState } from "@/backend/push";
import { TEXT_SIZES, loadTheme } from "@/lib/theme";
import { LANGS, getLang } from "@/lib/i18n";
import { sendTestNotification, updateProfile } from "@/backend/actions";
import { uploadProfilePhoto } from "@/backend/upload";
import { formatDateShort } from "@/lib/dates";
import { isAvailableNow, rolesFor, statsFor } from "@/lib/scheduling";
import { tr } from "@/lib/i18n";

type Sheet = "account" | "display";
// Switching language re-mounts the whole UI; this brings the Tampilan sheet back open afterwards.
let reopenSheet: Sheet | null = null;

const MODE_LABEL = { light: "Terang", dark: "Gelap", system: "Sistem" } as const;

export default function ProfilePage() {
  const { me, services, assignments, ministries, logout, demo } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(() => {
    const s = reopenSheet;
    reopenSheet = null;
    return s;
  });
  const { upcoming } = useMyDuties();

  if (!me) return null;
  const stats = statsFor(me.id, services, assignments);
  const available = isAvailableNow(me);
  const maxCount = Math.max(1, ...stats.byMinistry.map((b) => b.count));
  // posisi only when someone narrowed them down (Admin globally, or a coordinator per komisi)
  const restricted = me.skills.length > 0 || Object.values(me.positionsByMinistry ?? {}).some((l) => l.length > 0 && !l.includes("*"));
  const myPositions = restricted ? [...new Set(rolesFor(me, ministries).flatMap((g) => g.positions))] : [];

  const onPhoto = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadProfilePhoto(file, me.id);
      await updateProfile(me.id, { photoUrl: url });
      toast(tr("Foto profil diperbarui"));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <Card className="p-5 text-center">
        <div className="relative mx-auto w-fit">
          <Avatar name={me.name} src={me.photoUrl} size={96} className={uploading ? "opacity-50" : ""} />
          <button
            onClick={() => fileRef.current?.click()}
            className="absolute bottom-0 right-0 h-8 w-8 rounded-full bg-brand text-white grid place-items-center border-2 border-card"
            aria-label={tr("Ganti foto")}
          >
            <Camera size={15} />
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
        </div>
        {editing ? (
          <div className="mt-4 text-left">
            <Field label={tr("Nama")}>
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label={tr("No. WhatsApp")} hint={tr("Dipakai rekan setim untuk menghubungimu.")}>
              <input className={inputCls} value={phone} inputMode="tel" placeholder="08xxxxxxxxxx" onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setEditing(false)}>
                {tr("Batal")}
              </Button>
              <Button
                className="flex-1"
                onClick={async () => {
                  await updateProfile(me.id, { name: name.trim() || me.name, phone: phone.trim() });
                  setEditing(false);
                  toast(tr("Profil tersimpan"));
                }}
              >
                {tr("Simpan")}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <h1 className="mt-3 text-lg font-bold">{me.name}</h1>
            <p className="text-sm text-ink-soft">{displayLogin(me)}</p>
            {me.phone && <p className="text-sm text-ink-soft">{me.phone}</p>}
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              <Badge className="bg-brand-soft text-brand capitalize">{me.role}</Badge>
              {me.ministries.map((id) => {
                const m = ministries.find((x) => x.id === id);
                return m ? (
                  <Badge key={id} color={m.color}>
                    {m.name}
                  </Badge>
                ) : null;
              })}
            </div>
            {myPositions.length > 0 && (
              <p className="text-[length:calc(12px*var(--fs))] text-ink-soft mt-2">
                {tr("Posisi:")} {myPositions.join(", ")}
              </p>
            )}
            <Button
              variant="primary"
              size="sm"
              className="mt-3"
              onClick={() => {
                setName(me.name);
                setPhone(me.phone ?? "");
                setEditing(true);
              }}
            >
              <Pencil size={14} /> {tr("Ubah profil")}
            </Button>
          </>
        )}
      </Card>

      <SectionTitle>{tr("Pengaturan")}</SectionTitle>
      <Card className="divide-y divide-line overflow-hidden">
        {!demo && <SettingsRow icon={<KeyRound size={18} />} title={tr("Akun & login")} value={displayLogin(me)} onClick={() => setSheet("account")} />}
        <SettingsRow icon={<Palette size={18} />} title={tr("Tampilan")} value={displaySummary()} onClick={() => setSheet("display")} />
        {!demo && <PushRow />}
      </Card>
      <Modal open={sheet === "account"} onClose={() => setSheet(null)} title={tr("Akun & login")}>
        <AccountLoginSettings bare />
      </Modal>
      <Modal open={sheet === "display"} onClose={() => setSheet(null)} title={tr("Tampilan")}>
        <ThemeSettings bare onBeforeLangChange={() => (reopenSheet = "display")} />
      </Modal>

      <SectionTitle>{tr("Ketersediaan")}</SectionTitle>
      <Link href="/ketersediaan">
        <Card className="p-4 flex items-center gap-3 hover:border-brand">
          <span className={cn("h-2.5 w-2.5 rounded-full shrink-0", available ? "bg-success" : "bg-danger")} />
          <div className="flex-1 text-sm">
            <p className="font-semibold">{available ? tr("ON — Siap melayani") : tr("OFF — {p}", { p: me.unavailableReason || tr("Sedang rehat") })}</p>
            <p className="text-[length:calc(12px*var(--fs))] text-ink-soft">
              {(me.unavailableServices ?? []).length} {tr("ibadah OFF ·")} {(me.disabledPositions ?? []).length} {tr("peran OFF")}
            </p>
          </div>
          <span className="text-xs text-brand font-medium">{tr("Atur →")}</span>
        </Card>
      </Link>

      <SectionTitle>{tr("Statistik pelayanan")}</SectionTitle>
      <div className="grid grid-cols-3 gap-2">
        {[
          [tr("Total"), stats.total],
          [tr("Bulan ini"), stats.thisMonth],
          [tr("Akan datang"), stats.upcoming],
        ].map(([label, value]) => (
          <Card key={label} className="p-3 text-center">
            <div className="text-2xl font-bold">{value}</div>
            <div className="text-[length:calc(11px*var(--fs))] text-ink-soft">{label}</div>
          </Card>
        ))}
      </div>
      <Card className="p-4 mt-2">
        <p className="text-xs font-medium text-ink-soft mb-2">{tr("Konfirmasi kehadiran")}</p>
        <div className="flex h-2.5 rounded-full overflow-hidden bg-surface">
          {stats.total > 0 && (
            <>
              <div className="bg-success" style={{ width: `${(stats.confirmed / stats.total) * 100}%` }} />
              <div className="bg-danger" style={{ width: `${(stats.declined / stats.total) * 100}%` }} />
            </>
          )}
        </div>
        <div className="flex justify-between text-[length:calc(12px*var(--fs))] mt-2">
          <span className="text-success">
            {tr("✓ Hadir")} {stats.confirmed}
          </span>
          <span className="text-danger-ink">
            {tr("✗ Berhalangan")} {stats.declined}
          </span>
          <span className="text-ink-soft">
            {tr("Belum")} {stats.pending}
          </span>
        </div>
      </Card>
      {upcoming[0] && (
        <Link href="/jadwal">
          <Card className="p-4 mt-2 flex items-center gap-3 hover:border-brand">
            <CalendarDays size={18} className="text-brand" />
            <div className="flex-1 text-sm">
              <div className="font-medium">
                {tr("Tugas berikutnya:")} {upcoming[0].assignment.position}
              </div>
              <div className="text-[length:calc(12px*var(--fs))] text-ink-soft">
                {formatDateShort(upcoming[0].service.date)} · {serviceLine(upcoming[0].service)}
              </div>
            </div>
            <span className="text-xs text-brand font-medium">{tr("Kalender →")}</span>
          </Card>
        </Link>
      )}
      {stats.byMinistry.length > 0 && (
        <Card className="p-4 mt-2 space-y-2.5">
          {stats.byMinistry.map(({ ministryId, count }) => {
            const m = ministries.find((x) => x.id === ministryId);
            return (
              <div key={ministryId}>
                <div className="flex justify-between text-[length:calc(13px*var(--fs))] mb-1">
                  <span>{m?.name ?? ministryId}</span>
                  <span className="font-semibold">{count}×</span>
                </div>
                <div className="h-2 rounded-full bg-surface overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${(count / maxCount) * 100}%`, background: m?.color ?? "#0f766e" }} />
                </div>
              </div>
            );
          })}
          {stats.lastServed && (
            <p className="text-[length:calc(12px*var(--fs))] text-ink-soft pt-1">
              {tr("Terakhir melayani:")} {formatDateShort(stats.lastServed)}
            </p>
          )}
        </Card>
      )}

      <InstallCard />

      <Button variant="danger" className="w-full mt-6" onClick={() => confirmLogout(logout)}>
        <LogOut size={16} /> {demo ? tr("Ganti peran (demo)") : tr("Keluar")}
      </Button>
    </div>
  );
}

/** "Gelap · Normal · Indonesia" — current display settings, shown on the Tampilan button. */
function displaySummary() {
  const t = loadTheme();
  const size = TEXT_SIZES.find((x) => x.value === t.textSize)?.label ?? "Normal";
  const lang = LANGS.find((x) => x.value === getLang())?.label ?? "";
  return [tr(MODE_LABEL[t.mode]), tr(size), lang].join(" · ");
}

/** A tappable settings row that opens a sheet. */
function SettingsRow({ icon, title, value, onClick }: { icon: React.ReactNode; title: string; value: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-surface active:bg-surface transition">
      <span className="h-10 w-10 shrink-0 rounded-xl bg-brand-soft text-brand grid place-items-center">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="block text-[length:calc(13px*var(--fs))] text-ink-soft truncate">{value}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-ink-soft" />
    </button>
  );
}

const PUSH_HINT: Record<PushState, string> = {
  unsupported: "Browser ini belum mendukung notifikasi",
  "needs-install": "Di iPhone/iPad: tambahkan GraceFlow ke layar utama dulu",
  blocked: "Diblokir — izinkan notifikasi untuk GraceFlow di pengaturan HP/browser",
  off: "Mati — nyalakan agar HP berbunyi saat kamu dijadwalkan",
  on: "Aktif di perangkat ini",
};

/** Profil → Notifikasi di HP: Web Push for this device (see backend/push.ts). */
function PushRow() {
  const [state, setState] = useState<PushState>("unsupported");
  const [busy, setBusy] = useState(false);
  useEffect(() => setState(pushState()), []);
  const can = state === "on" || state === "off";
  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      const next = on ? await enablePush() : await disablePush();
      setState(next);
      if (on && next === "on") toast(tr("Notifikasi HP aktif"));
      if (on && next === "blocked") toast(tr(PUSH_HINT.blocked));
    } catch (e) {
      toast(tr("Gagal: {message}", { message: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="w-full flex items-center gap-3 px-4 py-3.5">
      <span className="h-10 w-10 shrink-0 rounded-xl bg-brand-soft text-brand grid place-items-center">
        <Bell size={18} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold">{tr("Notifikasi di HP")}</span>
        <span className="block text-[length:calc(13px*var(--fs))] text-ink-soft">{tr(PUSH_HINT[state])}</span>
        {state === "on" && (
          <button
            type="button"
            disabled={busy}
            className="mt-1 text-[length:calc(13px*var(--fs))] font-semibold text-brand hover:underline disabled:opacity-50"
            onClick={async () => {
              setBusy(true);
              try {
                await enablePush(); // make sure this phone's address is registered before testing
                await sendTestNotification();
                toast(tr("Notifikasi tes dikirim — tunggu beberapa detik"));
              } catch (e) {
                toast(tr("Gagal: {message}", { message: (e as Error).message }));
              } finally {
                setBusy(false);
              }
            }}
          >
            {tr("Kirim notifikasi tes")}
          </button>
        )}
      </span>
      {can && (
        <span className={cn("self-start mt-2", busy && "opacity-50 pointer-events-none")}>
          <Toggle checked={state === "on"} onChange={toggle} label={tr("Notifikasi di HP")} />
        </span>
      )}
    </div>
  );
}

/** "Pasang aplikasi" — shown only when the app isn't installed yet and the device can install it. */
function InstallCard() {
  const { available, canPrompt, ios, promptInstall } = useInstall();
  const [showIOS, setShowIOS] = useState(false);
  if (!available) return null;
  return (
    <>
      <Card className="mt-4 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" className="h-10 w-10 rounded-full shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-sm">{tr("Pasang aplikasi")}</div>
          <div className="text-xs text-ink-soft">{tr("Tambahkan GraceFlow ke layar utama HP-mu.")}</div>
        </div>
        <Button
          size="sm"
          onClick={async () => {
            if (canPrompt) {
              if (await promptInstall()) toast(tr("GraceFlow terpasang 🎉"));
            } else if (ios) setShowIOS(true);
          }}
        >
          <Download size={15} /> {tr("Pasang")}
        </Button>
      </Card>
      <IOSInstallSteps open={showIOS} onClose={() => setShowIOS(false)} />
    </>
  );
}
