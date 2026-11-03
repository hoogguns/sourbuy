import { loadTerritories } from "@/lib/data";
import { json, rateLimit } from "@/lib/security";
import { checkEligibility } from "@/lib/territory";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await rateLimit("elig", req, 60, 600))) return json({ error: "Too many requests" }, 429);
  const zip = new URL(req.url).searchParams.get("zip") ?? "";
  const result = checkEligibility(zip, await loadTerritories());
  if (!result.valid) return json({ valid: false, error: "Enter a valid 5-digit ZIP code" }, 400);
  if (!result.sameDayEligible) return json({ valid: true, sameDayEligible: false });
  // Never advertise an appointment until bookings are actually open.
  return json({ valid: true, sameDayEligible: true, city: result.city, area: result.territoryName, bookingOpen: result.bookingOpen });
}
