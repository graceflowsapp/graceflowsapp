"use client";

import { useId, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, Plus, X } from "lucide-react";
import { Button, cn, inputCls } from "./ui";
import { SortableList } from "./SortableList";
import { useApp } from "./providers";
import { ask, haptic } from "@/lib/feedback";
import { tr } from "@/lib/i18n";

const POSITION_SUGGESTIONS = [
  "Worship Leader",
  "Singer",
  "Keyboard",
  "Gitar",
  "Bass",
  "Drum",
  "MC",
  "Pembaca Firman",
  "Doa Syafaat",
  "Usher",
  "Kolektan",
  "Sound System",
  "Operator Slide",
  "Kamera",
  "Live Streaming",
  "Guru Sekolah Minggu",
];

/** "Singer 3" → ["Singer", 3]; null when the name has no number at the end. */
function splitNumber(name: string): [string, number] | null {
  const m = name.trim().match(/^(.*?\S)\s*(\d+)$/);
  return m ? [m[1], Number(m[2])] : null;
}

interface Suggestion {
  name: string;
  /** komisi names already using it (empty for built-in names) */
  usedIn: string[];
  /** proposed next number, e.g. "Singer 3" after Singer 1 & 2 */
  next?: boolean;
}

/**
 * Posisi names that match what is typed (2+ characters), from the church's own data (komisi + special line-ups)
 * and the built-in list. Starts-with first, then a word starting with it, then contains; most-used first.
 */
function matchPositions(q: string, known: Map<string, { name: string; usedIn: Set<string>; count: number }>, value: string[], limit = 6): Suggestion[] {
  const query = q.trim().toLowerCase();
  if (query.length < 2) return [];
  const inList = new Set(value.map((v) => v.toLowerCase()));
  const score = (name: string) => {
    const n = name.toLowerCase();
    if (n.startsWith(query)) return 0;
    if (n.split(/[\s/()-]+/).some((w) => w.startsWith(query))) return 1;
    if (n.includes(query)) return 2;
    return -1;
  };
  const out: (Suggestion & { s: number; c: number })[] = [];
  for (const k of known.values()) {
    const sc = score(k.name);
    if (sc < 0 || inList.has(k.name.toLowerCase())) continue;
    out.push({ name: k.name, usedIn: [...k.usedIn], s: sc, c: k.count });
  }
  out.sort((a, b) => a.s - b.s || b.c - a.c || a.name.localeCompare(b.name));

  // next number for a numbered posisi already in this list ("Singer 1", "Singer 2" → "Singer 3")
  const nextUp: Suggestion[] = [];
  const bases = new Map<string, { base: string; max: number }>();
  for (const v of value) {
    const sp = splitNumber(v);
    if (!sp) continue;
    const key = sp[0].toLowerCase();
    bases.set(key, { base: sp[0], max: Math.max(bases.get(key)?.max ?? 0, sp[1]) });
  }
  for (const { base, max } of bases.values()) {
    const name = `${base} ${max + 1}`;
    if (score(base) >= 0 && !inList.has(name.toLowerCase())) nextUp.push({ name, usedIn: [], next: true });
  }
  const seen = new Set(nextUp.map((x) => x.name.toLowerCase()));
  return [...nextUp, ...out.filter((x) => !seen.has(x.name.toLowerCase()))].slice(0, limit).map(({ name, usedIn, next }) => ({ name, usedIn, next }));
}

