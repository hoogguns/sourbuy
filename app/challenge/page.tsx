import type { Metadata } from "next";
import { ContentPage } from "@/components/ContentPage";
import { pageBySlug } from "@/content/pages";

const page = pageBySlug("challenge")!;
export const metadata: Metadata = { title: page.title, description: page.description, alternates: { canonical: "/challenge" } };

export default function ChallengeIndex() {
  return <ContentPage page={page} />;
}
