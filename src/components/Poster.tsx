"use client";

import { forwardRef } from "react";
import type { Ministry, Service, Slot, UserProfile } from "@/lib/types";
import { formatDateLong, formatDateTimeLocal, parseISODate } from "@/lib/dates";
import { locale, tr } from "@/lib/i18n";

export const POSTER_W = 1080;
export const POSTER_H = 1350;

function initials(name: string) {
  return name
    .replace(/^(Pdt|Ev)\.?\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

/** 1080×1350 (Instagram/WhatsApp portrait) poster, rendered to PNG with html-to-image. Inline styles only. */
export const Poster = forwardRef<HTMLDivElement, { service: Service; ministry: Ministry; slots: Slot[]; users: UserProfile[]; churchName: string }>(
  function Poster({ service, ministry, slots, users, churchName }, ref) {
    const filled = slots.map((s) => ({ slot: s, user: users.find((u) => u.id === s.assignment?.userId) }));
    const cols = filled.length <= 4 ? 2 : 3;
    const size = cols === 2 ? 230 : 190;
    const rehearsal = service.rehearsals?.[ministry.id];

    return (
      <div
        ref={ref}
        style={{
          width: POSTER_W,
          height: POSTER_H,
          background: `linear-gradient(160deg, #062e2b 0%, #083d39 45%, ${ministry.color} 140%)`,
          color: "white",
          fontFamily: "var(--font-jakarta), system-ui, sans-serif",
          padding: 80,
          display: "flex",
          flexDirection: "column",
          boxSizing: "border-box",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{ position: "absolute", right: -160, top: -160, width: 520, height: 520, borderRadius: "50%", background: ministry.color, opacity: 0.25 }}
        />
        <div style={{ fontSize: 30, letterSpacing: 6, textTransform: "uppercase", opacity: 0.7 }}>{churchName}</div>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, marginTop: 16 }}>
          {tr("Tim")} {ministry.name}
        </div>
        <div style={{ fontSize: 38, marginTop: 18, fontWeight: 600 }}>{formatDateLong(service.date)}</div>
        <div style={{ fontSize: 30, marginTop: 8, opacity: 0.85 }}>
          {[service.title, service.session, `${service.time} WITA`].filter(Boolean).join(" · ")}
          {service.location ? ` · ${service.location}` : ""}
          {service.label ? `  ·  ✨ ${service.label}` : ""}
        </div>

        <div
          style={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: `repeat(${cols}, 1fr)`,
            alignContent: "center",
            gap: 44,
            marginTop: 40,
          }}
        >
          {filled.map(({ slot, user }) => (
            <div key={slot.assignmentId} style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
              {user?.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.photoUrl}
                  alt=""
                  crossOrigin="anonymous"
                  style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", border: `8px solid ${ministry.color}` }}
                />
              ) : (
                <div
                  style={{
                    width: size,
                    height: size,
                    borderRadius: "50%",
                    background: "rgba(255,255,255,.12)",
                    border: `8px solid ${ministry.color}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: size * 0.34,
                    fontWeight: 700,
                  }}
                >
                  {user ? initials(user.name) : "?"}
                </div>
              )}
              <div style={{ fontSize: 34, fontWeight: 700, marginTop: 18, lineHeight: 1.15 }}>{user?.name ?? "—"}</div>
              <div style={{ fontSize: 26, opacity: 0.75, marginTop: 6 }}>{slot.position}</div>
            </div>
          ))}
        </div>

        <div
          style={{ display: "flex", justifyContent: "space-between", fontSize: 26, opacity: 0.85, borderTop: "2px solid rgba(255,255,255,.2)", paddingTop: 28 }}
        >
          <span>{service.briefingTime ? tr("🙏 Doa {briefingTime}", { briefingTime: service.briefingTime }) : ""}</span>
          <span>{rehearsal ? tr("🎵 Latihan {p}", { p: formatDateTimeLocal(rehearsal.at) }) : ""}</span>
        </div>
      </div>
    );
  },
);

function Face({ user, size, color }: { user?: UserProfile; size: number; color: string }) {
  const base = {
    width: size,
    height: size,
    borderRadius: "50%",
    border: `${Math.max(3, size / 20)}px solid ${color}`,
    flexShrink: 0,
    boxSizing: "border-box" as const,
  };
  return user?.photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={user.photoUrl} alt="" crossOrigin="anonymous" style={{ ...base, objectFit: "cover" }} />
  ) : (
    <div
      style={{
        ...base,
        background: "rgba(255,255,255,.12)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: size * 0.36,
        fontWeight: 700,
      }}
    >
      {user ? initials(user.name) : "?"}
    </div>
  );
}

/** Roster poster for a month or date range: one block per ibadah with every servant's photo. 1080 wide, at least 1350 tall, grows with the list. */
export const RosterPoster = forwardRef<
  HTMLDivElement,
  { rows: { service: Service; slots: Slot[] }[]; ministry: Ministry; users: UserProfile[]; churchName: string; period: string }
>(function RosterPoster({ rows, ministry, users, churchName, period }, ref) {
  return (
    <div
      ref={ref}
      style={{
        width: POSTER_W,
        minHeight: POSTER_H,
        background: `linear-gradient(170deg, #062e2b 0%, #083d39 55%, ${ministry.color} 160%)`,
        color: "white",
        fontFamily: "var(--font-jakarta), system-ui, sans-serif",
        padding: 72,
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div style={{ position: "absolute", right: -180, top: -180, width: 520, height: 520, borderRadius: "50%", background: ministry.color, opacity: 0.25 }} />
      <div style={{ fontSize: 28, letterSpacing: 6, textTransform: "uppercase", opacity: 0.7 }}>{churchName}</div>
      <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.05, marginTop: 14 }}>
        {tr("Tim")} {ministry.name}
      </div>
      <div style={{ fontSize: 36, marginTop: 14, fontWeight: 600 }}>{period}</div>

      <div style={{ marginTop: 44, display: "flex", flexDirection: "column" }}>
        {rows.map(({ service, slots }, i) => {
          const d = parseISODate(service.date);
          return (
            <div key={service.id} style={{ display: "flex", gap: 32, padding: "30px 0", borderTop: i ? "2px solid rgba(255,255,255,.14)" : "none" }}>
              <div style={{ width: 118, flexShrink: 0, textAlign: "center" }}>
                <div style={{ fontSize: 22, textTransform: "uppercase", letterSpacing: 2, opacity: 0.7 }}>
                  {d.toLocaleDateString(locale(), { weekday: "short" })}
                </div>
                <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1 }}>{d.getDate()}</div>
                <div style={{ fontSize: 22, textTransform: "uppercase", letterSpacing: 2, opacity: 0.7 }}>
                  {d.toLocaleDateString(locale(), { month: "short" })}
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 26, fontWeight: 600, opacity: 0.9 }}>
                  {[service.title, service.session, `${service.time} WITA`].filter(Boolean).join(" · ")}
                  {service.label ? ` · ${service.label}` : ""}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "20px 18px", marginTop: 18 }}>
                  {slots.map((slot) => {
                    const user = users.find((u) => u.id === slot.assignment?.userId);
                    return (
                      <div key={slot.assignmentId} style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
                        <Face user={user} size={68} color={ministry.color} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 23, fontWeight: 700, lineHeight: 1.15, opacity: user ? 1 : 0.55 }}>{user?.name ?? "—"}</div>
                          <div style={{ fontSize: 19, opacity: 0.7, marginTop: 3, lineHeight: 1.15 }}>{slot.position}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
