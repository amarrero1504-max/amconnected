import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: { agentUpgrade: "security" },
  // public/app/ es el build Vite. Next no sirve index.html en /app ni /app/
  // (redirect 308 /app/ → /app → 404). Reescribe ambos a index.html.
  async rewrites() {
    return [
      { source: "/app", destination: "/app/index.html" },
      { source: "/app/", destination: "/app/index.html" },
    ];
  },
};

export default nextConfig;
