"use client";

import Link from "next/link";
import { PageHeader, cn } from "@/components/ui";
import { tr } from "@/lib/i18n";

/** Header of the coordinator area: Atur Jadwal with two tabs — the schedule, and the komisi's members & posisi (Peran). */
export function CoordHeader({ tab }: { tab: "jadwal" | "peran" }) {
  const tabs = [
    { id: "jadwal", href: "/koordinator", label: tr("Jadwal") },
    { id: "peran", href: "/roles", label: tr("Anggota & posisi") },
  ] as const;
  return (
    <>
      <PageHeader title={tr("Atur Jadwal")} description={tab === "jadwal" ? tr("Isi siapa melayani di setiap ibadah.") : tr("Atur posisi dan anggota di komisi yang kamu koordinasi.")} />
      <nav className="-mt-2 mb-6 flex gap-6 border-b border-line" aria-label={tr("Atur Jadwal")}>
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={t.href}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 pb-2.5 text-[length:calc(15px*var(--fs))] transition-colors",
              tab === t.id ? "border-brand text-ink font-semibold" : "border-transparent text-ink-soft hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
