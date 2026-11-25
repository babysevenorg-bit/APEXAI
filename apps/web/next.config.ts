import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep dev and production builds in separate directories so running
  // `pnpm build` while `pnpm dev` is active cannot corrupt the live server.
  distDir: process.env.NODE_ENV === "production" ? ".next" : ".next-dev",
  // Standalone output is copied into the Electron app and Docker image so the
  // bridge can be started automatically without shipping pnpm or source files.
  output: "standalone",
  transpilePackages: [
    "@apex/core",
    "@apex/models",
    "@apex/blueprints",
    "@apex/orchestrator",
    "@apex/sandbox",
    "@apex/hybrid"
  ]
};

export default nextConfig;
