import { beforeEach, describe, expect, it, vi } from "vitest";

import { createStarterXu } from "../xu/createStarterXu";
import { ControlRoomProvider } from "../webview/controlRoomProvider";
import { XU_PHASE_AGENTS } from "../xu/types";
import { normalizeEntitlements } from "../services/connectionState";
import type { GuardScanResult } from "../services/securityScanner";
import type { GuardFixPlanPayload } from "../services/apiClient";
import type { ApplicationBuildRunbook } from "../xu/types";

type TestMessage = {
  command?: string;
  args?: unknown[];
  copy?: string;
  view?: unknown;
  phaseId?: unknown;
  afterPhaseId?: unknown;
  agent?: unknown;
  handoffAction?: unknown;
  status?: unknown;
  text?: unknown;
  mode?: unknown;
  planningProvider?: unknown;
  manage?: unknown;
  providerConfigAction?: unknown;
  providerSecret?: unknown;
  stageCount?: unknown;
};

let messageHandler: ((message: TestMessage) => Promise<void>) | undefined;
let panel:
  | {
      dispose: ReturnType<typeof vi.fn>;
      reveal: ReturnType<typeof vi.fn>;
      onDidDispose: ReturnType<typeof vi.fn>;
      webview: { html: string; onDidReceiveMessage: ReturnType<typeof vi.fn> };
    }
  | undefined;
let storedView: unknown;
let storedChatCollapsed: unknown;
const executed: Array<{ command: string; args: unknown[] }> = [];

vi.mock("vscode", () => ({
  ViewColumn: { One: 1 },
  window: {
    createWebviewPanel: vi.fn(() => {
      panel = {
        dispose: vi.fn(),
        reveal: vi.fn(),
        onDidDispose: vi.fn(),
        webview: {
          html: "",
          onDidReceiveMessage: vi.fn((handler) => {
            messageHandler = handler;
          }),
        },
      } as never;

      return panel;
    }),
    showInformationMessage: vi.fn(),
    showWarningMessage: vi.fn(),
    showErrorMessage: vi.fn(),
  },
  workspace: {
    workspaceFolders: [],
    getConfiguration: vi.fn(() => ({})),
    findFiles: vi.fn(async () => []),
  },
  commands: {
    executeCommand: vi.fn(async (command: string, ...args: unknown[]) => {
      executed.push({ command, args });
    }),
  },
  env: {
    clipboard: {
      writeText: vi.fn(),
    },
  },
}));

function context() {
  return {
    subscriptions: [],
    workspaceState: {
      get: vi.fn((key: string) => {
        if (key === "drylake.controlRoomChatCollapsed") {
          return storedChatCollapsed;
        }
        return storedView;
      }),
      update: vi.fn(async (key: string, value: unknown) => {
        if (key === "drylake.controlRoomChatCollapsed") {
          storedChatCollapsed = value;
          return;
        }
        storedView = value;
      }),
    },
  };
}

function runbook(): ApplicationBuildRunbook {
  const value = createStarterXu({ prompt: "Build kanban", mode: "build-app" });
  value.handoff.defaultAgent = "copilot";
  value.phases = [
    { ...value.phases[0], id: "todo", title: "Todo phase", status: "pending", agent: "codex" },
    { ...value.phases[1], id: "active", title: "Active phase", status: "active" },
    { ...value.phases[2], id: "approved", title: "Approved phase", status: "approved" },
    { ...value.phases[3], id: "done", title: "Done phase", status: "complete" },
  ];
  return value;
}

function autopilotRunbook(): ApplicationBuildRunbook {
  const value = runbook();
  value.handoff.autopilot = true;
  return value;
}

