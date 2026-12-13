import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Bootstrap 5.3 still uses Sass @import; keep the build log quiet about it.
  sassOptions: { loadPaths: ["node_modules", "node_modules/bootstrap/scss"], quietDeps: true, silenceDeprecations: ["import", "global-builtin", "color-functions", "legacy-js-api", "if-function"] },
  // Basic hardening headers; the app has no third-party scripts.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
