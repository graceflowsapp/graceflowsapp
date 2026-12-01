"use client";

/**
 * Church set-up writes: services (ibadah), komisi, their posisi and rehearsals.
 * Who may do what is enforced by firestore.rules; these functions only write.
 */
import { store } from "./store";
import type { Ministry, Rehearsal, Service } from "@/lib/types";

/* ---------------- ibadah ---------------- */

export async function saveService(service: Service) {
  await store.set("services", service.id, { ...service, label: service.label || "" });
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
