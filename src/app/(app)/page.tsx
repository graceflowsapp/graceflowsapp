"use client";

import Link from "next/link";
import { useMemo } from "react";
import { CalendarCheck, ChevronRight, HandHeart, Moon, Repeat2 } from "lucide-react";
import { useApp } from "@/components/providers";
import { Avatar, Button, Card, Empty, SectionTitle, toast } from "@/components/ui";
import { DutyCard, StatusBadge, useMyDuties } from "@/components/duty";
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

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Avatar name={me.name} src={me.photoUrl} size={40} />
        <div className="min-w-0">
          <p className="text-[length:calc(13px*var(--fs))] text-ink-soft leading-tight">{greeting()},</p>
          <h1 className="text-lg font-bold leading-tight truncate">{me.name.split(" ").slice(0, 2).join(" ")}</h1>
        </div>
      </div>

      {!available && (
        <Link href="/ketersediaan" className="press flex items-center gap-2.5 rounded-xl bg-warning-soft text-warning-ink px-3 py-2.5 text-[length:calc(13px*var(--fs))]">
          <Moon size={16} className="shrink-0" />
          <span className="flex-1">
            {tr("Kamu sedang OFF")} · {me.unavailableReason || tr("tidak tersedia")}
            {me.unavailableUntil && ` s/d ${formatDateShort(me.unavailableUntil)}`}
          </span>
          <ChevronRight size={16} className="shrink-0" />
        </Link>
      )}

      {swapRequests.length > 0 && (
        <section>
          <SectionTitle>{tr("Permintaan tukar jadwal")}</SectionTitle>
          <div className="space-y-2">
            {swapRequests.map(({ a, s }) => {
              const from = users.find((u) => u.id === a.swapRequest!.from);
              const m = ministries.find((x) => x.id === a.ministryId);
              const clash = findConflicts(me.id, s, services, assignments, a.id);
              return (
                <Card key={a.id} className="p-3 border-brand/40">
                  <div className="flex items-start gap-3">
                    <Avatar name={from?.name} src={from?.photoUrl} size={34} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm">
                        <b>{from?.name ?? tr("Seseorang")}</b> {tr("minta kamu menggantikan")}
                      </div>
                      <div className="text-[length:calc(12px*var(--fs))] text-ink-soft">
                        {a.position} · {m?.name} · {formatDateShort(s.date)} {s.time}
                      </div>
                      {a.swapRequest?.reason && <div className="text-[length:calc(12px*var(--fs))] text-ink-soft italic">“{a.swapRequest.reason}”</div>}
                      {clash.length > 0 && <div className="text-[length:calc(12px*var(--fs))] text-danger-ink mt-0.5">{tr("Kamu sudah bertugas di waktu yang sama.")}</div>}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        if (!(await ask({ title: tr("Tolak permintaan tukar?"), message: tr("{p} akan diminta mencari pengganti lain.", { p: from?.name ?? tr("Dia") }), confirmText: tr("Tolak"), tone: "danger" }))) return;
                        await rejectSwap(a, me, s);
                        haptic("warning");
                        toast(tr("Permintaan ditolak"));
                      }}
                    >
                      {tr("Tolak")}
                    </Button>
                    <Button
                      variant="success"
                      size="sm"
                      onClick={async () => {
                        if (
                          !(await ask({
                            title: tr("Gantikan sebagai {position}?", { position: a.position }),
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
                      <Repeat2 size={14} /> {tr("Terima")}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <SectionTitle>{tr("Tugas berikutnya")}</SectionTitle>
        {upcoming[0] ? (
          <DutyCard duty={upcoming[0]} highlight />
        ) : (
          <Card>
            <Empty icon={<CalendarCheck size={20} />} title={tr("Belum ada tugas terjadwal")} body={tr("Waktunya istirahat dan menikmati ibadah bersama jemaat.")} />
          </Card>
        )}
        {pendingLater > 0 && (
          <Link href="/jadwal" className="press mt-2 flex items-center gap-2.5 rounded-xl border border-line bg-card px-3 py-2.5 text-[length:calc(13px*var(--fs))]">
            <span className="h-6 min-w-6 px-1 rounded-full bg-warning-soft text-warning-ink grid place-items-center font-bold text-xs">{pendingLater}</span>
            <span className="flex-1">{tr("tugas lain belum kamu konfirmasi")}</span>
            <ChevronRight size={16} className="text-ink-soft" />
          </Link>
        )}
      </section>

      {openRequests.length > 0 && (
        <section>
          <SectionTitle>{tr("Butuh pengganti")}</SectionTitle>
          <Card className="divide-y divide-line">
            {openRequests.map(({ a, s }) => {
              const requester = users.find((u) => u.id === (a.subRequest?.requestedBy ?? a.userId));
              const m = ministries.find((x) => x.id === a.ministryId);
              return (
                <div key={a.id} className="px-3 py-2.5 flex items-center gap-3">
                  <Avatar name={requester?.name} src={requester?.photoUrl} size={34} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">
                      {a.position} <span className="font-normal text-ink-soft">· {formatDateShort(s.date)} {s.time}</span>
                    </div>
                    <div className="text-[length:calc(12px*var(--fs))] text-ink-soft truncate">
                      {requester?.name ?? tr("Seseorang")} · {m?.name}
                      {a.subRequest?.reason && <i> · {a.subRequest.reason}</i>}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={async () => {
                      if (!(await ask({ title: tr("Gantikan sebagai {position}?", { position: a.position }), message: formatDateLong(s.date), confirmText: tr("Saya bisa") }))) return;
                      await takeSubstitute(a, me, s, users);
                      celebrate(tr("Terima kasih sudah menolong!"));
                    }}
                  >
                    {tr("Saya bisa")}
                  </Button>
                </div>
              );
            })}
          </Card>
        </section>
      )}

      {upcoming.length > 1 && (
        <section>
          <SectionTitle action={<Link href="/jadwal" className="text-xs text-brand font-medium">{tr("Lihat semua")}</Link>}>{tr("Berikutnya")}</SectionTitle>
          <Card className="divide-y divide-line">
            {upcoming.slice(1, 4).map((d) => (
              <Link key={d.assignment.id} href="/jadwal" className="press flex items-center gap-3 px-3 py-2.5">
                <div className="w-10 shrink-0 text-center leading-tight">
                  <div className="text-[length:calc(10px*var(--fs))] uppercase text-ink-soft">{formatDateShort(d.service.date).split(",")[0]}</div>
                  <div className="text-base font-bold">{Number(d.service.date.slice(8))}</div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{d.assignment.position}</div>
                  <div className="flex items-center gap-1.5 text-[length:calc(12px*var(--fs))] text-ink-soft truncate">
                    <span className="h-2 w-2 rounded-full shrink-0" style={{ background: d.ministry.color }} />
                    {d.ministry.name} · {d.service.title} · {d.service.time}
                  </div>
                </div>
                <StatusBadge status={d.assignment.status} />
              </Link>
            ))}
          </Card>
        </section>
      )}

      <section>
        <SectionTitle>{tr("Servant care")}</SectionTitle>
        <Card className="p-3.5">
          <div className="flex items-center gap-3">
            <HandHeart size={18} className="text-danger shrink-0" />
            <p className="text-sm flex-1">
              <b>{stats.thisMonth}</b> {tr("tugas bulan ini")}
              <span className="text-ink-soft"> · {stats.thisMonth >= 5 ? tr("istirahat juga penting") : tr("jaga waktu teduhmu")}</span>
            </p>
            {stats.thisMonth >= 5 && (
              <Link href="/ketersediaan" className="text-xs font-medium text-brand shrink-0">
                {tr("Atur OFF")}
              </Link>
            )}
          </div>
          <p className="mt-2.5 pt-2.5 border-t border-line text-[length:calc(13px*var(--fs))] text-ink-soft">
            “{tr(verse[0])}” <span className="font-medium text-ink whitespace-nowrap">{tr(verse[1])}</span>
          </p>
        </Card>
      </section>
    </div>
  );
}
