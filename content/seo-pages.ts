import type { ContentPageDef } from "./pages";

/**
 * Landing pages people actually search for. Each one has to earn its place with information
 * that isn't on any other page — otherwise it's a doorway page, which search engines (rightly) punish.
 * City pages differ by real local facts: which ZIPs are in the area, whether a meet point is planned there,
 * and what's nearest if not. No invented reviews, stats or partnerships.
 */

const CITY_DISCLAIMER =
  "Same-day handoffs are being set up now. If your ZIP is in the service area your quote already shows same-day prices, and we confirm a real time with you before you commit to anything. Mail-in works from every US ZIP code today.";

export const SEO_PAGES: ContentPageDef[] = [
  {
    slug: "sell-my-iphone",
    title: "Sell my iPhone: what it's worth and how to get the most for it",
    kicker: "Selling 101",
    description: "How iPhone resale value is set, what lowers it, how to compare buyers fairly, and how to sell yours to Sour Buy in a few minutes.",
    sections: [
      { p: ["Selling an iPhone comes down to three questions: what's it worth to the next owner, what will it cost to get it ready for them, and how much hassle are you willing to put up with. Answer those honestly and the right offer gets obvious."] },
      { h: "What sets the price", p: ["Model and storage matter most. After that come condition, battery health, whether it's carrier-locked, and whether it's fully paid off. Color barely moves the needle on most models."], list: ["Newer model and more storage → higher value", "Cosmetic wear → small deductions", "Broken parts → the cost of the repair, not a write-off", "Carrier-locked or still financed → lower, or not sellable until it's sorted"] },
      { h: "Compare buyers apples to apples", p: ["Offers aren't always what they look like. Store credit isn't cash. A trade-in price tied to a new contract isn't the phone's value. And a pickup or same-day price usually includes the cost of someone's time. Line up the standard mail-in cash price from each buyer, for the same condition, and compare those."] },
      { h: "Before you sell", p: [], list: ["Back it up to iCloud or your computer", "Turn off Find My and sign out of iCloud", "Erase it: Settings → General → Transfer or Reset iPhone", "Take out the SIM card (or delete the eSIM)", "Check the IMEI: dial *#06#"] },
      { h: "Selling to us", p: ["Answer a few questions and you'll see a price with every deduction listed. No account, email or IMEI needed for the quote. Accept online, ship it with the label we send, and get paid after inspection. If the phone is in better shape than you said, the offer goes up."] },
    ],
    faq: [
      ["Do I need the original box or charger?", "No. We price the phone itself."],
      ["Can I sell a phone that's still on a payment plan?", "We can quote it, but we can only buy it once it's paid off."],
      ["How long is my quote good for?", "14 days. It's saved exactly as issued."],
    ],
    related: ["how-we-calculate-offers", "sell-cracked-iphone", "battery-health-resale-value"],
    cta: { label: "Get my offer", href: "/sell" },
  },
  {
    slug: "sell-cracked-iphone",
    title: "Sell a cracked iPhone without getting a dead-screen price",
    kicker: "Cracked is fine",
    description: "Cracked screen or cracked back? Learn how to check whether your display is actually damaged and what a cracked iPhone is really worth.",
    sections: [
      { p: ["Most cracked iPhones aren't broken — they're cracked. That difference is worth real money, and plenty of buyers ignore it."] },
      { h: "Step 1: check the display under the crack", p: ["Open a plain white page, like a blank note, and turn the brightness up. Then look for these:"], list: ["Lines running across the screen", "Black spots or blotches that don't move", "Green, pink or yellow tints", "Areas where touch doesn't register — try dragging an app icon slowly across the whole screen"] },
      { p: ["If you see none of those, the display panel underneath is probably fine and only the glass is damaged. Tell us that, and we price a glass repair instead of a whole new screen."] },
      { h: "Cracked back glass", p: ["Back glass is cosmetic on its own: the phone works fine. We deduct the back-glass repair estimate for your model and nothing else. If the crack runs into the camera area, say so; a cracked lens cover is a separate, smaller repair."] },
      { h: "Protect what's left", p: ["Put clear tape or a cheap screen protector over sharp edges so the crack doesn't spread in your pocket, and so nobody gets cut handling it. It doesn't change your quote, but it can stop a glass repair from turning into a display repair before the phone reaches us."] },
      { h: "Not sure?", p: ["Pick \"Not sure\" and we'll price it as a display repair to be safe. If inspection shows the display is healthy, we raise your offer to the glass-only price."] },
    ],
    faq: [
      ["Will you buy it if the screen is completely black?", "Yes, as long as the phone itself powers on. A dead display is priced as a display replacement."],
      ["Should I fix the crack before selling?", "Usually not. A repair shop charges retail; our deduction is based on what the repair costs us."],
    ],
    related: ["how-we-price-damage", "broken-iphone-value", "condition-guide"],
    cta: { label: "Price my cracked iPhone", href: "/sell" },
  },
  {
    slug: "iphone-buyback",
    title: "iPhone buyback vs. selling it yourself vs. trading it in",
    kicker: "Your options",
    description: "An honest comparison of iPhone buyback services, private sales and carrier or store trade-ins — speed, money, safety and hassle.",
    sections: [
      { p: ["There are three common ways to turn an old iPhone into money. None is best for everyone, so here's the trade-off for each — including where we're not the right fit."] },
      { h: "Sell it yourself", p: ["Listing on a marketplace usually gets the highest price, because you're selling straight to the next owner. You also take on the work: photos, listings, questions, meetups, payment scams, and the occasional buyer who claims it arrived broken. If you have the time and patience, it's worth considering."] },
      { h: "Trade it in", p: ["Carrier and store trade-ins are convenient when you're buying a new phone anyway. The catch: the value often comes as credit spread over a contract, and damaged phones tend to drop to a low flat price. Read the fine print for what happens if you leave early."] },
      { h: "Buyback service", p: ["A buyback company buys the phone outright, inspects it, and pays you in cash. You give up some money compared with a private sale, because the buyer handles repairs, resale and risk — in exchange you skip the hassle. The question is how much less, and whether they show their math."] },
      { h: "How Sour Buy does buyback", p: [], list: ["Every deduction is a line on your quote, so you can see exactly what you're giving up", "Cracked glass with a working display is priced as a glass repair", "Quotes are frozen for 14 days and confirmed at inspection", "If another buyer offers more for the same phone in the same condition, challenge us — a real person reviews it"] },
    ],
    faq: [
      ["Is buyback safe?", "With a reputable buyer, yes: you're not meeting strangers or handling chargebacks. Erase the phone and turn off Find My first, whoever you sell to."],
      ["Why is the buyback price lower than a private sale?", "The buyer pays for inspection, repairs, resale fees, returns and their own margin. We list those on your quote."],
    ],
    related: ["how-we-calculate-offers", "sell-my-iphone", "challenge"],
    cta: { label: "See my buyback price", href: "/sell" },
  },
  {
    slug: "how-we-calculate-offers",
    title: "How we calculate your offer",
    kicker: "Show your work",
    description: "The exact method behind every Sour Buy iPhone offer: market value, our margin, repair deductions, battery, carrier lock and same-day adjustments.",
    sections: [
      { p: ["We'd rather explain a deduction than invent one. Here's the whole recipe."] },
      { h: "1. Start with the market", p: ["For each model and storage size, we start from what that phone actually sells for used, based on recent sale prices from a major US resale marketplace. A person approves each number before it can be used, and odd-looking data (say, a bigger storage size selling for less than a smaller one) is held back for a human to price."] },
      { h: "2. Take our share, out loud", p: ["The standard mail-in offer sits at a fixed percentage below that market value. That gap covers inspection, refurbishing, selling fees, shipping, returns and our margin. Same-day drop-off and courier pickup sit a bit further below, because a person and a car cost more than a shipping label. Your quote shows the exact dollar difference."] },
      { h: "3. Deduct what it costs to fix", p: ["Each problem you tell us about is deducted as the estimated repair for your model, not as a vague grade. One display replacement fixes every display problem, so we never charge for the same repair twice. Battery health and a carrier lock have their own deductions."] },
      { h: "4. Floors and rounding", p: ["Every offer has to leave us a small minimum margin, and we round down to whole dollars. If the numbers don't work, we say so instead of showing a fake price."] },
      { h: "5. Frozen, then confirmed", p: ["Your quote is saved exactly as issued, along with the version of the pricing rules that produced it, and stays valid for 14 days. At inspection we confirm the condition. If it's better than you said, the offer goes up. If it's different, we show you what changed before anything is final."] },
    ],
    faq: [
      ["Do you change prices often?", "Market values are refreshed as the used market moves. Your quote never changes after it's issued."],
      ["Can I see the breakdown for my phone?", "Yes — it's on every quote, under \"Why this number\"."],
    ],
    related: ["how-we-price-damage", "battery-health-resale-value", "iphone-buyback"],
    cta: { label: "See my breakdown", href: "/sell" },
  },
  {
    slug: "broken-iphone-value",
    title: "What is a broken iPhone worth?",
    kicker: "Broken isn't worthless",
    description: "How much a broken iPhone is worth depends on what's broken. Here's how each common problem affects value, from cracked glass to a phone that won't turn on.",
    sections: [
      { p: ["\"Broken\" covers everything from a hairline crack to a phone that's been at the bottom of a lake. The value depends on which part failed and what it costs to replace it — so the useful question isn't \"is it broken?\" but \"what exactly is wrong?\""] },
      { h: "Usually a modest deduction", p: [], list: ["Cracked front glass with a working display", "Cracked back glass", "Cracked camera lens cover", "A sticky or dead button", "A charging port that's loose or fussy", "Dents and dings on the frame"] },
      { h: "Usually a bigger deduction", p: [], list: ["Display damage: lines, spots, tints, burn-in, dead touch, or no picture", "Face ID not working", "A camera that won't focus or shows black", "A bent frame", "No cellular service"] },
      { h: "Needs a human", p: ["If the phone won't turn on at all, or it's been soaked recently, a form can't tell us what's inside. We'll look at it by hand rather than guess. Adding photos and answering the follow-up questions helps us get you a number faster."] },
      { h: "When we can't buy it", p: ["Phones reported lost or stolen, blocked by a carrier, still locked to someone's iCloud account, or not yet paid off. Those rules protect you and the next owner."] },
    ],
    faq: [
      ["Is a water-damaged iPhone worth anything?", "Often, yes, especially if it still powers on. Water damage is priced case by case."],
      ["What if more than one thing is broken?", "Tick them all. Each repair is listed separately, and overlapping repairs are only charged once."],
    ],
    related: ["sell-cracked-iphone", "how-we-price-damage", "condition-guide"],
    cta: { label: "Price my broken iPhone", href: "/sell" },
  },
  {
    slug: "battery-health-resale-value",
    title: "Battery health and iPhone resale value",
    kicker: "Tired battery? We get it.",
    description: "Where to find your iPhone's battery health, what the percentage means for resale value, and whether replacing the battery before you sell is worth it.",
    sections: [
      { h: "Find your number", p: ["Go to Settings → Battery → Battery Health (on some newer iOS versions it's under Battery Health & Charging). The percentage is your battery's capacity compared with when it was new. If it says \"Service\", the battery is worn enough that Apple recommends replacing it."] },
      { h: "What it means for price", p: ["Batteries are consumables, so a lower number is normal on an older phone. Buyers deduct for it because the next owner will want a healthy battery. On our quotes, phones at 94% and above usually see no battery deduction at all, and the deduction grows in steps below that. Your quote shows the exact amount as its own line."] },
      { h: "Should you replace it first?", p: ["Usually not. A professional battery replacement typically costs more than the deduction we take for a worn battery, because we replace batteries at our cost, not retail. You'd be paying more to get back less."] },
      { h: "Don't know the number?", p: ["Pick \"I'm not sure\" and we'll apply a small, standard deduction. We read the real number at inspection, and if it's better, your offer goes up."] },
      { h: "What actually wears a battery", p: ["Heat and time do most of the damage: charging in a hot car, gaming while plugged in, years of full-to-empty cycles. iOS's Optimized Charging helps the next phone last longer, but it can't undo past wear."] },
    ],
    faq: [
      ["Does a third-party battery affect value?", "Sometimes. iPhones may show a \"non-genuine part\" message, which some buyers deduct for. Mention it and we'll price it fairly."],
      ["Is 80% bad?", "It's worn, not broken. The phone still sells; it just gets the larger battery deduction."],
    ],
    related: ["how-we-calculate-offers", "sell-my-iphone", "condition-guide"],
    cta: { label: "Get my offer", href: "/sell" },
  },

  // ───────── cities ─────────
  {
    slug: "sell-iphone-ogden",
    title: "Sell your iPhone in Ogden",
    kicker: "Weber & Davis Counties",
    description: "Sell an iPhone in Ogden, Roy, Layton or anywhere in Weber and Davis counties — mail-in today, same-day drop-off or pickup as it opens.",
    areaServed: "Ogden, Utah",
    sections: [
      { p: ["Sour Buy is run out of northern Utah, so Ogden is home turf. Get a quote in a couple of minutes, see every deduction, and choose how to hand it off."] },
      { h: "Where we cover", p: ["Our Weber and Davis service area currently includes Ogden (84401, 84403, 84404, 84405), North Ogden, Roy, Clearfield, Syracuse, Layton, Kaysville, Farmington, Centerville, Bountiful, Woods Cross and North Salt Lake. Enter your ZIP on the first step to check yours."] },
      { h: "Hand-off options", p: [], list: ["Mail-in: the full standard offer, prepaid label, available now", "Same-day drop-off at an Ogden meet point — we only publish the exact spot once it's verified", "Same-day courier pickup at your place, for a little less"] },
      { h: "Moving away?", p: ["Leaving Hill AFB on orders, finishing up at Weber State, or just relocating? Mail-in works from any US address, so you can get a quote now and ship from wherever you land."] },
      { h: "Fine print", p: [CITY_DISCLAIMER] },
    ],
    related: ["same-day-utah", "sell-iphone-salt-lake-city", "sell-iphone-logan"],
    cta: { label: "Check my Ogden ZIP", href: "/sell" },
  },
  {
    slug: "sell-iphone-salt-lake-city",
    title: "Sell your iPhone in Salt Lake City",
    kicker: "Salt Lake County",
    description: "Sell an iPhone in Salt Lake City, Murray, Sandy, West Valley or anywhere in Salt Lake County, with a transparent quote and same-day options.",
    areaServed: "Salt Lake City, Utah",
    sections: [
      { p: ["Salt Lake County is our biggest service area, from downtown and the Avenues to Herriman and Draper. Same price math as everywhere else; more ways to hand it off."] },
      { h: "Where we cover", p: ["Salt Lake City ZIPs including 84101–84106, 84108, 84109, 84111 and 84116, plus South Salt Lake, Holladay, Murray, West Valley City, Kearns, Taylorsville, Cottonwood Heights, Midvale, Sandy, West Jordan, South Jordan, Riverton, Herriman and Draper."] },
      { h: "Hand-off options", p: [], list: ["Mail-in: the full standard offer, available now", "Same-day drop-off at a Salt Lake City meet point once it's verified", "Same-day courier pickup anywhere in the county"] },
      { h: "Students and upgraders", p: ["Upgrading at the end of a semester at the U, or switching carriers? Get the quote before you trade in, so you know what your old phone is worth in cash. Then decide."] },
      { h: "Fine print", p: [CITY_DISCLAIMER] },
    ],
    related: ["same-day-utah", "sell-iphone-ogden", "sell-iphone-provo"],
    cta: { label: "Check my Salt Lake ZIP", href: "/sell" },
  },
  {
    slug: "sell-iphone-provo",
    title: "Sell your iPhone in Provo and Utah County",
    kicker: "Utah County",
    description: "Sell an iPhone in Provo, Orem, Lehi, American Fork and across Utah County — mail-in now, same-day courier pickup as it opens.",
    areaServed: "Provo, Utah",
    sections: [
      { p: ["Utah County is the southern end of our same-day area, from Lehi and Saratoga Springs down to Provo."] },
      { h: "Where we cover", p: ["Provo (84601, 84602, 84604, 84606), Orem, Vineyard, Lindon, Pleasant Grove, American Fork, Alpine, Lehi, Saratoga Springs and Eagle Mountain."] },
      { h: "Hand-off options", p: ["There's no Utah County meet point planned yet, so same-day here means courier pickup: we come to you. If you're happy to drive, the nearest planned drop-off is in Salt Lake City and pays a little more than pickup. Mail-in pays the most and works today."] },
      { h: "End-of-semester tip", p: ["BYU and UVU move-out weeks are when a lot of phones change hands. Lock in a quote early — it's good for 14 days — so you're not scrambling with everything else on your list."] },
      { h: "Fine print", p: [CITY_DISCLAIMER] },
    ],
    related: ["same-day-utah", "sell-iphone-salt-lake-city", "sell-my-iphone"],
    cta: { label: "Check my Utah County ZIP", href: "/sell" },
  },
  {
    slug: "sell-iphone-logan",
    title: "Sell your iPhone in Logan and Cache Valley",
    kicker: "Cache Valley & Box Elder",
    description: "Sell an iPhone in Logan, North Logan, Smithfield, Providence or Brigham City — transparent quotes, mail-in now and same-day pickup as it opens.",
    areaServed: "Logan, Utah",
    sections: [
      { p: ["Cache Valley is the northern end of our same-day area. Up here the handy option is usually mail-in or a courier pickup."] },
      { h: "Where we cover", p: ["Logan (84321) and the USU campus ZIP (84322), North Logan, Providence, Smithfield and Brigham City."] },
      { h: "Hand-off options", p: ["We don't have a meet point planned in Cache Valley yet. Same-day here means courier pickup; the nearest planned drop-off is in Ogden. Mail-in pays the full standard offer and works now — a prepaid label means you don't pay shipping."] },
      { h: "Aggies, this one's for you", p: ["Heading home for the summer or graduating from USU? A phone sitting in a drawer loses value every month. Get a quote now; it's valid for 14 days."] },
      { h: "Fine print", p: [CITY_DISCLAIMER] },
    ],
    related: ["same-day-utah", "sell-iphone-ogden", "sell-cracked-iphone"],
    cta: { label: "Check my Cache Valley ZIP", href: "/sell" },
  },
  {
    slug: "sell-iphone-tooele",
    title: "Sell your iPhone in Tooele",
    kicker: "Tooele Valley",
    description: "Sell an iPhone in Tooele or Grantsville without driving to Salt Lake: transparent quotes, mail-in now and a planned Tooele meet point.",
    areaServed: "Tooele, Utah",
    sections: [
      { p: ["Tooele Valley gets its own spot on our map, so you don't have to make the drive around the lake to sell a phone."] },
      { h: "Where we cover", p: ["Tooele (84074) and Grantsville (84029)."] },
      { h: "Hand-off options", p: [], list: ["Mail-in: the full standard offer, available now", "Same-day drop-off at a Tooele meet point — published once it's verified", "Same-day courier pickup, for a little less than drop-off"] },
      { h: "Cracked, dropped or tired?", p: ["Valley wind and gravel driveways are hard on phones. If yours has a cracked screen but the display still works, we price the glass repair, not a dead screen."] },
      { h: "Fine print", p: [CITY_DISCLAIMER] },
    ],
    related: ["same-day-utah", "sell-iphone-salt-lake-city", "sell-cracked-iphone"],
    cta: { label: "Check my Tooele ZIP", href: "/sell" },
  },
];
