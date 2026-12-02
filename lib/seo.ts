// Canonical URLs and shared SEO data for xupracorp.com (company) and drylake.xupracorp.com (product app).
export const MARKETING_ORIGIN = "https://xupracorp.com";
export const APP_ORIGIN = "https://drylake.xupracorp.com";
export const OG_IMAGE = `${APP_ORIGIN}/og/drylake-og.png`;
export const MARKETPLACE_URL = "https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake";
export const OPEN_VSX_URL = "https://open-vsx.org/extension/xupracorp/drylake";

/** Public, indexable pages and the host that owns each one (everything else is app/account UI). */
export const PUBLIC_PAGES: Array<{ path: string; origin: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }> = [
  { path: "/", origin: MARKETING_ORIGIN, priority: 1, changeFrequency: "weekly" },
  { path: "/about", origin: MARKETING_ORIGIN, priority: 0.6, changeFrequency: "monthly" },
  { path: "/careers", origin: MARKETING_ORIGIN, priority: 0.4, changeFrequency: "monthly" },
  { path: "/contact", origin: MARKETING_ORIGIN, priority: 0.5, changeFrequency: "monthly" },
  { path: "/extensions/install", origin: APP_ORIGIN, priority: 0.9, changeFrequency: "weekly" },
  { path: "/pricing", origin: APP_ORIGIN, priority: 0.8, changeFrequency: "weekly" },
  { path: "/mcp", origin: APP_ORIGIN, priority: 0.8, changeFrequency: "weekly" },
  { path: "/scan", origin: APP_ORIGIN, priority: 0.9, changeFrequency: "weekly" },
];

export function canonical(path: string) {
  const page = PUBLIC_PAGES.find((p) => p.path === path);
  return `${page?.origin ?? APP_ORIGIN}${path}`;
}

/** Structured data so search engines can show DryLake as a software product. */
export const STRUCTURED_DATA = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Xupra",
    url: MARKETING_ORIGIN,
    logo: `${APP_ORIGIN}/icon.svg`,
    email: "support@xupracorp.com",
    contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", email: "support@xupracorp.com" }],
  },
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "DryLake",
    alternateName: "DryLake: Agentic Firewall & Security Vibe Check for Claude Code and Codex",
    applicationCategory: "SecurityApplication",
    applicationSubCategory: "Developer tools",
    operatingSystem: "Windows, macOS, Linux (VS Code, Cursor, Windsurf)",
    description:
      "Agentic firewall for Claude Code and Codex: blocks dangerous commands, secret leaks and prompt-injection hijacks before the AI agent runs them. Includes a Security Vibe Check for AI-built apps, code review and MCP security.",
    url: `${APP_ORIGIN}/extensions/install`,
    downloadUrl: MARKETPLACE_URL,
    image: OG_IMAGE,
    publisher: { "@type": "Organization", name: "Xupra", url: MARKETING_ORIGIN },
    offers: [
      { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
      { "@type": "Offer", name: "Pro (7-day free trial)", price: "10", priceCurrency: "USD", priceSpecification: { "@type": "UnitPriceSpecification", price: "10", priceCurrency: "USD", unitText: "MONTH" } },
      { "@type": "Offer", name: "Enterprise", price: "40", priceCurrency: "USD", priceSpecification: { "@type": "UnitPriceSpecification", price: "40", priceCurrency: "USD", unitText: "MONTH" } },
    ],
  },
];
