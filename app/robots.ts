import type { MetadataRoute } from "next";
import { SITE_URL } from "./seo";

/**
 * Crawlers that collect pages to train AI models. They're shut out entirely; our Terms forbid using the site
 * or its prices for that. This does NOT affect Google or Bing search: "Google-Extended" only controls
 * whether Google may use pages for its AI models, never whether they're indexed. AI *search* crawlers
 * (the ones that cite and link back) stay allowed, so people asking an assistant can still find us.
 */
const AI_TRAINING_BOTS = [
  "GPTBot", "CCBot", "Google-Extended", "Applebot-Extended", "ClaudeBot", "anthropic-ai", "Bytespider",
  "meta-externalagent", "cohere-ai", "cohere-training-data-crawler", "Diffbot", "ImagesiftBot", "Omgilibot", "Timpibot",
];

/** Never crawled: pages that only exist per customer, sign-in, admin, and every API (which is where prices come from). */
const PRIVATE_PATHS = ["/api/", "/quote/", "/challenge/", "/track/", "/account", "/login", "/auth/", "/admin"];

/**
 * The Selling Tech Guides blog (WordPress, served by Caddy beside this app). This file is the only robots.txt
 * on the domain, so it carries the blog's rules too: keep WordPress's admin out (except admin-ajax.php, which
 * pages call while Google renders them) and point crawlers at the blog's own sitemap. Rank Math and Yoast
 * both publish it at sitemap_index.xml.
 */
const GUIDES = "/selling-tech-guides/";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", `${GUIDES}wp-admin/admin-ajax.php`],
        disallow: [...PRIVATE_PATHS, `${GUIDES}wp-admin/`],
      },
      { userAgent: AI_TRAINING_BOTS, disallow: "/" },
    ],
    sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}${GUIDES}sitemap_index.xml`],
  };
}
