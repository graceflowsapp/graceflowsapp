/**
 * GraceFlow push sender (Cloudflare Worker).
 *
 * The app calls POST /notify with the IDs of notifications it has just written to Firestore, plus the caller's
 * Firebase ID token. The Worker holds no Firebase credentials of its own: it reads Firestore *as the caller*, so the
 * normal security rules decide what it may see.
 *   1. read those notifications (rules: only their creator or recipient may read them) -> proves they are real,
 *      and the push text is exactly the in-app text (the caller cannot push arbitrary content);
 *   2. read the recipients' push subscriptions in that church (rules: church members only);
 *   3. send each one an encrypted Web Push (VAPID). Only this Worker has the VAPID private key.
 */
import { buildPushPayload, type PushSubscription, type VapidKeys } from "@block65/webcrypto-web-push";

export interface Env {
  PROJECT_ID: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_SUBJECT: string;
  VAPID_PRIVATE_KEY: string; // secret
  ALLOWED_ORIGINS: string; // comma-separated
}

const MAX_IDS = 10; // keeps every request well inside the free plan's 50 outgoing calls
const MAX_SENDS = 40;
const FRESH_MS = 10 * 60 * 1000; // only notifications created in the last 10 minutes are pushed (no replays)
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

type FsValue = { stringValue?: string; booleanValue?: boolean; mapValue?: { fields?: Record<string, FsValue> } };
type FsDoc = { name: string; fields?: Record<string, FsValue> };

const str = (f: Record<string, FsValue> | undefined, k: string) => f?.[k]?.stringValue ?? "";

function cors(origin: string | null, env: Env): Record<string, string> {
  const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim());
  const ok = origin && (allowed.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin) || /^https:\/\/graceflows-a029d--[a-z0-9-]+\.web\.app$/.test(origin));
  return ok
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type", Vary: "Origin" }
    : {};
}

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const h = cors(req.headers.get("Origin"), env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    const url = new URL(req.url);
    if (req.method === "GET" && url.pathname === "/") return json({ ok: true, service: "graceflow-push" }, 200, h);
    if (req.method !== "POST" || url.pathname !== "/notify") return json({ error: "not found" }, 404, h);

    const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return json({ error: "missing token" }, 401, h);
    let input: { churchId?: unknown; ids?: unknown };
    try {
      input = await req.json();
    } catch {
      return json({ error: "bad json" }, 400, h);
    }
    const churchId = typeof input.churchId === "string" ? input.churchId : "";
    const ids = Array.isArray(input.ids) ? [...new Set(input.ids.filter((x): x is string => typeof x === "string"))] : [];
    if (!ID_RE.test(churchId) || !ids.length || ids.length > MAX_IDS || !ids.every((i) => ID_RE.test(i))) return json({ error: "bad input" }, 400, h);

    const base = `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents`;
    const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const root = `projects/${env.PROJECT_ID}/databases/(default)/documents/churches/${churchId}`;

    // 1. the notifications, read as the caller
    const got = await fetch(`${base}:batchGet`, { method: "POST", headers: auth, body: JSON.stringify({ documents: ids.map((i) => `${root}/notifications/${i}`) }) });
    if (got.status === 401 || got.status === 403) return json({ error: "not allowed" }, 403, h);
    if (!got.ok) return json({ error: "firestore", status: got.status }, 502, h);
    const now = Date.now();
    const notes = ((await got.json()) as { found?: FsDoc }[])
      .map((r) => r.found?.fields)
      .filter((f): f is Record<string, FsValue> => !!f && !!str(f, "userId") && now - Date.parse(str(f, "createdAt")) < FRESH_MS);
    if (!notes.length) return json({ sent: 0 }, 200, h);

    // 2. the recipients' devices in this church
    const userIds = [...new Set(notes.map((f) => str(f, "userId")))].slice(0, 30);
    const q = await fetch(`${base}/churches/${churchId}:runQuery`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "pushSubs" }],
          where: { fieldFilter: { field: { fieldPath: "userId" }, op: "IN", value: { arrayValue: { values: userIds.map((u) => ({ stringValue: u })) } } } },
          limit: 100,
        },
      }),
    });
    if (!q.ok) return json({ error: "firestore", status: q.status }, 502, h);
    const subs = ((await q.json()) as { document?: FsDoc }[]).map((r) => r.document?.fields).filter((f): f is Record<string, FsValue> => !!f);

    // 3. send
    const vapid: VapidKeys = { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
    const jobs: Promise<number>[] = [];
    for (const n of notes) {
      const en = n.en?.mapValue?.fields;
      for (const s of subs) {
        if (str(s, "userId") !== str(n, "userId") || jobs.length >= MAX_SENDS) continue;
        const endpoint = str(s, "endpoint");
        if (!endpoint.startsWith("https://")) continue;
        const english = str(s, "lang") === "en" && en;
        const data = JSON.stringify({
          title: english ? str(en, "title") : str(n, "title"),
          body: english ? str(en, "body") : str(n, "body"),
          link: str(n, "link") || "/",
          tag: str(n, "id"),
        });
        const sub: PushSubscription = { endpoint, expirationTime: null, keys: { p256dh: str(s, "p256dh"), auth: str(s, "auth") } };
        jobs.push(
          buildPushPayload({ data, options: { ttl: 24 * 60 * 60, urgency: "high" } }, sub, vapid)
            .then((payload) => fetch(endpoint, payload))
            .then((r) => r.status)
            .catch(() => 0),
        );
      }
    }
    const statuses = await Promise.all(jobs);
    return json({ sent: statuses.filter((s) => s >= 200 && s < 300).length, failed: statuses.filter((s) => s < 200 || s >= 300).length }, 200, h);
  },
};
