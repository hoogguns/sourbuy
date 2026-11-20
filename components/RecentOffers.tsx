"use client";
import "./recent-offers.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MIN_FEED, type PublicOffer } from "@/lib/recent-offers";

const usd = (cents: number) => `$${Math.floor(cents / 100).toLocaleString("en-US")}`;

/**
 * "Fresh offers": the latest real instant quotes, drifting up like receipts. Loads only when it's about to be
 * seen. Hover, focus or the pause button holds it still; reduced motion gets a still, scrollable list.
 * With fewer than MIN_FEED real quotes it shows nothing at all, rather than a thin or padded list.
 */
export function RecentOffers() {
  const [offers, setOffers] = useState<PublicOffer[] | null>(null);
  const [paused, setPaused] = useState(false);
  const markerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = markerRef.current;
    if (!el) return;
    let live = true;
    const load = () =>
      fetch("/api/recent-quotes", { headers: { accept: "application/json" } })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (live) setOffers(Array.isArray(d?.offers) ? d.offers : []); })
        .catch(() => { if (live) setOffers([]); });
    if (!("IntersectionObserver" in window)) { load(); return () => { live = false; }; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); load(); } }, { rootMargin: "800px 0px" });
    io.observe(el);
    return () => { live = false; io.disconnect(); };
  }, []);

  if (!offers || offers.length < MIN_FEED) return <span ref={markerRef} aria-hidden="true" className="block h-px w-px" />;

  const dur = Math.max(offers.length, 4) * 7;
  return (
    <section className="sbo-band" aria-labelledby="offers-h">
      <div className="sbo-inner mx-auto max-w-6xl px-4">
        <div>
          <p className="sbo-kicker">Fresh offers</p>
          <h2 id="offers-h" className="sbo-title">What phones are getting right now</h2>
          <p className="sbo-text">
            The latest instant quotes from sourbuy.com, priced exactly as shown. Device details only, never anything about who asked.
          </p>
          <Link href="/sell" className="tap sbo-cta">Get my offer</Link>
        </div>
        <div className="sbo-roll" data-paused={paused ? "true" : undefined}>
          <div className="sbo-head">
            <span className="sbo-label">From the quote desk</span>
            <button type="button" className="sbo-pause" onClick={() => setPaused((p) => !p)} aria-pressed={paused} aria-label={paused ? "Play the offers" : "Pause the offers"}>
              {paused ? "Play" : "Pause"}
            </button>
          </div>
          <div className="sbo-window" tabIndex={0} role="region" aria-label="Recent offers">
            {/* Listed twice so the roll loops without a seam; the second copy is hidden from screen readers. */}
            <ul className="sbo-track" style={{ "--dur": `${dur}s` } as React.CSSProperties}>
              {[0, 1].map((copy) =>
                offers.map((o, n) => (
                  <li key={`${copy}-${n}`} className="sbo-card" aria-hidden={copy === 1 ? true : undefined}>
                    <article className="sbo-ticket">
                      <p className="sbo-ago">{o.ago}</p>
                      <h3 className="sbo-model">{o.model}</h3>
                      <p className="sbo-spec">{o.storage} · {o.color}</p>
                      <ul className="sbo-tags">
                        <li>{o.damage.length ? `${o.condition}, except…` : o.condition}</li>
                        {o.battery && <li>{o.battery}</li>}
                        {o.carrier && <li>{o.carrier}</li>}
                      </ul>
                      {o.damage.length > 0 && (
                        <ul className="sbo-damage">{o.damage.map((d) => <li key={d}>{d}</li>)}</ul>
                      )}
                      <p className="sbo-offer"><span>{usd(o.offerCents)}</span> mail-in offer</p>
                    </article>
                  </li>
                )),
              )}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
