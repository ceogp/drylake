import type { Metadata } from "next";

import KyaRegistryLandingPage from "@/KYAregistry/routes/public/registry-landing-page";

export const metadata: Metadata = {
  title: {
    absolute: "KYA for Agents and MCP | Xupra",
  },
  description:
    "Xupra KYA Registry provides AWS-signed Know Your Agent certificates, wallet binding, blockchain hash anchoring, public verification, and MCP trust handshakes for agents and MCP servers.",
};

export default KyaRegistryLandingPage;
