import type { NextConfig } from "next";

// Deployed as a static site on GitHub Pages. For a project site the app lives under
// /<repo-name>; the deploy workflow passes that in as NEXT_PUBLIC_BASE_PATH.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  // GitHub Pages serves /books/1/index.html reliably; extensionless .html files less so.
  trailingSlash: true,
  images: {
    // No image server on GitHub Pages. Shelf photos are resized by the import script instead.
    unoptimized: true,
  },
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
