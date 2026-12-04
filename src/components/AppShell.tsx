"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Bell, CalendarDays, Check, Home, LayoutGrid, LogOut, Plus, ShieldCheck, ToggleRight, User } from "lucide-react";
import { useApp } from "./providers";
import { Avatar, Button, Empty, Modal, cn } from "./ui";
import { HelpChatbot } from "./HelpChatbot";
import { markNotificationsRead } from "@/backend/actions";
import { confirmLogout } from "@/lib/feedback";
import { relativeDay } from "@/lib/dates";
import { showMsg, tr } from "@/lib/i18n";

export function Logo({ className, subtitle }: { className?: string; subtitle?: string }) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png" alt="" width={32} height={32} className="h-8 w-8 rounded-full" />
      <div className="leading-tight">
        <div className="font-bold text-ink text-[length:calc(15px*var(--fs))]">{tr("GraceFlow")}</div>
        <div className="text-[length:calc(10px*var(--fs))] text-ink-soft -mt-0.5 truncate max-w-[160px]">{subtitle ?? tr("Jadwal pelayanan gereja")}</div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { ready, uid, me, demo, notifications, logout, church, churches, switchChurch } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const [showNotif, setShowNotif] = useState(false);

  useEffect(() => {
    if (ready && !uid) router.replace("/login");
    // signed in but not part of any church yet → onboarding (register or join a church)
    else if (ready && uid && churches.length === 0) router.replace("/mulai");
  }, [ready, uid, churches.length, router]);

  if (!ready || !uid || churches.length === 0 || !church) {
    return (
      <div className="min-h-dvh grid place-items-center">
        <div className="h-8 w-8 rounded-full border-2 border-brand border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!me || me.deleted || me.active === false) {
    const others = churches.filter((c) => c.id !== church.id);
    return (
      <div className="min-h-dvh grid place-items-center p-6 text-center">
        <div className="max-w-xs">
          <p className="font-semibold">{!me || me.deleted ? tr("Kamu bukan anggota {name}", { name: church.name }) : tr("Akunmu di {name} dinonaktifkan", { name: church.name })}</p>
          <p className="text-sm text-ink-soft mt-1">{tr("Hubungi admin gereja jika menurutmu ini keliru.")}</p>
          <div className="mt-4 flex flex-col gap-2">
            {others.map((c) => (
              <Button key={c.id} variant="secondary" onClick={() => switchChurch(c.id)}>
                {tr("Buka")} {c.name}
              </Button>
            ))}
            <Link href="/mulai" className="text-sm text-brand font-medium py-2">
              {tr("Gabung / daftarkan gereja lain")}
            </Link>
            <Button variant="ghost" onClick={() => confirmLogout(logout)}>
              {tr("Keluar")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const isCoord =me.role === "superadmin" || (me.role === "coordinator" && me.coordinatorOf.length > 0);
  const nav = [
    { href: "/", label: tr("Beranda"), icon: Home },
    { href: "/jadwal", label: tr("Jadwal"), icon: CalendarDays },
    ...(me.ministries.length > 0 ? [{ href: "/ketersediaan", label: tr("Ketersediaan"), icon: ToggleRight }] : []),
    ...(isCoord ? [{ href: "/koordinator", label: tr("Atur Jadwal"), icon: LayoutGrid }] : []),
    ...(me.role === "superadmin" ? [{ href: "/admin", label: tr("Admin"), icon: ShieldCheck }] : []),
    { href: "/profil", label: tr("Profil"), icon: User },
  ];
  const unread = notifications.filter((n) => !n.read);
  // Peran is a tab inside Atur Jadwal, so both routes light up the same item
  const isActive = (href: string) => (href === "/" ? pathname === "/" : href === "/koordinator" ? pathname.startsWith("/koordinator") || pathname.startsWith("/roles") : pathname.startsWith(href));
  // bottom bar: at most 5 — Profil sits behind the avatar in the top bar
  const tabs: { href: string; label: string; short?: string; icon: typeof Home }[] = nav
    .filter((n) => n.href !== "/profil")
    .map((n) => (n.href === "/koordinator" ? { ...n, short: tr("Atur") } : n));

  return (
    <div className="min-h-dvh md:pl-60">
      {/* Desktop sidebar: quiet text navigation */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-60 flex-col border-r border-line bg-surface px-5 py-6">
        <Logo className="mb-10" subtitle={church.name} />
        <nav className="flex flex-col">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "relative flex items-center gap-3 py-2 text-[length:calc(15px*var(--fs))] transition-colors",
                  active ? "text-ink font-semibold" : "text-ink-soft hover:text-ink",
                )}
              >
                <span className={cn("absolute -left-5 top-1.5 bottom-1.5 w-0.5 rounded-full", active ? "bg-brand" : "bg-transparent")} />
                <Icon size={18} strokeWidth={1.6} /> {label}
              </Link>
            );
          })}
        </nav>
        <div className="-mx-3 mt-6">
          <ChurchSwitcher />
        </div>
        <div className="mt-auto flex items-center gap-2.5">
          <Avatar name={me.name} src={me.photoUrl} size={30} />
          <div className="text-xs min-w-0 flex-1">
            <div className="font-medium truncate">{me.name}</div>
            <div className="text-ink-soft capitalize">{me.role}</div>
          </div>
          <button className="p-1.5 rounded-lg text-ink-soft hover:text-ink" onClick={() => confirmLogout(logout)} aria-label={tr("Keluar")}>
            <LogOut size={16} strokeWidth={1.6} />
          </button>
        </div>
      </aside>

      {/* Top bar: church identity + notifications */}
      <header className="sticky top-0 z-30 bg-surface/95 border-b border-line/70 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto w-full max-w-[1600px] flex items-center justify-between px-4 md:px-8 lg:px-12 xl:px-16 h-14">
          <Logo className="md:invisible" subtitle={church.name} />
          <div className="flex items-center gap-1">
            {demo && <span className="text-[length:calc(10px*var(--fs))] font-semibold uppercase tracking-wide text-warning-ink px-2">{tr("Demo")}</span>}
            <button className="relative p-2 rounded-lg hover:bg-card" onClick={() => setShowNotif(true)} aria-label={tr("Notifikasi")}>
              <Bell size={20} strokeWidth={1.6} />
              {unread.length > 0 && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-danger" aria-label={tr("{n} belum dibaca", { n: unread.length })} />}
            </button>
            <Link href="/profil" className={cn("md:hidden ml-1 rounded-full", pathname.startsWith("/profil") && "ring-2 ring-brand ring-offset-2 ring-offset-surface")} aria-label={tr("Profil")}>
              <Avatar name={me.name} src={me.photoUrl} size={30} />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] px-4 md:px-8 lg:px-12 xl:px-16 pt-6 md:pt-10 pb-[calc(env(safe-area-inset-bottom)+6rem)] md:pb-12">{children}</main>

      {/* Mobile bottom navigation */}
      <nav className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-surface/95 border-t border-line pb-[env(safe-area-inset-bottom)]" aria-label={tr("Menu")}>
        <div className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          {tabs.map(({ href, label, short, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link key={href} href={href} className={cn("flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[length:calc(10.5px*var(--fs))]", active ? "text-ink font-semibold" : "text-ink-soft")}>
                <Icon size={21} strokeWidth={active ? 2 : 1.6} className={active ? "text-brand" : undefined} />
                <span className="truncate max-w-full px-1">{short ?? label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Floating help chatbot (bottom-right) */}
      <HelpChatbot />

      <Modal
        open={showNotif}
        onClose={() => {
          setShowNotif(false);
          if (unread.length) markNotificationsRead(unread.map((n) => n.id));
        }}
        title={tr("Notifikasi")}
      >
        {notifications.length === 0 ? (
          <Empty icon={<Bell size={20} />} title={tr("Belum ada notifikasi")} />
        ) : (
          <ul className="divide-y divide-line -my-2">
            {notifications.slice(0, 40).map((n) => (
              <li key={n.id} className="py-3 flex gap-3">
                <span className={cn("mt-1.5 h-2 w-2 rounded-full shrink-0", n.read ? "bg-transparent" : "bg-brand")} />
                <div>
                  <p className="text-sm font-medium">{showMsg(n.i18n?.title, n.title)}</p>
                  <p className="text-sm text-ink-soft">{showMsg(n.i18n?.body, n.body)}</p>
                  <p className="text-[length:calc(11px*var(--fs))] text-ink-soft mt-1">{relativeDay(n.createdAt.slice(0, 10))}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}

/** Churches I belong to + join/register another. Used in the desktop sidebar and on Profil. */
export function ChurchSwitcher() {
  const { church, churches, switchChurch } = useApp();
  if (!church) return null;
  return (
    <div className="px-3 pt-3">
      <p className="px-1 text-[length:calc(10px*var(--fs))] font-semibold uppercase tracking-wider text-ink-soft mb-1">{tr("Gereja")}</p>
      {churches.map((c) => (
        <button
          key={c.id}
          onClick={() => c.id !== church.id && switchChurch(c.id)}
          className={cn("w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm", c.id === church.id ? "font-semibold" : "text-ink-soft hover:text-ink")}
        >
          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: c.accent ?? "#3d5a80" }} />
          <span className="truncate flex-1">{c.name}</span>
          {c.id === church.id && <Check size={14} className="text-brand" />}
        </button>
      ))}
      <Link href="/mulai" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-brand font-medium">
        <Plus size={14} /> {tr("Gabung / daftarkan gereja")}
      </Link>
    </div>
  );
}
