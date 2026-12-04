"use client";

import Link from "next/link";
import { useMemo } from "react";
import { CalendarCheck, ChevronRight, Moon } from "lucide-react";
import { useApp } from "@/components/providers";
import { Avatar, Button, Empty, PageHeader, SectionTitle, toast } from "@/components/ui";
import { DateTile, DutyCard, StatusBadge, useMyDuties } from "@/components/duty";
import { acceptSwap, rejectSwap, takeSubstitute } from "@/backend/actions";
import { formatDateLong, formatDateShort, todayISO } from "@/lib/dates";
import { canFill, findConflicts, isAvailableNow, statsFor } from "@/lib/scheduling";
import { ask, celebrate, haptic } from "@/lib/feedback";
import { tr } from "@/lib/i18n";

const VERSES = [
  ["Marilah kepada-Ku, semua yang letih lesu dan berbeban berat, Aku akan memberi kelegaan kepadamu.", "Matius 11:28"],
  ["Apa pun juga yang kamu perbuat, perbuatlah dengan segenap hatimu seperti untuk Tuhan.", "Kolose 3:23"],
  ["Janganlah kita jemu-jemu berbuat baik, karena apabila sudah datang waktunya, kita akan menuai.", "Galatia 6:9"],
  ["Layanilah seorang akan yang lain, sesuai dengan karunia yang telah diperoleh tiap-tiap orang.", "1 Petrus 4:10"],
  ["Tenanglah, dan ketahuilah, bahwa Akulah Allah!", "Mazmur 46:11"],
];

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? tr("Selamat pagi") : h < 15 ? tr("Selamat siang") : h < 19 ? tr("Selamat sore") : tr("Selamat malam");
}

