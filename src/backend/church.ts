"use client";

/**
 * Church set-up writes: services (ibadah), komisi, their posisi and rehearsals.
 * Who may do what is enforced by firestore.rules; these functions only write.
 */
import { store } from "./store";
import type { Ministry, Rehearsal, Service, ServiceType } from "@/lib/types";

/* ---------------- ibadah ---------------- */

export async function saveService(service: Service) {
  const clean = Object.fromEntries(Object.entries({ ...service, label: service.label || "" }).filter(([, v]) => v !== undefined));
  await store.set("services", service.id, clean);
}

/** Many services at once (Admin → Buat rutin bulanan). */
export async function createServices(items: Service[]) {
  await store.setMany("services", items as never);
}

/** Deletes a service and every schedule (assignment) in it. */
export async function deleteService(serviceId: string, assignmentIds: string[]) {
  await Promise.all(assignmentIds.map((id) => store.remove("assignments", id)));
  await store.remove("services", serviceId);
}

/** Rehearsal of one komisi for one service; null removes it. */
export async function setRehearsal(service: Service, ministryId: string, rehearsal: Rehearsal | null) {
  const next = { ...(service.rehearsals ?? {}) };
  if (rehearsal) next[ministryId] = rehearsal;
  else delete next[ministryId];
  await store.update("services", service.id, { rehearsals: next });
}

/**
 * "Formasi khusus" of ONE komisi in one service (Atur Jadwal → Formasi). null = back to the komisi's normal posisi.
 * firestore.rules let a coordinator change only the entries of komisi they coordinate.
 */
export async function setServicePositions(service: Service, ministryId: string, positions: string[] | null) {
  const next = { ...(service.customPositions ?? {}) };
  if (positions) next[ministryId] = positions;
  else delete next[ministryId];
  await store.update("services", service.id, { customPositions: next });
}

/* ---------------- jenis ibadah ---------------- */

const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export async function saveServiceType(t: ServiceType) {
  await store.set("serviceTypes", t.id, clean(t));
}

/** Deletes a type and unlinks its services, so nobody stays OFF for a type that no longer exists. */
export async function deleteServiceType(id: string, serviceIds: string[]) {
  await Promise.all(serviceIds.map((sid) => store.update("services", sid, { typeId: null })));
  await store.remove("serviceTypes", id);
}

export async function reorderServiceTypes(order: ServiceType[]) {
  await Promise.all(order.map((t, i) => (t.order === i + 1 ? null : store.update("serviceTypes", t.id, { order: i + 1 }))));
}

/** Creates the planned types and links services to them (Admin → Jenis ibadah → "Buat otomatis"). */
export async function applyTypePlan(plan: { newTypes: ServiceType[]; links: { serviceId: string; typeId: string }[] }) {
  for (const t of plan.newTypes) await saveServiceType(t);
  await Promise.all(plan.links.map((l) => store.update("services", l.serviceId, { typeId: l.typeId })));
}

/* ---------------- komisi ---------------- */

export async function saveMinistry(ministry: Ministry) {
  await store.set("ministries", ministry.id, ministry);
}

export async function deleteMinistry(id: string) {
  await store.remove("ministries", id);
}

/** Saves the new order (1, 2, 3, …), only touching komisi whose place changed. */
export async function reorderMinistries(order: Ministry[]) {
  await Promise.all(order.map((m, i) => (m.order === i + 1 ? null : store.update("ministries", m.id, { order: i + 1 }))));
}

/** Posisi of a komisi, in slot order (Peran / Admin → Komisi). */
export async function setMinistryPositionList(id: string, positions: string[]) {
  await store.update("ministries", id, { positions });
}
