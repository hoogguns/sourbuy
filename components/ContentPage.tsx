import { Fragment } from "react";
import Link from "next/link";
import { pageBySlug, type ContentPageDef } from "@/content/pages";
import { SITE_URL } from "@/app/seo";
import { GuideCredits } from "./GuideCredits";

/** Pages long enough for the Guides roll (in the margin on wide screens, a dark break partway down on phones). */
const QUIET_PAGES = new Set(["challenge", "privacy", "terms", "accessibility"]);

export function ContentPage({ page, children }: { page: ContentPageDef; children?: React.ReactNode }) {
  const url = `${SITE_URL}/${page.slug}`;
  const faqs: [string, string][] =
    page.faq ?? (page.slug === "faq" ? page.sections.filter((s) => s.h).map((s) => [s.h!, s.p.join(" ")] as [string, string]) : []);
  const related = (page.related ?? []).map(pageBySlug).filter((p): p is ContentPageDef => !!p);
  const rolls = page.sections.length >= 4 && !QUIET_PAGES.has(page.slug);

  // Structured data describes only what's on the page: no ratings, reviews or invented addresses.
  const ld: object[] = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Sour Buy", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: page.title, item: url },
      ],
    },
  ];
  if (faqs.length)
    ld.push({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
  if (page.areaServed)
    ld.push({
      "@context": "https://schema.org",
      "@type": "Service",
      name: `iPhone buyback in ${page.areaServed.split(",")[0]}`,
      serviceType: "Used phone buyback",
      provider: { "@type": "Organization", name: "Sour Buy", url: `${SITE_URL}/` },
      areaServed: { "@type": "City", name: page.areaServed },
      url,
    });

  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      {page.kicker && <p className="inline-flex rounded-full bg-lemon px-3 py-1 text-sm font-bold text-forest">{page.kicker}</p>}
      <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-forest sm:text-5xl">{page.title}</h1>
      {page.draftNotice && <p className="mt-4 rounded-xl border-2 border-dashed border-sour/40 p-3 text-sm font-semibold text-sour">{page.draftNotice}</p>}
      <div className="mt-6 space-y-8">
        {page.sections.map((s, i) => (
          <Fragment key={i}>
            {rolls && i === 2 && <GuideCredits variant="break" place={page.slug} />}
            <section>
              {s.h && <h2 className="text-2xl font-bold text-forest">{s.h}</h2>}
              {s.p.map((t, j) => <p key={j} className="mt-3 text-lg leading-relaxed text-ink/85">{t}</p>)}
              {s.list && (
                <ul className="mt-3 space-y-2">
                  {s.list.map((t) => <li key={t} className="flex gap-3 text-lg text-ink/85"><span aria-hidden className="mt-2.5 h-2.5 w-2.5 shrink-0 rounded-full bg-lime-deep" />{t}</li>)}
                </ul>
              )}
            </section>
          </Fragment>
        ))}
        {page.faq && page.faq.length > 0 && (
          <section aria-labelledby="faq-h">
            <h2 id="faq-h" className="text-2xl font-bold text-forest">Quick answers</h2>
            <dl className="mt-3 space-y-4">
              {page.faq.map(([q, a]) => (
                <div key={q}>
                  <dt className="text-lg font-bold text-ink">{q}</dt>
                  <dd className="mt-1 text-lg leading-relaxed text-ink/85">{a}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
      {children}
      {page.cta && (
        <Link href={page.cta.href} className="tap mt-10 inline-flex items-center rounded-full bg-forest px-7 py-4 text-lg font-extrabold text-lime">{page.cta.label}</Link>
      )}
      {related.length > 0 && (
        <nav aria-label="Related" className="mt-12 border-t border-forest/10 pt-6">
          <p className="text-sm font-bold uppercase tracking-wide text-stone">Keep reading</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {related.map((r) => (
              <li key={r.slug}>
                <Link href={`/${r.slug}`} className="tap flex items-center rounded-2xl border-2 border-forest/15 bg-white px-4 py-3 font-semibold text-forest hover:border-forest/40">{r.title}</Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {rolls && <GuideCredits variant="gutter" place={page.slug} />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
    </article>
  );
}
