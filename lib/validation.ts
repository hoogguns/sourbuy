import { z } from "zod";
import { ATTESTATIONS } from "./accept-copy";
import { US_STATES } from "./shipping/states";

export { ATTESTATIONS, PAYOUT_METHODS } from "./accept-copy";

export const CARRIER_CODES = ["UNLOCKED", "ATT", "VERIZON", "TMOBILE", "USCELLULAR", "OTHER", "UNKNOWN"] as const;

export const quoteRequestSchema = z.object({
  zip: z.string().regex(/^\d{5}(-\d{4})?$/, "Enter a 5-digit ZIP code"),
  modelSlug: z.string().regex(/^[a-z0-9-]{3,40}$/),
  storageGb: z.number().int().positive(),
  color: z.string().min(1).max(40),
  originalCarrier: z.enum(CARRIER_CODES),
  lockStatus: z.enum(["UNLOCKED", "LOCKED", "UNKNOWN"]),
  financing: z.enum(["PAID_OFF", "FINANCED", "UNKNOWN", "RESTRICTED"]),
  battery: z.enum(["BELOW_85", "85_89", "90_93", "94_95", "96_99", "100", "UNKNOWN"]),
  condition: z.enum(["EXCELLENT", "GREAT", "GOOD", "FAIR"]),
  defects: z.array(z.string().regex(/^[A-Z_]{3,40}$/)).max(25).default([]),
  followUps: z.record(z.string().max(40), z.string().max(40)).refine((o) => Object.keys(o).length <= 30, "Too many answers").default({}),
});
export type QuoteRequest = z.infer<typeof quoteRequestSchema>;

export const draftSchema = z.object({
  step: z.string().max(40).optional(),
  answers: z.record(z.string().max(40), z.unknown()).refine((a) => JSON.stringify(a).length < 8000, "Draft too large"),
});

export const challengeSchema = z
  .object({
    token: z.string().min(20).max(80),
    competitorName: z.string().trim().min(2).max(80),
    competitorUrl: z.string().trim().url().max(300).optional().or(z.literal("")),
    competitorOfferUsd: z.number().positive().max(10000),
    samePaymentTiming: z.enum(["YES", "NO", "NOT_SURE"]),
    hasConditions: z.enum(["YES", "NO", "NOT_SURE"]),
    contactMethod: z.enum(["EMAIL", "SMS", "PHONE", "NONE"]),
    email: z.string().trim().email().max(200).optional().or(z.literal("")),
    phone: z.string().trim().regex(/^[0-9+()\-.\s]{7,20}$/).optional().or(z.literal("")),
    message: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.contactMethod !== "EMAIL" || !!v.email, { message: "Add an email so we can reply", path: ["email"] })
  .refine((v) => !["SMS", "PHONE"].includes(v.contactMethod) || !!v.phone, { message: "Add a phone number so we can reply", path: ["phone"] });

/** A US street address for a USPS label (the customer's on accept; ours on Admin → Shipping). */
export const shipAddressSchema = z.object({
  street1: z.string().trim().min(3, "Add your street address").max(100),
  street2: z.string().trim().max(100).optional().or(z.literal("")),
  city: z.string().trim().min(2, "Add your city").max(60),
  state: z.enum(US_STATES, { message: "Pick your state" }),
  zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/, "ZIP is 5 digits"),
});
export type ShipAddressInput = z.infer<typeof shipAddressSchema>;

export const acceptSchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{30,80}$/),
    method: z.enum(["MAIL_IN", "DROPOFF", "COURIER"]),
    name: z.string().trim().min(2, "Add your name").max(120),
    email: z.string().trim().email("That email doesn't look right").max(200),
    phone: z.string().trim().regex(/^[0-9+()\-.\s]{7,20}$/, "That phone number doesn't look right").optional().or(z.literal("")),
    imei: z.string().trim().regex(/^[\d\s-]{15,20}$/, "IMEI is 15 digits"),
    payoutMethod: z.enum(["PAYPAL", "VENMO", "ZELLE"]),
    payoutHandle: z.string().trim().min(3, "Tell us where to send the money").max(120),
    attest: z.object(Object.fromEntries(ATTESTATIONS.map(([k]) => [k, z.literal(true)])) as Record<(typeof ATTESTATIONS)[number][0], z.ZodLiteral<true>>),
    idem: z.string().regex(/^[A-Za-z0-9_-]{16,80}$/),
    /** Mail-in only: where the phone ships from. It goes on the prepaid USPS label. */
    address: shipAddressSchema.optional(),
  })
  .refine((v) => v.method !== "MAIL_IN" || !!v.address, { message: "Add the address you'll mail it from", path: ["address"] })
  .refine(
    (v) => {
      // A handle made only of digits must be a US phone number (Zelle). Anything else that's all digits
      // is probably an account number, which we never want to hold.
      if (!/^[\d\s()+.-]+$/.test(v.payoutHandle)) return true;
      const d = v.payoutHandle.replace(/\D/g, "");
      return d.length === 10 || (d.length === 11 && d.startsWith("1"));
    },
    { message: "Use an email, phone number or @username — never a bank account number", path: ["payoutHandle"] }
  );
export type AcceptRequest = z.infer<typeof acceptSchema>;
