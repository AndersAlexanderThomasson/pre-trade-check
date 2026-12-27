import type { NextConfig } from "next";

const pages = process.env.PAGES_BUILD === "1";
const android = process.env.CAPACITOR_BUILD === "1";
const staticExport = pages || android;
const basePath = pages ? "/pre-trade-check" : "";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  ...(staticExport
    ? {
        output: "export" as const,
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {}),
  ...(basePath
    ? {
        basePath,
        assetPrefix: basePath,
      }
    : {}),
};

export default nextConfig;
