"use client";

/**
 * ViewModel of Atur Jadwal: which komisi (or "Semua komisi"), month, date and view are selected, which services
 * to show, the calendar dots, and which pop-up is open. No layout here.
 */
import { type DayMark } from "@/components/MonthCalendar";
import { useApp, useCoordinatedMinistries } from "@/components/providers";
import { monthKey, todayISO } from "@/lib/dates";
import { tr } from "@/lib/i18n";
import { slotsForService } from "@/lib/scheduling";
import type { Slot } from "@/lib/types";
import { useEffect, useMemo, useRef, useState } from "react";

/** KomisiPicker value for "every komisi I coordinate". */
export const ALL = "__all";

export function useScheduleBoard() {
  const { services, assignments, ministries, users } = useApp();
  const mine = useCoordinatedMinistries();
  const [ministryId, setMinistryId] = useState<string>("");
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [selected, setSelected] = useState<string>(todayISO());
  const [assigning, setAssigning] = useState<Slot | null>(null);
  const [fillScope, setFillScope] = useState<"day" | "month" | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [groupsOpen, setGroupsOpen] = useState(false);

  // opened from a notification: /koordinator?tanggal=YYYY-MM-DD&komisi=<ministryId>
  const deepLink = useRef<{ date: string | null; ministry: string | null } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const date = q.get("tanggal");
    deepLink.current = { date, ministry: q.get("komisi") };
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setSelected(date);
      setCursor({ y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)) - 1 });
      setView("calendar");
    }
  }, []);

  useEffect(() => {
    if (!mine[0]) return;
    // "Semua komisi" only makes sense with 2+ komisi
    if (ministryId === ALL && mine.length > 1) return;
    if (ministryId && ministryId !== ALL && mine.some((m) => m.id === ministryId)) return;
    const wanted = deepLink.current?.ministry;
    setMinistryId(mine.find((m) => m.id === wanted)?.id ?? (mine.length > 1 ? ALL : mine[0].id));
  }, [mine, ministryId]);

  const isAll = ministryId === ALL;
  const ministry = isAll ? undefined : ministries.find((m) => m.id === ministryId);
  // the komisi shown: one, or every komisi this person coordinates
  const idsKey = isAll ? mine.map((m) => m.id).join(",") : ministryId;
  const ids = useMemo(() => (idsKey ? idsKey.split(",") : []), [idsKey]);
  const pickerOptions = useMemo(
    () =>
      mine.length > 1
        ? [{ id: ALL, name: tr("Semua komisi"), color: `conic-gradient(${mine.map((m) => m.color).join(", ")}, ${mine[0].color})` }, ...mine]
        : mine,
    [mine],
  );
  const aMap = useMemo(() => new Map(assignments.map((a) => [a.id, a])), [assignments]);
  const month = `${cursor.y}-${String(cursor.m + 1).padStart(2, "0")}`;
  const monthServices = useMemo(
    () => services.filter((s) => monthKey(s.date) === month && s.ministries.some((id) => ids.includes(id))),
    [services, month, ids],
  );
  const dayServices = monthServices.filter((s) => s.date === selected);

  /** fill ratio per date for calendar dots */
  const dayStatus = useMemo(() => {
    const out = new Map<string, { filled: number; total: number; subs: number }>();
    for (const s of monthServices) {
      const slots = slotsForService(s, ministries, aMap, ids);
      const cur = out.get(s.date) ?? { filled: 0, total: 0, subs: 0 };
      cur.total += slots.length;
      cur.filled += slots.filter((x) => x.assignment?.userId).length;
      cur.subs += slots.filter((x) => x.assignment?.subRequest).length;
      out.set(s.date, cur);
    }
    return out;
  }, [monthServices, ministries, aMap, ids]);

  const marks = useMemo(() => {
    const m = new Map<string, DayMark>();
    for (const [date, st] of dayStatus) {
      const c = st.subs ? "#d59b3c" : st.filled === st.total ? "#27856f" : st.filled === 0 ? "#dc5b5b" : "#d59b3c";
      m.set(date, { dots: [c] });
    }
    return m;
  }, [dayStatus]);

  const upcomingServices = useMemo(
    () => services.filter((s) => s.date >= todayISO() && s.ministries.some((id) => ids.includes(id))).slice(0, 12),
    [services, ids],
  );

  return {
    users, mine, ministryId, setMinistryId, cursor, setCursor, selected, setSelected, assigning,
    setAssigning, fillScope, setFillScope, exportOpen, setExportOpen, view, setView, groupsOpen,
    setGroupsOpen, isAll, ministry, ids, pickerOptions, monthServices, dayServices, marks, upcomingServices,
  };
}
