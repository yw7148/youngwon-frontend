import createNextIntlPlugin from "next-intl/plugin";
import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync } from "node:fs";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
const assetBase = process.env.ASSET_RELEASE_BASE;
const workspaceRoot = fileURLToPath(new URL("../../", import.meta.url));
const publicRoot = fileURLToPath(new URL("./public/", import.meta.url));
function publicPaths(directory, prefix = "") {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = prefix + "/" + entry.name;
    if (entry.isDirectory()) return publicPaths(directory + "/" + entry.name, path);
    if (!entry.isFile() || !/^\/[a-zA-Z0-9_./-]+$/.test(path)) throw Error("Unexpected public asset: " + path);
    return [path];
  });
}
const stablePaths = assetBase ? [...publicPaths(publicRoot), "/favicon.ico"] : [];
const legacy = JSON.parse(readFileSync(new URL("./legacy-static.json", import.meta.url), "utf8"));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  ...(assetBase ? { assetPrefix: assetBase, crossOrigin: "anonymous" } : {}),
  async rewrites() {
    return {
      beforeFiles: stablePaths.map(source => ({ source, destination: assetBase + source })),
      afterFiles: [],
      fallback: assetBase ? legacy.files.map(({path}) => ({
        source: "/" + path,
        destination: "https://assets.youngwon.me/releases/portfolio/legacy-" + legacy.deployment + "/" + path,
      })) : [],
    };
  },
  transpilePackages: ["@youngwon/auth-client"],
  outputFileTracingRoot: workspaceRoot,
  turbopack: {
    root: workspaceRoot,
  },
  async headers() {
    return [
      ...stablePaths.map(source => ({
        source,
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
          { key: "CDN-Cache-Control", value: "no-store" },
        ],
      })),
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
