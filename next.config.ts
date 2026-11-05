import type { NextConfig } from "next";

const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// Realtime runs over a websocket to the same host; list the wss:// form explicitly because older
// Safari versions don't treat https:// in connect-src as covering wss://.
const supabaseWs = supabase.replace(/^https:/, "wss:");

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      `connect-src 'self' ${supabase} ${supabase ? supabaseWs : ""}`.trim(),
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const config: NextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  reactStrictMode: true,
  serverExternalPackages: ["sharp"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // The hidden store. Middleware tags requests that arrive under the secret RETAIL_PATH prefix with
  // x-sb-store (and strips that header from everything else); this maps them onto the store pages.
  // The secret itself never appears here, so it can't leak through the client build manifest.
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/:prefix/:path*", has: [{ type: "header" as const, key: "x-sb-store" }], destination: "/store-internal/:path*" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  // Spec names for pages that already exist under a clearer URL: one page, one canonical address.
  async redirects() {
    return [
      { source: "/how-we-grade-phones", destination: "/condition-guide", permanent: true },
      { source: "/same-day-phone-buyback-utah", destination: "/same-day-utah", permanent: true },
      { source: "/cracked-glass", destination: "/how-we-price-damage", permanent: true },
    ];
  },
};

export default config;
