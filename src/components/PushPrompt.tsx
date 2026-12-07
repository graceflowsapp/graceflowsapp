"use client";

import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { useApp } from "./providers";
import { Button, Modal, toast } from "./ui";
import { enablePush, pushState, pushTurnedOff } from "@/backend/push";
import { tr } from "@/lib/i18n";

const DISMISS_KEY = "graceflow-push-asked";
const DISMISS_DAYS = 7;

/**
 * Asks once, shortly after the app opens, whether to turn on phone notifications.
 * The browser's own permission dialog only appears after the person taps "Nyalakan" (browsers and iPhones
 * require a tap; asking without one is ignored or blocked). "Nanti" asks again after 7 days; switching it off
 * in Profil stops the question for good.
 */
export function PushPrompt() {
  const { uid, demo, church } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (demo || !uid || !church) return;
    if (pushState() !== "off" || pushTurnedOff()) return;
    try {
      if (Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < DISMISS_DAYS * 864e5) return;
    } catch {
      return;
    }
    const t = setTimeout(() => {
      // don't stack on top of the "Pasang GraceFlow" banner; try again next time the app opens
      if (document.documentElement.dataset.installBanner === undefined) setOpen(true);
    }, 3000);
    return () => clearTimeout(t);
  }, [demo, uid, church]);

  const later = () => {
    setOpen(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  };

  const turnOn = async () => {
    setBusy(true);
    try {
      const st = await enablePush();
      if (st === "on") {
        setOpen(false);
        toast(tr("Notifikasi HP aktif"));
      } else if (st === "blocked") {
        setOpen(false);
        toast(tr("Diblokir — izinkan notifikasi untuk GraceFlow di pengaturan HP/browser"));
      } else later();
    } catch (e) {
      toast(tr("Gagal: {message}", { message: (e as Error).message }));
      later();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={later} title={tr("Nyalakan notifikasi?")}>
      <div className="flex flex-col items-center text-center">
        <span className="h-14 w-14 rounded-full bg-brand-soft text-brand grid place-items-center mb-3">
          <BellRing size={26} />
        </span>
        <p className="text-sm text-ink-soft">
          {tr("HP-mu akan berbunyi saat kamu dijadwalkan melayani, ada perubahan jadwal, atau ada yang butuh pengganti.")}
        </p>
        <p className="mt-2 text-xs text-ink-soft">{tr("Bisa dimatikan kapan saja di Profil.")}</p>
      </div>
      <div className="mt-5 flex gap-2">
        <Button variant="secondary" onClick={later} disabled={busy}>
          {tr("Nanti")}
        </Button>
        <Button className="flex-1" onClick={turnOn} disabled={busy}>
          <BellRing size={16} /> {tr("Nyalakan")}
        </Button>
      </div>
    </Modal>
  );
}
