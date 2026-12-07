/**
 * Daily 12:00 WITA reminder: "you haven't confirmed these duties yet".
 *
 * Runs from the Cron Trigger (wrangler.toml, 04:00 UTC). There is no logged-in person at that moment, so the Worker
 * signs in as a dedicated READ-ONLY robot account (BOT_EMAIL / BOT_PASSWORD). firestore.rules let that account only
 * read the church list, services, assignments and push addresses — it cannot change anything.
 *
 * Free plan: one run may make ~50 outgoing calls, so the cron hands each church to a fresh run through the SELF
 * service binding, and a church with many people is split into groups of PER_RUN people.
 */
import { buildPushPayload, type PushSubscription, type VapidKeys } from "@block65/webcrypto-web-push";

export interface RemindEnv {
  PROJECT_ID: string;
  FIREBASE_API_KEY: string;
  BOT_EMAIL: string;
  BOT_PASSWORD: string; // secret
  REMIND_KEY: string; // secret: protects /remind from outside callers
  VAPID_PUBLIC_KEY: string;
  VAPID_SUBJECT: string;
  VAPID_PRIVATE_KEY: string; // secret
  SELF: Fetcher;
}

const WINDOW_DAYS = 7; // remind about unconfirmed duties in the next 7 days
const PER_RUN = 30; // people per run (each may have a couple of phones; stays under ~50 calls)

type FsValue = { stringValue?: string; integerValue?: string; arrayValue?: { values?: FsValue[] } };
type Fields = Record<string, FsValue>;
const str = (f: Fields | undefined, k: string) => f?.[k]?.stringValue ?? "";

const DAYS = { id: ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
const MONTHS = {
  id: ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

/** YYYY-MM-DD in WITA (UTC+8), `plus` days from now */
function witaDate(plus = 0) {
  return new Date(Date.now() + 8 * 3600e3 + plus * 864e5).toISOString().slice(0, 10);
}

function shortDate(iso: string, lang: "id" | "en") {
  const [y, m, d] = iso.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[lang][day]}, ${d} ${MONTHS[lang][m - 1]}`;
}

async function botToken(env: RemindEnv) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${env.FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: env.BOT_EMAIL, password: env.BOT_PASSWORD, returnSecureToken: true }),
  });
  if (!r.ok) throw new Error(`bot sign-in failed (${r.status})`);
  return ((await r.json()) as { idToken: string }).idToken;
}

function fs(env: RemindEnv, token: string) {
  const base = `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const query = async (parent: string, structuredQuery: object) => {
    const r = await fetch(`${base}/${parent}:runQuery`, { method: "POST", headers, body: JSON.stringify({ structuredQuery }) });
    if (!r.ok) throw new Error(`query ${parent} failed (${r.status})`);
    return ((await r.json()) as { document?: { name: string; fields?: Fields } }[]).filter((x) => x.document).map((x) => x.document!);
  };
  const inFilter = (field: string, values: string[]) => ({
    fieldFilter: { field: { fieldPath: field }, op: "IN", value: { arrayValue: { values: values.map((v) => ({ stringValue: v })) } } },
  });
  return { base, headers, query, inFilter };
}

/** Cron: list the churches and start one run per church. */
export async function remindAll(env: RemindEnv, dry = false) {
  const token = await botToken(env);
  const { base, headers } = fs(env, token);
  const churches: string[] = [];
  let page = "";
  do {
    const r = await fetch(`${base}/churches?pageSize=300&mask.fieldPaths=name${page ? `&pageToken=${page}` : ""}`, { headers });
    if (!r.ok) throw new Error(`church list failed (${r.status})`);
    const j = (await r.json()) as { documents?: { name: string }[]; nextPageToken?: string };
    churches.push(...(j.documents ?? []).map((d) => d.name.split("/").pop()!));
    page = j.nextPageToken ?? "";
  } while (page);
  const results = await Promise.all(churches.map((churchId) => callSelf(env, { churchId, dry })));
  return { churches: churches.length, results };
}

async function callSelf(env: RemindEnv, body: object) {
  const r = await env.SELF.fetch("https://self/remind", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Remind-Key": env.REMIND_KEY },
    body: JSON.stringify(body),
  });
  return r.json().catch(() => ({ status: r.status }));
}

