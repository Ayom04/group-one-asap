import type { NextConfig } from "next";

// Every screen is per-user and live (staff session, guest session, realtime),
// so Cache Components / partial prefetching are off.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
