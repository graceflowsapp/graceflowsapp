"use client";

import { syncPush } from "@/backend/push";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  createDemoAccount as createDemoAccountDoc,
  dropChurches,
  isFirebaseConfigured,
  registerWithUsername,
  setChurchScope,
  setDemoUser,
  signInWithGoogle,
  signInWithIdentifier,
  signOutUser,
  subscribeAccount,
  subscribeChurch,
  subscribeChurchData,
  watchAuth,
} from "@/backend/session";
import { setChurchAccent } from "@/lib/theme";
import { switchChurch as switchChurchAction } from "@/backend/tenancy";
import type { Account, AppNotification, Assignment, Church, Ministry, Service, UserProfile, ServiceType } from "@/lib/types";



interface AppState {
  ready: boolean;
  demo: boolean;
  uid: string | null;
  /** Global login account (which churches this person belongs to) */
  account: Account | null;
  /** Churches this account belongs to */
  churches: Church[];
  /** The church currently open — everything below is scoped to it */
  church: Church | null;
  me: UserProfile | null;
  users: UserProfile[];
  ministries: Ministry[];
  services: Service[];
  /** Jenis ibadah, in Admin's order */
  serviceTypes: ServiceType[];
  assignments: Assignment[];
  notifications: AppNotification[];
  switchChurch(id: string): Promise<void>;
  /** Sign in with an email OR a username. */
  login(identifier: string, password: string): Promise<void>;
  /** Create an account with a username (an email can be connected later in Profil). */
  registerUsername(name: string, username: string, password: string): Promise<void>;
  loginGoogle(): Promise<void>;
  loginDemo(uid: string): void;
  createDemoAccount(name: string): Promise<void>;
  logout(): Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [uid, setUid] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [churchMap, setChurchMap] = useState<Record<string, Church>>({});
  /** Which churches answered (found OR no access) for the current churchIds list (`key`). */
  const [settled, setSettled] = useState<{ key: string; ids: Record<string, true> }>({ key: "", ids: {} });
  const [loadedChurch, setLoadedChurch] = useState<string | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // --- auth ---
  useEffect(
    () =>
      watchAuth((id) => {
        setUid(id);
        setAuthReady(true);
      }),
    [],
  );

  // --- global account ---
  useEffect(() => {
    if (!uid) {
      setAccount(undefined);
      return;
    }
    return subscribeAccount(uid, (a) => setAccount(a));
  }, [uid]);

  // --- church docs for every church this account belongs to ---
  const churchKey = (account?.churchIds ?? []).join(",");
  useEffect(() => {
    if (!churchKey) {
      setChurchMap({});
      return;
    }
    const ids = churchKey.split(",");
    setSettled({ key: churchKey, ids: {} });
    const unsubs = ids.map((id) =>
      subscribeChurch(id, (c) => {
        setChurchMap((m) => {
          const next = { ...m };
          if (c) next[id] = c;
          else delete next[id];
          return next;
        });
        setSettled((st) => (st.key === churchKey ? { key: churchKey, ids: { ...st.ids, [id]: true } } : st));
      }),
    );
    return () => unsubs.forEach((u) => u());
  }, [churchKey]);

  const ids = account?.churchIds ?? [];
  // churches that answered "no access" (removed from it / church gone) are skipped
  const gone = settled.key === churchKey ? ids.filter((id) => settled.ids[id] && !churchMap[id]) : [];
  const usable = ids.filter((id) => !gone.includes(id));
  const activeChurchId = account?.activeChurchId && usable.includes(account.activeChurchId) ? account.activeChurchId : usable[0] ?? null;
  const goneKey = gone.join(",");

  // Self-heal: an admin can't edit another person's account doc, so when someone is removed from a church
  // the church stays in their own churchIds. Drop it here (the person may edit their own doc) so they land on
  // another church or the join page, and can rejoin later with a new invite code.
  useEffect(() => {
    if (!isFirebaseConfigured || !account || !goneKey) return;
    const drop = goneKey.split(",");
    const keep = (account.churchIds ?? []).filter((id) => !drop.includes(id));
    const active = account.activeChurchId && keep.includes(account.activeChurchId) ? account.activeChurchId : keep[0] ?? null;
    dropChurches(account.id, keep, active).catch((e) => console.error("Could not clean up churches", e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goneKey, account?.id]);

  // --- data of the active church ---
  useEffect(() => {
    setLoadedChurch(null);
    setChurchScope(uid ? activeChurchId : null);
    if (uid && activeChurchId) syncPush();
    if (!uid || !activeChurchId) {
      setUsers([]);
      setMinistries([]);
      setServices([]);
      setServiceTypes([]);
      setAssignments([]);
      setNotifications([]);
      return;
    }
    return subscribeChurchData(uid, {
      users: (u) => {
        setUsers(u);
        setLoadedChurch(activeChurchId);
      },
      ministries: setMinistries,
      services: setServices,
      serviceTypes: setServiceTypes,
      assignments: setAssignments,
      notifications: setNotifications,
    });
  }, [uid, activeChurchId]);

  const church = activeChurchId ? churchMap[activeChurchId] ?? null : null;

  // church default accent (a personal accent on the device still wins)
  useEffect(() => {
    setChurchAccent(church?.accent ?? null);
  }, [church?.accent]);

  const loginDemo = useCallback((id: string) => {
    setDemoUser(id);
    setUid(id);
  }, []);

  const logout = useCallback(async () => {
    await signOutUser();
    if (!isFirebaseConfigured) setUid(null);
  }, []);

  const value = useMemo<AppState>(() => {
    const me = users.find((u) => u.id === uid) ?? null;
    const accountLoaded = account !== undefined;
    return {
      ready: authReady && (!uid || (accountLoaded && (!activeChurchId || loadedChurch === activeChurchId))),
      demo: !isFirebaseConfigured,
      uid,
      account: account ?? null,
      churches: ids.map((id) => churchMap[id]).filter(Boolean),
      church,
      me,
      users: users.filter((u) => !u.deleted),
      ministries,
      services,
      serviceTypes,
      assignments,
      notifications,
      async switchChurch(id) {
        if (account) await switchChurchAction(account, id);
      },
      async login(identifier, password) {
        await signInWithIdentifier(identifier, password);
      },
      async registerUsername(name, username, password) {
        await registerWithUsername(name, username, password);
      },
      async loginGoogle() {
        await signInWithGoogle();
      },
      loginDemo,
      async createDemoAccount(name) {
        loginDemo(await createDemoAccountDoc(name));
      },
      logout,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, uid, account, churchMap, church, activeChurchId, loadedChurch, users, ministries, services, serviceTypes, assignments, notifications, loginDemo, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside AppProvider");
  return v;
}

/** Ministries the current user may schedule. */
export function useCoordinatedMinistries() {
  const { me, ministries } = useApp();
  if (!me) return [];
  if (me.role === "superadmin") return ministries;
  return ministries.filter((m) => me.coordinatorOf.includes(m.id));
}
