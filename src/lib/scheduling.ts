import type { Assignment, Ministry, Service, Slot, UserProfile } from "./types";
import { formatDateShort, monthKey, nowISO, todayISO } from "./dates";
import { tr } from "@/lib/i18n";

export function assignmentId(serviceId: string, ministryId: string, position: string) {
  return `${serviceId}__${ministryId}__${position.replace(/[\/\s]+/g, "-")}`;
}

export function sortServices(a: Service, b: Service) {
  return (a.date + a.time).localeCompare(b.date + b.time);
}

export function isAvailableOn(user: UserProfile, date: string): boolean {
  if (user.available) return true;
  if (user.unavailableUntil && date > user.unavailableUntil) return true;
  return false;
}

/** Availability for "right now", honouring the auto-expiry date. */
export function isAvailableNow(user: UserProfile): boolean {
  return isAvailableOn(user, todayISO());
}

/** General season status + the per-service OFF switch from the Ketersediaan page. */
export function isAvailableForService(user: UserProfile, service: Service): boolean {
  return isAvailableOn(user, service.date) && !(user.unavailableServices ?? []).includes(service.id) && !isTypeOff(user, service);
}

/** This person switched OFF the whole jenis ibadah of this service (Ketersediaan → Jenis ibadah). */
export function isTypeOff(user: UserProfile, service: Pick<Service, "typeId">): boolean {
  return !!service.typeId && (user.unavailableTypes ?? []).includes(service.typeId);
}

export function positionKey(ministryId: string, position: string) {
  return `${ministryId}:${position}`;
}

/** Role switched ON on the Ketersediaan page (default ON). */
export function isPositionOn(user: UserProfile, ministryId: string, position: string) {
  return !(user.disabledPositions ?? []).includes(positionKey(ministryId, position));
}

/** Stored in positionsByMinistry when the coordinator picked every posisi (also covers posisi added later). */
export const ALL_POSITIONS = "*";

/**
 * Posisi this person may fill in one komisi; null = all of them.
 * The komisi's own setting (positionsByMinistry, set by its coordinator) wins over the global `skills` (set by Admin).
 */
export function positionsFor(user: UserProfile, ministryId: string): string[] | null {
  const own = user.positionsByMinistry?.[ministryId];
  if (own?.includes(ALL_POSITIONS)) return null;
  if (own?.length) return own;
  return user.skills.length ? user.skills : null;
}

/** Roles this person can serve in, grouped by ministry. */
export function rolesFor(user: UserProfile, ministries: Ministry[]) {
  return ministries
    .filter((m) => user.ministries.includes(m.id))
    .map((m) => {
      const allowed = positionsFor(user, m.id);
      return { ministry: m, positions: m.positions.filter((p) => !allowed || allowed.includes(p)) };
    })
    .filter((g) => g.positions.length > 0);
}

/** Does this service have a "formasi khusus" for at least one komisi? */
export function hasFormation(service: Pick<Service, "customPositions">) {
  return Object.keys(service.customPositions ?? {}).length > 0;
}

/** Special-occasion service ("Ibadah khusus"): its line-up may be changed per komisi. */
export function isSpecial(service: Pick<Service, "special" | "customPositions">) {
  return !!service.special || hasFormation(service);
}

/** Posisi of a komisi in one service: the service's own "formasi khusus", else the komisi template. */
export function positionsOf(service: Pick<Service, "customPositions">, ministry: Ministry): string[] {
  return service.customPositions?.[ministry.id] ?? ministry.positions;
}

export function slotsForService(
  service: Service,
  ministries: Ministry[],
  assignmentMap: Map<string, Assignment>,
  onlyMinistries?: string[],
): Slot[] {
  const out: Slot[] = [];
  const ordered = [...ministries].sort((a, b) => a.order - b.order);
  for (const m of ordered) {
    if (!service.ministries.includes(m.id)) continue;
    if (onlyMinistries && !onlyMinistries.includes(m.id)) continue;
    for (const position of positionsOf(service, m)) {
      const id = assignmentId(service.id, m.id, position);
      out.push({ service, ministry: m, position, assignmentId: id, assignment: assignmentMap.get(id) });
    }
  }
  return out;
}

export function isActive(user: UserProfile) {
  return user.active !== false;
}

/** "Singer 3" → "singer": a posisi name without its number. */
const baseName = (p: string) => p.trim().replace(/\s*\d+$/, "").toLowerCase();

/**
 * Can this person serve in `position` of a komisi?
 * `template` = the komisi's normal posisi. A posisi that only exists in a service's "formasi khusus" (e.g. "Singer 3")
 * counts as the same posisi without its number, so people allowed "Singer 1" / "Singer" are offered for it too.
 */
