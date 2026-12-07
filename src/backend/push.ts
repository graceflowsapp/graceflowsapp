"use client";

/**
 * Phone notifications (Web Push) through the Cloudflare Worker in /push-worker.
 *
 * - Each device that turns notifications on saves its push address in churches/{cid}/pushSubs/{hash(uid|endpoint)}.
 * - notify() (actions.ts) writes the in-app notification as before, then calls queuePush(id): the Worker reads that
 *   notification as the caller and pushes it to the recipient's devices.
 * Nothing here runs in Demo Mode.
 */
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { firebaseAuth, firestore, isFirebaseConfigured } from "./firebase";
import { churchPath } from "./store";
import { getLang } from "@/lib/i18n";

export const PUSH_URL = "https://graceflow-push.graceflows-app.workers.dev";
const VAPID_PUBLIC_KEY = "BDZmzyMHnUqVdOyC_1FK0kb--hKeqUro2L_FWRUwkdfy4z6kv9v6gdb65qwPmAekD44zcgmDJSiJNDbPa7h-J1I";
const FLAG = "graceflow-push";

export type PushState = "unsupported" | "needs-install" | "blocked" | "off" | "on";

const isIOS = () => typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);
const standalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

export function pushState(): PushState {
  if (!isFirebaseConfigured || typeof window === "undefined") return "unsupported";
  // iPhone/iPad only allow web push for apps added to the Home Screen (iOS 16.4+)
  if (isIOS() && !standalone()) return "needs-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && localStorage.getItem(FLAG) === "on" ? "on" : "off";
}

function keyBytes(b64: string) {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function subId(uid: string, endpoint: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${uid}|${endpoint}`));
  return [...new Uint8Array(h)]
    .slice(0, 20)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function currentSubscription(create: boolean) {
  const reg = await navigator.serviceWorker.ready;
  let existing = await reg.pushManager.getSubscription();
  // a subscription made with a different server key (an older setup) can't receive our pushes: replace it
  if (existing && create) {
    const key = existing.options?.applicationServerKey;
    const ours = keyBytes(VAPID_PUBLIC_KEY);
    if (key && !new Uint8Array(key).every((b, i) => b === ours[i])) {
      await existing.unsubscribe().catch(() => undefined);
      existing = null;
    }
  }
  if (existing || !create) return existing;
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
}

async function saveSubscription(sub: PushSubscription) {
  const uid = firebaseAuth().currentUser?.uid;
  if (!uid) return;
  const j = sub.toJSON();
  await setDoc(doc(firestore(), await subPath(uid, sub.endpoint)), {
    userId: uid,
    endpoint: sub.endpoint,
    p256dh: j.keys?.p256dh ?? "",
    auth: j.keys?.auth ?? "",
    lang: getLang(),
    ua: navigator.userAgent.slice(0, 160),
    updatedAt: new Date().toISOString(),
  });
}

/** Ask permission, subscribe this device and register it for the active church. */
export async function enablePush(): Promise<PushState> {
  const st = pushState();
  if (st === "unsupported" || st === "needs-install" || st === "blocked") return st;
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "blocked" : "off";
  const sub = await currentSubscription(true);
  if (!sub) return "off";
  await saveSubscription(sub);
  localStorage.setItem(FLAG, "on");
  return "on";
}

/**
 * Stop pushes to this device: remove its address from the church so nothing is sent here.
 * The browser subscription itself is KEPT, so turning it back on reuses the same address; destroying and
 * immediately re-creating it (unsubscribe + subscribe) left some Android phones receiving nothing afterwards.
 */
export async function disablePush(): Promise<PushState> {
  localStorage.setItem(FLAG, "off"); // turned off on purpose: the app won't ask again
  try {
    const uid = firebaseAuth().currentUser?.uid;
    const sub = await currentSubscription(false);
    if (uid && sub) await deleteDoc(doc(firestore(), await subPath(uid, sub.endpoint)));
  } catch (e) {
    console.warn("push off failed", e);
  }
  return pushState();
}

async function subPath(uid: string, endpoint: string) {
  return `${churchPath("notifications").replace(/\/notifications$/, "")}/pushSubs/${await subId(uid, endpoint)}`;
}

/** True when the person switched phone notifications off themself in Profil (then the app doesn't ask). */
export function pushTurnedOff() {
  try {
    return localStorage.getItem(FLAG) === "off";
  } catch {
    return false;
  }
}

/** On sign-out: this device should not keep receiving the previous person's notifications. */
export async function forgetDevice() {
  localStorage.removeItem(FLAG); // the next person on this phone gets asked for themself
  try {
    const uid = firebaseAuth().currentUser?.uid;
    const sub = "serviceWorker" in navigator ? await currentSubscription(false) : null;
    if (uid && sub) {
      await deleteDoc(doc(firestore(), await subPath(uid, sub.endpoint))).catch(() => undefined);
      await sub.unsubscribe();
    }
  } catch {
    /* best effort */
  }
}

/** Keep this device registered in whichever church is active (runs when the church changes). */
export async function syncPush() {
  if (pushState() !== "on") return;
  try {
    const sub = await currentSubscription(true);
    if (sub) await saveSubscription(sub);
  } catch (e) {
    console.warn("push sync failed", e);
  }
}

// ---- sending: batch the notification IDs written in one go (e.g. Smart Fill) ----
let queue: { churchId: string; id: string }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

export function queuePush(id: string) {
  if (!isFirebaseConfigured) return;
  let churchId: string;
  try {
    churchId = churchPath("notifications").split("/")[1];
  } catch {
    return;
  }
  queue.push({ churchId, id });
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, 400);
}

async function flush() {
  const items = queue;
  queue = [];
  timer = null;
  const user = firebaseAuth().currentUser;
  if (!user || !items.length) return;
  const token = await user.getIdToken().catch(() => null);
  if (!token) return;
  const byChurch = new Map<string, string[]>();
  for (const it of items) byChurch.set(it.churchId, [...(byChurch.get(it.churchId) ?? []), it.id]);
  for (const [churchId, ids] of byChurch) {
    for (let i = 0; i < ids.length; i += 10) {
      fetch(`${PUSH_URL}/notify`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ churchId, ids: ids.slice(i, i + 10) }),
        keepalive: true,
      }).catch(() => undefined); // push is a bonus: the in-app notification is already saved
    }
  }
}
