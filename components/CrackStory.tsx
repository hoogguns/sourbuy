"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PhoneArt } from "./PhoneArt";

const BEATS = [
  {
    kicker: "The cracked-glass difference",
    title: "A cracked screen isn’t a personality disorder.",
    body: "Here’s a phone with cracked glass. Look closely: the display underneath is still lit, sharp and answering every tap.",
  },
  {
    kicker: "What a lot of buyers do",
    title: "They stop at the crack.",
    body: "Broken glass gets graded like a dead screen, and your phone gets priced as if it needs the most expensive part replaced.",
  },
  {
    kicker: "What we do",
    title: "We look under the glass.",
    body: "On many models the glass and the display are separate layers. If the display works, only the glass needs fixing, and that costs a fraction of a whole new display.",
  },
  {
    kicker: "So your quote says",
    title: "We price the repair, not the drama.",
    body: "The glass repair shows up as its own line. If the display really is damaged (lines, dark spots, touch that doesn’t respond), you’ll see that cost instead, line by line.",
  },
];

/**
 * Scrollytelling: the phone stays pinned while four short beats scroll past it, and each beat changes what the
 * phone shows. The text is plain, readable content in order (that's what search engines and screen readers get);
 * the phone is decoration that follows along. An IntersectionObserver watches a thin band across the screen and
 * reports which beat is crossing it, so there are no scroll listeners and nothing runs while you're not scrolling.
 */
export function CrackStory() {
  const [beat, setBeat] = useState(0);
  const beatsRef = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    let settle = 0;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const n = Number((e.target as HTMLElement).dataset.beat);
          // Fling through the story and the phone doesn't flicker through every state; it settles where you stop.
          window.clearTimeout(settle);
          settle = window.setTimeout(() => setBeat(n), 140);
        }
      },
      // A 2%-tall band 58% of the way down the screen: a beat is "current" while it crosses that line.
      { rootMargin: "-58% 0px -40% 0px" },
    );
    beatsRef.current.forEach((el) => el && io.observe(el));
    return () => { window.clearTimeout(settle); io.disconnect(); };
  }, []);

  return (
    <section className="crack-story bg-forest text-cream" aria-labelledby="glass" data-beat={beat}>
      {/* Block layout on phones on purpose: a sticky child can only stick within its own grid cell,
          so in a one-column grid the phone would scroll away with its row. */}
      <div className="mx-auto max-w-6xl px-4 md:grid md:grid-cols-2 md:gap-12">
        {/* Pinned phone. Purely visual: everything it shows is also said in the text beside it. */}
        <div className="crack-story-stage" aria-hidden="true">
          <div className="crack-story-phone">
            <PhoneArt hidden className="is-instant h-full w-full" />
            <span className="story-tag story-tag-dead">Other buyers: &ldquo;dead screen&rdquo;</span>
            <span className="story-tag story-tag-ok">Display: works perfectly</span>
            <span className="story-tag story-tag-line">Glass repair only</span>
          </div>
        </div>

        <div className="crack-story-beats">
          {BEATS.map((b, i) => (
            <div key={b.title} ref={(el) => { beatsRef.current[i] = el; }} data-beat={i} className="crack-story-beat">
              <div className={`rounded-[var(--radius-card)] p-6 transition-colors duration-500 md:p-8 ${beat === i ? "bg-forest-2" : "bg-forest-2/40"}`}>
                <p className="text-sm font-bold uppercase tracking-wide text-lime">{b.kicker}</p>
                {i === 0 ? (
                  <h2 id="glass" className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{b.title}</h2>
                ) : (
                  <h3 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">{b.title}</h3>
                )}
                <p className="mt-3 text-lg text-cream/85">{b.body}</p>
                {i === BEATS.length - 1 && (
                  <Link href="/how-we-price-damage" className="tap mt-4 inline-flex items-center font-bold text-lime underline underline-offset-4">
                    Read the full policy
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
