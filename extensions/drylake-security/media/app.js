// DryLake Security webview. Vanilla JS: renders state pushed by the extension host.
(function () {
  const vscode = acquireVsCodeApi();
  const app = document.getElementById("app");
  const saved = vscode.getState() || {};
  let state = null;
  const ui = {
    open: new Set(saved.open || []),
    sev: new Set(saved.sev || ["critical", "high", "medium", "low", "info"]),
    q: saved.q || "",
    cat: saved.cat || "",
    collapsed: new Set(saved.collapsed || []),
  };

  const SEV = ["critical", "high", "medium", "low", "info"];
  const SEV_COLOR = { critical: "var(--crit)", high: "var(--high)", medium: "var(--med)", low: "var(--low)", info: "var(--info)" };
  const send = (msg) => vscode.postMessage(msg);
  const persist = () => vscode.setState({ open: [...ui.open].slice(-200), sev: [...ui.sev], q: ui.q, cat: ui.cat, collapsed: [...ui.collapsed] });

  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ago = (iso) => {
    if (!iso) return "";
    const s = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.round(s / 60)}m ago`;
    if (s < 86400) return `${Math.round(s / 3600)}h ago`;
    return new Date(iso).toLocaleDateString();
  };
  const scoreColor = (n) => (n >= 90 ? "var(--ok)" : n >= 75 ? "var(--accent)" : n >= 60 ? "var(--med)" : n >= 40 ? "var(--high)" : "var(--crit)");

  // ── icons ──────────────────────────────────────────
  const I = {
    logo: `<svg viewBox="0 0 32 32" fill="none"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2dd4bf"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs><path d="M16 2 4 7v8.5c0 7.2 5 12.6 12 14.5 7-1.9 12-7.3 12-14.5V7L16 2Z" fill="url(#lg)" opacity=".18"/><path d="M16 2 4 7v8.5c0 7.2 5 12.6 12 14.5 7-1.9 12-7.3 12-14.5V7L16 2Z" stroke="url(#lg)" stroke-width="1.8"/><path d="M9 18c2.2-1.6 4.4-1.6 6.6 0s4.4 1.6 6.6 0M9 13.5c2.2-1.6 4.4-1.6 6.6 0s4.4 1.6 6.6 0" stroke="url(#lg)" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    code: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4l-3 16"/></svg>`,
    mcp: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/><path d="M10 6.5h4.5a3 3 0 0 1 3 3V14M14 17.5H9.5a3 3 0 0 1-3-3V10"/></svg>`,
    agent: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 8V4M9 13h.01M15 13h.01M9.5 16.5h5"/></svg>`,
    shieldOk: `<svg viewBox="0 0 64 64" fill="none"><path d="M32 6 12 14v14c0 13 8.6 22.8 20 26 11.4-3.2 20-13 20-26V14L32 6Z" fill="color-mix(in srgb, #34d399 18%, transparent)" stroke="#34d399" stroke-width="2.5"/><path d="m23 32 6 6 12-13" stroke="#34d399" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    scan: `<svg viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="22" stroke="#38bdf8" stroke-width="2" opacity=".5"/><circle cx="32" cy="32" r="12" stroke="#2dd4bf" stroke-width="2" opacity=".7"/><path d="M32 32 50 18" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round"/><circle cx="44" cy="24" r="3" fill="#ff8a3d"/></svg>`,
  };
  const TAB_META = {
    code: { label: "Code Review", icon: I.code, blurb: "Injection, secrets, crypto, XSS, SSRF, CI and IaC issues in your source." },
    mcp: { label: "MCP Security", icon: I.mcp, blurb: "Every MCP server your editors and agents load, what it can touch, and whether its tools changed." },
    agent: { label: "Agent Security", icon: I.agent, blurb: "Agent permission modes, poisoned instruction files, hooks, secrets in reach, and extension access." },
  };

  // ── primitives ─────────────────────────────────────
  function ring(score, size, label, sw) {
    const r = (size - sw) / 2;
    const c = 2 * Math.PI * r;
    const off = c * (1 - (score == null ? 0 : score) / 100);
    const col = score == null ? "var(--border)" : scoreColor(score);
    return `<div class="ring ${size < 100 ? "sm" : ""}" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--card-2)" stroke-width="${sw}" fill="none"/>
      <circle class="arc" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${col}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" style="filter: drop-shadow(0 0 6px ${col})"/></svg>
      <div class="val"><div><div class="num">${score == null ? "–" : score}</div><div class="lbl">${esc(label)}</div></div></div></div>`;
  }
  function stackBar(counts) {
    const total = SEV.reduce((s, k) => s + (counts[k] || 0), 0);
    if (!total) return `<div class="stack"><i style="width:100%;background:var(--ok);opacity:.55"></i></div>`;
    return `<div class="stack">${SEV.map((k) => (counts[k] ? `<i style="width:${(counts[k] / total) * 100}%;background:${SEV_COLOR[k]}" title="${counts[k]} ${k}"></i>` : "")).join("")}</div>`;
  }
  const planBadge = (a) => `<span class="plan ${a.plan}">${esc(a.planLabel)}</span>`;
  const isPaid = () => state.account.plan !== "free";
  const isEnt = () => state.account.plan === "enterprise";

  // ── gate (signed out) ──────────────────────────────
  function plansHtml(current) {
    const plans = [
      { id: "free", name: "Free", price: "$0", per: "with a free account", items: ["Code review: 60+ security rules", "MCP & agent security scans", "Live MCP tool inspection + rug-pull pinning", "Fix with your own AI (Claude Code, Cursor, Copilot)", "Seal secrets into a local encrypted vault"] },
      { id: "pro", name: "Pro · AI Fix", price: "$10", per: "/ month · 7 days free", hl: true, items: ["7-day free trial", "Everything in Free", "DryLake AI writes the fix", "Diff preview before any change", "Fixes for code and agent/MCP configs", "Remediation plans from redacted reports"] },
      { id: "enterprise", name: "Enterprise", price: "$40", per: "/ month", items: ["Everything in Pro", "Org-wide audit log (scans, fixes, approvals)", "CSV / JSON export for your SIEM", "Agent ID: owner + approval per MCP server", "Team baseline and policy"] },
    ];
    return `<div class="plans">${plans.map((p) => `<div class="plancard ${p.hl ? "hl" : ""}">${p.hl ? `<span class="ribbon">MOST POPULAR</span>` : ""}
      <div style="font-weight:700">${p.name}</div><div class="price">${p.price} <small>${p.per}</small></div>
      <ul>${p.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
      ${current ? (current === p.id ? `<div class="chip" style="margin-top:12px">Current plan</div>` : p.id !== "free" ? `<button class="btn ${p.hl ? "primary" : ""} full" style="margin-top:12px;width:100%" data-a="upgrade" data-plan="${p.id}">Upgrade</button>` : "") : ""}
      </div>`).join("")}</div>`;
  }
  function gate() {
    return `<div class="gate">
      <div class="shield">${I.logo}</div>
      <h1>Is your code ready for quantum computers?</h1>
      <p class="lead">Find every RSA, elliptic-curve and Diffie-Hellman call a quantum computer will break, plus crypto that is broken already. Create a free DryLake account to start scanning. Free finds the issues and hands the fix to your own Claude Code, Cursor, or Copilot. Pro lets DryLake AI write the fix for you.</p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        <button class="btn primary" data-a="signIn">Create free account</button>
        <button class="btn" data-a="signIn">I already have an account</button>
      </div>
      ${plansHtml(null)}
      <p class="lead" style="font-size:12px">Code and secret values stay on your machine. DryLake AI fixes send only a redacted code window you can see in the diff.</p>
    </div>`;
  }

  // ── findings list ──────────────────────────────────
  function filtered(list) {
    const q = ui.q.toLowerCase();
    return list.filter((f) => ui.sev.has(f.severity) && (!ui.cat || f.category === ui.cat) &&
      (!q || `${f.title} ${f.file || ""} ${f.ruleId} ${f.message} ${(f.meta && f.meta.server) || ""}`.toLowerCase().includes(q)));
  }
  function filterBar(list) {
    const cats = [...new Set(list.map((f) => f.category))].sort();
    const counts = {};
    for (const f of list) counts[f.severity] = (counts[f.severity] || 0) + 1;
    return `<div class="filters">
      ${SEV.filter((s) => counts[s]).map((s) => `<button class="fchip ${ui.sev.has(s) ? "on" : ""}" style="--c:${SEV_COLOR[s]}" data-a="sev" data-sev="${s}"><span class="dot"></span>${s} ${counts[s]}</button>`).join("")}
      <select class="search" data-a="cat"><option value="">All categories</option>${cats.map((c) => `<option ${ui.cat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
      <input class="search" data-a="q" placeholder="Filter by file, rule, server…" value="${esc(ui.q)}">
      ${state.ignoredCount ? `<button class="btn small ghost" data-a="clearIgnored" title="Show ignored findings again">${state.ignoredCount} ignored · reset</button>` : ""}
    </div>`;
  }
  function findingHtml(f) {
    const open = ui.open.has(f.id);
    const where = f.line ? `line ${f.line}` : "";
    const aiLocked = !isPaid();
    return `<div class="finding ${open ? "open" : ""}" data-id="${esc(f.id)}">
      <div class="frow" data-a="toggle" data-id="${esc(f.id)}">
        <span class="pill ${f.severity}">${f.severity}</span>
        <div style="min-width:0"><div class="title">${esc(f.title)}</div>
          <div class="sub">${f.status === "regressed" ? `<span class="tag" style="color:var(--crit);border-color:var(--crit);margin:0 6px 0 0">CAME BACK</span>` : f.status === "new" && state.learning && state.learning.scans > 3 ? `<span class="tag" style="color:var(--accent);border-color:var(--accent);margin:0 6px 0 0">NEW</span>` : ""}${esc((f.category === "App Security Check" || f.category === "Quantum-Safe Check") && f.file ? f.file : f.category)}${where ? ` · ${where}` : ""}${f.meta && f.meta.server ? ` · ${esc(f.meta.server)}` : ""}${f.meta && f.meta.agent ? ` · ${esc(f.meta.agent)}` : ""}${f.cwe ? `<span class="tag">${esc(f.cwe)}</span>` : ""}</div></div>
        <div class="actions" style="margin:0">
          ${f.fixable ? `<button class="btn small" data-a="fixMine" data-id="${esc(f.id)}" title="Send a fix prompt to Claude Code, Cursor or Copilot">Fix with my AI</button>` : ""}
          ${f.fixable ? `<button class="btn small ai ${aiLocked ? "locked" : ""}" data-a="fixAi" data-id="${esc(f.id)}" title="DryLake AI writes the fix and shows a diff">AI Fix</button>` : ""}
        </div>
      </div>
      <div class="fbody">
        <p>${esc(f.message)}</p>
        ${f.evidence ? `<pre class="ev">${esc(f.evidence)}</pre>` : ""}
        <p class="fix"><b>Fix:</b> ${esc(f.fix)}</p>
        <div class="actions">
          ${f.file ? `<button class="btn small" data-a="open" data-id="${esc(f.id)}">Open ${esc(f.line ? `line ${f.line}` : "file")}</button>` : ""}
          ${f.fixable ? `<button class="btn small" data-a="fixMine" data-id="${esc(f.id)}">Fix with my AI (free)</button>
          <button class="btn small ai ${aiLocked ? "locked" : ""}" data-a="fixAi" data-id="${esc(f.id)}">Fix with DryLake AI</button>` : ""}
          <button class="btn small ghost" data-a="ignore" data-id="${esc(f.id)}">Ignore</button>
          <span class="tag" title="Rule id">${esc(f.ruleId)}</span>
        </div>
      </div>
    </div>`;
  }
  function findingsList(list, emptyTitle, emptyText, groupBy) {
    if (!list.length) return `<div class="empty">${I.shieldOk}<h3>${esc(emptyTitle)}</h3><div>${esc(emptyText)}</div></div>`;
    const shown = filtered(list);
    let body;
    if (!shown.length) body = `<div class="empty"><h3>Nothing matches these filters</h3></div>`;
    else {
      const groups = new Map();
      for (const f of shown) {
        const k = groupBy(f);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(f);
      }
      body = [...groups.entries()].slice(0, 400).map(([k, items]) => {
        const worst = SEV.find((s) => items.some((i) => i.severity === s));
        const collapsed = ui.collapsed.has(k);
        return `<div class="group"><div class="ghead" data-a="collapse" data-k="${esc(k)}"><span class="pill ${worst}" style="width:10px;height:10px;padding:0;border-radius:50%"></span><span class="path">${esc(k)}</span><span class="count">${items.length}</span><span>${collapsed ? "▸" : "▾"}</span></div>
          ${collapsed ? "" : items.map(findingHtml).join("")}</div>`;
      }).join("");
    }
    return filterBar(list) + body;
  }
  function busyBar(tab, text) {
    return state.busy[tab] ? `<div class="scanning"><span class="radar sm"></span><span>${esc(text)}</span></div>` : "";
  }
  function neverScanned(tab, button) {
    return `<div class="empty">${I.scan}<h3>Not scanned yet</h3><div style="margin-bottom:14px">${esc(TAB_META[tab].blurb)}</div>${button}</div>`;
  }

  // ── Code Review tab ────────────────────────────────
  function categoryBars(list) {
    const by = {};
    for (const f of list) by[f.category] = (by[f.category] || 0) + 1;
    const rows = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const max = Math.max(1, ...rows.map((r) => r[1]));
    return `<div class="bars">${rows.map(([k, n]) => `<div class="row"><span>${esc(k)}</span><div class="track"><div class="fill" style="width:${(n / max) * 100}%"></div></div><span class="n">${n}</span></div>`).join("") || `<div class="sub">No issues by category.</div>`}</div>`;
  }
  function codeTab() {
    const c = state.code;
    const tools = `<div class="toolbar">
      <button class="btn primary" data-a="scan" data-tab="code" data-scope="workspace">Review workspace</button>
      <button class="btn" data-a="scan" data-tab="code" data-scope="changes">Review my changes</button>
      <button class="btn" data-a="scan" data-tab="code" data-scope="file">Review current file</button>
      <span class="spacer"></span>
      ${c ? `<span class="meta">${c.filesScanned} files · ${esc(c.scope)} · ${ago(c.scannedAt)}${c.truncated ? " · limit reached" : ""}</span>` : ""}
    </div>`;
    if (!c) return tools + busyBar("code", "Reviewing code…") + (state.busy.code ? "" : neverScanned("code", `<button class="btn primary" data-a="scan" data-tab="code" data-scope="workspace">Review workspace</button>`));
    return tools + busyBar("code", "Reviewing code…") + `
      <div class="grid2" style="margin-bottom:14px">
        <div class="card"><h3>Issues by category</h3>${categoryBars(c.findings)}</div>
        <div class="card"><h3>How fixes work</h3>
          <p style="margin:0 0 8px;line-height:1.55"><b>Fix with my AI</b> (free) sends a redacted prompt to Claude Code, Cursor, or Copilot, so the fix runs on your own AI.</p>
          <p style="margin:0;line-height:1.55"><b>Fix with DryLake AI</b> ${isPaid() ? "" : `<span class="plan pro">Pro</span>`} writes the patch for you and shows a diff before anything changes.</p>
          ${isPaid() ? "" : `<div class="actions"><button class="btn small primary" data-a="upgrade" data-plan="pro">Try AI fixes free · 7 days</button></div>`}
        </div>
      </div>
      ${findingsList(c.findings, "No security issues found", "Nice. DryLake re-checks files as you save them.", (f) => f.file || "(unknown file)")}`;
  }

  // ── MCP tab ────────────────────────────────────────
  function serverCard(s) {
    const pinned = s.pinned === true ? `<span class="cap good">pinned ${esc(s.packageRef || "")}</span>` : s.pinned === false ? `<span class="cap warn">unpinned ${esc(s.packageRef || "")}</span>` : "";
    const live = s.live;
    let toolsHtml = "";
    if (live && live.error) toolsHtml = `<div class="tools"><div class="sub" style="color:var(--high)">Inspection failed: ${esc(live.error)}</div></div>`;
    else if (live) {
      const changed = live.tools.filter((t) => t.status === "changed").length;
      toolsHtml = `<div class="tools"><div class="sub" style="margin-bottom:4px">${live.tools.length} tools · inspected ${ago(live.inspectedAt)}${changed ? ` · <b style="color:var(--crit)">${changed} changed since approval</b>` : ""}</div>
        ${live.tools.map((t) => `<div class="tool"><span class="st ${t.status}" title="${t.status}"></span><div><b>${esc(t.name)}</b><div class="d">${esc(t.description)}</div></div><span class="fp" title="Fingerprint of name + description + schema">${esc(t.fingerprint.slice(0, 8))}</span></div>`).join("")}</div>`;
    }
    const approval = s.approval
      ? `<span class="cap good">approved ${ago(s.approval.approvedAt)}${s.approval.owner ? ` · owner ${esc(s.approval.owner)}` : ""}</span>`
      : live && !live.error ? `<span class="cap warn">not approved</span>` : "";
    return `<div class="card server ${s.severity}">
      <div class="name">${esc(s.name)} <span class="client">${esc(s.client)}</span>${s.disabled ? `<span class="client">disabled</span>` : ""}<span class="spacer"></span>${s.issueCount ? `<span class="count bad">${s.issueCount}</span>` : `<span class="count" style="color:var(--ok)">✓</span>`}</div>
      <div class="launch">${esc(s.launch)}</div>
      <div class="caps">${s.capabilities.map((c) => `<span class="cap ${c === "shell" || c === "payments" || c === "cloud / deploy" ? "warn" : ""}">${esc(c)}</span>`).join("")}${pinned}${approval}
        ${s.envKeys.length ? `<span class="cap" title="Environment variable names (values hidden)">env: ${esc(s.envKeys.slice(0, 4).join(", "))}${s.envKeys.length > 4 ? "…" : ""}</span>` : ""}</div>
      <div class="sub mono" style="font-size:10.5px;word-break:break-all">${esc(s.configPath)}${s.projectPath ? ` → ${esc(s.projectPath)}` : ""}</div>
      <div class="actions">
        <button class="btn small" data-a="inspect" data-key="${esc(s.key)}" title="Start the server and read its live tool list">${live ? "Re-inspect tools" : "Inspect tools"}</button>
        ${live && !live.error && live.tools.length ? `<button class="btn small primary" data-a="approve" data-key="${esc(s.key)}" title="Pin these exact tool definitions">${s.approval ? "Re-approve" : "Approve tools"}</button>` : ""}
        <button class="btn small ${isEnt() ? "" : "ai locked"}" data-a="setOwner" data-key="${esc(s.key)}" title="Agent ID: record an owner and approval for this server (Enterprise)">Agent ID</button>
        <button class="btn small ghost" data-a="openPath" data-path="${esc(s.configPath)}">Open config</button>
      </div>
      ${toolsHtml}
    </div>`;
  }
  function mcpTab() {
    const m = state.mcp;
    const tools = `<div class="toolbar"><button class="btn primary" data-a="scan" data-tab="mcp">Scan MCP servers</button><span class="spacer"></span>
      ${m ? `<span class="meta">${m.servers.length} servers in ${m.configsRead.length} config files · ${ago(m.scannedAt)}</span>` : ""}</div>`;
    if (!m) return tools + busyBar("mcp", "Reading MCP configs…") + (state.busy.mcp ? "" : neverScanned("mcp", `<button class="btn primary" data-a="scan" data-tab="mcp">Scan MCP servers</button>`));
    const unpinned = m.servers.filter((s) => s.pinned === false).length;
    const remote = m.servers.filter((s) => s.transport !== "stdio").length;
    const approved = m.servers.filter((s) => s.approval).length;
    return tools + busyBar("mcp", "Working on MCP servers…") + `
      <div class="grid3" style="margin-bottom:14px">
        <div class="card"><h3>Servers</h3><div style="font-size:26px;font-weight:800">${m.servers.length}</div><div class="sub">${remote} remote · ${m.servers.length - remote} local</div></div>
        <div class="card"><h3>Unpinned packages</h3><div style="font-size:26px;font-weight:800;color:${unpinned ? "var(--med)" : "var(--ok)"}">${unpinned}</div><div class="sub">download a new version at every launch</div></div>
        <div class="card"><h3>Tools approved</h3><div style="font-size:26px;font-weight:800">${approved}/${m.servers.length}</div><div class="sub">pinned definitions catch rug pulls</div></div>
      </div>
      ${m.servers.length ? `<div class="section"><h2>Servers</h2><div class="line"></div></div><div class="grid2">${m.servers.map(serverCard).join("")}</div>` : `<div class="empty">${I.shieldOk}<h3>No MCP servers configured</h3><div>DryLake checked VS Code, Cursor, Claude Code, Claude Desktop, Windsurf, Codex, Gemini CLI and Cline config files.</div></div>`}
      <div class="section"><h2>Findings</h2><div class="line"></div></div>
      ${findingsList(m.findings, "No MCP issues found", "Inspect each server's tools to check descriptions for poisoning and pin them.", (f) => (f.meta && f.meta.server ? `${f.meta.server} · ${f.meta.client || ""}` : f.file || "MCP"))}`;
  }

  // ── Agent tab ──────────────────────────────────────
  function connectionMap(map) {
    if (!map || !map.nodes || !map.nodes.length) return `<div class="sub">No connections recorded.</div>`;
    const cols = ["ide", "extension", "agent-config", "mcp", "secret", "workspace-surface"];
    const titles = { ide: "Editor", extension: "Extensions", "agent-config": "Agent files", mcp: "MCP", secret: "Secrets", "workspace-surface": "Deploy / CI" };
    const used = cols.filter((c) => map.nodes.some((n) => n.type === c));
    const colW = 170, rowH = 30, top = 34;
    const pos = {};
    let maxRows = 0;
    used.forEach((c, ci) => {
      const nodes = map.nodes.filter((n) => n.type === c).slice(0, 14);
      maxRows = Math.max(maxRows, nodes.length);
      nodes.forEach((n, ri) => (pos[n.id] = { x: 20 + ci * colW, y: top + ri * rowH, n }));
    });
    const W = 40 + used.length * colW, H = top + maxRows * rowH + 10;
    const edges = map.edges.filter((e) => pos[e.from] && pos[e.to]).slice(0, 160).map((e) => {
      const a = pos[e.from], b = pos[e.to];
      const x1 = a.x + 130, y1 = a.y + 9, x2 = b.x, y2 = b.y + 9, mx = (x1 + x2) / 2;
      return `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" stroke="${SEV_COLOR[e.severity] || "var(--border)"}" stroke-opacity=".55" stroke-width="${e.severity === "critical" || e.severity === "high" ? 1.8 : 1}" fill="none"><title>${esc(e.label)}</title></path>`;
    }).join("");
    const nodes = Object.values(pos).map(({ x, y, n }) => `<g><rect x="${x}" y="${y}" width="130" height="19" rx="5" fill="var(--card-2)" stroke="${SEV_COLOR[n.severity] || "var(--border)"}" stroke-opacity=".8"/><text x="${x + 7}" y="${y + 13}">${esc(n.label.length > 19 ? n.label.slice(0, 18) + "…" : n.label)}</text><title>${esc(n.label)}</title></g>`).join("");
    const heads = used.map((c, ci) => `<text class="coltitle" x="${20 + ci * colW}" y="18">${titles[c]}</text>`).join("");
    return `<div class="mapwrap"><svg width="${W}" height="${H}">${heads}${edges}${nodes}</svg></div>`;
  }
  function agentTab() {
    const a = state.agent;
    const tools = `<div class="toolbar"><button class="btn primary" data-a="scan" data-tab="agent">Scan agent security</button><span class="spacer"></span>${a ? `<span class="meta">${a.extra.instructionFiles} instruction files · ${ago(a.scannedAt)}</span>` : ""}</div>`;
    if (!a) return tools + busyBar("agent", "Checking agents…") + (state.busy.agent ? "" : neverScanned("agent", `<button class="btn primary" data-a="scan" data-tab="agent">Scan agent security</button>`));
    const x = a.extra;
    const agents = x.agents.map((g) => `<div class="card agentcard"><div class="badge">${esc(g.name.slice(0, 2))}</div><div style="min-width:0"><div style="font-weight:700">${esc(g.name)}</div>
      <div class="status ${g.status === "not found" ? "missing" : g.status}">${g.status === "ok" ? "● Safe settings" : g.status === "risky" ? "● Risky settings" : "○ Not installed"}</div>
      <div class="sub mono" style="font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(g.config)}</div></div></div>`).join("");
    const sixLabels = { mcpRisk: "MCP risk", agentReliability: "Agent reliability", secretHygiene: "Secret hygiene", ideBloat: "Editor footprint", tokenWaste: "Token waste", blastRadius: "Blast radius" };
    const six = x.categoryScores ? `<div class="bars">${Object.entries(x.categoryScores).map(([k, v]) => `<div class="row"><span>${esc(sixLabels[k] || k)}</span><div class="track"><div class="fill" style="width:${v}%;background:${scoreColor(v)}"></div></div><span class="n">${v}</span></div>`).join("")}</div>` : `<div class="sub">Unavailable</div>`;
    const secrets = x.secrets.length ? `<table class="t"><tr><th>Name</th><th>File</th><th>Type</th><th></th></tr>${x.secrets.slice(0, 80).map((s) => `<tr><td class="mono"><b>${esc(s.name)}</b></td><td class="mono"><a href="#" data-a="openPath" data-path="${esc(s.path)}" data-line="${s.line || ""}">${esc(s.path)}${s.line ? `:${s.line}` : ""}</a></td><td>${esc(s.type)}</td>
      <td style="text-align:right"><button class="btn small" data-a="seal" data-path="${esc(s.path)}" data-line="${s.line || ""}" data-name="${esc(s.name)}" title="Move the value into the local AES-256-GCM vault and replace it with \${drylake:${esc(s.name)}}">Seal</button></td></tr>`).join("")}</table><div class="sub" style="margin-top:8px">Values are never shown or uploaded. Seal replaces the value with <code>\${drylake:NAME}</code> and keeps it in an encrypted vault outside the project.</div>` : `<div class="sub">No named secrets found in this workspace.</div>`;
    const ext = x.extensions.length ? `<table class="t"><tr><th>Extension</th><th>Access</th><th>Why</th></tr>${x.extensions.slice(0, 30).map((e) => `<tr><td>${esc(e.name)}<div class="sub mono" style="font-size:10px">${esc(e.id)}</div></td><td><span class="pill ${e.access === "high" ? "high" : "medium"}" style="padding:2px 6px">${esc(e.access)}</span></td><td class="sub">${esc(e.flags.slice(0, 3).join(" · "))}</td></tr>`).join("")}</table>` : `<div class="sub">No high-access extensions.</div>`;
    const dep = x.deploy;
    const deploy = `<div class="bars">${[["Deploy files", dep.deployment], ["CI workflows", dep.ci], ["Infrastructure", dep.iac], ["Credential-like files", dep.credentialFiles]].map(([k, v]) => `<div class="row"><span>${k}</span><div class="track"><div class="fill" style="width:${Math.min(100, v.length * 10)}%"></div></div><span class="n">${v.length}</span></div>`).join("")}</div>`;
    return tools + busyBar("agent", "Checking agents…") + `
      <div class="grid3" style="margin-bottom:14px">${agents}</div>
      <div class="section"><h2>Findings</h2><div class="line"></div></div>
      ${findingsList(a.findings, "No agent security issues", "Permission modes look sane and instruction files are clean.", (f) => f.category)}
      <div class="section"><h2>Secrets in reach of your agents</h2><div class="line"></div></div>
      <div class="card">${secrets}</div>
      <div class="section"><h2>Exposure</h2><div class="line"></div></div>
      <div class="grid2"><div class="card"><h3>Six-area score</h3>${six}</div><div class="card"><h3>Deploy surface</h3>${deploy}</div></div>
      <div class="grid2" style="margin-top:14px"><div class="card"><h3>Extensions with broad access</h3>${ext}</div><div class="card"><h3>Connection map</h3>${connectionMap(x.map)}</div></div>`;
  }

  // ── agent + learning ───────────────────────────────
  function verdictBadge(i) {
    const map = { real: ["Real issue", "var(--crit)"], false_positive: ["Likely false positive", "var(--ok)"], unsure: ["Unsure", "var(--med)"] };
    const [label, c] = map[i.verdict] || map.unsure;
    return `<span class="pill" style="--c:${c};padding:3px 8px;width:auto">${label} · ${Math.round(i.confidence * 100)}%</span>`;
  }
  function autopilotPanel() {
    const a = state.autopilot;
    const l = state.learning;
    if (!a && !l) return "";
    const status = !a ? "" : !a.enabled ? `<span class="chip">Off</span>` : a.running ? `<span class="chip"><span class="radar sm"></span> Working…</span>` : `<span class="chip" style="border-color:var(--ok);color:var(--ok)">● On · watching</span>`;
    const inbox = a && a.inbox.length
      ? a.inbox.slice(0, 5).map((i) => `<div class="finding" style="border-top:1px solid var(--border);padding:8px 0">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${verdictBadge(i)}<b>${esc(i.title)}</b><span class="sub">${esc(i.file || "")}${i.line ? `:${i.line}` : ""}</span></div>
          <div class="sub" style="margin:4px 0 6px">${esc(i.reason)}</div>
          <div class="actions" style="margin:0">
            ${i.hasFix && i.verdict === "real" ? `<button class="btn small primary" data-a="inboxApply" data-id="${esc(i.id)}">Review fix</button>` : ""}
            <button class="btn small" data-a="inboxFalsePositive" data-id="${esc(i.id)}">Not a problem · teach DryLake</button>
            <button class="btn small ghost" data-a="inboxReal" data-id="${esc(i.id)}">It's real</button>
          </div></div>`).join("")
      : `<div class="sub" style="padding:8px 0">${a && a.enabled ? "Nothing new to review. The agent re-checks on save, on config changes, and on a timer." : "Turn the agent on to have a local model (e.g. Hermes 3 via Ollama) review every new finding and draft fixes, continuously."}</div>`;
    const agentCard = a ? `<div class="card"><h3>DryLake Agent ${status}</h3>
        <div class="sub mono" style="margin-bottom:6px">${esc(a.model)} @ ${esc(a.endpoint)} ${a.local ? `<span class="tag" style="color:var(--ok)">local</span>` : `<span class="tag" style="color:var(--crit)">not local</span>`}${a.lastRun ? ` · last run ${ago(a.lastRun)}` : ""}</div>
        ${a.lastError ? `<div class="sub" style="color:var(--high);margin-bottom:6px">${esc(a.lastError)}</div>` : ""}
        <div class="actions" style="margin:0 0 6px">
          <button class="btn small ${a.enabled ? "" : "primary"}" data-a="agentToggle">${a.enabled ? "Turn off" : "Turn on"}</button>
          <button class="btn small" data-a="agentSetup">Choose local model</button>
          ${a.enabled ? `<button class="btn small ghost" data-a="agentRun">Run now</button>` : ""}
          <button class="btn small ghost" data-a="connectAgents" title="Add DryLake as an MCP server to Hermes Agent, Cursor or Claude Code">Connect Hermes / Cursor / Claude</button>
        </div>
        <div style="font-weight:600;margin-top:4px">Inbox${a.inbox.length ? ` (${a.inbox.length})` : ""}</div>${inbox}</div>` : "";
    const learnCard = l ? `<div class="card"><h3>Learns from you</h3>
        <div class="grid3" style="grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px">
          <div><div style="font-size:22px;font-weight:800">${l.decisions}</div><div class="sub">decisions learned from</div></div>
          <div><div style="font-size:22px;font-weight:800">${l.hiddenCount}</div><div class="sub">likely false positives hidden</div></div>
          <div><div style="font-size:22px;font-weight:800">${l.regressionsCaught}</div><div class="sub">fixed bugs that came back</div></div>
        </div>
        <div class="sub" style="margin-bottom:6px">Every fix, ignore and agent review teaches DryLake what matters in your code. Findings you act on rank higher; noise you keep dismissing gets hidden (with undo). Stored only on this machine.</div>
        ${l.suppressions.slice(-5).reverse().map((s) => `<div style="display:flex;gap:8px;align-items:center;padding:4px 0;border-top:1px solid var(--border)"><span class="tag">${esc(s.source)}</span><span class="mono" style="font-size:11px">${esc(s.ruleId)}</span><span class="sub" style="flex:1">${esc(s.dir || "whole project")}</span><button class="btn small ghost" data-a="undoLearning" data-id="${esc(s.id)}">Undo</button></div>`).join("")}
      </div>` : "";
    return `<div class="grid2" style="margin-top:14px">${agentCard}${learnCard}</div>`;
  }

  // ── agentic firewall + vibe check ─────────────────
  const CLIENT = { claude: "Claude Code", codex: "Codex" };
  function firewallPanel() {
    const fw = state.firewall;
    if (!fw) return "";
    const on = fw.installed.claude || fw.installed.codex;
    const chip = !on ? `<span class="chip">Off</span>` : fw.mode === "monitor" ? `<span class="chip" style="border-color:var(--med);color:var(--med)">● Monitor only</span>` : `<span class="chip" style="border-color:var(--ok);color:var(--ok)">● Enforcing</span>`;
    const agents = ["claude", "codex"].map((c) => `<span class="tag" style="color:${fw.installed[c] ? "var(--ok)" : "var(--muted)"}">${CLIENT[c]} ${fw.installed[c] ? "protected" : "off"}</span>`).join("");
    const stat = (n, l, c) => `<div><div style="font-size:22px;font-weight:800;color:${n ? c : "inherit"}">${n}</div><div class="sub">${l}</div></div>`;
    const recent = fw.recent.length
      ? fw.recent.map((e) => `<div style="display:flex;gap:8px;align-items:center;padding:5px 0;border-top:1px solid var(--border)">
          <span class="pill ${e.action === "deny" ? "critical" : e.action === "warn" ? "high" : "medium"}" style="width:auto;padding:2px 7px">${e.monitor ? "logged" : e.action === "deny" ? "blocked" : e.action === "warn" ? "hijack" : "asked"}</span>
          <div style="min-width:0;flex:1"><div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(e.title)}</div><div class="sub mono" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(CLIENT[e.client] || e.client)} · ${esc(e.tool)} · ${esc(e.target)}</div></div>
          <span class="sub" style="white-space:nowrap">${ago(e.ts)}</span></div>`).join("")
      : `<div class="sub" style="padding:8px 0">${on ? "Nothing blocked yet. DryLake checks every command, file write and web fetch your agent makes." : "Your AI agent can run any command, read your SSH keys and follow instructions hidden in a web page. Turn on the firewall to check every action first."}</div>`;
    const allowed = fw.allowRules.length ? `<div class="sub" style="margin-top:6px">Always allowed: ${fw.allowRules.map((r) => `<span class="tag">${esc(r)} <a href="#" data-a="firewallUnallow" data-id="${esc(r)}" title="Stop allowing">×</a></span>`).join("")}</div>` : "";
    return `<div class="card fwcard"><h3>Agentic Firewall ${chip}</h3>
      <div class="sub" style="margin-bottom:8px">Blocks dangerous commands, secret leaks and prompt-injection hijacks before ${on ? "your agents run them" : "Claude Code or Codex runs them"}. ${agents}</div>
      ${fw.nodeMissing ? `<div class="sub" style="color:var(--high);margin-bottom:6px">Node.js 18+ is required on your PATH.</div>` : ""}
      <div class="grid3" style="grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px;${on ? "" : "display:none"}">${stat(fw.today.blocked, "blocked today", "var(--crit)")}${stat(fw.today.asked, "flagged today", "var(--med)")}${stat(fw.total.warned, "hijack attempts", "var(--high)")}</div>
      <div class="actions" style="margin:0 0 6px">
        ${on ? `<button class="btn small" data-a="firewallTest">Run safe test</button><button class="btn small" data-a="firewallLog">Activity log</button><button class="btn small ghost" data-a="firewallMode">${fw.mode === "monitor" ? "Switch to Enforce" : "Monitor only"}</button><button class="btn small ghost" data-a="firewallOff">Turn off</button>`
          : `<button class="btn small primary" data-a="firewallOn">Protect Claude Code &amp; Codex</button>`}
      </div>${recent}${allowed}</div>`;
  }
  function vibePanel() {
    const v = state.vibe;
    if (!v) return "";
    if (v.busy) return `<div class="card"><h3>App Security Check <span class="chip"><span class="radar sm"></span> Checking…</span></h3><div class="sub">Looking for the mistakes that leak AI-built apps: open databases, keys in the browser, unprotected payments.</div></div>`;
    if (v.score == null) {
      return `<div class="card"><h3>App Security Check</h3>
        <div class="sub" style="margin-bottom:10px">Built your app with Claude, Codex, Cursor, Lovable or Bolt? Check it before you launch: Supabase RLS, service-role keys, public env vars, Firebase rules, Stripe webhooks, unprotected API routes and .env files in Git.</div>
        <button class="btn primary" data-a="vibeCheck">Run App Security Check</button></div>`;
    }
    const list = v.findings.length ? v.findings.slice(0, 40).map(findingHtml).join("") : `<div class="empty" style="padding:14px">${I.shieldOk}<h3>No ship-blockers found</h3><div>${esc(v.checked.join(" · "))}</div></div>`;
    return `<div class="card"><h3>App Security Check <span class="sub" style="font-weight:400">${esc(ago(v.scannedAt))} · ${v.files} files${v.stack.length ? ` · ${esc(v.stack.join(", "))}` : ""}</span></h3>
      <div style="display:flex;gap:14px;align-items:center;margin-bottom:10px">${ring(v.score, 84, v.grade, 8)}
        <div><div style="font-size:18px;font-weight:800">${esc(v.verdict)}</div>
        <div class="sub">${v.counts.critical} critical · ${v.counts.high} high · ${v.counts.medium} medium · ${v.counts.low} low</div>
        <div class="actions" style="margin:6px 0 0"><button class="btn small" data-a="vibeCheck">Check again</button><button class="btn small ghost" data-a="vibeBadge">Copy README badge</button></div></div></div>
      ${list}</div>`;
  }
  const FAMILY = { weak: ["Broken today", "var(--crit)"], quantum: ["Quantum-vulnerable", "var(--high)"], pq: ["Post-quantum", "var(--ok)"] };
  function quantumPanel() {
    const q = state.quantum;
    if (!q) return "";
    if (q.busy) return `<div class="card" style="margin-top:14px"><h3>Quantum-Safe Crypto Check <span class="chip"><span class="radar sm"></span> Checking…</span></h3><div class="sub">Looking for RSA, elliptic curves, Diffie-Hellman and broken crypto in your code.</div></div>`;
    if (q.score == null) {
      return `<div class="card" style="margin-top:14px"><h3>Quantum-Safe Crypto Check <span class="chip">New</span></h3>
        <div class="sub" style="margin-bottom:6px">A large quantum computer breaks RSA, elliptic-curve (ECDSA, ECDH, Ed25519) and Diffie-Hellman cryptography. Data encrypted with them today can be recorded now and decrypted later. Find every place your code uses them, plus crypto that is already broken (short RSA keys, DES, RC4, ECB, MD5, SHA-1, old TLS).</div>
        <div class="sub" style="margin-bottom:10px">${esc(q.deadline)}</div>
        <button class="btn primary" data-a="quantumCheck">Run Quantum-Safe Check</button></div>`;
    }
    const inv = q.inventory.length
      ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 10px">${q.inventory.map((i) => `<span class="tag" title="${esc(FAMILY[i.family][0])}" style="border-color:${FAMILY[i.family][1]};color:${FAMILY[i.family][1]}"><b>${esc(i.algorithm)}</b> · ${i.uses} use${i.uses === 1 ? "" : "s"} in ${i.files} file${i.files === 1 ? "" : "s"}</span>`).join("")}</div>`
      : "";
    const list = q.findings.length ? q.findings.slice(0, 60).map(findingHtml).join("") : `<div class="empty" style="padding:14px">${I.shieldOk}<h3>No quantum-vulnerable or broken crypto found</h3><div>${esc(q.checked.join(" · "))}</div></div>`;
    return `<div class="card" style="margin-top:14px"><h3>Quantum-Safe Crypto Check <span class="sub" style="font-weight:400">${esc(ago(q.scannedAt))} · ${q.files} files</span></h3>
      <div style="display:flex;gap:14px;align-items:center;margin-bottom:8px">${ring(q.score, 84, q.grade, 8)}
        <div><div style="font-size:18px;font-weight:800">${esc(q.verdict)}</div>
        <div class="sub">${q.counts.critical} broken today · ${q.counts.high} high · ${q.counts.medium} medium · ${q.counts.low} low</div>
        <div class="sub" style="margin-top:4px">${esc(q.deadline)}</div>
        <div class="actions" style="margin:6px 0 0"><button class="btn small" data-a="quantumCheck">Check again</button></div></div></div>
      ${inv}${list}</div>`;
  }
  function guardPanels() {
    if (!state.firewall && !state.vibe) return quantumPanel();
    return `${quantumPanel()}<div class="grid2" style="margin-top:14px">${firewallPanel()}${vibePanel()}</div>`;
  }

  // ── dashboard shell ────────────────────────────────
  function header() {
    const a = state.account;
    return `<div class="top"><div class="brand">${I.logo}<div>DryLake Security<small>Quantum-Safe Check · Code · Agentic Firewall · App Security Check · MCP</small></div></div><span class="spacer"></span>
      ${state.connection && state.connection.postQuantum ? `<span class="chip" style="border-color:var(--ok);color:var(--ok)" title="Your connection to DryLake uses hybrid post-quantum key exchange: ${esc(state.connection.keyExchange)} (ML-KEM-768, NIST FIPS 203, combined with X25519).">Post-quantum connection</span>` : ""}
      ${a.signedIn ? `<span class="chip">${esc(a.email || "Signed in")}</span>${planBadge(a)}
        ${a.plan === "free" ? `<button class="btn small primary" data-a="upgrade" data-plan="pro">Try AI fixes free</button>` : ""}
        ${a.plan === "enterprise" ? `<button class="btn small" data-a="auditLog">Audit log</button>` : ""}
        <button class="btn small" data-a="export">Export report</button>
        <button class="btn small primary" data-a="scanAll">Scan everything</button>
        <button class="btn small ghost" data-a="signOut" title="Sign out">⎋</button>` : `<button class="btn small primary" data-a="signIn">Sign in</button>`}</div>`;
  }
  function hero() {
    const o = state.overall;
    const tabs = ["code", "mcp", "agent"];
    return `<div class="hero">
      ${ring(o.scanned ? o.score : null, 132, o.scanned ? `grade ${o.grade}` : "not scanned", 11)}
      <div>
        <h1>${!o.scanned ? "Run your first scan" : o.counts.critical ? `${o.counts.critical} critical issue${o.counts.critical > 1 ? "s" : ""} need attention` : o.total ? `${o.total} issues to review` : "Looking clean"}</h1>
        <p>${!o.scanned ? "Scan everything to review your code, the MCP servers your agents load, and how your agents are configured." : "Findings update as you save files. Fix with your own AI for free, or let DryLake AI write the patch."}</p>
        <div class="sevgrid">${["critical", "high", "medium", "low"].map((s) => `<div class="sev ${s}"><b>${o.counts[s] || 0}</b><span>${s}</span></div>`).join("")}</div>
        ${stackBar(o.counts)}
      </div>
      <div class="minirings">${tabs.map((t) => `<div class="miniring" data-a="setTab" data-tab="${t}" style="cursor:pointer">${ring(state[t] ? state[t].score : null, 64, state[t] ? state[t].grade : "–", 6)}<div style="margin-top:4px">${TAB_META[t].label.split(" ")[0]}</div></div>`).join("")}</div>
    </div>`;
  }
  function tabsBar() {
    return `<div class="tabs" role="tablist">${["code", "mcp", "agent"].map((t) => {
      const d = state[t];
      const n = d ? d.total : null;
      const bad = d && (d.counts.critical || d.counts.high);
      return `<button role="tab" class="tab ${state.activeTab === t ? "active" : ""}" data-a="setTab" data-tab="${t}">${TAB_META[t].icon}${TAB_META[t].label}${state.busy[t] ? `<span class="radar sm"></span>` : n != null ? `<span class="count ${bad ? "bad" : ""}">${n}</span>` : ""}</button>`;
    }).join("")}</div>`;
  }
  function dashboard() {
    if (!state.account.signedIn) return header() + gate();
    const body = state.activeTab === "mcp" ? mcpTab() : state.activeTab === "agent" ? agentTab() : codeTab();
    const upsell = state.account.plan === "free" && state.overall.total > 0
      ? `<div class="lockbanner"><div class="t"><b>${state.overall.total} issues found.</b> Fix them one click at a time with DryLake AI — diff preview, nothing changes until you approve.</div><button class="btn primary small" data-a="upgrade" data-plan="pro">Try Pro free · 7 days</button></div>` : "";
    return header() + `<div class="wrap">${hero()}${guardPanels()}${autopilotPanel()}${tabsBar()}${upsell}${body}
      ${state.account.plan !== "enterprise" ? `<div class="section" style="margin-top:34px"><h2>Plans</h2><div class="line"></div></div>${plansHtml(state.account.plan)}` : ""}</div>`;
  }

  // ── sidebar ────────────────────────────────────────
  function sidebarGuards() {
    const fw = state.firewall;
    const v = state.vibe;
    const q = state.quantum;
    let out = "";
    if (q) {
      const vuln = q.inventory ? q.inventory.filter((i) => i.family !== "pq").reduce((n, i) => n + i.uses, 0) : 0;
      out += `<div class="sbtab" data-a="${q.score == null ? "quantumCheck" : "openDashboard"}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/></svg>
        <div><div class="t">Quantum-Safe Check</div><div class="s">${q.busy ? "checking…" : q.score == null ? "find RSA & ECC before quantum does" : esc(q.verdict)}</div></div>
        ${q.score != null ? `<span class="count ${vuln ? "bad" : ""}" style="${vuln ? "" : "color:var(--ok)"}">${vuln || "✓"}</span>` : `<span class="count">Run</span>`}</div>`;
    }
    if (fw) {
      const on = fw.installed.claude || fw.installed.codex;
      const who = ["claude", "codex"].filter((c) => fw.installed[c]).map((c) => CLIENT[c]).join(" + ");
      out += `<div class="sbtab" data-a="${on ? "openDashboard" : "firewallOn"}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 4.6 3.4 8.4 8 9 4.6-.6 8-4.4 8-9V6l-8-3Z"/><path d="M4 11h16M9 6.5v4.5M15 11v5M9 16v4"/></svg>
        <div><div class="t">Agentic Firewall</div><div class="s">${on ? `${fw.mode === "monitor" ? "monitoring" : "on"} · ${esc(who)}${fw.today.blocked ? ` · ${fw.today.blocked} blocked today` : ""}` : "off · protect Claude Code & Codex"}</div></div>
        ${on ? (fw.today.blocked ? `<span class="count bad">${fw.today.blocked}</span>` : `<span class="count" style="color:var(--ok)">✓</span>`) : `<span class="count">Turn on</span>`}</div>`;
    }
    if (v) {
      out += `<div class="sbtab" data-a="${v.score == null ? "vibeCheck" : "openDashboard"}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h3l3-7 4 14 3-7h5"/></svg>
        <div><div class="t">App Security Check</div><div class="s">${v.busy ? "checking…" : v.score == null ? "is your app safe to ship?" : `${v.score}/100 · ${esc(v.verdict)}`}</div></div>
        ${v.score != null ? `<span class="count ${v.score < 75 ? "bad" : ""}" style="${v.score >= 75 ? "color:var(--ok)" : ""}">${v.score}</span>` : `<span class="count">Run</span>`}</div>`;
    }
    return out;
  }
  function sidebar() {
    const a = state.account;
    if (!a.signedIn) return `<div class="sbhead"><div class="brand">${I.logo}<div>DryLake</div></div></div>${gate()}`;
    const o = state.overall;
    const rows = ["code", "mcp", "agent"].map((t) => {
      const d = state[t];
      const sub = state.busy[t] ? `<span class="radar sm"></span> scanning…` : d ? `${d.total} issue${d.total === 1 ? "" : "s"} · ${ago(d.scannedAt)}` : "Not scanned";
      return `<div class="sbtab" data-a="openDashboard" data-tab="${t}">${TAB_META[t].icon}<div><div class="t">${TAB_META[t].label}</div><div class="s">${sub}</div></div>
        ${d && (d.counts.critical || d.counts.high) ? `<span class="count bad">${d.counts.critical + d.counts.high}</span>` : d ? `<span class="count" style="color:var(--ok)">✓</span>` : ""}</div>`;
    }).join("");
    return `<div class="sbhead"><div class="brand" style="font-size:13px">${I.logo}<div>DryLake</div></div><span class="spacer"></span>${planBadge(a)}</div>
      <div class="sbscore">${ring(o.scanned ? o.score : null, 72, o.scanned ? o.grade : "–", 7)}<div><div style="font-weight:700">${o.scanned ? `${o.total} open issues` : "Ready to scan"}</div>${stackBar(o.counts)}<div class="s" style="color:var(--muted);font-size:11px;margin-top:6px">${esc(a.email || "")}</div></div></div>
      ${sidebarGuards()}
      ${rows}
      ${state.autopilot ? `<div class="sbtab" data-a="${state.autopilot.enabled ? "openDashboard" : "agentSetup"}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg><div><div class="t">DryLake Agent</div><div class="s">${state.autopilot.enabled ? (state.autopilot.running ? "working…" : "on · watching") : "off · set up a local model"}${state.learning ? ` · learned from ${state.learning.decisions}` : ""}</div></div>${state.autopilot.inbox.length ? `<span class="count bad">${state.autopilot.inbox.length}</span>` : ""}</div>` : ""}
      <button class="btn primary full" data-a="scanAll">Scan everything</button>
      <button class="btn full" data-a="openDashboard">Open dashboard</button>
      ${a.plan === "free" ? `<button class="btn ai full" data-a="upgrade" data-plan="pro">Try AI fixes free · 7 days</button>` : ""}`;
  }

  function render() {
    if (!state) return;
    const scrollY = window.scrollY;
    app.innerHTML = state.mode === "sidebar" ? sidebar() : dashboard();
    window.scrollTo(0, scrollY);
    const q = app.querySelector('input[data-a="q"]');
    if (q && document.activeElement === document.body && ui.q) q.setSelectionRange(ui.q.length, ui.q.length);
  }

  // ── events ─────────────────────────────────────────
  app.addEventListener("click", (e) => {
    const el = e.target.closest("[data-a]");
    if (!el || el.tagName === "INPUT" || el.tagName === "SELECT") return;
    const a = el.dataset.a;
    if (a !== "toggle" && a !== "collapse") e.stopPropagation();
    e.preventDefault();
    switch (a) {
      case "toggle": {
        if (e.target.closest("button")) return;
        const id = el.dataset.id;
        ui.open.has(id) ? ui.open.delete(id) : ui.open.add(id);
        persist();
        el.parentElement.classList.toggle("open");
        return;
      }
      case "collapse": {
        const k = el.dataset.k;
        ui.collapsed.has(k) ? ui.collapsed.delete(k) : ui.collapsed.add(k);
        persist();
        return render();
      }
      case "sev":
        ui.sev.has(el.dataset.sev) ? ui.sev.delete(el.dataset.sev) : ui.sev.add(el.dataset.sev);
        persist();
        return render();
      case "setTab":
        state.activeTab = el.dataset.tab;
        ui.cat = "";
        render();
        return send({ type: "setTab", tab: el.dataset.tab });
      case "scan":
        return send({ type: "scan", tab: el.dataset.tab, scope: el.dataset.scope });
      case "open": case "fixMine": case "fixAi": case "ignore":
      case "inboxApply": case "inboxFalsePositive": case "inboxReal": case "undoLearning": case "firewallUnallow":
        return send({ type: a, id: el.dataset.id });
      case "inspect": case "approve": case "setOwner":
        return send({ type: a, serverKey: el.dataset.key });
      case "seal":
        return send({ type: "seal", path: el.dataset.path, line: el.dataset.line ? Number(el.dataset.line) : undefined, name: el.dataset.name });
      case "openPath":
        return send({ type: "openPath", path: el.dataset.path, line: el.dataset.line ? Number(el.dataset.line) : undefined });
      case "upgrade":
        return send({ type: "upgrade", plan: el.dataset.plan });
      case "openDashboard":
        return send({ type: "openDashboard", tab: el.dataset.tab });
      default:
        return send({ type: a });
    }
  });
  let qTimer;
  app.addEventListener("input", (e) => {
    if (e.target.dataset.a !== "q") return;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      ui.q = e.target.value;
      persist();
      render();
      const q = app.querySelector('input[data-a="q"]');
      if (q) { q.focus(); q.setSelectionRange(ui.q.length, ui.q.length); }
    }, 180);
  });
  app.addEventListener("change", (e) => {
    if (e.target.dataset.a === "cat") { ui.cat = e.target.value; persist(); render(); }
  });
  // ── recorded demos: a visible pointer that moves to and clicks elements ──
  let pointer = null;
  function findTarget(selector, text) {
    const all = [...document.querySelectorAll(selector)];
    const match = text ? all.find((el) => el.textContent.trim().toLowerCase().includes(String(text).toLowerCase())) : all[0];
    return match || null;
  }
  function ensurePointer() {
    if (pointer) return pointer;
    pointer = document.createElement("div");
    pointer.style.cssText = "position:fixed;left:50%;top:40%;width:26px;height:26px;z-index:9999;pointer-events:none;transition:left .7s cubic-bezier(.3,.7,.2,1),top .7s cubic-bezier(.3,.7,.2,1);";
    pointer.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 9-7 1.5L8.5 20z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.body.appendChild(pointer);
    return pointer;
  }
  function ripple(x, y) {
    const r = document.createElement("div");
    r.style.cssText = `position:fixed;left:${x - 18}px;top:${y - 18}px;width:36px;height:36px;border-radius:50%;border:2px solid #2dd4bf;z-index:9998;pointer-events:none;transition:transform .45s ease-out,opacity .45s ease-out;`;
    document.body.appendChild(r);
    requestAnimationFrame(() => { r.style.transform = "scale(1.8)"; r.style.opacity = "0"; });
    setTimeout(() => r.remove(), 500);
  }
  async function demo(cmd) {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (cmd.action === "scroll") {
      const el = cmd.selector ? findTarget(cmd.selector, cmd.text) : null;
      const y = el ? el.getBoundingClientRect().top + window.scrollY - (cmd.offset || 90) : cmd.y || 0;
      window.scrollTo({ top: y, behavior: "smooth" });
      return;
    }
    const el = findTarget(cmd.selector, cmd.text);
    if (!el) return;
    const rect0 = el.getBoundingClientRect();
    if (rect0.top < 70 || rect0.bottom > window.innerHeight - 20) {
      window.scrollTo({ top: rect0.top + window.scrollY - window.innerHeight / 3, behavior: "smooth" });
      await wait(650);
    }
    const rect = el.getBoundingClientRect();
    const p = ensurePointer();
    const x = rect.left + Math.min(rect.width / 2, 60);
    const y = rect.top + rect.height / 2;
    p.style.left = `${x - 4}px`;
    p.style.top = `${y - 3}px`;
    await wait(800);
    if (cmd.action === "click" || cmd.action === "press") {
      ripple(x, y);
      // "press" only shows the click; the host performs the action itself.
      if (cmd.action === "click") el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    }
    if (cmd.action === "type" && "value" in el) {
      el.focus();
      for (const ch of String(cmd.value || "")) {
        el.value += ch;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        await wait(70);
      }
    }
  }

  window.addEventListener("message", (e) => {
    if (e.data && e.data.type === "state") {
      state = e.data.state;
      render();
      if (pointer) document.body.appendChild(pointer);
    }
    if (e.data && e.data.type === "demo") void demo(e.data);
  });
  send({ type: "ready" });
})();
