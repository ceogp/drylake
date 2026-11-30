import Link from "next/link";

const trustLinks = [
  { label: "99VC", href: "https://ninetynine.vc/" },
  { label: "AWS Startups", href: "https://aws.amazon.com/startups/" },
  { label: "AWS Cloud", href: "https://aws.amazon.com/" },
];

const installSteps = [
  "Install drylake-0.7.10.vsix from this repo. The Marketplace listing is still 0.7.8 until that file is uploaded.",
  "Open a workspace folder, then run DryLake: Connect and register a free account.",
  "Finish the profile. On the plan page, choose Continue free, $10, or $40.",
  "Approve the editor in the browser. The extension polls until that approval arrives.",
  "Scan MCP and secrets. Seal a named value, or leave the one-hour timer on.",
];

const flowCards = [
  ["In the editor", "Install 0.7.10, connect the free account, scan MCP configs and secret names, and seal a value before a coding agent runs."],
  ["In the browser", "Approve the editor, continue free, or start Fix with AI at $10 or Agent ID at $40."],
];

export default function ExtensionInstallPage() {
  return (
    <main className="min-h-screen bg-[#090a0a] text-zinc-100">
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-5 py-12 md:px-8 lg:py-16">
        <div className="space-y-4">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
            Extension Install
          </p>
          <h1 className="max-w-4xl text-4xl font-semibold leading-tight text-zinc-50 sm:text-5xl">
            Install DryLake 0.7.10, then connect a free account.
          </h1>
          <p className="max-w-3xl text-lg leading-8 text-zinc-300">
            The scan, the seal, and the timer run on your machine. Fix with AI is $10 a month. Agent ID is $40 a month.
            The public Marketplace listing is still the older 0.7.8 build until the new VSIX is uploaded.
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.16em] text-zinc-500">
            <span>Backed by</span>
            {trustLinks.slice(0, 2).map((item) => (
              <a
                key={item.label}
                className="rounded border border-zinc-800 bg-zinc-950 px-3 py-2 font-semibold text-zinc-300 transition hover:border-orange-400 hover:text-orange-200"
                href={item.href}
                rel="noreferrer"
                target="_blank"
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>

        <article className="rounded-lg border border-zinc-800 bg-[#111414] p-7">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">
            Workflow
          </p>
          <div className="mt-5 grid gap-4 md:grid-cols-5">
            {installSteps.map((step, index) => (
              <div key={step} className="rounded border border-zinc-800 bg-zinc-950 px-4 py-4 text-sm leading-7 text-zinc-300">
                <p className="font-mono text-xs uppercase tracking-[0.16em] text-zinc-500">Step {index + 1}</p>
                <p className="mt-3">{step}</p>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-lg border border-zinc-800 bg-[#111414] p-7">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">
            VS Code Marketplace
          </p>
          <h2 className="mt-3 text-3xl font-semibold text-zinc-50">
            Install the 0.7.10 VSIX
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-zinc-400">
            Use Extensions: Install from VSIX and choose drylake-0.7.10.vsix. The Marketplace item
            xupracorp.drylake is still version 0.7.8, so a gallery install will not include the seal, the timer, or Agent ID.
          </p>
          <a
            className="mt-5 inline-flex rounded border border-emerald-400 bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300"
            href="https://marketplace.visualstudio.com/items?itemName=xupracorp.drylake"
            rel="noopener noreferrer"
            target="_blank"
          >
            Open VS Code Marketplace
          </a>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-orange-300">
                Install via command line
              </p>
              <div className="mt-3 rounded border border-zinc-800 bg-black px-5 py-4 font-mono text-xs leading-6 text-zinc-300">
                &amp; &quot;$env:LOCALAPPDATA\Programs\Microsoft VS Code\bin\code.cmd&quot; --install-extension &quot;C:\Users\ibm\Documents\drylake\extensions\xupra-drylake-vscode\drylake-0.7.10.vsix&quot;
              </div>
              <p className="mt-3 text-sm leading-7 text-zinc-500">
                Use the full Microsoft VS Code path if Cursor owns the <span className="font-mono text-xs">code</span>{" "}
                command on your PATH. Check with <span className="font-mono text-xs">where code</span>.
              </p>
            </div>

            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-orange-300">
                Cursor and manual fallback
              </p>
              <div className="mt-3 rounded border border-zinc-800 bg-zinc-950 px-5 py-4 text-sm leading-7 text-zinc-400">
                Cursor&apos;s CLI may search a different extension gallery. Use the Marketplace button for VS Code,
                or use <span className="font-mono text-xs text-zinc-200">Extensions: Install from VSIX...</span>{" "}
                when installing a local build in VS Code or Cursor.
              </div>
            </div>
          </div>
        </article>

        <section className="grid gap-6 lg:grid-cols-2">
          {flowCards.map(([title, body]) => (
            <article key={title} className="rounded-lg border border-zinc-800 bg-zinc-950 p-6">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">{title}</p>
              <p className="mt-4 text-base leading-8 text-zinc-300">{body}</p>
            </article>
          ))}
        </section>

        <article className="rounded-lg border border-zinc-800 bg-[#111414] p-7">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
            Security and infrastructure
          </p>
          <h2 className="mt-3 text-3xl font-semibold text-zinc-50">
            Guard on AWS, reviewed before agents run.
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-zinc-400">
            DryLake is backed by 99VC and AWS Startups. The app runs on AWS in Tokyo. Credentials and
            extension tokens are encrypted before storage.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {trustLinks.map((item) => (
              <a
                key={item.label}
                className="rounded border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-semibold text-zinc-100 transition hover:border-orange-400 hover:text-orange-200"
                href={item.href}
                rel="noreferrer"
                target="_blank"
              >
                {item.label}
              </a>
            ))}
          </div>
          <div className="mt-6 rounded border border-zinc-800 bg-zinc-950 p-4 text-sm leading-7 text-zinc-400">
            Need the browser handoff page after install?
            <Link
              className="mt-3 block font-medium text-orange-300 underline underline-offset-4 hover:text-orange-200"
              href="/extensions/connect"
            >
              Open the extension connect page
            </Link>
          </div>
        </article>
      </section>
    </main>
  );
}
