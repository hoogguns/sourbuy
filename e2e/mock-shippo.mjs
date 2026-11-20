// A stand-in for Shippo's API, for the end-to-end tests only (started by playwright.config.ts).
// It answers the four calls the app makes, the way Shippo documents them, and lets a test set what USPS
// "says" about a tracking number. Nothing here ever reaches the real Shippo or USPS.
import { createServer } from "node:http";
import { randomInt } from "node:crypto";

const port = Number(process.argv[2] || 3999);
const tracks = new Map(); // tracking number -> status
let last = null; // the last /shipments/ request, so tests can check what was sent

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const readJson = (req) =>
  new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch { resolve({}); } });
  });

createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  const auth = req.headers.authorization ?? "";
  if (url.pathname === "/health") return send(res, 200, { ok: true });
  if (url.pathname === "/__last") return send(res, 200, last ?? {});
  if (url.pathname === "/__set" && req.method === "POST") {
    const b = await readJson(req);
    tracks.set(b.tracking_number, b.status);
    return send(res, 200, { ok: true });
  }
  if (url.pathname.startsWith("/labels/")) {
    res.writeHead(200, { "content-type": "application/pdf" });
    return res.end("%PDF-1.4\n% test label\n");
  }
  if (!/^ShippoToken shippo_test_/.test(auth)) return send(res, 401, { detail: "Invalid token" });

  if (url.pathname === "/shipments/" && req.method === "POST") {
    const body = await readJson(req);
    last = { body, auth };
    return send(res, 201, {
      object_id: "shp_e2e",
      status: "SUCCESS",
      rates: [
        { object_id: "rate_priority", amount: "9.85", currency: "USD", provider: "USPS", servicelevel: { token: "usps_priority", name: "Priority Mail" } },
        { object_id: "rate_ga", amount: "5.40", currency: "USD", provider: "USPS", servicelevel: { token: "usps_ground_advantage", name: "Ground Advantage" } },
        { object_id: "rate_ups", amount: "3.10", currency: "USD", provider: "UPS", servicelevel: { token: "ups_ground", name: "Ground" } },
      ],
    });
  }
  if (url.pathname === "/transactions/" && req.method === "POST") {
    const body = await readJson(req);
    // Real Shippo refuses the label when our side of it (address_from) has no email.
    if (!last?.body?.address_from?.email) return send(res, 201, { object_id: "txn_bad", status: "ERROR", messages: [{ text: 'Attribute "address_from.email" must not be empty' }] });
    if (body.rate !== "rate_ga") return send(res, 201, { object_id: "txn_bad", status: "ERROR", messages: [{ text: `unexpected rate ${body.rate}` }] });
    const tn = `9205${Array.from({ length: 18 }, () => randomInt(10)).join("")}`;
    tracks.set(tn, "PRE_TRANSIT");
    return send(res, 201, { object_id: `txn_${tn}`, status: "SUCCESS", tracking_number: tn, label_url: `http://127.0.0.1:${port}/labels/${tn}.pdf` });
  }
  const t = url.pathname.match(/^\/tracks\/usps\/([A-Z0-9]+)$/i);
  if (t && req.method === "GET") return send(res, 200, { tracking_number: t[1], tracking_status: { status: tracks.get(t[1]) ?? "UNKNOWN" } });
  if (url.pathname === "/refunds/" && req.method === "POST") return send(res, 201, { status: "SUCCESS" });
  return send(res, 404, { detail: "Not found" });
}).listen(port, "127.0.0.1", () => console.log(`mock Shippo on ${port}`));
