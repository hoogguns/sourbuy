import { SEO_PAGES } from "./seo-pages";

export interface PageSection { h?: string; p: string[]; list?: string[] }
export interface ContentPageDef {
  slug: string;
  title: string;
  description: string;
  kicker?: string;
  sections: PageSection[];
  cta?: { label: string; href: string };
  draftNotice?: string;
  /** question/answer pairs: rendered on the page and as FAQPage structured data */
  faq?: [string, string][];
  /** slugs of other pages to link to at the bottom (keeps landing pages connected, never orphaned) */
  related?: string[];
  /** city pages: adds Service structured data for that place */
  areaServed?: string;
}

const BASE_PAGES: ContentPageDef[] = [
  {
    slug: "how-we-price-damage",
    title: "How we price cracked glass and other damage",
    kicker: "The cracked-glass difference",
    description: "Cracked glass with a working display is a glass repair, not a dead screen. Here's exactly how Sour Buy prices damage on iPhones.",
    sections: [
      { p: ["A cracked screen isn't a personality disorder. If your glass is cracked but the display underneath works beautifully, why should we price your phone like the entire screen is dead? We price the repair — not the drama."] },
      { h: "Glass and display are two different things", p: ["The front of an iPhone is a sandwich: a sheet of cover glass on top, and the display panel (OLED on most models, LCD on the iPhone 11 and SE) underneath. When the glass cracks but the panel still shows a clean image and responds to touch everywhere, the expensive part is still healthy.", "On many models, that means the phone can be restored by replacing only the glass, which costs a fraction of a full display replacement. So that's what we deduct."] },
      { h: "When it really is the display", p: ["If you see colored lines, black spots, discoloration, or burn-in, or touch doesn't work everywhere, the display panel itself is damaged. That needs a full display replacement, and we'll show that larger cost on your quote as its own line."], list: ["Cracked glass, display works normally → glass repair estimate", "Cracked glass with lines, spots or touch problems → display replacement estimate", "Dead or black display → display replacement estimate", "Not sure? We price conservatively and raise your offer if inspection shows a healthy display"] },
      { h: "No double charging", p: ["One display replacement fixes every display problem at once, so if you tick three display issues we charge for one repair. Screen scratches don't cost you anything extra if the display is being replaced anyway. Your quote lists anything we didn't charge for, and why."] },
      { h: "Honest limits", p: ["Repair costs on your quote are estimates for that model. Glass-only repair isn't possible on every model or every crack, and we confirm the real condition at inspection. We'd rather explain a deduction than invent one."] },
    ],
    related: ["sell-cracked-iphone", "broken-iphone-value", "how-we-calculate-offers"],
    cta: { label: "Get my offer", href: "/sell" },
  },
  {
    slug: "how-it-works",
    title: "How Sour Buy works",
    description: "Get a transparent iPhone offer in a couple of minutes, then mail it in or use same-day options along Utah's Wasatch Front.",
    sections: [
      { h: "1. Tell us what you've got", p: ["Pick your iPhone, storage, color, carrier and battery health, then tell us how it looks and works. No account, email, or IMEI needed to see a price."] },
      { h: "2. See the math", p: ["Your offer comes with a line-by-line breakdown: what the phone resells for, each repair estimate, our costs, and our margin. Your quote is saved exactly as issued and stays valid for 14 days."] },
      { h: "3. Accept and hand it off", p: ["Accept online in about a minute. Mail-in pays the full standard offer, and we email you a prepaid label. If you're in an approved Utah ZIP code, same-day drop-off and courier pickup are available for slightly less, because they cost more to run."] },
      { h: "4. Inspection and payout", p: ["We inspect the phone and confirm the grade. If it's in better shape than you said, your offer goes up. If something's different, we show you exactly what changed before you decide. We only tell you you've been paid once the payment has actually gone through."] },
    ],
    related: ["how-we-calculate-offers", "same-day-utah", "condition-guide"],
    cta: { label: "Start my quote", href: "/sell" },
  },
  {
    slug: "condition-guide",
    title: "Condition guide: how we grade iPhones",
    description: "Excellent, Great, Good, Fair, or great-except-one-thing: what each grade means, cosmetic versus functional damage, and our honesty promise.",
    sections: [
      { p: ["Please be honest about your phone. If you tell us it's in fair condition and we discover it's actually in great condition, we'll raise your payout. Yes, really.", "And whether you dropped it, sat on it, or woke up one morning to discover a mysterious crack that absolutely nobody in your household knows anything about — we don't need the story. We just need to know what works."] },
      { h: "Cosmetic grades (everything works)", p: [], list: ["Excellent — looks close to new; any wear is hard to find", "Great — light, normal marks you wouldn't notice across a table", "Good — visible scratches or scuffs on the screen or body", "Fair — heavy wear, deeper scratches, or small dings"] },
      { h: "Great, except one little thing", p: ["Use this when the phone is in good shape apart from specific problems — cracked glass, a cracked back, a lens, a port, a button. Tap the part of the phone on our diagram and tick what's wrong. We deduct the estimated repair for each problem instead of downgrading the whole phone."] },
      { h: "Cosmetic vs. functional", p: ["Cosmetic damage affects how a phone looks (scratches, dents, cracked back glass). Functional damage affects how it works (display lines, touch failure, Face ID, charging, signal). Functional issues usually cost more to fix, and we list each one separately."] },
      { h: "Photos help", p: ["After you get your quote you can add guided photos: screen on, screen off, back, sides and a close-up of any damage. Honest photos mean no surprises at inspection. We strip location data before saving them, and only we can see them."] },
      { h: "What isn't guaranteed", p: ["Every offer is confirmed at inspection. A higher payout happens when inspection confirms a higher grade under the same pricing rules — not automatically."] },
    ],
    related: ["how-we-price-damage", "broken-iphone-value", "battery-health-resale-value"],
    cta: { label: "Get my offer", href: "/sell" },
  },
  {
    slug: "same-day-utah",
    title: "Same-day phone buyback in Utah",
    description: "Same-day iPhone buyback from Logan to Provo plus Tooele: drop-off or courier pickup, with exact prices on every quote.",
    sections: [
      { p: ["Live between Logan and Provo, or in the Tooele Valley? You may be able to skip the mailbox. Enter your ZIP when you start a quote and we'll show same-day prices if your ZIP is in an approved service area."] },
      { h: "Two same-day options", p: [], list: ["Drop-off — meet us at an approved location in Ogden, Salt Lake City, or Tooele. Pays a bit less than mail-in.", "Courier pickup — we come to you. Pays a bit less than drop-off, because driving costs more than parking."] },
      { h: "Why same-day pays less than mail-in", p: ["Same-day means a person, a car, and an on-the-spot inspection. Your quote shows the exact dollar difference and percentage, so you can decide whether skipping the shipping is worth it."] },
      { h: "Our honest fine print", p: ["We publish meet-point addresses only after they're verified, and we confirm a real time with you before you commit. A typical inspection takes about five minutes, but we won't rush it. You're paid once the inspection checks out and the payment has gone through."] },
      { h: "By area", p: ["Details for each part of the Wasatch Front: Ogden, Salt Lake City, Provo, Logan and Tooele — see the links below."] },
    ],
    related: ["sell-iphone-ogden", "sell-iphone-salt-lake-city", "sell-iphone-provo", "sell-iphone-logan", "sell-iphone-tooele"],
    cta: { label: "Check my ZIP", href: "/sell" },
  },
  {
    slug: "challenge",
    title: "Challenge an offer",
    description: "Got a better offer elsewhere? Send it to us from your Sour Buy quote and a real person will review it.",
    sections: [
      { p: ["Think our offer is low? Challenge us. We can handle constructive criticism. Usually."] },
      { h: "How it works", p: ["Open your quote and tap “The other guys offered more. Can you beat it?” We attach your device details automatically, so you only tell us who offered more and how much."] },
      { h: "What we compare", p: ["We look at whether the other offer is for the same model, storage and condition, whether it pays in cash on a similar timeline, and whether it comes with strings like store credit or a new contract. When it's a fair comparison and we can beat it without losing money, we will. When we can't, we'll tell you why."] },
      { h: "How fast", p: ["We aim to reply within 12 hours."] },
    ],
    cta: { label: "Get a quote first", href: "/sell" },
  },
  {
    slug: "about",
    title: "About Sour Buy",
    description: "Sour Buy is a Utah-based iPhone buyback built on transparent, repair-based pricing.",
    sections: [
      { p: ["Sour Buy started with a simple irritation: phone buyers who treat one crack as the end of the world. Other buyers saw a scratch. We saw a perfectly good phone with a scratch.", "We're a small, Utah-based operation run by Brandon Peterson. We price phones by what it actually costs to put them right, we show our math, and we answer our own messages."] },
      { h: "What we believe", p: [], list: ["That repair costs money. It doesn't cost your phone its dignity.", "That you should see every deduction, not just a final number.", "That a quote should mean something — so ours are saved exactly as issued."] },
    ],
    related: ["how-we-calculate-offers", "how-we-price-damage"],
    cta: { label: "Get my offer", href: "/sell" },
  },
  {
    slug: "contact",
    title: "Contact us",
    description: "Questions about a quote, a manual quote request, or anything else — reach the Sour Buy team.",
    sections: [
      { p: ["Have a quote number? Include it and we'll pull up your details. Looking for a manual quote on a tablet, watch, laptop, or a phone we don't price automatically yet? Tell us the model and condition."] },
      { h: "Response time", p: ["We're a small team and a real person reads every message. Price challenges get priority."] },
    ],
  },
  {
    slug: "faq",
    title: "Frequently asked questions",
    description: "Answers about selling a cracked iPhone, how offers are calculated, same-day Utah options, payment, and privacy.",
    sections: [
      { h: "Do you buy cracked iPhones?", p: ["Yes. If the glass is cracked but the display works, we price a glass repair rather than a dead screen."] },
      { h: "Do I need to create an account?", p: ["No. You can get an estimated offer without an account, email, or IMEI. When you accept, we ask for your name, email and the IMEI so we can run the order and check the phone isn't blocked."] },
      { h: "How long is a quote valid?", p: ["14 days from when it's issued. The quote is saved exactly as issued."] },
      { h: "Which offer should I compare with other buyers?", p: ["The standard mail-in offer. Same-day options pay a bit less because they cost more to run."] },
      { h: "What if my phone is financed?", p: ["We can quote it, but we can only complete the purchase once it's paid off."] },
      { h: "Do you buy phones reported lost or stolen?", p: ["No, and we check before paying."] },
      { h: "How do I get paid?", p: ["PayPal, Venmo or Zelle — you choose when you accept. We pay after inspection, and your tracking page only says \"Paid\" once the payment has actually gone through."] },
    ],
    cta: { label: "Get my offer", href: "/sell" },
  },
  {
    slug: "privacy",
    title: "Privacy Policy",
    description: "How Sour Buy collects, uses, and retains information.",
    sections: [
      { h: "What we collect to give you a quote", p: ["The device details and condition you choose, and your ZIP code to check same-day eligibility. We don't need your name, email, phone number, or IMEI to show a price."] },
      { h: "What we collect when you ask us to contact you", p: ["If you request a reply, challenge an offer, or sell a phone, we collect the contact details needed for that purpose and tell you why when we ask. When you sell, that includes where to send your payment (a PayPal, Venmo or Zelle handle — never bank or card numbers)."] },
      { h: "Photos", p: ["Photos you add are re-saved without their metadata (including location), stored privately, viewable only by us, and deleted after 90 days unless they're part of a completed purchase record."] },
      {
        h: "Site usage stats and live chat",
        p: [
          "When you browse sourbuy.com, we record which of our pages you visit, how far you get through the quote steps, the website that sent you here, any campaign tags in the link (like utm_source), and your general device type and browser (for example \"mobile, Safari\"). We use this to see what's working, fix what isn't, and let a real person at Sour Buy say hi while you're on the site.",
          "We don't record what you type into forms, your exact location, your IMEI, or anything that names you, and we don't keep your IP address with these records. You're known only by a random code stored in a cookie.",
          "This information is used only by Sour Buy. It's stored for us by the companies that host the site, and we don't sell it, share it with advertisers, or send it to outside tracking services such as Google Analytics or social media pixels.",
          "Messages that pop up while you're browsing are typed by a real person at Sour Buy, never sent automatically. If you reply, we keep the conversation with your usage record.",
          "Usage records, and any chat that goes with them, are deleted 180 days after your first visit.",
        ],
      },
      { h: "Fresh offers on our home page", p: ["When you get an instant quote, the phone's details and our offer may appear in the Fresh offers list on our home page: the model, storage, color, condition, battery health, carrier and lock status, any damage you told us about, and the mail-in offer, with a rough time such as \"3 hours ago\". It never shows anything about you: no ZIP code, contact details, quote number or link, whether the phone is paid off, or whether you sold it to us. Want yours taken off? Tell us through the contact page."] },
      { h: "Turning it off", p: ["Use Privacy choices at the bottom of any page to turn off usage stats, live messages, or both. Turning both off deletes your usage record right away. It doesn't change your offer or anything else about using the site."] },
      { h: "Cookies", p: ["We use a few small cookies: one saves your quote progress for up to 7 days, one holds the random code for usage stats and live chat for up to 180 days, one remembers your privacy choices if you change them, and, if you sign in, one keeps you signed in."] },
      { h: "Email", p: ["We send emails only about your own quote, order or challenge. Our email log records that a message was sent, not what it said."] },
      { h: "Retention", p: ["Unfinished quote drafts expire after 7 days. Contact details for inquiries that don't become a sale are deleted after 90 days. Records of completed purchases are kept as long as payment, fraud-prevention, tax, and legal obligations require."] },
      { h: "Your choices", p: ["You can ask to see, correct, or delete your information through the contact page. Some transaction records can't be deleted immediately when the law requires us to keep them."] },
      { h: "Security", p: ["Quote and transaction links use long random keys. Full IMEI numbers are never stored in plain text, and customer contact details are never shown on public pages."] },
    ],
  },
  {
    slug: "terms",
    title: "Terms of Service",
    description: "The terms that apply when you use sourbuy.com, get a quote, or sell a device to Sour Buy — including our rules on scraping and automated access.",
    sections: [
      { h: "Agreeing to these terms", p: ["By using sourbuy.com or getting a quote, you agree to these terms. If you don't agree, please don't use the site."] },
      { h: "Quotes", p: ["Online quotes are estimates based on the information you provide and are valid for 14 days. The final price is confirmed after inspection."] },
      { h: "Ownership", p: ["You must own the device, have the right to sell it, and turn off Activation Lock before sale. We don't buy devices reported lost, stolen, or financed but not yet paid off."] },
      { h: "Inspection differences", p: ["If inspection finds a different condition, we'll present a revised offer with the reason. You can accept it or ask for the device back."] },
      { h: "Payment", p: ["Payment is sent after inspection and is complete only when the payment has actually gone through."] },
      { h: "Price challenges", p: ["We review competing offers in good faith but don't guarantee to match or beat every offer."] },
      { h: "Privacy", p: ["Our Privacy Policy explains what we collect and why, including the site usage stats we record while you browse and how to turn them off. We don't sell your information."] },
      {
        h: "Our prices are for you, not for harvesting",
        p: [
          "The site, its quotes, offer amounts, pricing and the way we calculate them (together, \"our prices\") belong to Sour Buy. We give you a limited, personal, non-commercial permission to use the site to price and sell your own devices. You're welcome to show your quote to anyone helping you decide, or to another buyer to compare offers.",
          "That permission doesn't cover collecting, copying, republishing, reselling or otherwise using our prices for any commercial purpose. Without our written permission, you may not:",
        ],
        list: [
          "build or update a price list, comparison tool, database or pricing model from our prices or quotes;",
          "use our prices, quotes or pages to train, tune or feed an AI or machine-learning system;",
          "frame, mirror or republish any part of the site.",
        ],
      },
      {
        h: "No robots, scrapers or automated access",
        p: [
          "Don't use any robot, spider, scraper, script, headless browser or other automated means to access the site, request quotes, or collect anything from it, and don't help anyone else do so. The only exception is public search engines indexing our public pages while following our robots.txt file.",
          "Don't get around robots.txt, rate limits, blocks or any other measure we use to limit access. Don't disguise or rotate your identity, IP address or device to avoid them, and don't do anything that puts an unreasonable load on our systems.",
          "Need lots of numbers for a legitimate reason, like a batch of devices to sell? Ask us. We're friendly about it.",
        ],
      },
      {
        h: "If these rules are broken",
        p: [
          "We may slow down or block access, refuse or cancel quotes and transactions obtained through automated means or in breach of these terms, and end your permission to use the site, at any time and without notice. These rights are in addition to any other remedies the law gives us.",
        ],
      },
    ],
  },
  {
    slug: "accessibility",
    title: "Accessibility",
    description: "Sour Buy's commitment to an accessible website.",
    sections: [
      { p: ["We want everyone to be able to sell a phone here. The site is built mobile-first with large touch targets, keyboard navigation, visible focus, readable contrast, and respect for reduced-motion settings.", "If something gets in your way, please tell us through the contact page and we'll fix it — or help you complete your quote another way."] },
    ],
  },
];

export const PAGES: ContentPageDef[] = [...BASE_PAGES, ...SEO_PAGES];

export const pageBySlug = (slug: string) => PAGES.find((p) => p.slug === slug);
