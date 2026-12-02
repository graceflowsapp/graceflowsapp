"use client";

/**
 * ViewModel of the pick-a-person pop-up: who can fill the slot (sorted: available, fewest duties this month),
 * search, and saving the choice.
 */
import { assignSlot } from "@/backend/actions";
import { useApp } from "@/components/providers";
import { matchesName } from "@/components/SearchField";
import { toast } from "@/components/ui";
import { monthKey } from "@/lib/dates";
import { haptic } from "@/lib/feedback";
import { tr } from "@/lib/i18n";
import { availabilityNotes, canFill, isActive } from "@/lib/scheduling";
import type { Slot } from "@/lib/types";
import { useState } from "react";

export function useAssignSlot(slot: Slot, onClose: () => void) {
  const { users, services, assignments, ministries } = useApp();
  const [showAll, setShowAll] = useState(false);
  // search button → text field; while searching, look through everyone in this komisi
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState("");
  const searching = searchOpen && q.trim() !== "";
  const month = monthKey(slot.service.date);
  const sById = new Map(services.map((s) => [s.id, s]));
  const current = slot.assignment?.userId ?? null;
  const sub = slot.assignment?.subRequest;
  const decliner = sub ? users.find((u) => u.id === sub.requestedBy) : undefined;

  const rows = users
    .filter((u) => (showAll || searching ? isActive(u) && u.ministries.includes(slot.ministry.id) : canFill(u, slot.ministry.id, slot.position, slot.ministry.positions)))
    .filter((u) => !searching || matchesName(u.name, q))
    .map((u) => {
      const load = assignments.filter((a) => a.userId === u.id && monthKey(sById.get(a.serviceId)?.date ?? "") === month).length;
      const notes = availabilityNotes(u, slot.service, {
        services,
        assignments,
        ministries,
        ignoreAssignmentId: slot.assignmentId,
        ministryId: slot.ministry.id,
        position: slot.position,
      });
      const blockers = notes.filter((n) => n.kind !== "info");
      return { u, load, notes, blockers, free: blockers.length === 0, skilled: canFill(u, slot.ministry.id, slot.position, slot.ministry.positions) };
    })
    .sort((a, b) => Number(b.free) - Number(a.free) || a.blockers.length - b.blockers.length || a.load - b.load);

  const pick = async (userId: string | null) => {
    await assignSlot({
      id: slot.assignmentId,
      service: slot.service,
      ministryId: slot.ministry.id,
      position: slot.position,
      userId,
      previousUserId: current,
      replacing: userId && decliner ? decliner.name : undefined,
    });
    if (userId) haptic("success");
    toast(userId ? tr("Pelayan dijadwalkan & diberi notifikasi") : tr("Slot dikosongkan"));
    onClose();
  };

  return {
    users, showAll, setShowAll, searchOpen, setSearchOpen, q, setQ, searching, current, sub, decliner, rows,
    pick,
  };
}
