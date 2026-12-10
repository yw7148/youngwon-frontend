import { build, filesUnder, publish, existing, checkClientReferences, origin, ensureLegacy } from "./static-assets.mjs";
import { readFile, rm } from "node:fs/promises";

const app = process.argv[2];
if (app !== "portfolio" && app !== "devhub") throw Error("Unknown frontend application");
const prefix = build(app, "npm", app === "devhub" ? ["run", "build", "--", "--manifest"] : ["run", "build"]);
let viteManifest;
if (app === "devhub") {
  viteManifest = JSON.parse(await readFile("dist/.vite/manifest.json", "utf8"));
  await rm("dist/.vite", { recursive: true });
}
if (prefix) {
  let files;
  if (app === "portfolio") {
    files = [
      ...await filesUnder("public"),
      ...await filesUnder(".next/static", "_next/static"),
    ];
    // Next generates this exact public metadata route. Never enumerate
    // .next/server: it contains server bundles and route data.
    const favicon = ".next/server/app/favicon.ico.body";
    if (!await existing(favicon) || !(await readFile(favicon)).equals(await readFile("src/app/favicon.ico"))) {
      throw Error("Next generated favicon differs from public source");
    }
    files.push({ path: "favicon.ico", file: favicon });
    const paths = new Set(files.map(({path}) => path));
    const visit = value => {
      if (typeof value === "string" && value.startsWith("static/") && !paths.has("_next/" + value)) {
        throw Error("Missing Next client manifest asset: " + value);
      }
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") Object.values(value).forEach(visit);
    };
    for (const manifest of [".next/build-manifest.json", ".next/fallback-build-manifest.json"]) {
      visit(JSON.parse(await readFile(manifest, "utf8")));
    }
  } else {
    // Vite public dist only. The protected admin module is built into .private
    // and served exclusively by the existing authenticated API function.
    if (!await existing(".private/admin.js")) throw Error("Protected DevHub build missing");
    files = await filesUnder("dist");
    if (files.some(({path}) => /(?:^|\/)admin[.-]/i.test(path))) throw Error("Unexpected admin module in public output");
    const paths = new Set(files.map(({path}) => path));
    for (const [source, entry] of Object.entries(viteManifest)) {
      if (/^(?:private|\.private|server)\//.test(source)) throw Error("Protected source in public Vite manifest");
      for (const path of [entry.file, ...entry.css ?? [], ...entry.assets ?? []]) {
        if (!paths.has(path)) throw Error("Missing Vite client manifest asset: " + path);
      }
      for (const dependency of [...entry.imports ?? [], ...entry.dynamicImports ?? []]) {
        if (!Object.hasOwn(viteManifest, dependency)) throw Error("Missing Vite import: " + dependency);
      }
    }
  }
  await checkClientReferences(files, origin + "/" + prefix);
  await ensureLegacy(app, JSON.parse(await readFile("legacy-static.json", "utf8")));
  await publish(prefix, files);
}
