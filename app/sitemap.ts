import type { MetadataRoute } from "next";
import { PAGES } from "@/content/pages";
import { SITE_URL } from "./seo";

const PRIORITY: Record<string, number> = {
  "sell-my-iphone": 0.9, "sell-cracked-iphone": 0.9, "how-we-price-damage": 0.8, "iphone-buyback": 0.8, "same-day-utah": 0.7,
};
const NOT_LANDING = new Set(["contact", "challenge", "privacy", "terms", "accessibility"]);

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE_URL}/`, lastModified: now, priority: 1 },
    { url: `${SITE_URL}/sell`, lastModified: now, priority: 0.9 },
    ...PAGES.map((p) => ({
      url: `${SITE_URL}/${p.slug}`,
      lastModified: now,
      priority: PRIORITY[p.slug] ?? (p.slug.startsWith("sell-iphone-") ? 0.7 : NOT_LANDING.has(p.slug) ? 0.3 : 0.6),
    })),
  ];
}
