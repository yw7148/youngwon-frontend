import { listProjects } from "./list-projects.mjs";

const projects = await listProjects({
  baseUrl: "https://portfolio-api.youngwon.me",
  redirect: "error",
  signal: AbortSignal.timeout(10_000),
});

console.log(`Portfolio API GET /api/v1/projects succeeded (${projects.length} projects).`);
