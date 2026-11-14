// A stand-in for PayPal's REST API, for the end-to-end tests only (started by playwright.config.ts).
// It answers the calls the app makes for Payouts the way PayPal documents them — including refusing a
// sender_batch_id it has already seen — and lets a test decide what happens to a payout item.
// Nothing here ever reaches PayPal.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";

const port = Number(process.argv[2] || 3998);
const CLIENT = process.env.E2E_PAYPAL_CLIENT || "e2e-client-id-not-real:e2e-client-secret-not-real";
const WEBHOOK_ID = process.env.E2E_PAYPAL_WEBHOOK_ID || "WH-E2E-NOT-REAL";
const GOOD_SIG = process.env.E2E_GOOD_SIG || "e2e-good-signature";
const TOKEN = "A21-e2e-access-token";

const batches = new Map(); // payout_batch_id -> { sender_batch_id, status, item }
const bySender = new Map(); // sender_batch_id -> payout_batch_id
let nextItemStatus = "PENDING";
let last = null;
let posts = 0;

const id = (p) => p + randomBytes(6).toString("hex").toUpperCase();
const send = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const readJson = (req) => new Promise((resolve) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch { resolve(null); } });
});
const itemView = (b) => ({ payout_item_id: b.item.payout_item_id, transaction_status: b.item.transaction_status, payout_batch_id: b.payout_batch_id, payout_item: b.item.payout_item });

createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  const auth = req.headers.authorization ?? "";
  if (url.pathname === "/health") return send(res, 200, { ok: true });
  // test controls
  if (url.pathname === "/__last") return send(res, 200, { ...(last ?? {}), posts });
  if (url.pathname === "/__next" && req.method === "POST") { nextItemStatus = (await readJson(req))?.status ?? "PENDING"; return send(res, 200, { ok: true }); }
  if (url.pathname === "/__item" && req.method === "POST") {
    const b = await readJson(req);
    const batch = [...batches.values()].find((x) => x.item.payout_item_id === b?.item_id);
    if (!batch) return send(res, 404, { error: "no such item" });
    batch.item.transaction_status = b.status;
    if (b.amount) batch.item.payout_item.amount.value = b.amount;
    batch.status = b.status === "SUCCESS" ? "SUCCESS" : batch.status;
    return send(res, 200, { ok: true });
  }

  if (url.pathname === "/v1/oauth2/token" && req.method === "POST") {
    if (auth !== `Basic ${Buffer.from(CLIENT).toString("base64")}`) return send(res, 401, { error: "invalid_client", error_description: "Client Authentication failed" });
    return send(res, 200, { access_token: TOKEN, token_type: "Bearer", expires_in: 32400 });
  }
  if (auth !== `Bearer ${TOKEN}`) return send(res, 401, { name: "AUTHENTICATION_FAILURE", message: "Authentication failed due to invalid authentication credentials." });

  if (url.pathname === "/v1/payments/payouts" && req.method === "POST") {
    posts++;
    const body = await readJson(req);
    last = { body };
    const sender = body?.sender_batch_header?.sender_batch_id;
    const item = body?.items?.[0];
    if (!sender || !item?.receiver || !item?.amount?.value) return send(res, 400, { name: "VALIDATION_ERROR", message: "Invalid request - see details", details: [{ field: "items", issue: "REQUIRED" }] });
    if (item.receiver === "refuse-me@example.com") return send(res, 422, { name: "UNPROCESSABLE_ENTITY", message: "The requested action could not be performed.", details: [{ issue: "RECEIVER_UNREGISTERED" }] });
    if (bySender.has(sender)) {
      const existing = bySender.get(sender);
      return send(res, 400, {
        name: "USER_BUSINESS_ERROR", message: `Batch with given sender_batch_id already exists`,
        details: [{ issue: "DUPLICATE_SENDER_BATCH_ID" }],
        links: [{ href: `http://127.0.0.1:${port}/v1/payments/payouts/${existing}`, rel: "self", method: "GET" }],
      });
    }
    const payout_batch_id = id("PB");
    const b = {
      payout_batch_id, sender_batch_id: sender, status: "PENDING",
      item: { payout_item_id: id("PI"), transaction_status: nextItemStatus, payout_item: { ...item, amount: { ...item.amount } } },
    };
    batches.set(payout_batch_id, b);
    bySender.set(sender, payout_batch_id);
    return send(res, 201, { batch_header: { payout_batch_id, batch_status: "PENDING", sender_batch_header: body.sender_batch_header } });
  }
  const bm = url.pathname.match(/^\/v1\/payments\/payouts\/([A-Z0-9]+)$/);
  if (bm && req.method === "GET") {
    const b = batches.get(bm[1]);
    if (!b) return send(res, 404, { name: "RESOURCE_NOT_FOUND" });
    return send(res, 200, { batch_header: { payout_batch_id: b.payout_batch_id, batch_status: b.status, sender_batch_header: { sender_batch_id: b.sender_batch_id } }, items: [itemView(b)] });
  }
  const im = url.pathname.match(/^\/v1\/payments\/payouts-item\/([A-Z0-9]+)$/);
  if (im && req.method === "GET") {
    const b = [...batches.values()].find((x) => x.item.payout_item_id === im[1]);
    return b ? send(res, 200, itemView(b)) : send(res, 404, { name: "RESOURCE_NOT_FOUND" });
  }
  if (url.pathname === "/v1/notifications/verify-webhook-signature" && req.method === "POST") {
    const b = await readJson(req);
    const ok = b?.webhook_id === WEBHOOK_ID && b?.transmission_sig === GOOD_SIG && b?.cert_url && b?.webhook_event?.event_type;
    return send(res, 200, { verification_status: ok ? "SUCCESS" : "FAILURE" });
  }
  return send(res, 404, { name: "NOT_FOUND" });
}).listen(port, "127.0.0.1", () => console.log(`mock PayPal on ${port}`));
