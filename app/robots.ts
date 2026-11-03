import type { MetadataRoute } from "next";
import { SITE_URL } from "./seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/quote/", "/challenge/", "/track/", "/account", "/login", "/auth/", "/admin"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
