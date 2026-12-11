import { fileURLToPath } from "node:url";

const appRoot = fileURLToPath(new URL(".", import.meta.url));

/** @type {import("next").NextConfig} */
const nextConfig = {
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    serverActions: { bodySizeLimit: "6mb" },
  },
  outputFileTracingRoot: appRoot,
  turbopack: {
    root: appRoot,
  },
  async rewrites() {
    const origin = process.env.SONY_SNACK_API_ORIGIN?.replace(/\/+$/, "");
    if (!origin) return [];

    return [
      { source: "/api/v1/:path*", destination: `${origin}/api/v1/:path*` },
      { source: "/uploads/:path*", destination: `${origin}/api/v1/uploads/:path*` },
    ];
  },
};

export default nextConfig;
