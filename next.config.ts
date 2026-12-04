import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    authInterrupts: true, // forbidden() shows "Only the owner can open this page." with HTTP 403
    serverActions: { bodySizeLimit: "6mb" }, // Product uploads are limited to 5 MB before parsing.
    // If forms are refused on the Tailscale address, add it here (research.md Risks 2):
    // serverActions: { allowedOrigins: ["<pc>.<tailnet>.ts.net"] },
  },
};

export default nextConfig;
