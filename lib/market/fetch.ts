import "server-only";
import https from "node:https";
import dns from "node:dns";
import zlib from "node:zlib";
import type { LookupFunction } from "node:net";
import { checkFeedUrl, isPublicAddress } from "./url";

export { checkFeedUrl, maskUrl } from "./url";

/**
 * Fetches a price source Brandon pasted in. The link may be a private, paid URL, so it is only ever
 * read here on the server and never sent to a browser.
 *
 * Guard rails, because "fetch any URL" is a classic way to reach things you shouldn't:
 *  - https only, standard port only
 *  - the address it resolves to must be on the public internet: no localhost, private ranges, cloud
 *    metadata (169.254.169.254) and so on. The check runs inside the connection's own DNS lookup, so a
 *    name can't pass the check and then quietly point somewhere else when we connect.
 *  - at most 3 redirects (each one re-checked), 20 seconds, 5 MB.
 */
export const MAX_FEED_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

const safeLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { all: true, family: 0 }, (err, addresses) => {
    if (err) return (callback as (e: Error | null, a: string, f: number) => void)(err, "", 0);
    const list = addresses as dns.LookupAddress[];
    const bad = list.find((a) => !isPublicAddress(a.address));
    if (!list.length || bad) {
      const e = Object.assign(new Error(`Refusing to connect to a private address (${hostname})`), { code: "EPRIVATE" });
      return (callback as (e: Error | null, a: string, f: number) => void)(e, "", 0);
    }
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    (callback as (e: null, a: string, f: number) => void)(null, list[0].address, list[0].family);
  });
};

export interface FeedResponse {
  body: string;
  contentType: string;
  finalUrl: string;
}

export async function fetchFeed(url: string, redirectsLeft = 3): Promise<FeedResponse> {
  const problem = checkFeedUrl(url);
  if (problem) throw new Error(problem);
  return new Promise<FeedResponse>((resolve, reject) => {
    const req = https.get(
      url,
      {
        lookup: safeLookup,
        timeout: TIMEOUT_MS,
        headers: {
          "user-agent": "SourBuyPriceCheck/1.0 (+https://sourbuy.com; once a day)",
          accept: "text/csv, application/json, text/html;q=0.9, text/plain;q=0.8, */*;q=0.5",
          "accept-encoding": "gzip, deflate, br",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) return reject(new Error("Too many redirects."));
          const next = new URL(res.headers.location, url).toString();
          return fetchFeed(next, redirectsLeft - 1).then(resolve, reject);
        }
        if (status !== 200) {
          res.resume();
          return reject(new Error(`The site answered ${status}${status === 401 || status === 403 ? " (check the link's access token)" : ""}.`));
        }
        const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
        const stream = enc === "gzip" ? res.pipe(zlib.createGunzip()) : enc === "deflate" ? res.pipe(zlib.createInflate()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : res;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_FEED_BYTES) {
            req.destroy(new Error("The page is bigger than 5 MB."));
            return;
          }
          chunks.push(c);
        });
        stream.on("end", () => resolve({ body: Buffer.concat(chunks).toString("utf8"), contentType: String(res.headers["content-type"] ?? ""), finalUrl: url }));
        stream.on("error", reject);
      }
    );
    req.on("timeout", () => req.destroy(new Error("The site took longer than 20 seconds.")));
    req.on("error", (e) => reject(new Error((e as { code?: string }).code === "EPRIVATE" ? "That link points at a private network address." : e.message)));
  });
}
