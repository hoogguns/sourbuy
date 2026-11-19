import Link from "next/link";
import { Logo } from "./Logo";
import { AccountMenu } from "./AccountMenu";
import { GuideCredits } from "./GuideCredits";
import { PrivacyChoicesButton } from "./Telemetry";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-forest/10 bg-cream/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
        <Link href="/" className="tap flex items-center" aria-label="Sour Buy home">
          <Logo />
        </Link>
        <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-4">
          <Link href="/how-we-price-damage" className="tap hidden items-center px-2 text-sm font-semibold text-forest hover:underline sm:flex">How we price damage</Link>
          <Link href="/same-day-utah" className="tap hidden items-center px-2 text-sm font-semibold text-forest hover:underline md:flex">Same-day Utah</Link>
          <AccountMenu />
          <Link href="/sell" className="tap inline-flex items-center whitespace-nowrap rounded-full bg-forest px-4 text-sm font-bold text-lime hover:bg-forest-2">
            <span className="hidden min-[380px]:inline">Get my&nbsp;</span>offer
          </Link>
        </nav>
      </div>
    </header>
  );
}

const FOOTER_LINKS: [string, string][] = [
  ["About", "/about"],
  ["Sell your phone", "/sell"],
  ["How it works", "/how-it-works"],
  ["Condition guide", "/condition-guide"],
  ["Same-day Utah", "/same-day-utah"],
  ["Challenge an offer", "/challenge"],
  ["Contact", "/contact"],
  ["FAQ", "/faq"],
  ["Privacy Policy", "/privacy"],
  ["Terms of Service", "/terms"],
  ["Accessibility", "/accessibility"],
];

/**
 * The Selling Tech Guides blog is WordPress, served by Caddy beside this app, so it gets a plain <a>:
 * next/link would prefetch it as if it were one of our pages. Keep the trailing slash: Caddy only
 * routes "/selling-tech-guides/…" to WordPress.
 */
const GUIDES_HREF = "/selling-tech-guides/";

export function SiteFooter() {
  const year = new Date().getFullYear();
  const linkClass = "tap flex items-center text-sm text-cream/90 hover:text-lime";
  return (
    <footer className="mt-24 bg-forest text-cream">
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-8">
          <div className="min-w-0 max-w-sm flex-1 basis-40">
            <Logo tone="light" />
            <p className="mt-3 text-sm text-cream/80">Your phone might be sour. Our offer shouldn&rsquo;t be.</p>
          </div>
          <nav aria-label="Footer" className="order-3 grid w-full grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-3 md:order-2 md:w-auto">
            {FOOTER_LINKS.map(([label, href]) => (
              <Link key={href} href={href} className={linkClass}>
                {label}
              </Link>
            ))}
            <a href={GUIDES_HREF} className={linkClass}>Guides</a>
            <PrivacyChoicesButton className={`${linkClass} text-left`} />
          </nav>
          <div className="order-2 md:order-3">
            <GuideCredits variant="footer" />
          </div>
        </div>
        <div className="mt-10 border-t border-cream/15 pt-6 text-sm text-cream/75">
          <p>Hand-made in the United States of America by BRANDONPETERSON</p>
          <p className="mt-1">© {year} Sour Buy. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
