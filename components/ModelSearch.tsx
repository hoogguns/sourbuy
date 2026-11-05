"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { brandName, matchModels, type SearchableModel } from "@/lib/search";

const gb = (n: number) => (n >= 1024 ? `${n / 1024}TB` : `${n}GB`);

/**
 * "iPhone 16 p" → iPhone 16 Pro / 16 Pro Max / 16 Plus, each with storage chips that jump
 * straight to the color step of the quote. Only priced models are in the catalog feed.
 * Each result shows its own maker (Apple iPhone…, Samsung Galaxy…).
 */
export function ModelSearch({ label = "Know exactly what you have? Search it.", compact = false }: { label?: string; compact?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [models, setModels] = useState<SearchableModel[] | null>(null);
  const [q, setQ] = useState("");
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    fetch("/api/catalog").then((r) => r.json()).then((d) => setModels(d.models ?? [])).catch(() => setModels([]));
  }, []);

  const results = useMemo(() => (models && q.trim().length >= 1 ? matchModels(models, q).slice(0, 6) : []), [models, q]);
  const focusRow = (i: number) => listRef.current?.querySelectorAll<HTMLAnchorElement>("a[data-row]")[i]?.focus();

  return (
    <div className={compact ? "" : "mt-8 max-w-xl"}>
      <label htmlFor={`${id}-q`} className="text-sm font-bold text-forest">{label}</label>
      <input
        id={`${id}-q`}
        type="search"
        autoComplete="off"
        spellCheck={false}
        value={q}
        placeholder="e.g. iPhone 16 Pro or Galaxy S24"
        aria-describedby={`${id}-count`}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && results.length) { e.preventDefault(); focusRow(0); }
          if (e.key === "Enter" && results[0]) { e.preventDefault(); router.push(`/sell?model=${results[0].slug}`); }
        }}
        className="mt-2 w-full rounded-2xl border-2 border-forest/20 bg-white px-4 py-3 text-lg outline-none focus:border-forest"
      />
      <p id={`${id}-count`} className="sr-only" aria-live="polite">
        {q.trim() ? `${results.length} matching phone${results.length === 1 ? "" : "s"}` : ""}
      </p>
      {results.length > 0 && (
        <ul ref={listRef} className="mt-2 divide-y divide-forest/10 overflow-hidden rounded-2xl border border-forest/15 bg-white shadow-lg shadow-forest/10">
          {results.map((m, i) => (
            <li key={m.slug} className="p-3">
              <Link data-row href={`/sell?model=${m.slug}`} className="tap flex items-center font-bold text-ink hover:underline"
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); focusRow(i + 1); }
                  if (e.key === "ArrowUp") { e.preventDefault(); if (i === 0) document.getElementById(`${id}-q`)?.focus(); else focusRow(i - 1); }
                }}>
                {brandName(m.manufacturer)} {m.name}
              </Link>
              <div className="mt-1 flex flex-wrap gap-2">
                {m.storage.map((s) => (
                  <Link key={s} href={`/sell?model=${m.slug}&storage=${s}`} aria-label={`${brandName(m.manufacturer)} ${m.name} ${gb(s)}`}
                    className="tap inline-flex items-center rounded-full bg-mist px-3 text-sm font-semibold text-forest hover:bg-lime">
                    {gb(s)}
                  </Link>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {models && q.trim().length >= 2 && results.length === 0 && (
        <p className="mt-2 text-sm text-ink/70">
          No priced match yet. <Link href={`/contact?topic=${encodeURIComponent(q.trim().slice(0, 40))}`} className="font-bold underline">Ask us for a human quote</Link>.
        </p>
      )}
    </div>
  );
}
