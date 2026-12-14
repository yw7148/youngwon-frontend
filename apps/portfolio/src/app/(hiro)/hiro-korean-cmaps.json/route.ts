import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

export const dynamic = "force-static";

export async function GET() {
  const { resolve } = createRequire(join(process.cwd(), "package.json"));
  const directory = join(dirname(resolve("pdfjs-dist/package.json")), "cmaps");
  const files = (await readdir(directory)).filter((name) => /^(?:Adobe-Korea1-|KSC|UniKS).*\.bcmap$/.test(name));
  const entries = await Promise.all(files.map(async (file) => [
    file.slice(0, -".bcmap".length),
    (await readFile(join(directory, file))).toString("base64"),
  ]));
  return Response.json(Object.fromEntries(entries));
}