export default function HomePage() {
  const { me, users, services, assignments, ministries } = useApp();
  const { upcoming } = useMyDuties();

  const openRequests = useMemo(() => {
    if (!me) return [];
    const today = todayISO();
    const sById = new Map(services.map((s) => [s.id, s]));
    return assignments
      .filter((a) => a.subRequest && a.userId !== me.id && a.subRequest.requestedBy !== me.id && canFill(me, a.ministryId, a.position))
      .map((a) => ({ a, s: sById.get(a.serviceId)! }))
      .filter(({ s }) => s && s.date >= today)
      .filter(({ a, s }) => findConflicts(me.id, s, services, assignments, a.id).length === 0)
      .sort((x, y) => x.s.date.localeCompare(y.s.date));
  }, [me, services, assignments]);

  // someone asked ME to take over their slot
  const swapRequests = (() => {
    if (!me) return [];
    const today = todayISO();
    const sById = new Map(services.map((s) => [s.id, s]));
    return assignments
      .filter((a) => a.swapRequest?.to === me.id)
      .map((a) => ({ a, s: sById.get(a.serviceId)! }))
      .filter(({ s }) => s && s.date >= today)
      .sort((x, y) => x.s.date.localeCompare(y.s.date));
  })();

  if (!me) return null;
  const stats = statsFor(me.id, services, assignments);
  const available = isAvailableNow(me);
  const pendingLater = upcoming.slice(1).filter((d) => (d.assignment.status ?? "pending") === "pending").length;
  const verse = VERSES[new Date().getDate() % VERSES.length];

  const firstName = me.name.split(" ").slice(0, 2).join(" ");
  const summary = upcoming.length
    ? stats.thisMonth > 0
      ? tr("Kamu melayani {n} kali bulan ini. Terima kasih sudah hadir untuk jemaat.", { n: stats.thisMonth })
      : tr("Jadwal pelayananmu ada di bawah.")
    : tr("Belum ada tugas. Waktunya beristirahat dan beribadah bersama jemaat.");

  const swapSection = (className: string) => (
    <>
      {swapRequests.length > 0 && (
        <section className={className}>
          <SectionTitle>{tr("Permintaan tukar jadwal")}</SectionTitle>
          <ul className="divide-y divide-line">
            {swapRequests.map(({ a, s }) => {
              const from = users.find((u) => u.id === a.swapRequest!.from);
              const m = ministries.find((x) => x.id === a.ministryId);
              const clash = findConflicts(me.id, s, services, assignments, a.id);
              return (
                <li key={a.id} className="py-4">
                  <div className="flex items-start gap-3">
                    <Avatar name={from?.name} src={from?.photoUrl} size={36} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[length:calc(15px*var(--fs))]">
                        <b>{from?.name ?? tr("Seseorang")}</b> {tr("minta kamu menggantikan")}
                      </p>
                      <p className="text-[length:calc(13px*var(--fs))] text-ink-soft">
                        {a.position} · {m?.name} · {formatDateShort(s.date)} {s.time}
                      </p>
                      {a.swapRequest?.reason && <p className="text-[length:calc(13px*var(--fs))] text-ink-soft italic">“{a.swapRequest.reason}”</p>}
                      {clash.length > 0 && (
                        <p className="text-[length:calc(13px*var(--fs))] text-danger-ink mt-0.5">{tr("Kamu sudah bertugas di waktu yang sama.")}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2 mt-3 pl-12">
                    <Button
                      variant="primary"
                      size="sm"
                      className="flex-1"
                      onClick={async () => {
                        if (
                          !(await ask({
                            title: tr("Gantikan sebagai {position}?", {
                              position: a.position,
                            }),
                            message: `${formatDateLong(s.date)} · ${s.title} ${s.time}${clash.length ? tr("\nKamu sudah bertugas di waktu yang sama.") : ""}`,
                            confirmText: tr("Terima"),
                            tone: clash.length ? "warning" : "primary",
                          }))
                        )
                          return;
                        await acceptSwap(a, me, s, users);
                        celebrate(tr("Terima kasih sudah menolong!"));
                      }}
                    >
                      {tr("Terima")}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={async () => {
                        if (
                          !(await ask({
                            title: tr("Tolak permintaan tukar?"),
                            message: tr("{p} akan diminta mencari pengganti lain.", { p: from?.name ?? tr("Dia") }),
                            confirmText: tr("Tolak"),
                            tone: "danger",
                          }))
                        )
                          return;
                        await rejectSwap(a, me, s);
                        haptic("warning");
                        toast(tr("Permintaan ditolak"));
                      }}
                    >
                      {tr("Tolak")}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );

  return (
    <div>
      <PageHeader title={`${greeting()}, ${firstName}`} description={summary} />

      {/* desktop: my schedule on the left, what others need from me + the verse on the right */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-16 xl:gap-24">
        <div>
          {!available && (
            <Link
              href="/ketersediaan"
              className="mb-6 flex items-center gap-2.5 border-l-2 border-warning pl-3 py-1 text-[length:calc(14px*var(--fs))] text-warning-ink"
            >
              <Moon size={16} strokeWidth={1.6} className="shrink-0" />
              <span className="flex-1">
                {tr("Kamu sedang OFF")} · {me.unavailableReason || tr("tidak tersedia")}
                {me.unavailableUntil && ` s/d ${formatDateShort(me.unavailableUntil)}`}
              </span>
              <ChevronRight size={16} className="shrink-0" />
            </Link>
          )}

          {swapSection("mb-8 lg:hidden")}
          <section>
            <SectionTitle>{tr("Tugas berikutnya")}</SectionTitle>
            <div className="pt-4">
              {upcoming[0] ? (
                <DutyCard duty={upcoming[0]} highlight />
              ) : (
                <Empty icon={<CalendarCheck size={22} strokeWidth={1.5} />} title={tr("Belum ada tugas terjadwal")} />
              )}
            </div>
            {pendingLater > 0 && (
              <Link href="/jadwal" className="mt-4 flex items-center gap-2 text-[length:calc(14px*var(--fs))] text-brand font-medium">
                {tr("{n} tugas lain belum kamu konfirmasi", {
                  n: pendingLater,
                })}
                <ChevronRight size={16} />
              </Link>
            )}
          </section>

          {upcoming.length > 1 && (
            <section className="mt-10">
              <SectionTitle
                action={
                  <Link href="/jadwal" className="text-[length:calc(13px*var(--fs))] text-brand font-medium">
                    {tr("Lihat semua")}
                  </Link>
                }
              >
                {tr("Agenda")}
              </SectionTitle>
              <ul className="divide-y divide-line">
                {upcoming.slice(1, 5).map((d) => (
                  <li key={d.assignment.id}>
                    <Link href="/jadwal" className="flex items-center gap-4 py-3.5">
                      <DateTile date={d.service.date} />
                      <div className="flex-1 min-w-0">
                        <p className="text-[length:calc(15px*var(--fs))] font-semibold truncate">{d.assignment.position}</p>
                        <p className="flex items-center gap-1.5 text-[length:calc(13px*var(--fs))] text-ink-soft truncate">
                          <span className="h-2 w-2 rounded-full shrink-0" style={{ background: d.ministry.color }} />
                          {d.ministry.name} · {d.service.title} · {d.service.time}
                        </p>
                      </div>
                      <StatusBadge status={d.assignment.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="mt-10 lg:mt-0 space-y-10">
          {swapSection("hidden lg:block")}
          {openRequests.length > 0 && (
            <section>
              <SectionTitle>{tr("Butuh pengganti")}</SectionTitle>
              <ul className="divide-y divide-line">
                {openRequests.map(({ a, s }) => {
                  const requester = users.find((u) => u.id === (a.subRequest?.requestedBy ?? a.userId));
                  const m = ministries.find((x) => x.id === a.ministryId);
                  return (
                    <li key={a.id} className="py-3.5 flex items-center gap-3">
                      <Avatar name={requester?.name} src={requester?.photoUrl} size={36} />
                      <div className="flex-1 min-w-0">
                        <p className="text-[length:calc(15px*var(--fs))] font-semibold truncate">
                          {a.position} <span className="font-normal text-ink-soft">· {formatDateShort(s.date)}</span>
                        </p>
                        <p className="text-[length:calc(13px*var(--fs))] text-ink-soft truncate">
                          {requester?.name ?? tr("Seseorang")} · {m?.name} · {s.time}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          if (
                            !(await ask({
                              title: tr("Gantikan sebagai {position}?", {
                                position: a.position,
                              }),
                              message: formatDateLong(s.date),
                              confirmText: tr("Saya bisa"),
                            }))
                          )
                            return;
                          await takeSubstitute(a, me, s, users);
                          celebrate(tr("Terima kasih sudah menolong!"));
                        }}
                      >
                        {tr("Saya bisa")}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* a quiet word to close the page */}
          <figure className="border-t border-line pt-8 lg:border-t-0 lg:pt-0">
            <blockquote className="font-display italic text-[length:calc(22px*var(--fs))] leading-snug text-ink">“{tr(verse[0])}”</blockquote>
            <figcaption className="mt-2 text-[length:calc(13px*var(--fs))] text-ink-soft">{tr(verse[1])}</figcaption>
            {stats.thisMonth >= 5 && (
              <p className="mt-5 text-[length:calc(13px*var(--fs))] text-ink-soft">
                {tr("Kamu sudah sering melayani bulan ini. Istirahat juga bagian dari pelayanan.")}{" "}
                <Link href="/ketersediaan" className="text-brand font-medium">
                  {tr("Atur OFF")}
                </Link>
              </p>
            )}
          </figure>
        </aside>
      </div>
    </div>
  );
}