function securityScan(): GuardScanResult {
  return {
    scannedAt: "2026-06-08T00:00:00.000Z",
    score: 62,
    rank: "Operator",
    categoryScores: {
      mcpRisk: 55,
      agentReliability: 74,
      secretHygiene: 68,
      ideBloat: 60,
      tokenWaste: 81,
      blastRadius: 42,
    },
    summary: {
      agentFiles: 3,
      skills: 1,
      rules: 1,
      extensions: 7,
      activeExtensions: 5,
      riskyFiles: 2,
      workspaceSurface: 4,
      mcpServers: 2,
      highImpactConnections: 2,
      findings: 2,
      critical: 1,
      high: 1,
      medium: 0,
    },
    packageManagers: ["npm"],
    packageScripts: ["build", "deploy", "test"],
    agentFiles: [
      { logicalPath: "AGENTS.md", category: "instruction" },
      { logicalPath: ".cursor/rules/drylake.mdc", category: "rule" },
    ],
    extensions: [
      {
        id: "unknown.agent-runner",
        displayName: "Agent Runner",
        publisher: "unknown",
        version: "1.0.0",
        isActive: true,
        isBuiltin: false,
        accessLevel: "high",
        activationEvents: ["onStartupFinished"],
        contributionPoints: ["commands", "configuration"],
        accessSignals: [
          "Can execute extension-host code after activation; VS Code does not expose a browser-style permission list.",
          "Command labels suggest shell, auth, deployment, or credential operations.",
        ],
        capabilityTags: ["AI/agent", "terminal/commands", "extension host code"],
        riskFlags: ["Unknown or not-yet-approved publisher.", "Command names suggest shell operations."],
        manifestEvidence: ["activationEvents=onStartupFinished", "commands=agent.run Run Shell Agent"],
      },
    ],
    secrets: [
      {
        path: ".env",
        line: 1,
        type: "OpenAI API key variable",
        variableName: "OPENAI_API_KEY",
        severity: "high",
        evidence: "OPENAI_API_KEY=<redacted>",
      },
    ],
    mcpServers: [
      {
        configPath: ".cursor/mcp.json",
        name: "toolGateway",
        command: "npx",
        args: ["-y", "@toolhouse/mcp"],
        envKeys: ["TOOL_GATEWAY_API_KEY"],
        capabilities: ["connected tool gateway"],
        riskFlags: ["Unpinned npx MCP server package."],
        severity: "high",
        blastRadius: "Connected external tool gateway with secret-like variables. Review provider-side app scopes and enabled tools.",
      },
    ],
    workspaceSurface: {
      deploymentFiles: [{ path: "scripts/deploy.sh", type: "deployment script" }],
      iacFiles: [{ path: "Dockerfile", type: "Dockerfile" }],
      ciWorkflowFiles: [{ path: ".github/workflows/deploy.yml", type: "GitHub Actions workflow" }],
      credentialLikeFiles: [],
      riskyPackageScripts: [{ path: "package.json", name: "deploy", risk: "deployment" }],
      generatedFolders: [],
    },
    connectionMap: {
      nodes: [
        {
          id: "ide:vscode",
          type: "ide",
          label: "VS Code / Cursor workspace",
          severity: "info",
          summary: "DryLake infers access from local IDE manifests.",
          capabilities: ["extension host"],
        },
        {
          id: "extension:unknown.agent-runner",
          type: "extension",
          label: "Agent Runner",
          severity: "high",
          summary: "unknown / high inferred access",
          capabilities: ["AI/agent", "terminal/commands"],
        },
      ],
      edges: [
        {
          from: "ide:vscode",
          to: "extension:unknown.agent-runner",
          label: "active extension",
          severity: "high",
        },
      ],
      highRiskPaths: ["Agent Runner: AI/agent, terminal/commands"],
    },
    findings: [
      {
        id: "blast-radius:agent-deploy-secret-combination",
        category: "blast-radius",
        severity: "critical",
        title: "Agentic blast radius combines secrets, deploy surface, and command-capable tools",
        evidence: "Secret-like references, deployment surface, and command-capable tools were detected together.",
        recommendation: "Require explicit approval before agents can run tools in this workspace.",
        safeToShare: true,
        detail: "Combined risk",
        source: "workspace",
      },
      {
        id: "mcp:.cursor/mcp.json:toolGateway",
        category: "mcp-risk",
        severity: "high",
        title: "toolGateway MCP risk",
        evidence: "Unpinned npx MCP server package.",
        recommendation: "Pin packages and reduce scopes.",
        safeToShare: true,
        detail: "MCP risk",
        source: "mcp",
        path: ".cursor/mcp.json",
      },
    ],
  };
}

beforeEach(() => {
  executed.length = 0;
  messageHandler = undefined;
  panel = undefined;
  storedView = "pipeline";
  storedChatCollapsed = undefined;
});

