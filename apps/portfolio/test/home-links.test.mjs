import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  HOME_SERVICE_LINKS,
  SERVER_MAP_BASE_URL,
  SERVER_MAP_SIMULATION_LINKS,
  formatServiceDestination,
} from "../src/lib/home-links.ts";

test("About links to the full server map alongside current services", () => {
  assert.equal(HOME_SERVICE_LINKS.blog, "https://blog.youngwon.me/");
  assert.equal(HOME_SERVICE_LINKS.devhub, "https://devhub.youngwon.me/");
  assert.equal(HOME_SERVICE_LINKS.hiro.ko, "/ko/hiro");
  assert.equal(HOME_SERVICE_LINKS.hiro.en, "/en/hiro");

  assert.equal(
    new URL(HOME_SERVICE_LINKS.hiro.ko, "https://youngwon.me").href,
    "https://youngwon.me/ko/hiro"
  );
  assert.equal(
    new URL(HOME_SERVICE_LINKS.hiro.en, "https://youngwon.me").href,
    "https://youngwon.me/en/hiro"
  );

  assert.equal(SERVER_MAP_BASE_URL, "https://devhub.youngwon.me/lab/server-map");
});

test("direct project links remain available independently of About", () => {
  assert.equal(
    SERVER_MAP_SIMULATION_LINKS.concertReservation,
    "https://devhub.youngwon.me/lab/server-map?project=concert-reservation"
  );
  assert.equal(
    SERVER_MAP_SIMULATION_LINKS.danjine,
    "https://devhub.youngwon.me/lab/server-map?project=danjine"
  );

  const concertUrl = new URL(SERVER_MAP_SIMULATION_LINKS.concertReservation);
  assert.equal(concertUrl.origin, "https://devhub.youngwon.me");
  assert.equal(concertUrl.pathname, "/lab/server-map");
  assert.deepEqual([...concertUrl.searchParams.entries()], [
    ["project", "concert-reservation"],
  ]);

  const danjineUrl = new URL(SERVER_MAP_SIMULATION_LINKS.danjine);
  assert.equal(danjineUrl.origin, "https://devhub.youngwon.me");
  assert.equal(danjineUrl.pathname, "/lab/server-map");
  assert.deepEqual([...danjineUrl.searchParams.entries()], [
    ["project", "danjine"],
  ]);
});

test("formatServiceDestination formats external domains and locale-scoped paths", () => {
  assert.equal(
    formatServiceDestination("https://blog.youngwon.me/", "https://youngwon.me"),
    "blog.youngwon.me"
  );
  assert.equal(
    formatServiceDestination("https://devhub.youngwon.me/", "https://youngwon.me"),
    "devhub.youngwon.me"
  );
  assert.equal(
    formatServiceDestination("/ko/hiro", "https://youngwon.me"),
    "youngwon.me/ko/hiro"
  );
  assert.equal(
    formatServiceDestination("/en/hiro", "https://youngwon.me"),
    "youngwon.me/en/hiro"
  );
});

test("KO and EN content files wire Blog, DevHub, HIRO, and the server map banner", async () => {
  const koSource = await readFile(
    new URL("../src/content/portfolio.ko.tsx", import.meta.url),
    "utf8"
  );
  const enSource = await readFile(
    new URL("../src/content/portfolio.en.tsx", import.meta.url),
    "utf8"
  );

  assert.ok(koSource.includes("HOME_SERVICE_LINKS.hiro.ko"));
  assert.ok(enSource.includes("HOME_SERVICE_LINKS.hiro.en"));

  for (const source of [koSource, enSource]) {
    assert.ok(source.includes("HOME_SERVICE_LINKS.blog"));
    assert.ok(source.includes("HOME_SERVICE_LINKS.devhub"));
    assert.doesNotMatch(source, /SERVER_MAP_SIMULATION_LINKS/);
  }

  assert.doesNotMatch(enSource, /\bmy resume\b/i);
  assert.ok(enSource.includes("Compare your resume with a job description"));
  assert.ok(enSource.includes("View server map (in Korean)"));
});
