import Link from "next/link";
import { HeroPhone } from "@/components/HeroPhone";
import { ModelSearch } from "@/components/ModelSearch";

const steps = [
  { n: "1", t: "Tell us what you've got", d: "Model, storage, battery, and what's going on with it. No account, no phone number, no IMEI yet." },
  { n: "2", t: "See every dollar", d: "Your offer shows what the phone resells for, what each repair costs, and what we keep. Nothing hidden in a fog of fine print." },
  { n: "3", t: "Ship it or skip the mail", d: "Mail it in for the full standard offer, or along the Wasatch Front, hand it off the same day." },
];

const grades = [
  ["Excellent", "Looks close to new. Maybe a whisper of wear you have to hunt for."],
  ["Great", "Light, normal use marks. Nothing you'd notice across a table."],
  ["Good", "Visible scratches or scuffs on the body. Everything works."],
  ["Fair", "Heavy wear, deeper scratches or small dings. Still fully works."],
  ["Great, except one little thing", "Cracked glass, a tired port, a lens that took a hit — we price the specific repair, not the drama."],
];

const faqs = [
  ["Do you really buy cracked iPhones?", "Yes. If the glass is cracked but the display underneath works, we price the glass repair instead of treating the whole screen as dead. That's the whole point of us."],
  ["Do I need an account to get a quote?", "No. You can get an estimated offer without an account, an email address, or your IMEI. We only ask for contact details when you want a reply or decide to sell."],
  ["Which number should I compare with other buyers?", "Our standard mail-in offer. Same-day options cost us more to run, so they pay a little less — comparing a same-day price with someone else's mail-in price isn't apples to apples."],
  ["What if my phone turns out to be in better shape than I said?", "We'll raise your payout to match the grade we find, under the same pricing rules. If it's in worse shape, we'll show you exactly what changed before you decide."],
  ["Is same-day available where I live?", "Enter your ZIP when you start a quote. We currently cover approved ZIP codes from Logan to Provo plus Tooele, and we confirm a real time with you before you commit."],
  ["What phones do you buy?", "iPhones from the 11 generation onward (plus SE and e models), and Samsung Galaxy S phones from the S21 onward. Models whose details we haven't verified yet get a human quote instead of a guess."],
];