/**
 * One church (optionally only some of its people): find duties in the next WINDOW_DAYS that are still "pending"
 * and push one summary to each of those people's phones. dry = count only, send nothing.
 */
export async function remindChurch(env: RemindEnv, churchId: string, onlyUsers?: string[], dry = false) {
  const token = await botToken(env);
  const { query, inFilter } = fs(env, token);
  const parent = `churches/${churchId}`;
  const from = witaDate(0);
  const to = witaDate(WINDOW_DAYS);

  const services = await query(parent, {
    from: [{ collectionId: "services" }],
    where: {
      compositeFilter: {
        op: "AND",
        filters: [
          { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: from } } },
          { fieldFilter: { field: { fieldPath: "date" }, op: "LESS_THAN_OR_EQUAL", value: { stringValue: to } } },
        ],
      },
    },
  });
  if (!services.length) return { churchId, people: 0, sent: 0 };
  const svc = new Map(services.map((s) => [s.name.split("/").pop()!, s.fields ?? {}]));

  // pending duties for those services (IN takes at most 30 values)
  const ids = [...svc.keys()];
  const pending = new Map<string, { date: string; time: string; position: string; title: string }[]>();
  for (let i = 0; i < ids.length; i += 30) {
    for (const a of await query(parent, { from: [{ collectionId: "assignments" }], where: inFilter("serviceId", ids.slice(i, i + 30)) })) {
      const f = a.fields ?? {};
      const uid = str(f, "userId");
      if (!uid || str(f, "status") !== "pending" || (onlyUsers && !onlyUsers.includes(uid))) continue;
      const s = svc.get(str(f, "serviceId"))!;
      pending.set(uid, [...(pending.get(uid) ?? []), { date: str(s, "date"), time: str(s, "time"), position: str(f, "position"), title: str(s, "title") }]);
    }
  }
  const people = [...pending.keys()];
  if (!people.length) return { churchId, people: 0, sent: 0 };

  // a big church: split into fresh runs of PER_RUN people each
  if (people.length > PER_RUN && !onlyUsers) {
    const parts = [];
    for (let i = 0; i < people.length; i += PER_RUN) parts.push(callSelf(env, { churchId, userIds: people.slice(i, i + PER_RUN), dry }));
    return { churchId, people: people.length, split: await Promise.all(parts) };
  }

  const subs = (await query(parent, { from: [{ collectionId: "pushSubs" }], where: inFilter("userId", people.slice(0, 30)) })).map((d) => d.fields ?? {});
  if (dry) return { churchId, people: people.length, devices: subs.length, dry: true };

  const vapid: VapidKeys = { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
  const jobs = subs.map(async (s) => {
    const duties = (pending.get(str(s, "userId")) ?? []).sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
    if (!duties.length || !str(s, "endpoint").startsWith("https://")) return 0;
    const lang = str(s, "lang") === "en" ? "en" : "id";
    const list = duties.slice(0, 3).map((d) => `${d.position} · ${shortDate(d.date, lang)}`).join(", ");
    const more = duties.length > 3 ? (lang === "en" ? ` and ${duties.length - 3} more` : ` dan ${duties.length - 3} lainnya`) : "";
    const data = JSON.stringify(
      lang === "en"
        ? { title: "Not confirmed yet 🙏", body: `You haven't confirmed ${duties.length} ${duties.length === 1 ? "duty" : "duties"}: ${list}${more}. Tap to confirm.`, link: "/", tag: "daily-reminder" }
        : { title: "Belum konfirmasi 🙏", body: `Kamu belum konfirmasi ${duties.length} tugas: ${list}${more}. Ketuk untuk konfirmasi.`, link: "/", tag: "daily-reminder" },
    );
    const sub: PushSubscription = { endpoint: str(s, "endpoint"), expirationTime: null, keys: { p256dh: str(s, "p256dh"), auth: str(s, "auth") } };
    try {
      const r = await fetch(sub.endpoint, await buildPushPayload({ data, options: { ttl: 6 * 3600, urgency: "normal" } }, sub, vapid));
      return r.ok ? 1 : 0;
    } catch {
      return 0;
    }
  });
  const sent = (await Promise.all(jobs)).reduce<number>((a, b) => a + b, 0);
  return { churchId, people: people.length, devices: subs.length, sent };
}
