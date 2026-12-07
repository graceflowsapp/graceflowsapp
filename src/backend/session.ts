"use client";

/**
 * Sign-in state and the live data of the open church. The UI (components/providers.tsx) only calls these
 * functions; it never touches Firebase Auth or the raw store itself.
 */
import { forgetDevice } from "./push";
import { GoogleAuthProvider, onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, signOut, type User } from "firebase/auth";
import { firebaseAuth, isFirebaseConfigured } from "./firebase";
import { raw, resetDemoData, setChurchScope, store } from "./store";
import { isPlaceholderEmail, registerWithUsername, resolveLoginEmails, syncLoginEmail, usernameFromPlaceholder } from "./username";
import { nowISO } from "@/lib/dates";
import { sortServices } from "@/lib/scheduling";
import type { Account, AppNotification, Assignment, Church, Ministry, Service, ServiceType, UserProfile } from "@/lib/types";
import { tr } from "@/lib/i18n";

export { isFirebaseConfigured, registerWithUsername, resetDemoData, setChurchScope };

const DEMO_USER_KEY = "graceflow-demo-user";

/** Creates users/{uid} the first time someone signs in. */
async function ensureAccount(user: User, name?: string) {
  const existing = await raw.get<Account>(`users/${user.uid}`);
  if (existing) return;
  const username = usernameFromPlaceholder(user.email);
  const account: Account = {
    id: user.uid,
    // username-only accounts have a placeholder login email that is never shown
    email: isPlaceholderEmail(user.email) ? "" : (user.email ?? ""),
    ...(username ? { username } : {}),
    name: name || user.displayName || username || user.email?.split("@")[0] || tr("Pelayan"),
    churchIds: [],
    activeChurchId: null,
    createdAt: nowISO(),
  };
  await raw.set(`users/${user.uid}`, account);
}

/** Calls back with the signed-in uid (null = signed out). Demo mode: the demo user picked on the login page. */
export function watchAuth(onUser: (uid: string | null) => void): () => void {
  if (!isFirebaseConfigured) {
    let id: string | null = null;
    try {
      id = localStorage.getItem(DEMO_USER_KEY);
    } catch {
      /* ignore */
    }
    onUser(id);
    return () => undefined;
  }
  return onAuthStateChanged(firebaseAuth(), async (user) => {
    if (user) {
      try {
        await ensureAccount(user);
        await syncLoginEmail(user);
      } catch (e) {
        console.error("Could not create account", e);
      }
    }
    onUser(user?.uid ?? null);
  });
}

/** The signed-in Firebase user (Profil → Akun & login); null in demo mode. */
export function currentUser(): User | null {
  return isFirebaseConfigured ? firebaseAuth().currentUser : null;
}

/** Sign in with an email OR a username. */
export async function signInWithIdentifier(identifier: string, password: string) {
  const emails = await resolveLoginEmails(identifier);
  let lastError: unknown;
  // a username whose email was just verified may already sign in with the new address
  for (const email of emails) {
    try {
      await signInWithEmailAndPassword(firebaseAuth(), email, password);
      return;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

export async function signInWithGoogle() {
  await signInWithPopup(firebaseAuth(), new GoogleAuthProvider());
}

export async function signOutUser() {
  await forgetDevice();
  setChurchScope(null);
  if (isFirebaseConfigured) await signOut(firebaseAuth());
  else setDemoUser(null);
}

/* ---------------- demo mode ---------------- */

export function setDemoUser(id: string | null) {
  try {
    if (id) localStorage.setItem(DEMO_USER_KEY, id);
    else localStorage.removeItem(DEMO_USER_KEY);
  } catch {
    /* ignore */
  }
}

/** "Coba sebagai pengguna baru" on the demo login page; returns the new user id. */
export async function createDemoAccount(name: string) {
  const id = `u-${Math.random().toString(36).slice(2, 10)}`;
  const acc: Account = {
    id,
    name,
    email: `${name.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "")}@demo.gia`,
    churchIds: [],
    activeChurchId: null,
    createdAt: nowISO(),
  };
  await raw.set(`users/${id}`, acc);
  return id;
}

/* ---------------- live data ---------------- */

export function subscribeAccount(uid: string, cb: (a: Account | null) => void) {
  return raw.subscribeDoc<Account>(`users/${uid}`, cb);
}

/** null = not found or no access (removed from that church). */
export function subscribeChurch(id: string, cb: (c: Church | null) => void) {
  return raw.subscribeDoc<Church>(`churches/${id}`, cb);
}

/**
 * Self-heal: an admin can't edit another person's account doc, so a church someone was removed from stays in
 * their own churchIds. The person drops it here (they may edit their own doc).
 */
export function dropChurches(accountId: string, churchIds: string[], activeChurchId: string | null) {
  return raw.update(`users/${accountId}`, { churchIds, activeChurchId });
}

export interface ChurchDataHandlers {
  users(u: UserProfile[]): void;
  ministries(m: Ministry[]): void;
  services(s: Service[]): void;
  serviceTypes(t: ServiceType[]): void;
  assignments(a: Assignment[]): void;
  notifications(n: AppNotification[]): void;
}

/** Live data of the open church (set the scope with setChurchScope first), sorted for the UI. */
export function subscribeChurchData(uid: string, on: ChurchDataHandlers): () => void {
  const unsubs = [
    store.subscribe<UserProfile>("users", (u) => on.users(u.sort((a, b) => a.name.localeCompare(b.name)))),
    store.subscribe<Ministry>("ministries", (m) => on.ministries(m.sort((a, b) => a.order - b.order))),
    store.subscribe<Service>("services", (s) => on.services(s.sort(sortServices))),
    store.subscribe<ServiceType>("serviceTypes", (t) => on.serviceTypes(t.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)))),
    store.subscribe<Assignment>("assignments", on.assignments),
    store.subscribe<AppNotification>(
      "notifications",
      (n) => on.notifications(n.sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
      { field: "userId", value: uid },
    ),
  ];
  return () => unsubs.forEach((u) => u());
}