export function canFill(user: UserProfile, ministryId: string, position: string, template?: string[]) {
  const allowed = positionsFor(user, ministryId);
  const extra = !!template && !template.includes(position);
  const skilled = !allowed || allowed.includes(position) || (extra && allowed.some((a) => baseName(a) === baseName(position)));
  return isActive(user) && user.ministries.includes(ministryId) && skilled && isPositionOn(user, ministryId, position);
}

/**
 * Assignments that clash with putting `userId` into `service`:
 * same service (double role) or another service on the same date & time.
 */
export function findConflicts(
  userId: string,
  service: Service,
  services: Service[],
  assignments: Assignment[],
  ignoreAssignmentId?: string,
): { assignment: Assignment; service: Service }[] {
  const byId = new Map(services.map((s) => [s.id, s]));
  const out: { assignment: Assignment; service: Service }[] = [];
  for (const a of assignments) {
    if (a.userId !== userId || a.id === ignoreAssignmentId) continue;
    const s = byId.get(a.serviceId);
    if (!s) continue;
    if (s.id === service.id || (s.date === service.date && s.time === service.time)) {
      out.push({ assignment: a, service: s });
    }
  }
  return out;
}

export interface SmartFillInput {
  targetServices: Service[];
  ministryIds: string[];
  ministries: Ministry[];
  users: UserProfile[];
  allServices: Service[];
  assignments: Assignment[];
}

/**
 * Fill empty slots fairly:
 *  1. only people in that ministry, who can play that position and are available on that date
 *  2. never twice in the same service or at the same date & time (no bentrok)
 *  3. prefer whoever has served the least this month, then whoever served longest ago
 */
export function smartFill(input: SmartFillInput): Assignment[] {
  const { targetServices, ministryIds, ministries, users, allServices, assignments } = input;
  const serviceById = new Map(allServices.map((s) => [s.id, s]));
  const working = [...assignments];
  const map = new Map(working.map((a) => [a.id, a]));
  const created: Assignment[] = [];

  const loadFor = (userId: string, month: string) =>
    working.filter((a) => a.userId === userId && monthKey(serviceById.get(a.serviceId)?.date ?? "") === month).length;

  const lastServed = (userId: string, before: string) => {
    let last = "";
    for (const a of working) {
      if (a.userId !== userId) continue;
      const d = serviceById.get(a.serviceId)?.date ?? "";
      if (d < before && d > last) last = d;
    }
    return last;
  };

  for (const service of [...targetServices].sort(sortServices)) {
    const slots = slotsForService(service, ministries, map, ministryIds).filter((s) => !s.assignment?.userId);
    for (const slot of slots) {
      const month = monthKey(service.date);
      const candidates = users
        .filter((u) => canFill(u, slot.ministry.id, slot.position, slot.ministry.positions))
        .filter((u) => isAvailableForService(u, service))
        .filter((u) => !declinedService(u.id, service.id, working))
        .filter((u) => findConflicts(u.id, service, allServices, working).length === 0)
        .map((u) => ({ u, load: loadFor(u.id, month), last: lastServed(u.id, service.date), r: Math.random() }))
        .sort((a, b) => a.load - b.load || a.last.localeCompare(b.last) || a.r - b.r);

      const pick = candidates[0]?.u;
      if (!pick) continue;
      const a: Assignment = {
        id: slot.assignmentId,
        serviceId: service.id,
        ministryId: slot.ministry.id,
        position: slot.position,
        userId: pick.id,
        status: "pending",
        subRequest: null,
        updatedAt: nowISO(),
      };
      const existingIdx = working.findIndex((w) => w.id === a.id);
      if (existingIdx >= 0) working[existingIdx] = a;
      else working.push(a);
      map.set(a.id, a);
      created.push(a);
    }
  }
  return created;
}

export interface UserStats {
  total: number;
  past: number;
  upcoming: number;
  thisMonth: number;
  byMinistry: { ministryId: string; count: number }[];
  lastServed?: string;
  confirmed: number;
  declined: number;
  pending: number;
}

export function statsFor(userId: string, services: Service[], assignments: Assignment[]): UserStats {
  const byId = new Map(services.map((s) => [s.id, s]));
  const today = todayISO();
  const month = monthKey(today);
  const mine = assignments.filter((a) => a.userId === userId && byId.has(a.serviceId));
  const counts = new Map<string, number>();
  let past = 0;
  let thisMonth = 0;
  let lastServed: string | undefined;
  let confirmed = 0;
  let declined = 0;
  for (const a of mine) {
    if (a.status === "confirmed") confirmed++;
    if (a.status === "declined") declined++;
    const d = byId.get(a.serviceId)!.date;
    if (d < today) {
      past++;
      if (!lastServed || d > lastServed) lastServed = d;
    }
    if (monthKey(d) === month) thisMonth++;
    counts.set(a.ministryId, (counts.get(a.ministryId) ?? 0) + 1);
  }
  return {
    total: mine.length,
    past,
    upcoming: mine.length - past,
    thisMonth,
    byMinistry: [...counts.entries()].map(([ministryId, count]) => ({ ministryId, count })).sort((a, b) => b.count - a.count),
    lastServed,
    confirmed,
    declined,
    pending: mine.length - confirmed - declined,
  };
}

