import type { MetadataRoute } from "next";
import { headers } from "next/headers";

import { APP_ORIGIN, MARKETING_ORIGIN } from "@/lib/seo";

export const dynamic = "force-dynamic";

// Allow every crawler (search engines and AI search/answer engines) on public pages;
// keep account, billing, API and the unlisted share page out of indexes.
export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("x-forwarded-host") ?? (await headers()).get("host") ?? "";
  const origin = host.startsWith("drylake.") ? APP_ORIGIN : MARKETING_ORIGIN;
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/app/", "/billing", "/account", "/settings", "/onboarding/", "/admin", "/portal", "/techstars", "/extensions/connect", "/sign-in", "/workspace"],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
