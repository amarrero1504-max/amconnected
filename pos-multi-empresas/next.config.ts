import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // POS es 100% dinámico (sesión + empresa). Cache Components choca con
  // iron-session (Date.now al unseal) y deja la caja sin hidratar.
  experimental: {
    agentUpgrade: "security",
  },
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
