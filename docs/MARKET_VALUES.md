# Market values

Admin → **Market values**. Once a day (2–6 a.m. Utah time) the app itself:
1. reads every enabled **price source** (a link pasted in admin: CSV, JSON, an HTML price table, or a page with lines like "iPhone 14 Pro 256GB $412"), matches rows to our phones and remembers each price and the day it last changed;
2. for every phone + storage size it quotes, takes the source's price with the source's offset applied, or the **automatic estimate** (launch price × age) where no source lists it;
3. applies small same-source moves on its own (default ≤ 15%), ignores wobbles (< 2% or < $5), and puts everything else — first values, source switches, big swings, hidden sizes — in **Waiting for you**.

Values set by hand in Spot-check are locked and never replaced (Unlock hands them back). The quote line reads "Market data, Nov 3, 2026" (or "Market estimate, …" for the formula), dated the day the value last changed.

Source links can hold a paid access token: they're stored in the database, read only by the server, masked in the admin page and audit log. Fetching is https-only and refuses private/internal addresses (including after DNS). Check a site's terms allow automated reading before adding it.

No cron or extra service: the scheduler starts with the app (`instrumentation.ts`). It is off in CI; set `MARKET_JOB=off` to switch it off elsewhere. "Check now" runs it on demand.
