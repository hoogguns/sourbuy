import type { Metadata } from "next";
import { Wizard } from "@/components/Wizard";

export const metadata: Metadata = {
  title: "Sell your iPhone — get an instant offer",
  description: "Answer a few quick questions and see exactly what your iPhone is worth, cracked glass and all.",
  alternates: { canonical: "/sell" },
};

export default async function SellPage({ searchParams }: { searchParams: Promise<{ model?: string; storage?: string }> }) {
  const sp = await searchParams;
  const model = typeof sp.model === "string" && /^[a-z0-9-]{3,40}$/.test(sp.model) ? sp.model : undefined;
  const storage = Number(sp.storage);
  return <Wizard initialModel={model} initialStorage={Number.isInteger(storage) && storage > 0 ? storage : undefined} />;
}
