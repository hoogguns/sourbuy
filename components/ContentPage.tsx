import Link from "next/link";
import type { ContentPageDef } from "@/content/pages";

export function ContentPage({ page, children }: { page: ContentPageDef; children?: React.ReactNode }) {
  const faqLd =
    page.slug === "faq"
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: page.sections.filter((s) => s.h).map((s) => ({ "@type": "Question", name: s.h, acceptedAnswer: { "@type": "Answer", text: s.p.join(" ") } })),
        }
      : null;
  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      {page.kicker && <p className="inline-flex rounded-full bg-lemon px-3 py-1 text-sm font-bold text-forest">{page.kicker}</p>}
      <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-forest sm:text-5xl">{page.title}</h1>
      {page.draftNotice && <p className="mt-4 rounded-xl border-2 border-dashed border-sour/40 p-3 text-sm font-semibold text-sour">{page.draftNotice}</p>}
      <div className="mt-6 space-y-8">
        {page.sections.map((s, i) => (
          <section key={i}>
            {s.h && <h2 className="text-2xl font-bold text-forest">{s.h}</h2>}
            {s.p.map((t, j) => <p key={j} className="mt-3 text-lg leading-relaxed text-ink/85">{t}</p>)}
            {s.list && (
              <ul className="mt-3 space-y-2">
                {s.list.map((t) => <li key={t} className="flex gap-3 text-lg text-ink/85"><span aria-hidden className="mt-2.5 h-2.5 w-2.5 shrink-0 rounded-full bg-lime-deep" />{t}</li>)}
              </ul>
            )}
          </section>
        ))}
      </div>
      {children}
      {page.cta && (
        <Link href={page.cta.href} className="tap mt-10 inline-flex items-center rounded-full bg-forest px-7 py-4 text-lg font-extrabold text-lime">{page.cta.label}</Link>
      )}
      {faqLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />}
    </article>
  );
}
