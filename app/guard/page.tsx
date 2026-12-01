import { redirect } from "next/navigation";

// The product overview now lives on the install page (Code Review, MCP Security, Agent Security).
export default function GuardPage() {
  redirect("/extensions/install");
}
