import type { MetadataRoute } from "next";
import { headers } from "next/headers";

import { APP_ORIGIN, PUBLIC_PAGES } from "@/lib/seo";

export const dynamic = "force-dynamic";

// Each host lists only the pages it is canonical for (search engines reject cross-host sitemap URLs).
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = (await headers()).get("x-forwarded-host") ?? (await headers()).get("host") ?? "";
  const isApp = host.startsWith("drylake.");
  const lastModified = new Date();
  return PUBLIC_PAGES.filter((p) => (isApp ? p.origin === APP_ORIGIN : p.origin !== APP_ORIGIN)).map((p) => ({
    url: `${p.origin}${p.path === "/" ? "/" : p.path}`,
    lastModified,
    changeFrequency: p.changeFrequency,
    priority: p.priority,
  }));
}
