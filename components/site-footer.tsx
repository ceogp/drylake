import Link from "next/link";

export const SUPPORT_EMAIL = "support@xupracorp.com";

type FooterProps = { appOrigin: string; marketingOrigin: string };

export function SiteFooter({ appOrigin, marketingOrigin }: FooterProps) {
  const app = (p: string) => `${appOrigin}${p}`;
  const site = (p: string) => `${marketingOrigin}${p}`;
  const columns = [
    {
      title: "Product",
      links: [
        { label: "DryLake overview", href: site("/") },
        { label: "Install the extension", href: app("/extensions/install") },
        { label: "Free online scanner", href: app("/scan") },
        { label: "MCP server", href: app("/mcp") },
        { label: "Pricing", href: app("/pricing") },
        { label: "VS Code Marketplace", href: "https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake" },
        { label: "Open VSX (Cursor, Windsurf)", href: "https://open-vsx.org/extension/xupracorp/drylake" },
      ],
    },
    {
      title: "Company",
      links: [
        { label: "About", href: site("/about") },
        { label: "Careers", href: site("/careers") },
        { label: "Contact", href: site("/contact") },
      ],
    },
    {
      title: "Account",
      links: [
        { label: "Sign in", href: app("/sign-in?redirect_url=%2Fextensions%2Finstall") },
        { label: "Create free account", href: app("/sign-up?redirect_url=%2Fextensions%2Finstall") },
        { label: "Billing", href: app("/billing") },
      ],
    },
  ];

  return (
    <footer className="border-t border-[#2b3332] bg-[#121616] text-zinc-300">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 py-14 md:grid-cols-[1.3fr_repeat(3,1fr)] md:px-8">
        <div className="space-y-4">
          <div className="flex items-center gap-3 text-zinc-50">
            <span className="grid h-8 w-8 place-items-center border border-zinc-600 bg-[#1a2020] font-[family-name:var(--font-heading)] text-lg font-semibold">X</span>
            <span className="font-[family-name:var(--font-heading)] text-2xl font-semibold tracking-tight">Xupra</span>
          </div>
          <p className="max-w-sm text-sm leading-7 text-zinc-400">
            Security for AI-assisted software development. DryLake reviews code, MCP servers, and coding agents inside the editor.
          </p>
          <p className="text-sm text-zinc-400">
            <a className="font-semibold text-emerald-300 hover:text-emerald-200" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </p>
        </div>
        {columns.map((col) => (
          <div key={col.title}>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">{col.title}</p>
            <ul className="mt-4 space-y-3 text-sm">
              {col.links.map((l) => (
                <li key={l.label}>
                  {l.href.startsWith("/") ? (
                    <Link className="hover:text-white" href={l.href}>{l.label}</Link>
                  ) : (
                    <a className="hover:text-white" href={l.href}>{l.label}</a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-[#232a29]">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-zinc-500 md:px-8">
          <span>© {new Date().getFullYear()} Xupra. All rights reserved.</span>
          <span>DryLake is not affiliated with Anthropic, OpenAI, GitHub, Microsoft, or Cursor.</span>
        </div>
      </div>
    </footer>
  );
}
