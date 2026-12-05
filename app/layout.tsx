import type { Metadata } from "next";
import { headers } from "next/headers";
import { Inter, JetBrains_Mono } from "next/font/google";
import { setActiveOrganizationAction } from "@/app/actions";
import { OrganizationSwitcher } from "@/components/organization-switcher";
import { GoogleAnalytics, StructuredData } from "@/components/analytics";
import { SiteFooter } from "@/components/site-footer";
import { APP_ORIGIN, MARKETING_ORIGIN, OG_IMAGE } from "@/lib/seo";
import { XupraGlobalHeader } from "@/components/xupra-global-header";
import {
  XUPRA_PUBLIC_SECTION_HEADER,
  XUPRA_PUBLIC_SECTION_KYA_VALUE,
  XUPRA_PUBLIC_SECTION_PRODUCTS_VALUE,
} from "@/KYAregistry/routing";
import {
  getConfiguredAppOrigin,
  getConfiguredMarketingOrigin,
  isConfiguredMarketingHost,
  isConfiguredOperatorPortalHost,
  normalizeHost,
} from "@/lib/site-hosts";
import { getAuthSetup } from "@/lib/services/auth";
import { getCurrentAppContext } from "@/lib/services/current-user";
import "./globals.css";

const headingFont = Inter({
  variable: "--font-heading",
  subsets: ["latin"],
});

const monoFont = JetBrains_Mono({
  variable: "--font-mono",
  weight: ["400", "500", "700"],
  subsets: ["latin"],
});

const iconVersion = "20260601";

const SITE_DESCRIPTION =
  "DryLake by Xupra: a quantum-safe crypto scanner that finds every RSA, elliptic-curve and Diffie-Hellman use in your code, plus crypto that is broken already (short RSA keys, DES, RC4, AES-ECB, MD5, SHA-1, old TLS). Also code review, secret scanning and MCP security. Free in VS Code and Cursor.";
const SITE_TITLE = "DryLake: Quantum-Safe Crypto Scanner";

export const metadata: Metadata = {
  metadataBase: new URL(APP_ORIGIN),
  title: {
    default: SITE_TITLE,
    template: "%s | DryLake by Xupra",
  },
  description: SITE_DESCRIPTION,
  applicationName: "DryLake",
  keywords: ["post-quantum cryptography", "quantum-safe", "PQC", "quantum readiness", "RSA", "elliptic curve", "ECDSA", "ECDH", "ML-KEM", "ML-DSA", "harvest now decrypt later", "crypto scanner", "weak crypto", "MCP security", "MCP server", "AI agent security", "secret scanner", "SAST", "code review", "prompt injection", "tool poisoning", "Claude Code", "Cursor", "Copilot", "VS Code extension", "Hermes", "Ollama"],
  authors: [{ name: "Xupra", url: MARKETING_ORIGIN }],
  creator: "Xupra",
  publisher: "Xupra",
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  openGraph: {
    type: "website",
    siteName: "DryLake by Xupra",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: "DryLake security dashboard in VS Code" }],
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION, images: [OG_IMAGE] },
  verification: {
    ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : {}),
    ...(process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } } : {}),
  },
  icons: {
    icon: [
      { url: `/favicon.ico?v=${iconVersion}`, sizes: "any" },
      { url: `/icon.svg?v=${iconVersion}`, type: "image/svg+xml" },
    ],
    shortcut: `/favicon.ico?v=${iconVersion}`,
    apple: `/apple-touch-icon.png?v=${iconVersion}`,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const requestHeaders = await headers();
  const requestHost = normalizeHost(
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"),
  );
  const marketingHostRequest = isConfiguredMarketingHost(requestHost);
  const operatorPortalHostRequest = isConfiguredOperatorPortalHost(requestHost);
  const xupraPublicSection = requestHeaders.get(XUPRA_PUBLIC_SECTION_HEADER);
  const kyaRegistryRequest = xupraPublicSection === XUPRA_PUBLIC_SECTION_KYA_VALUE;
  const xupraProductsRequest = xupraPublicSection === XUPRA_PUBLIC_SECTION_PRODUCTS_VALUE;
  const xupraPublicRequest = marketingHostRequest || kyaRegistryRequest || xupraProductsRequest;
  const authSetup = getAuthSetup();
  const allowDevFallback = authSetup.mode === "dev";
  const appContext = xupraPublicRequest || operatorPortalHostRequest
    ? null
    : await getCurrentAppContext({ allowDevFallback });
  const dryLakeOrigin = getConfiguredAppOrigin();
  const xupraHomepage = getConfiguredMarketingOrigin();

  const shell = (
    <>
      <XupraGlobalHeader
        accountLabel={appContext?.user.profile?.displayName ?? appContext?.user.email}
        appOrigin={dryLakeOrigin}
        authConfigured={authSetup.mode === "cognito" ? authSetup.configured : true}
        logoutHref="/api/auth/cognito/logout?returnTo=/"
        marketingOrigin={xupraHomepage}
        organizationSwitcher={appContext ? (
          <OrganizationSwitcher
            action={setActiveOrganizationAction}
            activeOrganizationId={appContext.organization.id}
            organizations={appContext.memberships.map((membership) => ({
              id: membership.organizationId,
              name: membership.organization.name,
            }))}
            redirectTo="/skills"
          />
        ) : null}
        portalLabel={operatorPortalHostRequest ? "Operator Portal" : undefined}
        signedIn={Boolean(appContext)}
      />
      {children}
      {operatorPortalHostRequest ? null : <SiteFooter appOrigin={dryLakeOrigin} marketingOrigin={xupraHomepage} />}
      {operatorPortalHostRequest ? null : <GoogleAnalytics />}
      {xupraPublicRequest || !appContext ? <StructuredData /> : null}
    </>
  );

  return (
    <html
      lang="en"
      className={`${headingFont.variable} ${monoFont.variable} h-full antialiased`}
    >
      <body className="xupra-light-site min-h-full flex flex-col">{shell}</body>
    </html>
  );
}
