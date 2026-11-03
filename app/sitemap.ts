import type { MetadataRoute } from "next";
import { PAGES } from "@/content/pages";
import { SITE_URL } from "./seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE_URL}/`, lastModified: now, priority: 1 },
    { url: `${SITE_URL}/sell`, lastModified: now, priority: 0.9 },
    ...PAGES.map((p) => ({ url: `${SITE_URL}/${p.slug}`, lastModified: now, priority: p.slug === "how-we-price-damage" ? 0.8 : 0.5 })),
  ];
}
