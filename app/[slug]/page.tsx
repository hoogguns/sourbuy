import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContentPage } from "@/components/ContentPage";
import { PAGES, pageBySlug } from "@/content/pages";

export const dynamicParams = false;
export function generateStaticParams() {
  return PAGES.filter((p) => p.slug !== "challenge" && p.slug !== "contact").map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = pageBySlug((await params).slug);
  if (!page) return {};
  return { title: page.title, description: page.description, alternates: { canonical: `/${page.slug}` }, openGraph: { title: page.title, description: page.description } };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const page = pageBySlug((await params).slug);
  if (!page) notFound();
  return <ContentPage page={page} />;
}
