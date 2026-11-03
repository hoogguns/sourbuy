import { loadCatalog } from "@/lib/data";
import { json } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  const models = await loadCatalog();
  return json({ models }, 200, { "cache-control": "public, max-age=300" });
}