export default function Home() {
  return (
    <>
      {/* HERO */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-8 md:grid-cols-[1.15fr_1fr] md:pt-16">
        <div>
          <p className="inline-flex rounded-full bg-lemon px-3 py-1 text-sm font-bold text-forest">We buy cracked iPhones. For real money.</p>
          <h1 className="mt-4 text-[2.6rem] font-extrabold leading-[1.05] tracking-tight text-forest sm:text-6xl">
            Your phone&rsquo;s seen better days. Your wallet hasn&rsquo;t.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink/80">
            Cracked glass? Tired battery? A phone that&rsquo;s been through some things? Tell us what you&rsquo;ve got. We&rsquo;ll tell you
            what it&rsquo;s worth — without pretending one scratch makes it worthless.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href="/sell" className="tap inline-flex items-center justify-center rounded-full bg-forest px-7 py-4 text-lg font-extrabold text-lime shadow-lg shadow-forest/20 hover:bg-forest-2">
              Get My Offer
            </Link>
            <Link href="/how-we-price-damage" className="tap inline-flex items-center justify-center rounded-full border-2 border-forest px-7 py-4 text-lg font-bold text-forest hover:bg-mist">
              How We Price Damage
            </Link>
          </div>
          <ModelSearch />
        </div>
        <HeroPhone />
      </section>

      {/* HOW IT WORKS */}
      <section className="bg-white py-16" aria-labelledby="how">
        <div className="mx-auto max-w-6xl px-4">
          <h2 id="how" className="text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">How Sour Buy works</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {steps.map((s) => (
              <li key={s.n} className="rounded-[var(--radius-card)] border border-forest/10 bg-cream p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-lime font-extrabold text-forest">{s.n}</span>
                <h3 className="mt-4 text-xl font-bold">{s.t}</h3>
                <p className="mt-2 text-ink/75">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* CRACKED GLASS */}
      <section className="mx-auto max-w-6xl px-4 py-16" aria-labelledby="glass">
        <div className="rounded-[2rem] bg-forest p-8 text-cream md:p-12">
          <h2 id="glass" className="text-3xl font-extrabold tracking-tight sm:text-4xl">A cracked screen isn&rsquo;t a personality disorder.</h2>
          <p className="mt-4 max-w-2xl text-lg text-cream/85">
            If your glass is cracked but the display works beautifully, why should we price your phone like the entire screen is dead? We price
            the repair — not the drama.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl bg-forest-2 p-5">
              <p className="text-sm font-bold uppercase tracking-wide text-lime">Cracked glass, display works</p>
              <p className="mt-2 text-cream/85">Priced as a glass repair. The expensive OLED underneath is still good, so it keeps its value.</p>
            </div>
            <div className="rounded-2xl bg-forest-2 p-5">
              <p className="text-sm font-bold uppercase tracking-wide text-lemon">Display damaged too</p>
              <p className="mt-2 text-cream/85">Lines, dead spots or touch problems mean a full display replacement — and we&rsquo;ll show you that cost, line by line.</p>
            </div>
          </div>
          <Link href="/how-we-price-damage" className="tap mt-8 inline-flex items-center font-bold text-lime underline underline-offset-4">Read the full policy</Link>
        </div>
      </section>

      {/* FULFILLMENT */}
      <section className="mx-auto max-w-6xl px-4 py-8" aria-labelledby="ways">
        <h2 id="ways" className="text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">Mail it in, or keep it local</h2>
        <p className="mt-3 max-w-2xl text-ink/75">Comparing us with another buyer? Use our standard mail-in price. That&rsquo;s the apples-to-apples number.</p>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            ["Standard mail-in", "The full standard offer. We send a prepaid label; you get paid after inspection.", "Full offer"],
            ["Same-day drop-off", "Meet us at an approved spot in Ogden, Salt Lake City or Tooele. Inspection, then payout.", "A little less than mail-in"],
            ["Same-day courier", "We come to you on the Wasatch Front, inspect on the spot, and pay once it checks out.", "Lowest of the three"],
          ].map(([t, d, tag]) => (
            <div key={t} className="rounded-[var(--radius-card)] border-2 border-forest/10 bg-white p-6">
              <p className="text-xs font-bold uppercase tracking-wide text-stone">{tag}</p>
              <h3 className="mt-1 text-xl font-bold text-forest">{t}</h3>
              <p className="mt-2 text-ink/75">{d}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-stone">Same-day availability depends on your ZIP and our schedule. We confirm a real time with you before you commit.</p>
      </section>

      {/* CHALLENGE */}
      <section className="mx-auto max-w-6xl px-4 py-16" aria-labelledby="challenge">
        <div className="rounded-[2rem] bg-lemon p-8 md:p-12">
          <h2 id="challenge" className="text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">Think our offer is low? Challenge us.</h2>
          <p className="mt-3 max-w-2xl text-lg text-ink/80">
            We can handle constructive criticism. Usually. Every quote has a link to send us a competing offer — we review each one by hand and aim
            to reply within 12 hours. If it&rsquo;s a fair comparison and we can beat it without losing money, we will.
          </p>
        </div>
      </section>

      {/* GRADES */}
      <section className="mx-auto max-w-6xl px-4 py-8" aria-labelledby="grades">
        <h2 id="grades" className="text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">How we grade</h2>
        <dl className="mt-6 divide-y divide-forest/10 rounded-[var(--radius-card)] border border-forest/10 bg-white">
          {grades.map(([g, d]) => (
            <div key={g} className="grid gap-1 p-5 sm:grid-cols-[14rem_1fr]">
              <dt className="font-bold text-forest">{g}</dt>
              <dd className="text-ink/75">{d}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-ink/80">
          Please be honest about your phone. If you tell us it&rsquo;s in fair condition and we discover it&rsquo;s actually in great condition,
          we&rsquo;ll raise your payout. Yes, really. <Link href="/condition-guide" className="font-bold text-forest underline">See the full condition guide</Link>.
        </p>
      </section>

      {/* TRUST */}
      <section className="mx-auto max-w-6xl px-4 py-16" aria-labelledby="trust">
        <h2 id="trust" className="text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">We&rsquo;d rather explain a deduction than invent one.</h2>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {[
            "Every offer comes with a line-by-line breakdown and a quote number.",
            "Quotes are saved exactly as issued — we can't quietly change them later.",
            "We never ask for your IMEI just to show you a price.",
            "No fake reviews, no invented payout totals. We're new; we'd rather earn the testimonials.",
          ].map((t) => (
            <li key={t} className="flex gap-3 rounded-2xl bg-white p-5"><span aria-hidden className="mt-1 h-3 w-3 shrink-0 rounded-full bg-lime-deep" />{t}</li>
          ))}
        </ul>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 py-8" aria-labelledby="faq">
        <h2 id="faq" className="text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">Questions, answered</h2>
        <div className="mt-6 space-y-3">
          {faqs.map(([q, a]) => (
            <details key={q} className="group rounded-2xl border border-forest/10 bg-white p-5">
              <summary className="tap flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-forest">
                {q}<span aria-hidden className="text-2xl transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 text-ink/80">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* OWNER */}
      <section className="mx-auto max-w-4xl px-4 py-16" aria-labelledby="promise">
        <div className="relative rounded-[2rem] border-2 border-forest bg-white p-8 md:p-12">
          <p className="text-sm font-bold uppercase tracking-widest text-stone">A promise from the guy behind Sour Buy</p>
          <h2 id="promise" className="sr-only">Owner&rsquo;s promise</h2>
          <div className="mt-4 space-y-4 text-xl leading-relaxed text-ink">
            <p>We built Sour Buy because selling a phone shouldn&rsquo;t feel like negotiating with someone who thinks every scratch is a catastrophic event.</p>
            <p>We&rsquo;ll explain our numbers. We&rsquo;ll own our mistakes. And if you give us the chance to earn your business, we&rsquo;ll work hard to deserve it.</p>
            <p className="font-bold">That&rsquo;s my promise.</p>
          </div>
          <p className="mt-6 text-2xl font-extrabold text-forest" style={{ fontStyle: "italic" }}>Brandon Peterson</p>
          <p className="text-stone">Founder, Sour Buy</p>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="flex flex-col items-start gap-5 rounded-[2rem] bg-lime p-8 md:flex-row md:items-center md:justify-between md:p-12">
          <h2 className="text-3xl font-extrabold tracking-tight text-forest">Your phone is cracked. Our pricing isn&rsquo;t.</h2>
          <Link href="/sell" className="tap inline-flex items-center rounded-full bg-forest px-7 py-4 text-lg font-extrabold text-lime">Get My Offer</Link>
        </div>
      </section>
    </>
  );
}
