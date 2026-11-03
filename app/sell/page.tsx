import type { Metadata } from "next";
import { Wizard } from "@/components/Wizard";

export const metadata: Metadata = {
  title: "Sell your iPhone — get an instant offer",
  description: "Answer a few quick questions and see exactly what your iPhone is worth, cracked glass and all.",
  alternates: { canonical: "/sell" },
};

export default function SellPage() {
  return <Wizard />;
}
