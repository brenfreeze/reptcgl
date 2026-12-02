import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "assets.tcgdex.net" },
      // Fallback art for sets TCGdex hasn't imaged yet (see src/lib/cards/tcgdex.ts).
      { protocol: "https", hostname: "limitlesstcg.nyc3.cdn.digitaloceanspaces.com" },
    ],
  },
  turbopack: {
    rules: {
      // Tailwind only processes global stylesheets. Running it on *.module.css with `as: "*.css"`
      // turns CSS Modules into global CSS and every `styles.foo` class comes out undefined.
      "*.css": {
        condition: { not: { path: /\.module\.css$/ } },
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