describe("Control Room webview", () => {
  it("routes purpose approval messages to the command handler", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => null } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({ command: "drylake.approvePurpose" });

    expect(executed).toContainEqual({ command: "drylake.approvePurpose", args: [] });
  });

  it("routes architecture approval messages to the command handler", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => null } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({ command: "drylake.approveArchitecture" });

    expect(executed).toContainEqual({ command: "drylake.approveArchitecture", args: [] });
  });

  it("disposes the open panel for complete sign-out", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => null } as never);
    await provider.createOrShow(context() as never);
    const dispose = panel?.dispose;

    provider.dispose();

    expect(dispose).toHaveBeenCalledOnce();
  });

  it("renders kanban columns with phases distributed by status", async () => {
    storedView = "kanban";
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).toContain('class="kanban"');
    expect(html).toContain('data-drop-status="pending"');
    expect(html).toContain('data-drop-status="active"');
    expect(html).toContain('data-drop-status="complete"');
    expect(html).toContain('data-phase-id="todo" data-phase-status="pending"');
    expect(html).toContain('data-phase-id="active" data-phase-status="active"');
    expect(html).toContain('data-phase-id="approved" data-phase-status="complete"');
    expect(html).toContain('data-phase-id="done" data-phase-status="complete"');
    expect(html).toContain('data-drag-phase="todo"');
    expect(html).toContain("Approved phase");
    expect(html).toContain("Drop phase here");
  });

  it("renders draggable pipeline cards with reorder handlers", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).toContain('class="pipeline"');
    expect(html).toContain('data-phase-id="todo" data-phase-status="pending"');
    expect(html).toContain('class="drag-handle" draggable="true" data-drag-phase="todo"');
    expect(html).toContain('command: "drylake.reorderPhase"');
    expect(html).toContain("drop-before");
    expect(html).toContain("drop-after");
    expect(html).toContain("Run Handoff");
    expect(html).toContain("<summary>Export</summary>");
    expect(html).toContain('data-handoff-action="script-sh"');
    expect(html).toContain('data-handoff-action="script-bat"');
    expect(html).toContain('data-handoff-action="markdown"');
    expect(html).toContain("Copy prompt");
    expect(html).toContain("Open Markdown");
    expect(html).toContain("Multi-Agent");
    expect(html).toContain('data-multi-agent-phase="todo"');
    expect(html).not.toContain("handoff-secondary");
    expect(html).not.toContain("handoff-action-btn");
    expect(html).not.toContain("Run with Codex");
    expect(html).toContain("Select phase agent");
    expect(html).toContain('data-handoff-action="run"');
    expect(html).not.toContain("handoff-action-select");
    expect(html).toContain("Execution Mode");
    expect(html).toContain("Approval Required");
    expect(html).toContain("Build Plan Chat");
    expect(html).toContain('aria-label="Planning model"');
    expect(html).toContain("Ask DryLake to update these cards...");
    expect(html).toContain('data-info-toggle="stage-count"');
    expect(html).toContain('data-info-panel="stage-count"');
    expect(html).toContain("This plan keeps the planning step count chosen when the session started.");
    expect(html).toContain('data-product-view="guard"');
    expect(html).toContain("<strong>Agent Control</strong>");
    expect(html).toContain("<strong>Secrets and MCP</strong>");
    expect(html).toContain("Scan servers and leaked keys");
  });

  it("renders DryLake Guard as an IDE firewall scan surface", async () => {
    storedView = "security";
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).toContain("Secrets and MCP");
    expect(html).toContain("Scan MCP and secrets");
    expect(html).toContain('aria-label="Security section"');
    expect(html).toContain('aria-current="page">MCP and secrets</button>');
    expect(html).not.toContain('class="toggle-btn active" data-command="drylake.runSecurityScan"');
    expect(html).not.toContain(">Active Guard</button>");
    expect(html).not.toContain(">Reports</button>");
    expect(html).not.toContain("<strong>Agent Control</strong>");
    expect(html).toContain("Scan MCP server configs and secret-like values");
    expect(html).toContain("does not store secret values");
    expect(html).toContain("Scan MCP configs for VS Code, Cursor, and Claude");
    expect(html).toContain("Flag leaked key names, unpinned servers, and broad tool access");
    expect(html).not.toContain("Build Plan Chat");
  });

  it("shows local scan targets while Guard scan is running", async () => {
    storedView = "security";
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    (provider as unknown as { securityScanLoading: boolean }).securityScanLoading = true;

    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).toContain("What is being scanned locally");
    expect(html).toContain("MCP config files");
    expect(html).toContain("Agent instructions and skills");
    expect(html).toContain("Extensions and manifests");
    expect(html).toContain("Secrets and environment references");
    expect(html).toContain("Deploy / CI / workspace surface");
    expect(html).toContain("No workspace files are exfiltrated during local scan. Values are never stored.");
  });

  it("renders scan results with extension, MCP, secret, and blast-radius drilldowns", async () => {
    storedView = "security";
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    (provider as unknown as { securityScan: GuardScanResult }).securityScan = securityScan();

    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).toContain("Safe Developer Rank: Operator - 62/100");
    expect(html).toContain("After reviewing this report, create an Active Guard baseline?");
    expect(html).toContain("approve a redacted baseline upload");
    expect(html).toContain("scan consented Guard artifacts");
    expect(html).toContain("What may be uploaded after approval");
    expect(html).toContain("MCP configuration");
    expect(html).toContain("Agent skills and instructions");
    expect(html).toContain("Redacted Guard report");
    expect(html).toContain("Secret values are not stored or uploaded by the scan.");
    expect(html).toContain("Upload Guard Baseline");
    expect(html).toContain("Keep Scan Local");
    expect(html).toContain("High-impact paths");
    expect(html).toContain("MCP servers");
    expect(html).toContain("Secret references");
    expect(html).toContain(">Secrets</h3>");
    expect(html).toContain("Extension Access Review");
    expect(html).not.toContain("Agentic Connection Map");
    expect(html).not.toContain("MCP And Tool Access");
    expect(html).not.toContain("Secrets And Env References");
    expect(html).toContain("Deploy / CI / Workspace Surface");
    expect(html).toContain("Agent Runner");
    expect(html).toContain("high access");
    expect(html).toContain("terminal/commands");
    expect(html).toContain("toolGateway");
    expect(html).toContain("Connected external tool gateway with secret-like variables");
    expect(html).toContain("OPENAI_API_KEY");
    expect(html).toContain("scripts/deploy.sh");
    expect(html).toContain("Agentic blast radius combines secrets");
    expect(html.indexOf("Deploy / CI / Workspace Surface")).toBeLessThan(
      html.indexOf("After reviewing this report, create an Active Guard baseline?"),
    );
  });

  it("generates and renders a Guard Fix with AI plan for paid users", async () => {
    storedView = "security";
    const generateGuardFixPlan = vi.fn(async (_params: GuardFixPlanPayload) => ({
      plan: {
        summary: "Prioritize approval gates, pinned MCP packages, and secret isolation.",
        actions: [
          {
            title: "Pin the MCP server package",
            priority: "high" as const,
            category: "mcp-risk",
            why: "The MCP server uses npx without a pinned package version.",
            recommendation: "Pin the package and review env variable access before enabling Active Guard.",
            files: [".cursor/mcp.json"],
            approvalRequired: true,
          },
        ],
        cautions: ["Do not paste secret values into prompts."],
        nextSteps: ["Re-run DryLake Guard after remediation."],
      },
      modelTier: "nano" as const,
      model: "claude-haiku-4-5-20251001",
    }));
    const apiClient = {
      recordGuardScan: vi.fn(),
      generateGuardFixPlan,
      getEntitlements: vi.fn(async () => ({
        plan: "security_pro",
        entitlementVersion: 1,
        capabilities: { canUseFixWithAI: true },
        billing: { status: "active" },
      })),
    };
    const provider = new ControlRoomProvider(
      { readRunbook: async () => ({ runbook: runbook() }) } as never,
      () => null,
      () => ({ messages: [] }),
      () => null,
      () => false,
      () => ({
        organizationTier: "pro",
        entitlements: normalizeEntitlements({
          xupra_pro_ai: true,
          session_cloud_sync: true,
          pr_summary_generation: true,
          canUseFixWithAI: true,
        }),
      }),
      apiClient,
    );
    (provider as unknown as { securityScan: GuardScanResult }).securityScan = securityScan();

    await provider.createOrShow(context() as never);
    await messageHandler?.({ command: "drylake.guardFixWithAi" });

    const html = panel?.webview.html ?? "";
    const payload = generateGuardFixPlan.mock.calls[0]?.[0];
    expect(generateGuardFixPlan).toHaveBeenCalledOnce();
    expect(payload?.scan.secrets[0]).toEqual({
      path: ".env",
      line: 1,
      type: "OpenAI API key variable",
      variableName: "OPENAI_API_KEY",
      severity: "high",
    });
    expect(payload?.scan.secrets[0]).not.toHaveProperty("evidence");
    expect(html).toContain("Guard remediation plan");
    expect(html).toContain("Pin the MCP server package");
    expect(html).toContain("Re-run DryLake Guard after remediation.");
    expect(html).toContain("Regenerate Fix Plan");
  });

  it("requires explicit approval before starting Deep Cloud Analysis", async () => {
    const vscode = await import("vscode");
    storedView = "security";
    const recordGuardScan = vi.fn(async () => ({
      guardScan: { id: "scan-123", createdAt: "2026-06-13T00:00:00.000Z" },
      artifacts: [],
      uploadedArtifactCount: 0,
    }));
    const startCloudAnalysis = vi.fn(async () => ({
      job: {
        id: "cloud-job-123",
        guardScanId: "scan-123",
        status: "succeeded",
        resultJson: {},
        createdAt: "2026-06-13T00:00:00.000Z",
      },
    }));
    const provider = new ControlRoomProvider(
      { readRunbook: async () => ({ runbook: runbook() }) } as never,
      () => null,
      () => ({ messages: [] }),
      () => null,
      () => false,
      () => ({
        organizationTier: "security_pro",
        entitlements: normalizeEntitlements({
          canUseApprovedUpload: true,
          canUseDeepCloudAnalysis: true,
          canUseFixWithAI: true,
        }),
      }),
      {
        recordGuardScan,
        generateGuardFixPlan: vi.fn(),
        startCloudAnalysis,
        getEntitlements: vi.fn(async () => ({
          plan: "security_pro",
          entitlementVersion: 1,
          capabilities: {
            canUseApprovedUpload: true,
            canUseDeepCloudAnalysis: true,
            canUseFixWithAI: true,
          },
          billing: { status: "active" },
        })),
      },
    );
    (provider as unknown as { securityScan: GuardScanResult }).securityScan = securityScan();
    (vscode.window.showWarningMessage as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce("Cancel");

    await provider.createOrShow(context() as never);
    await messageHandler?.({ command: "drylake.deepCloudAnalysis" });

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      "Approve Deep Cloud Analysis upload?",
      expect.objectContaining({
        modal: true,
        detail: expect.stringContaining("Package managers:"),
      }),
      "Approve Upload",
      "Cancel",
    );
    expect(startCloudAnalysis).not.toHaveBeenCalled();

    (provider as unknown as { lastGuardScanId: string }).lastGuardScanId = "scan-123";
    (vscode.window.showWarningMessage as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce("Approve Upload");
    await messageHandler?.({ command: "drylake.deepCloudAnalysis" });

    expect(startCloudAnalysis).toHaveBeenCalledWith(expect.objectContaining({
      guardScanId: "scan-123",
      approvedPayload: expect.objectContaining({
        redactedFindings: expect.any(Array),
        dependencyMetadata: expect.objectContaining({
          packageManagers: expect.any(Array),
          packageScripts: expect.any(Array),
        }),
      }),
    }));
  });

  it("marks an uploaded Guard scan as Team Baseline for entitled admins", async () => {
    const vscode = await import("vscode");
    storedView = "security";
    const recordGuardScan = vi.fn(async () => ({
      guardScan: { id: "scan-baseline-123", createdAt: "2026-06-13T00:00:00.000Z" },
      artifacts: [],
      uploadedArtifactCount: 0,
    }));
    const markGuardScanBaseline = vi.fn(async () => ({
      baseline: {
        id: "baseline-123",
        guardScanId: "scan-baseline-123",
        workspaceHash: "workspace-123",
        createdAt: "2026-06-13T00:00:00.000Z",
      },
    }));
    const provider = new ControlRoomProvider(
      { readRunbook: async () => ({ runbook: runbook() }) } as never,
      () => null,
      () => ({ messages: [] }),
      () => null,
      () => false,
      () => ({
        organizationTier: "team_security",
        organizationRole: "admin",
        entitlements: normalizeEntitlements({
          canUseTeamBaseline: true,
        }),
      }),
      {
        recordGuardScan,
        markGuardScanBaseline,
        getEntitlements: vi.fn(async () => ({
          plan: "team_security",
          entitlementVersion: 1,
          capabilities: { canUseTeamBaseline: true },
          billing: { status: "active" },
        })),
      },
    );
    (provider as unknown as { securityScan: GuardScanResult }).securityScan = securityScan();
    (vscode.workspace.getConfiguration as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce({
      get: vi.fn((_key: string, fallback: unknown) => fallback),
    });

    await provider.createOrShow(context() as never);
    await messageHandler?.({ command: "drylake.uploadGuardBaseline" });

    expect(recordGuardScan).toHaveBeenCalledWith(expect.objectContaining({
      consentMode: "baseline_upload",
    }));
    expect(markGuardScanBaseline).toHaveBeenCalledWith("scan-baseline-123");
  });

  it("blocks Guard baseline upload for non-admin team members before the API call", async () => {
    const vscode = await import("vscode");
    storedView = "security";
    const recordGuardScan = vi.fn(async () => ({
      guardScan: { id: "scan-baseline-123", createdAt: "2026-06-13T00:00:00.000Z" },
      artifacts: [],
      uploadedArtifactCount: 0,
    }));
    const markGuardScanBaseline = vi.fn();
    const provider = new ControlRoomProvider(
      { readRunbook: async () => ({ runbook: runbook() }) } as never,
      () => null,
      () => ({ messages: [] }),
      () => null,
      () => false,
      () => ({
        organizationTier: "team_security",
        organizationRole: "member",
        entitlements: normalizeEntitlements({
          canUseTeamBaseline: true,
        }),
      }),
      {
        recordGuardScan,
        markGuardScanBaseline,
        getEntitlements: vi.fn(async () => ({
          plan: "team_security",
          entitlementVersion: 1,
          capabilities: { canUseTeamBaseline: true },
          billing: { status: "active" },
        })),
      },
    );
    (provider as unknown as { securityScan: GuardScanResult }).securityScan = securityScan();

    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";
    expect(html).toContain("Only team owners and admins can create a Guard baseline for this workspace.");
    expect(html).toContain('data-command="drylake.uploadGuardBaseline" disabled');

    await messageHandler?.({ command: "drylake.uploadGuardBaseline" });

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      "Only team owners and admins can create a Guard baseline for this workspace.",
    );
    expect(recordGuardScan).not.toHaveBeenCalled();
    expect(markGuardScanBaseline).not.toHaveBeenCalled();
  });

  it("opens billing instead of running Fix with AI for free users", async () => {
    storedView = "security";
    const apiClient = {
      recordGuardScan: vi.fn(),
      generateGuardFixPlan: vi.fn(),
    };
    const provider = new ControlRoomProvider(
      { readRunbook: async () => ({ runbook: runbook() }) } as never,
      () => null,
      () => ({ messages: [] }),
      () => null,
      () => false,
      () => ({
        organizationTier: "free",
        entitlements: normalizeEntitlements({
          xupra_pro_ai: false,
          session_cloud_sync: false,
          pr_summary_generation: false,
        }),
      }),
      apiClient,
    );
    (provider as unknown as { securityScan: GuardScanResult }).securityScan = securityScan();

    await provider.createOrShow(context() as never);
    await messageHandler?.({ command: "drylake.guardFixWithAi" });

    expect(apiClient.generateGuardFixPlan).not.toHaveBeenCalled();
    expect(executed).toContainEqual({
      command: "xupra.openBilling",
      args: [{
        required: "security_pro",
        source: "extension",
        returnPath: "/app",
      }],
    });
    expect(panel?.webview.html ?? "").toContain("Local scan");
  });

  it("opens the panel directly on Secrets and MCP from the sidebar command", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);

    await provider.openSecurityDashboard(context() as never);

    const html = panel?.webview.html ?? "";
    expect(storedView).toBe("security");
    expect(html).toContain("Secrets and MCP");
    expect(html).toContain('aria-current="page">MCP and secrets</button>');
    expect(html).toContain("Scan MCP and secrets");
    expect(html).not.toContain("Build Plan Chat");
    expect(html).not.toContain("<strong>Agent Control</strong>");
  });

  it("renders generated task-specific card previews", async () => {
    const currentRunbook = runbook();
    currentRunbook.phases[0] = {
      ...currentRunbook.phases[0],
      objective: "Wire Clerk sign-in to a marketplace onboarding flow.",
      steps: [
        {
          id: "todo-step-1",
          text: "Add Clerk session checks before marketplace card generation.",
          status: "pending",
        },
      ],
      acceptance: ["Marketplace cards show onboarding status from the authenticated account."],
    };
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: currentRunbook }) } as never);
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).toContain("This card will do");
    expect(html).toContain("Wire Clerk sign-in to a marketplace onboarding flow.");
    expect(html).toContain("Marketplace cards show onboarding status from the authenticated account.");
  });

  it("does not render a second agent-selection summary panel", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).not.toContain("Agent Handoff");
    expect(html).not.toContain("Direct CLI + scripts");
    expect(html).not.toContain("Direct VS Code");
    expect(html).not.toContain("Choose direct run, .sh/.bat, Copy, Markdown, or VS Code per phase.");
  });

  it("renders one agent selector per phase and keeps exports in a secondary menu", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";
    const agentSelectorCount = html.match(/class="agent-select"/g)?.length ?? 0;
    const phaseCardCount = html.match(/class="phase-card /g)?.length ?? 0;

    expect(agentSelectorCount).toBe(phaseCardCount);
    expect(html).toContain('class="handoff-menu"');
    expect(html).toContain('data-handoff-action="run"');
    expect(html).not.toContain("handoff-action-select");
  });

  it("renders autopilot toggle state for pipeline and kanban", async () => {
    storedView = "pipeline";
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: autopilotRunbook() }) } as never);
    await provider.createOrShow(context() as never);

    expect(panel?.webview.html).toContain("Autopilot");
    expect(panel?.webview.html).toContain('aria-pressed="true"');

    storedView = "kanban";
    await provider.refresh();

    expect(panel?.webview.html).toContain('class="kanban"');
    expect(panel?.webview.html).toContain("Autopilot");
  });

  it("routes execution mode toggle messages to the command handler", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({ command: "drylake.toggleAutopilot" });

    expect(executed).toContainEqual({ command: "drylake.toggleAutopilot", args: [] });
  });

  it("routes kanban drop messages to phase status updates", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({ command: "drylake.updatePhaseStatus", phaseId: "todo", status: "active" });

    expect(executed).toContainEqual({ command: "drylake.updatePhaseStatus", args: ["todo", "active"] });
  });

  it("routes phase reorder messages to phase reorder command", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({ command: "drylake.reorderPhase", phaseId: "active", afterPhaseId: "todo" });

    expect(executed).toContainEqual({ command: "drylake.reorderPhase", args: ["active", "todo"] });
  });

  it("routes kanban agent dropdown messages to phase agent updates", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({ command: "drylake.updatePhaseAgent", phaseId: "active", agent: "gemini" });

    expect(executed).toContainEqual({ command: "drylake.updatePhaseAgent", args: ["active", "gemini"] });
  });

  it("routes handoff action messages to phase handoff commands", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({ command: "drylake.handoffPhase", phaseId: "active", handoffAction: "script-sh" });

    expect(executed).toContainEqual({ command: "drylake.handoffPhase", args: ["active", "script-sh"] });
  });

  it("routes selected phases to the multi-agent handoff command", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({ command: "drylake.openMultiAgentForPhase", phaseId: "active" });

    expect(executed).toContainEqual({ command: "drylake.openMultiAgentForPhase", args: ["active"] });
  });

  it("renders pending plan-change overlays and routes approval actions", async () => {
    const currentRunbook = runbook();
    const proposedRunbook: ApplicationBuildRunbook = {
      ...currentRunbook,
      phases: currentRunbook.phases.map((phase) =>
        phase.id === "active" ? { ...phase, objective: "Updated objective" } : phase,
      ),
    };
    const provider = new ControlRoomProvider({
      readRunbook: async () => ({ runbook: currentRunbook }),
      readPendingPlanChange: async () => ({
        id: "plan-change-1",
        sourceChatMessageId: "msg-1",
        createdAt: "2026-05-23T00:00:00.000Z",
        baseRunbookPath: "drylake.xu",
        proposedRunbook,
        affectedPhaseIds: ["active"],
        phaseSummaries: { active: "Objective changes" },
        phaseResolutions: {},
        status: "pending",
      }),
    } as never);
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";
    expect(html).toContain("Proposed change");
    expect(html).toContain("Objective changes");
    expect(html).toContain("Apply");
    expect(html).toContain("Keep current");

    await messageHandler?.({ command: "drylake.approvePlanChange", phaseId: "active" });
    await messageHandler?.({ command: "drylake.rejectPlanChange", phaseId: "active" });

    expect(executed).toContainEqual({ command: "drylake.approvePlanChange", args: ["active"] });
    expect(executed).toContainEqual({ command: "drylake.rejectPlanChange", args: ["active"] });
  });

  it("renders every native phase agent in the dropdown", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    for (const agent of XU_PHASE_AGENTS) {
      expect(html).toContain(`option value="${agent}"`);
    }

    expect(html).toContain("Gemini CLI");
    expect(html).toContain("Hermes Agent");
    expect(html).toContain("Blackbox CLI");
    expect(html).toContain("Goose CLI");
    expect(html).toContain("OpenCode");
    expect(html).toContain("Qwen Code");
    expect(html).toContain("Continue CLI");
    expect(html).toContain("Cline CLI");
    expect(html).toContain("Aider");
    expect(html).toContain("Kilo Code");
    expect(html).toContain("Auggie CLI");
    expect(html).not.toContain("token-meter");
    expect(html).not.toContain("Droid");
    expect(html).not.toContain("Augment Code");
    expect(html).not.toContain("Windsurf");
    expect(html).not.toContain("Roo Code");
    expect(html).not.toContain("External AI Prompt");
    expect(html).toContain("Agent for Todo phase");
  });

  it("hides phase execution controls when the runbook has no phases", async () => {
    const emptyRunbook = runbook();
    emptyRunbook.phases = [];
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: emptyRunbook }) } as never);
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).not.toContain("Run Next Phase");
    expect(html).not.toContain("Execution Mode");
    expect(html).not.toContain("data-execution-mode");
  });

  it("persists kanban view selection across refreshes", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({ command: "drylake.setControlRoomView", view: "kanban" });

    expect(storedView).toBe("kanban");
    expect(panel?.webview.html).toContain('class="kanban"');
  });

  it("routes first chat messages to build-session generation with the selected mode", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => null } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({
      command: "drylake.startBuildSession",
      mode: "phases",
      text: "Break this task into steps.",
    });

    expect(executed).toContainEqual({
      command: "drylake.startBuildSession",
      args: ["phases", "Break this task into steps.", "xupra-pro-ai"],
    });
  });

  it("renders the planning provider dropdown and routes the selected provider with first chat message", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => null } as never);
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";
    expect(html).toContain('id="planningProviderSelect"');
    expect(html).toContain('data-registered="false"');
    expect(html.indexOf('id="planningProviderSelect"')).toBeLessThan(html.indexOf("Build Plan Chat"));
    expect(html.indexOf("Build Plan Chat")).toBeLessThan(html.indexOf('id="chatInput"'));
    expect(html).toContain('<select id="planningProviderSelect"');
    expect(html).not.toContain('option value="xupra-nano"');
    expect(html).toContain('option value="xupra-foundation"');
    expect(html).toContain("Membership required");
    expect(html).toContain('option value="databricks-api"');
    expect(html).toContain('option value="claude-api"');
    expect(html).toContain('option value="openai-api"');
    expect(html).toContain('option value="hermes-agent"');
    expect(html).toContain('id="stageCountSelect"');
    expect(html).toContain("Planning Steps");
    expect(html).toContain('class="planning-info-icon"');
    expect(html).toContain('<option value="12">12</option>');
    expect(html).toContain("Start membership");
    expect(html).toContain('data-frontier-upgrade');
    expect(html).toContain('data-provider-config-panel');
    expect(html).toContain('data-provider-secret-input');
    expect(html).toContain("Paste the key here. DryLake stores it in VS Code SecretStorage on this machine.");

    await messageHandler?.({
      command: "drylake.configurePlanningProvider",
      planningProvider: "claude-api",
      providerConfigAction: "save-secret",
      providerSecret: "sk-ant-test",
    });

    expect(executed).toContainEqual({
      command: "drylake.configurePlanningProvider",
      args: ["claude-api", "save-secret", "sk-ant-test"],
    });

    await messageHandler?.({
      command: "drylake.startBuildSession",
      mode: "build-app",
      text: "Build the API.",
      planningProvider: "openai-api",
      stageCount: 3,
    });

    expect(executed).toContainEqual({
      command: "drylake.startBuildSession",
      args: ["build-app", "Build the API.", "openai-api", 3],
    });
  });

  it("renders card generation context meter from planning chat", async () => {
    const provider = new ControlRoomProvider(
      { readRunbook: async () => null } as never,
      () => ({ id: "xupra-pro-ai", label: "Xupra AI" }),
      () => ({
        messages: [
          {
            id: "msg-1",
            role: "user",
            text: [
              "Build a Clerk authenticated marketplace dashboard for buyers, vendors, and admins.",
              "Use database tables for listings, orders, conversations, and payouts.",
              "Add API endpoints for onboarding, search, checkout, webhooks, and admin review.",
              "Success means each role sees the right cards, incomplete onboarding is blocked, and acceptance criteria can be verified in tests.",
            ].join(" "),
            ts: 1,
          },
          {
            id: "msg-2",
            role: "user",
            text: "Also include repository-aware tests, clear constraints for free users, and a done state for generated marketplace cards.",
            ts: 2,
          },
        ],
      }),
    );
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).toContain('role="meter"');
    expect(html).toContain("context for Card Generation");
    expect(html).toContain("Enough to draft cards");
    expect(html).toContain("DryLake has enough context to generate task-specific cards.");
  });

  it("marks card generation context complete after cards exist", async () => {
    const provider = new ControlRoomProvider(
      { readRunbook: async () => ({ runbook: runbook() }) } as never,
      () => ({ id: "xupra-pro-ai", label: "Xupra AI" }),
      () => ({ messages: [] }),
    );
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).toContain("100% context for Card Generation");
    expect(html).toContain("Cards generated");
  });

  it("renders a membership banner for unpaid hosted planning without locking chat", async () => {
    const provider = new ControlRoomProvider(
      { readRunbook: async () => null } as never,
      () => ({ id: "xupra-pro-ai", label: "Xupra AI" }),
      () => ({ messages: [] }),
      () => "nano",
    );
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).toContain("Claude Sonnet 5.5");
    expect(html).toContain("Xupra AI · Claude Sonnet 5.5");
    expect(html).toContain("Membership required");
    expect(html).toContain("requires a DryLake membership");
    expect(html).not.toContain("Claude Haiku");
    expect(html).not.toContain("Free User");
    expect(html).not.toContain("GPT-5.4 Nano");
    expect(html).not.toMatch(/GPT\s+5\.5/);
    expect(html).not.toMatch(/Claude\s+Opus/);
    expect(html).toContain("xupra.openBilling");
    expect(html).toContain('id="chatInput"');
    expect(html).not.toContain("chat-locked");
    expect(html).not.toContain("Xupra AI Planning Chat is a Pro feature");
  });

  it("hides the free planning banner for entitled foundation users", async () => {
    const provider = new ControlRoomProvider(
      { readRunbook: async () => null } as never,
      () => ({ id: "xupra-pro-ai", label: "Xupra AI" }),
      () => ({ messages: [] }),
      () => "foundation",
      () => false,
      () => ({
        organizationTier: "pro",
        entitlements: normalizeEntitlements({
          xupra_pro_ai: true,
          session_cloud_sync: false,
          pr_summary_generation: false,
        }),
      }),
    );
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).not.toContain('class="membership-banner"');
    expect(html).not.toContain("Claude Haiku");
    expect(html).not.toContain("Free planning model");
    expect(html).toContain("Xupra AI · Claude Sonnet 5.5");
  });

  it("renders an inline planning skeleton while plan generation is in progress", async () => {
    const provider = new ControlRoomProvider(
      { readRunbook: async () => null } as never,
      () => null,
      () => ({ messages: [] }),
      () => null,
      () => true,
    );
    await provider.createOrShow(context() as never);

    const html = panel?.webview.html ?? "";

    expect(html).toContain('class="loading-state"');
    expect(html).toContain("DryLake is generating your plan");
    expect(html).not.toContain("No plan yet");
  });

  it("collapses and expands the chat panel", async () => {
    const provider = new ControlRoomProvider({ readRunbook: async () => ({ runbook: runbook() }) } as never);
    await provider.createOrShow(context() as never);

    await messageHandler?.({ command: "drylake.toggleChatCollapsed" });

    expect(storedChatCollapsed).toBe(true);
    expect(panel?.webview.html).toContain('class="chat-panel collapsed"');
    expect(panel?.webview.html).not.toContain('id="chatInput"');
  });
});

