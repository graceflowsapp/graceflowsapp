/**
 * Jenis ibadah (service types): "Umum 1", "Umum 2", "Youth"… Pure helpers, no Firebase.
 * A type holds the defaults for new services and lets a member switch a whole type OFF (Ketersediaan).
 */
import { parseISODate } from "./dates";
import { tr } from "./i18n";
import type { Service, ServiceType } from "./types";

const norm = (s?: string | null) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** "Ibadah Umum" + "Sesi 1" → the same key however it was typed. */
export function typeKey(title?: string | null, session?: string | null) {
  return `${norm(title)}|${norm(session)}`;
}

/**
 * The type a service belongs to: its own typeId, else the type with the same name + session. Used when saving, so
 * a service Admin creates without picking a type still counts for members who switched that type OFF.
 */
export function matchType(service: Pick<Service, "typeId" | "title" | "session">, types: ServiceType[]): string | null {
  if (service.typeId && types.some((t) => t.id === service.typeId)) return service.typeId;
  const k = typeKey(service.title, service.session);
  return types.find((t) => typeKey(t.title, t.session) === k)?.id ?? null;
}

export const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

/** "Setiap Minggu · 09:00 · Ruang Ibadah Utama" */
export function typeSchedule(t: Pick<ServiceType, "weekday" | "time" | "location">) {
  return [t.weekday != null ? `${tr("Setiap")} ${tr(WEEKDAYS[t.weekday])}` : "", t.time, t.location].filter(Boolean).join(" · ");
}

function mostCommon<T>(values: T[]): T | undefined {
  const count = new Map<T, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  let best: T | undefined;
  let n = 0;
  for (const [v, c] of count) if (c > n) [best, n] = [v, c];
  return best;
}

export interface TypePlan {
  /** types to create (one per name + session that has no type yet) */
  newTypes: ServiceType[];
  /** services to link to a type */
  links: { serviceId: string; typeId: string }[];
}

/**
 * One-time set-up for existing data: every service without a type is grouped by name + session. A group joins an
 * existing type with the same name + session, or becomes a new type whose defaults come from its services
 * (most common day & time; location, briefing and komisi of the latest one).
 */
export function planTypesFromServices(services: Service[], types: ServiceType[], makeId: () => string): TypePlan {
  const byKey = new Map(types.map((t) => [typeKey(t.title, t.session), t]));
  const groups = new Map<string, Service[]>();
  for (const s of services) {
    if (s.typeId && types.some((t) => t.id === s.typeId)) continue;
    const k = typeKey(s.title, s.session);
    const g = groups.get(k);
    if (g) g.push(s);
    else groups.set(k, [s]);
  }
  const newTypes: ServiceType[] = [];
  const links: TypePlan["links"] = [];
  let order = types.reduce((m, t) => Math.max(m, t.order), 0);
  // new types in week order: Sunday first, then by time
  const dayOf = (list: Service[]) => mostCommon(list.map((s) => parseISODate(s.date).getDay())) ?? 7;
  const timeOf = (list: Service[]) => mostCommon(list.map((s) => s.time)) ?? "";
  const ordered = [...groups].sort(([, a], [, b]) => dayOf(a) - dayOf(b) || timeOf(a).localeCompare(timeOf(b)));
  for (const [k, list] of ordered) {
    let t = byKey.get(k);
    if (!t) {
      const latest = [...list].sort((a, b) => b.date.localeCompare(a.date))[0];
      t = {
        id: makeId(),
        name: latest.session ? `${latest.title} · ${latest.session}` : latest.title,
        title: latest.title,
        session: latest.session || "",
        weekday: mostCommon(list.map((s) => parseISODate(s.date).getDay())) ?? null,
        time: mostCommon(list.map((s) => s.time)) ?? latest.time,
        briefingTime: latest.briefingTime || "",
        location: latest.location || "",
        ministries: latest.ministries,
        order: ++order,
      };
      newTypes.push(t);
      byKey.set(k, t);
    }
    for (const s of list) links.push({ serviceId: s.id, typeId: t.id });
  }
  return { newTypes, links };
}