/** True when this person answered "Berhalangan" for any slot of this service (they were taken off it). */
export function declinedService(userId: string, serviceId: string, assignments: Assignment[]) {
  return assignments.some((a) => a.serviceId === serviceId && a.subRequest?.requestedBy === userId);
}

export type NoteKind = "conflict" | "off" | "declined" | "info";
export interface AvailabilityNote {
  kind: NoteKind;
  text: string;
}

/**
 * Why someone may not be a good pick for `service`, in words for the coordinator:
 * where they're already booked, why they're OFF, or that they declined this service.
 */
export function availabilityNotes(
  user: UserProfile,
  service: Service,
  ctx: {
    services: Service[];
    assignments: Assignment[];
    ministries: Ministry[];
    ignoreAssignmentId?: string;
    /** Slots being re-filled right now (e.g. by "Isi dengan grup"): sitting in one of them isn't a clash. */
    ignoreAssignmentIds?: string[];
    ministryId?: string;
    position?: string;
  },
): AvailabilityNote[] {
  const notes: AvailabilityNote[] = [];
  const mName = (id: string) => ctx.ministries.find((m) => m.id === id)?.name ?? id;
  const sById = new Map(ctx.services.map((x) => [x.id, x]));

  // declined (this service)
  const declined = ctx.assignments.find((a) => a.serviceId === service.id && a.subRequest?.requestedBy === user.id);
  if (declined) {
    notes.push({ kind: "declined", text: tr("Berhalangan untuk ibadah ini{p}", { p: declined.subRequest?.reason ? `: “${declined.subRequest.reason}”` : "" }) });
  }

  // already booked at the same time / in the same service
  for (const { assignment: a, service: s } of findConflicts(user.id, service, ctx.services, ctx.assignments, ctx.ignoreAssignmentId)) {
    if (ctx.ignoreAssignmentIds?.includes(a.id)) continue;
    notes.push({
      kind: "conflict",
      text: s.id === service.id ? tr("Sudah bertugas di ibadah ini: {position} ({p})", { position: a.position, p: mName(a.ministryId) }) : tr("Sudah bertugas {position} ({p}) di {title} {time}", { position: a.position, p: mName(a.ministryId), title: s.title, time: s.time }),
    });
  }

  // OFF
  if (!isAvailableOn(user, service.date)) {
    const until = user.unavailableUntil ? ` sampai ${formatDateShort(user.unavailableUntil)}` : "";
    notes.push({ kind: "off", text: tr("OFF: {p}{until}", { p: user.unavailableReason || tr("sedang tidak tersedia"), until }) });
  } else if (isTypeOff(user, service)) {
    notes.push({ kind: "off", text: tr("OFF untuk semua {p} (diatur sendiri di Ketersediaan)", { p: [service.title, service.session].filter(Boolean).join(" · ") }) });
  } else if ((user.unavailableServices ?? []).includes(service.id)) {
    notes.push({ kind: "off", text: tr("OFF untuk ibadah ini (diatur sendiri di Ketersediaan)") });
  }
  if (ctx.ministryId && ctx.position && !isPositionOn(user, ctx.ministryId, ctx.position)) {
    notes.push({ kind: "off", text: tr("Mematikan peran {position}", { position: ctx.position }) });
  }

  // same day, different time: not a clash, but useful to know
  for (const a of ctx.assignments) {
    if (a.userId !== user.id || a.id === ctx.ignoreAssignmentId) continue;
    const s = sById.get(a.serviceId);
    if (!s || s.id === service.id || s.date !== service.date || s.time === service.time) continue;
    notes.push({ kind: "info", text: tr("Juga bertugas hari ini: {position} di {title} {time}", { position: a.position, title: s.title, time: s.time }) });
  }
  return notes;
}

/** People who could take over `a` for its current servant: same ministry & position, available, no clash. */
export function swapCandidates(a: Assignment, service: Service, users: UserProfile[], services: Service[], assignments: Assignment[]) {
  const month = monthKey(service.date);
  const sById = new Map(services.map((s) => [s.id, s]));
  return users
    .filter((u) => u.id !== a.userId && !u.deleted)
    .filter((u) => canFill(u, a.ministryId, a.position))
    .filter((u) => isAvailableForService(u, service))
    .filter((u) => findConflicts(u.id, service, services, assignments, a.id).length === 0)
    .filter((u) => !declinedService(u.id, service.id, assignments))
    .map((u) => ({ u, load: assignments.filter((x) => x.userId === u.id && monthKey(sById.get(x.serviceId)?.date ?? "") === month).length }))
    .sort((x, y) => x.load - y.load || x.u.name.localeCompare(y.u.name));
}
