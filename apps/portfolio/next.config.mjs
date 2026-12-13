import createNextIntlPlugin from "next-intl/plugin";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import contentImages from "./content-images.json" with { type: "json" };

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
const workspaceRoot = fileURLToPath(new URL("../../", import.meta.url));
const legacy = ["legacy-static.json", "legacy-static-latest.json"].map(file =>
  JSON.parse(readFileSync(new URL("./" + file, import.meta.url), "utf8")));
const legacyPaths = new Map();
for (const inventory of legacy) {
  for (const {path, sha256} of inventory.files) {
    if (legacyPaths.has(path) && legacyPaths.get(path).sha256 !== sha256) throw Error("Legacy hash path collision: " + path);
    legacyPaths.set(path, { sha256, deployment: inventory.deployment });
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    return Object.entries(contentImages).map(([filename, destination]) => ({
      source: "/assets/img/" + filename,
      destination,
      permanent: false,
    }));
  },
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [...legacyPaths].map(([path, {deployment}]) => ({
        source: "/" + path,
        destination: "https://assets.youngwon.me/releases/portfolio/legacy-" + deployment + "/" + path,
      })),
    };
  },
  transpilePackages: ["@youngwon/auth-client"],
  outputFileTracingRoot: workspaceRoot,
  turbopack: {
    root: workspaceRoot,
  },
  async headers() {
    return [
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
