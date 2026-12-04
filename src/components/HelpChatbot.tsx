"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Sparkles, Loader2, MessageCircleQuestion, RotateCcw, Send, X } from "lucide-react";
import { useApp } from "./providers";
import { cn } from "./ui";
import faqData from "@/data/faq.json";
import type { FaqItem } from "@/lib/chatbot/types";
import { buildIndex, faqRolesFor, match, related } from "@/lib/chatbot/match";
import { getSemanticStatus, onSemanticStatus, semanticScores, startSemantic, type SemanticStatus } from "@/lib/chatbot/semantic";
import { tr } from "@/lib/i18n";

const ALL_FAQ = faqData as FaqItem[];
const STORAGE_KEY = "graceflow-help-chat";
/** "1" once the user chose the smarter (semantic) mode; the ~145 MB download is opt-in, never automatic. */
const SMART_KEY = "graceflow-help-smart";

function smartChosen() {
  try {
    return localStorage.getItem(SMART_KEY) === "1";
  } catch {
    return false;
  }
}
/** Short "sedang mengetik..." pause so answers don't feel abrupt. */
const TYPING_MS = 550;
/** Shown as buttons in the welcome message (first ones the user's role can see). */
const POPULAR = ["konfirmasi-hadir", "berhalangan", "jadi-pengganti", "status-off-rehat", "lihat-tim", "ganti-foto", "koor-smart-fill", "admin-tambah-ibadah"];

type Msg =
  | { id: number; from: "user"; text: string }
  | { id: number; from: "bot"; kind: "welcome" }
  | { id: number; from: "bot"; kind: "answer"; faqId: string }
  | { id: number; from: "bot"; kind: "clarify"; options: string[] }
  | { id: number; from: "bot"; kind: "unknown"; q?: string }
  | { id: number; from: "bot"; kind: "note"; text: string }
  | { id: number; from: "bot"; kind: "category"; kategori: string };
/** A message before it gets its id (Omit distributed over the union). */
type NewMsg = Msg extends infer M ? (M extends Msg ? Omit<M, "id"> : never) : never;

function loadHistory(): Msg[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Msg[]) : null;
    return Array.isArray(parsed) && parsed.length ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(msgs: Msg[]) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(msgs.slice(-60)));
  } catch {
    /* ignore (private mode / storage full) */
  }
}

