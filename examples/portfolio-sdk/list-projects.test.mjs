import assert from "node:assert/strict";
import test from "node:test";
import { listProjects } from "./list-projects.mjs";

const baseUrl = "https://portfolio-api.example.invalid";

function fetchProjects(body, status = 200) {
  return listProjects({
    baseUrl,
    fetch: async (request) => {
      assert.equal(request.method, "GET");
      assert.equal(request.url, `${baseUrl}/api/v1/projects`);
      assert.equal(request.headers.has("authorization"), false);
      return Response.json(body, { status });
    },
  });
}

test("accepts an empty project list", async () => {
  assert.deepEqual(await fetchProjects([]), []);
});

test("returns synthetic projects and preserves nullable fields", async () => {
  const projects = [{ id: 1, name: "Example project", category: "example", img: null }];
  assert.deepEqual(await fetchProjects(projects), projects);
});

test("reports an HTTP failure", async () => {
  await assert.rejects(fetchProjects({ message: "Unavailable" }, 503), /HTTP 503/);
});

test("rejects a successful response with the wrong shape", async () => {
  await assert.rejects(fetchProjects({ projects: [] }), /must be an array/);
});
