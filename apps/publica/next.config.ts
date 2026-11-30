import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { isLocalDemoAuthProcess } from "./src/features/auth/services/demo-auth-config";

export default function nextConfig(phase: string): NextConfig {
  return {
    agentRules: false,
    ...(phase === PHASE_DEVELOPMENT_SERVER && isLocalDemoAuthProcess() && { distDir: ".next-demo-auth" }),
  };
}