export function HelpChatbot() {
  const { me } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [sem, setSem] = useState<SemanticStatus>(getSemanticStatus);
  const inputRef = useRef<HTMLInputElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  /** Question to answer again once the smarter mode has finished loading. */
  const retryQ = useRef<string | null>(null);
  const waitingSmart = useRef(false);

  // FAQ visible to this user's role
  const roles = faqRolesFor(me?.role, (me?.coordinatorOf.length ?? 0) > 0);
  const roleKey = roles.join(",");
  const items = useMemo(() => ALL_FAQ.filter((f) => roleKey.split(",").includes(f.role)), [roleKey]);
  const index = useMemo(() => buildIndex(items), [items]);
  const byId = useMemo(() => new Map(items.map((f) => [f.id, f])), [items]);
  const categories = useMemo(() => [...new Set(items.filter((f) => f.kategori !== "Sapaan").map((f) => f.kategori))], [items]);
  const popular = useMemo(() => POPULAR.filter((id) => byId.has(id)).slice(0, 5), [byId]);

  // restore this tab's history once
  useEffect(() => {
    const h = loadHistory();
    nextId.current = h.reduce((n, m) => Math.max(n, m.id + 1), 1);
    setMsgs(h);
  }, []);
  useEffect(() => {
    if (msgs.length) saveHistory(msgs);
  }, [msgs]);

  useEffect(() => onSemanticStatus(setSem), []);

  const push = useCallback((m: NewMsg | NewMsg[]) => {
    const list = (Array.isArray(m) ? m : [m]).map((x) => ({ ...x, id: nextId.current++ }) as Msg);
    setMsgs((prev) => [...prev, ...list]);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => fabRef.current?.focus());
  }, []);

  // first open: welcome message. The semantic model only loads if the user opted in earlier
  // (then it comes from the browser cache, no new download).
  useEffect(() => {
    if (!open) return;
    if (!msgs.length) push({ from: "bot", kind: "welcome" });
    if (smartChosen()) startSemantic(ALL_FAQ);
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Esc closes
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  // keep the newest message in view
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, typing, open]);

  const replyLater = (m: NewMsg) => {
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      push(m);
    }, TYPING_MS);
  };

  const ask = async (text: string, echo = true) => {
    const q = text.trim();
    if (!q || typing) return;
    if (echo) {
      setInput("");
      push({ from: "user", text: q });
    }
    setTyping(true);
    const started = Date.now();
    const semantic = await semanticScores(q);
    const r = match(index, q, semantic);
    const wait = Math.max(0, TYPING_MS - (Date.now() - started));
    setTimeout(() => {
      setTyping(false);
      if (r.kind === "answer") push({ from: "bot", kind: "answer", faqId: r.best.item.id });
      else if (r.kind === "clarify") push({ from: "bot", kind: "clarify", options: r.options.map((o) => o.item.id) });
      else push({ from: "bot", kind: "unknown", q });
    }, wait);
  };

  /** Opt-in: download the language model (once), then answer the question that wasn't understood. */
  const enableSmart = (q?: string) => {
    try {
      localStorage.setItem(SMART_KEY, "1");
    } catch {
      /* ignore */
    }
    retryQ.current = q ?? null;
    waitingSmart.current = true;
    startSemantic(ALL_FAQ);
  };

  // smarter mode finished loading (or failed) after the user turned it on
  useEffect(() => {
    if (!waitingSmart.current || (sem.state !== "ready" && sem.state !== "off")) return;
    waitingSmart.current = false;
    const q = retryQ.current;
    retryQ.current = null;
    if (sem.state === "off") {
      push({ from: "bot", kind: "note", text: tr("Maaf, pemahaman yang lebih pintar tidak bisa dipakai di perangkat ini (") + sem.reason + tr("). Coba tanyakan dengan kata lain ya.") });
      return;
    }
    push({ from: "bot", kind: "note", text: q ? tr("Sudah siap! Saya coba jawab lagi pertanyaanmu…") : tr("Sudah siap! Silakan tanyakan lagi pertanyaanmu.") });
    if (q) setTimeout(() => ask(q, false), 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sem]);

  /** A button with a known FAQ: show it as if the user asked that question. */
  const pick = (faqId: string) => {
    const f = byId.get(faqId);
    if (!f || typing) return;
    push({ from: "user", text: f.pertanyaan });
    replyLater({ from: "bot", kind: "answer", faqId });
  };

  const pickCategory = (kategori: string) => {
    if (typing) return;
    push({ from: "user", text: kategori });
    replyLater({ from: "bot", kind: "category", kategori });
  };

  const go = (link: string) => {
    close();
    if (link !== pathname) router.push(link);
  };

  const reset = () => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setMsgs([]);
    push({ from: "bot", kind: "welcome" });
    inputRef.current?.focus();
  };

  if (!me) return null;

  const chip =
    "w-full flex items-center justify-between gap-3 border-b border-line py-2.5 text-left text-[length:calc(14.5px*var(--fs))] sm:text-[length:calc(15px*var(--fs))] text-ink hover:text-brand transition-colors after:content-['→'] after:text-ink-soft after:shrink-0";
  const pill = "rounded-full border border-line px-3 py-1 text-[length:calc(13px*var(--fs))] sm:text-[length:calc(14px*var(--fs))] text-ink-soft hover:border-brand hover:text-brand transition-colors";

  const renderBot = (m: Extract<Msg, { from: "bot" }>) => {
    if (m.kind === "welcome") {
      return (
        <>
          <p>
            {tr("Halo,")} {me.name.split(" ")[0]}{tr("! Saya asisten bantuan GraceFlow. Mau tanya cara memakai aplikasi ini? Ketik pertanyaanmu, atau pilih di bawah:")}
          </p>
          <p className="mt-2.5 text-[length:calc(12px*var(--fs))] sm:mt-3 sm:text-[length:calc(13px*var(--fs))] font-semibold uppercase tracking-[0.08em] text-ink-soft">{tr("Pertanyaan populer")}</p>
          <div className="mt-1 flex flex-col border-t border-line">
            {popular.map((id) => (
              <button key={id} className={chip} onClick={() => pick(id)}>
                {byId.get(id)!.pertanyaan}
              </button>
            ))}
          </div>
          <p className="mt-2.5 text-[length:calc(12px*var(--fs))] sm:mt-3 sm:text-[length:calc(13px*var(--fs))] font-semibold uppercase tracking-[0.08em] text-ink-soft">{tr("Atau pilih topik")}</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {categories.map((k) => (
              <button key={k} className={pill} onClick={() => pickCategory(k)}>
                {k}
              </button>
            ))}
          </div>
        </>
      );
    }
    if (m.kind === "category") {
      return (
        <>
          <p>{tr("Ini pertanyaan tentang “")}{m.kategori}{tr("”. Pilih salah satu:")}</p>
          <div className="mt-2 flex flex-col border-t border-line">
            {items
              .filter((f) => f.kategori === m.kategori)
              .map((f) => (
                <button key={f.id} className={chip} onClick={() => pick(f.id)}>
                  {f.pertanyaan}
                </button>
              ))}
          </div>
        </>
      );
    }
    if (m.kind === "clarify") {
      return (
        <>
          <p>{tr("Maksudnya yang ini?")}</p>
          <div className="mt-2 flex flex-col border-t border-line">
            {m.options
              .filter((id) => byId.has(id))
              .map((id) => (
                <button key={id} className={chip} onClick={() => pick(id)}>
                  {byId.get(id)!.pertanyaan}
                </button>
              ))}
            <button
              className="text-[length:calc(13px*var(--fs))] sm:text-[length:calc(14px*var(--fs))] text-ink-soft underline text-left px-1 py-1"
              onClick={() => {
                push({ from: "user", text: tr("Bukan semuanya") });
                replyLater({ from: "bot", kind: "unknown" });
              }}
            >
              {tr("Bukan semuanya")}
            </button>
          </div>
        </>
      );
    }
    if (m.kind === "note") return <p>{m.text}</p>;
    if (m.kind === "unknown") {
      return (
        <>
          <p>{tr("Maaf, saya belum paham.")}</p>
          {sem.state === "idle" && (
            <div className="mt-2 border-l-2 border-brand pl-3">
              <p className="text-[length:calc(13px*var(--fs))] sm:text-[length:calc(14px*var(--fs))]">{tr("Mau saya pakai pemahaman bahasa yang lebih pintar? Saya jadi lebih mengerti pertanyaan dengan kata-kata sendiri.")}</p>
              <button
                onClick={() => enableSmart(m.q)}
                className="mt-2 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-brand text-white px-4 py-2 text-[length:calc(14px*var(--fs))] sm:py-2.5 sm:text-[length:calc(15px*var(--fs))] font-semibold hover:bg-brand-dark active:scale-[.98] transition"
              >
                <Sparkles size={17} /> {tr("Aktifkan")}
              </button>
              <p className="mt-1.5 text-[length:calc(12px*var(--fs))] text-ink-soft text-center">{tr("Unduh ±145 MB, sekali saja. Sebaiknya pakai Wi-Fi.")}</p>
            </div>
          )}
          {sem.state === "loading" && <p className="mt-2 text-[length:calc(13px*var(--fs))] sm:text-[length:calc(14px*var(--fs))] text-ink-soft">{tr("Sedang menyiapkan pemahaman bahasa… lihat progres di atas.")}</p>}
          <p className="mt-1">{tr("Coba tanyakan dengan kata lain yang lebih singkat, misalnya “cara konfirmasi hadir”. Kalau masih bingung, silakan hubungi sekretariat atau admin gereja.")}</p>
          <div className="mt-2 flex flex-col border-t border-line">
            {popular.slice(0, 3).map((id) => (
              <button key={id} className={chip} onClick={() => pick(id)}>
                {byId.get(id)!.pertanyaan}
              </button>
            ))}
          </div>
        </>
      );
    }
    const f = byId.get(m.faqId);
    if (!f) return <p>{tr("Maaf, jawaban ini tidak tersedia untuk akunmu.")}</p>;
    const more = f.kategori === "Sapaan" ? [] : related(items, f, 3);
    return (
      <>
        <p>{f.jawaban}</p>
        {f.langkah.length > 0 && (
          <ol className="mt-2 space-y-2">
            {f.langkah.map((s, i) => (
              <li key={i} className="flex gap-2 sm:gap-2.5">
                <span className="w-5 shrink-0 font-display text-[length:calc(20px*var(--fs))] leading-6 text-brand" aria-hidden>
                  {i + 1}
                </span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        )}
        {f.link && (
          <button
            onClick={() => go(f.link!)}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-brand text-white px-4 py-2.5 text-[length:calc(14.5px*var(--fs))] sm:py-3 sm:text-[length:max(16px,calc(16px*var(--fs)))] font-semibold hover:bg-brand-dark active:scale-[.98] transition"
          >
            {tr("Bawa saya ke sana")} <ArrowRight size={18} className="size-4 sm:size-[18px]" />
          </button>
        )}
        {more.length > 0 && (
          <>
            <p className="mt-2.5 text-[length:calc(12px*var(--fs))] sm:mt-3 sm:text-[length:calc(13px*var(--fs))] font-semibold uppercase tracking-[0.08em] text-ink-soft">{tr("Pertanyaan terkait")}</p>
            <div className="mt-1 flex flex-col border-t border-line">
              {more.map((r) => (
                <button key={r.id} className={chip} onClick={() => pick(r.id)}>
                  {r.pertanyaan}
                </button>
              ))}
            </div>
          </>
        )}
      </>
    );
  };

  return (
    <>
      {!open && (
        <button
          ref={fabRef}
          onClick={() => setOpen(true)}
          aria-label={tr("Buka bantuan: tanya cara memakai aplikasi")}
          aria-haspopup="dialog"
          className="fixed z-40 right-4 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] md:right-6 md:bottom-6 [html[data-install-banner]_&]:bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+9.5rem)] h-11 w-11 rounded-full bg-card text-ink border border-line shadow-[0_2px_10px_rgba(0,0,0,.08)] grid place-items-center hover:text-brand active:scale-95 transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
        >
          <MessageCircleQuestion size={20} strokeWidth={1.6} />
        </button>
      )}

      {open && (
        // phone: dim the page behind the floating panel; tapping it closes the chat
        <div className="fixed inset-0 z-50 bg-black/30 sm:hidden animate-[gf-fade_.2s_ease-out]" onClick={close} aria-hidden />
      )}

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tr("Bantuan GraceFlow")}
          className={cn(
            "fixed z-50 flex flex-col bg-surface text-ink shadow-[0_12px_40px_rgba(0,0,0,.12)] animate-[gf-up_.2s_ease-out]",
            // phone: floating panel above the bottom edge (not full screen); desktop: panel bottom-right
            "inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] h-[min(600px,calc(100dvh-5rem))] rounded-2xl border border-line overflow-hidden",
            "sm:inset-auto sm:right-6 sm:bottom-6 sm:w-[420px] sm:h-[min(700px,calc(100dvh-3rem))] sm:rounded-2xl sm:border sm:border-line sm:p-0 sm:overflow-hidden",
          )}
        >
          {/* header */}
          <div className="flex items-end gap-2 px-5 pt-4 pb-3 border-b border-line shrink-0">
            <div className="flex-1 min-w-0">
              <h2 className="font-display text-[length:calc(28px*var(--fs))] leading-none">{tr("Bantuan")}</h2>
              <p className="mt-1 text-[length:calc(13px*var(--fs))] text-ink-soft truncate">{tr("Tanya cara memakai GraceFlow")}</p>
            </div>
            <button onClick={reset} className="p-2 rounded-lg text-ink-soft hover:text-ink" aria-label={tr("Mulai percakapan baru")}>
              <RotateCcw size={18} strokeWidth={1.6} />
            </button>
            <button onClick={close} className="p-2 -mr-2 rounded-lg text-ink-soft hover:text-ink" aria-label={tr("Tutup bantuan")}>
              <X size={20} strokeWidth={1.6} />
            </button>
          </div>

          {sem.state === "loading" && (
            <div className="flex items-center gap-2 px-5 py-2 text-[length:calc(12px*var(--fs))] sm:text-[length:calc(13px*var(--fs))] border-b border-line text-brand shrink-0" role="status">
              <Loader2 size={15} className="animate-spin shrink-0" />
              <span className="flex-1">
                {sem.stage === "download" ? tr("Menyiapkan pemahaman bahasa (sekali saja)") : tr("Mempelajari daftar pertanyaan")}… {sem.pct}%
              </span>
            </div>
          )}

          {/* messages */}
          <div ref={listRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-[length:calc(15px*var(--fs))] leading-relaxed sm:text-[length:max(15.5px,calc(15.5px*var(--fs)))]" aria-live="polite">
            {msgs.map((m) =>
              m.from === "user" ? (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-xl rounded-br-sm bg-brand-soft text-ink px-3.5 py-2 break-words">{m.text}</div>
                </div>
              ) : (
                <div key={m.id} className="flex">
                  <div className="w-full break-words">{renderBot(m)}</div>
                </div>
              ),
            )}
            {typing && (
              <div className="flex" role="status" aria-label={tr("Sedang mengetik")}>
                <div className="text-ink-soft text-[length:calc(13.5px*var(--fs))] flex items-center gap-2">
                  <span className="flex gap-1" aria-hidden>
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="h-1.5 w-1.5 rounded-full bg-ink-soft animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
                    ))}
                  </span>
                  {tr("sedang mengetik...")}
                </div>
              </div>
            )}
          </div>

          {/* input */}
          <form
            className="flex items-center gap-2 px-4 py-3 border-t border-line bg-surface shrink-0"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <label htmlFor="help-chat-input" className="sr-only">
              {tr("Tulis pertanyaan")}
            </label>
            <input
              id="help-chat-input"
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={tr("Tulis pertanyaanmu…")}
              autoComplete="off"
              enterKeyHint="send"
              maxLength={200}
              className="flex-1 min-w-0 rounded-lg border border-line bg-card px-3.5 py-2.5 text-[length:max(16px,calc(16px*var(--fs)))] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            />
            <button
              type="submit"
              disabled={!input.trim() || typing}
              aria-label={tr("Kirim pertanyaan")}
              className="h-11 w-11 shrink-0 rounded-lg bg-brand text-white grid place-items-center hover:bg-brand-dark disabled:opacity-40 active:scale-95 transition"
            >
              <Send size={18} strokeWidth={1.8} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