/** "Wor" in "Worship Leader" → Worship Leader with the matched part bold. */
function Highlight({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(q.trim().toLowerCase());
  if (i < 0 || !q.trim()) return <>{text}</>;
  const j = i + q.trim().length;
  return (
    <>
      {text.slice(0, i)}
      <b className="font-bold text-brand">{text.slice(i, j)}</b>
      {text.slice(j)}
    </>
  );
}

const arrowCls = "grid place-items-center h-9 w-9 shrink-0 rounded-xl text-brand hover:bg-brand/15 disabled:opacity-25 active:scale-90 transition";

/** Posisi as a sortable list of removable rows (shown above the field) + an input with a "Tambah" button + quick suggestions. */
export function PositionsEditor({
  value,
  onChange,
  original,
  draft,
  setDraft,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  original: string[];
  draft: string;
  setDraft: (v: string) => void;
}) {
  const [error, setError] = useState("");
  const [announce, setAnnounce] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const { ministries, services } = useApp();
  // every posisi name the church already uses (komisi templates + special line-ups) + the built-in list
  const known = useMemo(() => {
    const map = new Map<string, { name: string; usedIn: Set<string>; count: number }>();
    const put = (name: string, where?: string) => {
      const key = name.trim().toLowerCase();
      if (!key) return;
      const cur = map.get(key) ?? { name: name.trim(), usedIn: new Set<string>(), count: 0 };
      if (where) {
        cur.usedIn.add(where);
        cur.count++;
      }
      map.set(key, cur);
    };
    for (const m of ministries) m.positions.forEach((p) => put(p, m.name));
    for (const sv of services)
      for (const [mid, list] of Object.entries(sv.customPositions ?? {})) list.forEach((p) => put(p, ministries.find((m) => m.id === mid)?.name));
    POSITION_SUGGESTIONS.forEach((p) => put(p));
    return map;
  }, [ministries, services]);
  // -1 = nothing highlighted: Enter adds exactly what was typed; ↓ moves into the suggestions
  const [active, setActive] = useState(-1);
  const [hideMatches, setHideMatches] = useState(false);
  const matches = hideMatches ? [] : matchPositions(draft, known, value);
  const has = (p: string) => value.some((x) => x.toLowerCase() === p.toLowerCase());

  const add = (raw: string) => {
    const names = raw
      .split("\n")
      .map((p) => p.trim().replace(/\s+/g, " "))
      .filter(Boolean);
    if (!names.length) return;
    const dupes = names.filter(has);
    const fresh = [...new Set(names.filter((p) => !has(p)))];
    if (fresh.length) {
      onChange([...value, ...fresh]);
      haptic("tap");
    }
    setError(dupes.length ? tr("“{p}” sudah ada.", { p: dupes[0] }) : "");
    setDraft("");
    inputRef.current?.focus();
  };

  const remove = async (p: string) => {
    // removing a posisi that already exists hides its old schedule — make sure that's intended
    if (original.includes(p) && !(await ask({ title: tr("Hapus posisi “{p}”?", { p }), message: tr("Jadwal lama untuk posisi ini tidak akan tampil lagi setelah disimpan."), confirmText: tr("Hapus"), tone: "danger" }))) return;
    onChange(value.filter((x) => x !== p));
    haptic("tap");
  };

  const suggestions = POSITION_SUGGESTIONS.filter((p) => !has(p));
  const [showAllSuggestions, setShowAllSuggestions] = useState(false);
  const PREVIEW = 3;
  const shownSuggestions = showAllSuggestions ? suggestions : suggestions.slice(0, PREVIEW);
  const hiddenCount = suggestions.length - shownSuggestions.length;

  return (
    <div className="mb-4">
      <span className="block text-sm font-medium text-ink-soft mb-2">
        {tr("Posisi / slot")} <span className="font-normal">({value.length})</span>
      </span>

      {/* added posisi, in the order the slots appear in Atur Jadwal */}
      {value.length > 0 ? (
        <>
          {value.length > 1 && (
            <p className="flex items-center gap-1.5 text-[length:calc(12px*var(--fs))] text-ink-soft mb-2">
              <GripVertical size={14} aria-hidden /> {tr("Tahan & geser (atau pakai panah) untuk mengatur urutan slot di jadwal.")}
            </p>
          )}
          <SortableList
            items={value}
            getKey={(p) => p}
            className="space-y-1.5 mb-3"
            label={tr("Urutan posisi")}
            onReorder={(next, { item, to }) => {
              onChange(next);
              setAnnounce(tr("{item} dipindah ke urutan {p}", { item, p: to + 1 }));
            }}
            renderItem={(p, h) => (
              <div
                className={cn(
                  "flex items-center gap-2 rounded-2xl border bg-brand-soft pl-2 pr-1 py-1 animate-[gf-pop_0.18s_ease-out]",
                  h.dragging ? "border-brand" : "border-brand/30",
                )}
              >
                <GripVertical size={18} className="shrink-0 text-brand/60" aria-hidden />
                <span className="w-5 shrink-0 text-center text-[length:calc(13px*var(--fs))] font-semibold text-brand/70">{h.index + 1}</span>
                <span className="flex-1 min-w-0 truncate text-[length:calc(15px*var(--fs))] font-medium text-brand">{p}</span>
                {value.length > 1 && (
                  <>
                    <button type="button" onClick={h.moveUp} disabled={h.isFirst} aria-label={tr("Naikkan {p}", { p })} className={arrowCls}>
                      <ChevronUp size={17} />
                    </button>
                    <button type="button" onClick={h.moveDown} disabled={h.isLast} aria-label={tr("Turunkan {p}", { p })} className={arrowCls}>
                      <ChevronDown size={17} />
                    </button>
                  </>
                )}
                <button type="button" onClick={() => remove(p)} aria-label={tr("Hapus {p}", { p })} className="grid place-items-center h-9 w-9 shrink-0 rounded-full text-brand hover:bg-brand/15 active:scale-90 transition">
                  <X size={16} strokeWidth={2.5} />
                </button>
              </div>
            )}
          />
          <p className="sr-only" aria-live="polite">
            {announce}
          </p>
        </>
      ) : (
        <p className="text-[length:calc(14px*var(--fs))] text-ink-soft rounded-xl bg-surface px-3 py-2.5 mb-3">{tr("Belum ada posisi. Tambahkan di bawah.")}</p>
      )}

      {/* add one */}
      <div className="flex gap-2">
        <input
          ref={inputRef}
          className={cn(inputCls, "flex-1 min-w-0 text-[length:max(16px,calc(16px*var(--fs)))]")}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError("");
            setActive(-1);
            setHideMatches(false);
          }}
          onKeyDown={(e) => {
            if (matches.length && e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => (i + 1) % matches.length);
            } else if (matches.length && e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => (i <= 0 ? matches.length - 1 : i - 1));
            } else if (e.key === "Escape" && matches.length) {
              // close the suggestions only, not the pop-up around the editor
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
              setHideMatches(true);
            } else if (e.key === "Enter") {
              e.preventDefault();
              add(active >= 0 && matches[active] ? matches[active].name : draft);
              setActive(-1);
            }
          }}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          aria-activedescendant={active >= 0 && matches[active] ? `${listId}-${active}` : undefined}
          onPaste={(e) => {
            // pasting a list (one per line) adds them all at once
            const text = e.clipboardData.getData("text");
            if (text.includes("\n")) {
              e.preventDefault();
              add(text);
            }
          }}
          placeholder={tr("Nama posisi, mis. Gitar")}
          enterKeyHint="done"
          aria-label={tr("Nama posisi baru")}
        />
        <Button type="button" onClick={() => add(draft)} disabled={!draft.trim()} className="shrink-0">
          <Plus size={16} /> {tr("Tambah")}
        </Button>
      </div>
      {matches.length > 0 && (
        <ul id={listId} role="listbox" aria-label={tr("Saran posisi")} className="mt-1.5 rounded-2xl border border-line bg-card p-1 shadow-lg animate-[gf-drop_.15s_ease-out]">
          {matches.map((m, i) => (
            <li key={m.name} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                // mousedown: add before the input loses focus
                onMouseDown={(e) => {
                  e.preventDefault();
                  add(m.name);
                  setActive(-1);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn("w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors", i === active ? "bg-brand-soft" : "hover:bg-surface")}
              >
                <Plus size={15} className="shrink-0 text-brand" />
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-[length:calc(15px*var(--fs))]">
                    <Highlight text={m.name} q={draft} />
                  </span>
                  {(m.next || m.usedIn.length > 0) && (
                    <span className="block truncate text-[length:calc(12px*var(--fs))] text-ink-soft">
                      {m.next ? tr("Urutan berikutnya") : tr("Dipakai di {list}", { list: m.usedIn.slice(0, 3).join(", ") + (m.usedIn.length > 3 ? "…" : "") })}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p className="text-[length:calc(13px*var(--fs))] text-danger-ink mt-1.5">{error}</p>
      ) : (
        original.length > 0 && <p className="text-[length:calc(12px*var(--fs))] text-ink-soft mt-1.5">{tr("Menghapus atau mengganti nama posisi akan memutus jadwal lama untuk posisi tersebut.")}</p>
      )}

      {/* or just choose */}
      {suggestions.length > 0 && matches.length === 0 && (
        <>
          <span className="block text-[length:calc(13px*var(--fs))] font-medium text-ink-soft mt-3 mb-2">{tr("Atau pilih cepat")}</span>
          <div className="flex flex-wrap gap-2">
            {shownSuggestions.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => add(p)}
                className="inline-flex items-center gap-1 min-h-9 rounded-full border border-dashed border-line bg-card px-3.5 py-1.5 text-[length:calc(14px*var(--fs))] text-ink hover:border-brand hover:text-brand active:scale-[.97] transition"
              >
                <Plus size={14} /> {p}
              </button>
            ))}
            {(hiddenCount > 0 || showAllSuggestions) && suggestions.length > PREVIEW && (
              <button
                type="button"
                onClick={() => setShowAllSuggestions((v) => !v)}
                aria-expanded={showAllSuggestions}
                className="inline-flex items-center min-h-9 rounded-full px-3 py-1.5 text-[length:calc(14px*var(--fs))] font-semibold text-brand hover:bg-brand-soft active:scale-[.97] transition"
              >
                {showAllSuggestions ? tr("Tampilkan lebih sedikit") : tr("Lihat semua (+{hiddenCount})", { hiddenCount })}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
