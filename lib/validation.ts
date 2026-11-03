import { z } from "zod";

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
  followUps: z.record(z.string().max(40), z.string().max(40)).default({}),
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
