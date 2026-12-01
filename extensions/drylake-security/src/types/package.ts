export type DetectedWorkspaceFile = {
  logicalPath: string;
  category:
    | "instruction"
    | "skill"
    | "subagent"
    | "rule"
    | "agent_config"
    | "source";
  content?: string;
};
