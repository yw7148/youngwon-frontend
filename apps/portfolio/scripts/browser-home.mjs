import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const APP_DIR = fileURLToPath(new URL("../", import.meta.url));
const BASE_URL_ENV = process.env.PORTFOLIO_BASE_URL?.trim();
const CAPTURE_DIR = process.env.CAPTURE_DIR?.trim();
const EXPECT_HIRO_LIVE = process.env.EXPECT_HIRO_LIVE === "1";

const EXPECTED = {
  ko: {
    hiroHref: "/ko/hiro",
    hiroDisplay: "youngwon.me/ko/hiro",
    simulationsBadge: "모의 체험",
    concertLabel: "콘서트 예약",
    danjineLabel: "단지네",
    navLabel: "사이트 메뉴",
  },
  en: {
    hiroHref: "/en/hiro",
    hiroDisplay: "youngwon.me/en/hiro",
    simulationsBadge: "Simulation",
    concertLabel: "Concert Reservation",
    danjineLabel: "Danjine",
    navLabel: "Site navigation",
  },
};

const EXPECTED_SIMULATIONS = [
  "https://devhub.youngwon.me/lab/server-map?project=concert-reservation",
  "https://devhub.youngwon.me/lab/server-map?project=danjine",
];

const EXPECTED_WRITING = [
  "https://blog.youngwon.me/posts/payment-migration/",
  "https://blog.youngwon.me/posts/toefl-recommendation-v2-migration/",
  "https://blog.youngwon.me/posts/transaction-boundaries-and-events/",
  "https://blog.youngwon.me/posts/",
];

const VIEWPORTS = [
  { name: "desktop-1505", width: 1505, height: 900, desktop: true },
  { name: "desktop-1280", width: 1280, height: 800, desktop: true },
  { name: "mobile-390", width: 390, height: 844, desktop: false },
  { name: "mobile-320", width: 320, height: 568, desktop: false },
];

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Could not allocate port")));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, timeoutMs = 20000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(`${url}/ko`, { redirect: "manual" });
      if (response.status >= 200 && response.status < 400) {
        return;
      }
    } catch {
      // Server still booting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

async function startLocalServer() {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(
    process.execPath,
    [
      path.join(APP_DIR, "../../node_modules/next/dist/bin/next"),
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      cwd: APP_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_ENV: "production" },
    }
  );

  let logs = "";
  child.stdout.on("data", (chunk) => {
    logs += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    logs += chunk.toString();
  });

  try {
    await waitForServer(baseUrl);
  } catch (error) {
    child.kill("SIGTERM");
    throw new Error(`${error.message}\n${logs}`);
  }

  return {
    baseUrl,
    stop: async () => {
      if (child.exitCode === null) {
        child.kill("SIGTERM");
        await new Promise((resolve) => child.once("exit", resolve));
      }
    },
  };
}

function boxesOverlap(a, b) {
  return (
    a.x < b.x + b.width - 1 &&
    a.x + a.width > b.x + 1 &&
    a.y < b.y + b.height - 1 &&
    a.y + a.height > b.y + 1
  );
}

async function verifyLocale(browser, baseUrl, locale) {
  const spec = EXPECTED[locale];
  const context = await browser.newContext({ viewport: { width: 1505, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  page.on("response", (response) => {
    if (response.url().startsWith(baseUrl) && response.status() >= 400) {
      failedRequests.push(`${response.status()} ${response.url()}`);
    }
  });

  const response = await page.goto(`${baseUrl}/${locale}`, { waitUntil: "networkidle" });
  assert.ok(response, `Expected response for /${locale}`);
  assert.equal(response.status(), 200, `Expected HTTP 200 for /${locale}`);

  // 1. Verify 3 live services inside #services grid
  const serviceLinks = page.locator("#services > div.grid > a");
  assert.equal(await serviceLinks.count(), 3, `Expected 3 live services on /${locale}`);

  const serviceHrefs = await serviceLinks.evaluateAll((els) =>
    els.map((el) => el.getAttribute("href"))
  );
  assert.deepEqual(serviceHrefs, [
    "https://blog.youngwon.me/",
    "https://devhub.youngwon.me/",
    spec.hiroHref,
  ]);

  const hiroText = await serviceLinks.nth(2).innerText();
  assert.ok(hiroText.includes("HIRO"), `HIRO card missing title on /${locale}`);
  assert.ok(
    hiroText.includes(spec.hiroDisplay),
    `HIRO card missing display path ${spec.hiroDisplay} on /${locale}`
  );

  // 2. Verify DevHub Server Map past-project shortcuts are separate and marked as simulations
  const simulationRegion = page.locator(
    '#services [aria-labelledby="server-map-simulations-title"]'
  );
  assert.equal(await simulationRegion.count(), 1, `Missing simulation tray on /${locale}`);
  const simulationRegionText = await simulationRegion.innerText();
  assert.ok(
    simulationRegionText.includes(spec.simulationsBadge),
    `Simulation tray missing badge ${spec.simulationsBadge} on /${locale}`
  );

  const simulationLinks = simulationRegion.locator("a");
  assert.equal(await simulationLinks.count(), 2, `Expected 2 simulation shortcuts on /${locale}`);
  const simulationHrefs = await simulationLinks.evaluateAll((els) =>
    els.map((el) => el.getAttribute("href"))
  );
  assert.deepEqual(simulationHrefs, EXPECTED_SIMULATIONS);

  const simulationTitles = await simulationLinks.evaluateAll((els) =>
    els.map((el) => el.textContent ?? "")
  );
  assert.ok(simulationTitles[0].includes(spec.concertLabel));
  assert.ok(simulationTitles[1].includes(spec.danjineLabel));

  // Verify no nested anchors anywhere inside #services
  const nestedAnchors = await page.locator("#services a a").count();
  assert.equal(nestedAnchors, 0, "Nested anchors found inside #services");

  // 3. Verify existing links & navbar preservation (no extra menu items)
  const writingHrefs = await page
    .locator("#writing a")
    .evaluateAll((els) => els.map((el) => el.getAttribute("href")));
  assert.deepEqual(writingHrefs, EXPECTED_WRITING);

  const contactHref = await page.locator("#contact a[href^='mailto:']").getAttribute("href");
  assert.equal(contactHref, "mailto:youngwon@youngwon.me");

  const navHrefs = await page
    .locator(`nav[aria-label="${spec.navLabel}"] a`)
    .evaluateAll((els) => els.map((el) => el.getAttribute("href")));
  assert.ok(navHrefs.includes(`/${locale}`), `Navbar missing /${locale}`);
  assert.ok(navHrefs.includes("https://blog.youngwon.me"), "Navbar missing blog link");
  assert.ok(navHrefs.includes("https://github.com/yw7148"), "Navbar missing GitHub link");
  assert.ok(
    !navHrefs.some((href) => href?.includes("hiro") || href?.includes("server-map")),
    "Navbar should not add new HIRO or server-map menu items"
  );

  // 4. Keyboard navigation across #services links
  const allServicesLinks = page.locator("#services a");
  await allServicesLinks.first().focus();
  const focusedHrefs = [];
  for (let i = 0; i < 5; i += 1) {
    const active = await page.evaluate(() => {
      const el = document.activeElement;
      if (!(el instanceof HTMLAnchorElement)) return null;
      const style = window.getComputedStyle(el);
      return {
        href: el.getAttribute("href"),
        hasFocusVisual:
          style.boxShadow !== "none" ||
          (style.outlineStyle !== "none" && style.outlineWidth !== "0px"),
      };
    });
    assert.ok(active, `Expected focused anchor at step ${i} on /${locale}`);
    focusedHrefs.push(active.href);
    if (i > 0) {
      assert.ok(
        active.hasFocusVisual,
        `Missing focus indicator on ${active.href} (/${locale})`
      );
    }
    if (i < 4) {
      await page.keyboard.press("Tab");
    }
  }
  assert.deepEqual(focusedHrefs, [
    "https://blog.youngwon.me/",
    "https://devhub.youngwon.me/",
    spec.hiroHref,
    ...EXPECTED_SIMULATIONS,
  ]);

  // Blur after keyboard test so subsequent screenshots show resting state.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });

  // 5. Layout verification across desktop & mobile viewports, light & dark themes
  for (const theme of ["light", "dark"]) {
    await page.evaluate((nextTheme) => {
      document.documentElement.classList.toggle("dark", nextTheme === "dark");
    }, theme);

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(100);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      assert.ok(
        overflow <= 1,
        `Horizontal overflow (${overflow}px) on /${locale} ${vp.name} ${theme}`
      );

      const cardBoxes = await serviceLinks.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        })
      );
      const simBoxes = await simulationLinks.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        })
      );

      for (const box of [...cardBoxes, ...simBoxes]) {
        assert.ok(box.width > 0 && box.height >= 44, `Target too small on /${locale} ${vp.name}`);
        assert.ok(
          box.x >= -1 && box.x + box.width <= vp.width + 1,
          `Element exceeds viewport on /${locale} ${vp.name}`
        );
      }

      const allBoxes = [...cardBoxes, ...simBoxes];
      for (let i = 0; i < allBoxes.length; i += 1) {
        for (let j = i + 1; j < allBoxes.length; j += 1) {
          assert.ok(
            !boxesOverlap(allBoxes[i], allBoxes[j]),
            `Overlapping links (${i}, ${j}) on /${locale} ${vp.name}`
          );
        }
      }

      if (vp.desktop) {
        // 3 live service cards share one row
        assert.ok(
          Math.abs(cardBoxes[0].y - cardBoxes[1].y) <= 2 &&
            Math.abs(cardBoxes[1].y - cardBoxes[2].y) <= 2,
          `Service cards not aligned in a single row on /${locale} ${vp.name}`
        );
        // 2 simulation shortcuts share one row strictly below live services
        assert.ok(
          Math.abs(simBoxes[0].y - simBoxes[1].y) <= 2,
          `Simulation shortcuts not aligned on /${locale} ${vp.name}`
        );
        const maxCardBottom = Math.max(...cardBoxes.map((b) => b.y + b.height));
        assert.ok(
          simBoxes[0].y > maxCardBottom,
          `Simulation tray should render below service cards on /${locale} ${vp.name}`
        );
      }

      if (
        CAPTURE_DIR &&
        ((vp.name === "desktop-1280" && (theme === "light" || locale === "ko")) ||
          (vp.name === "mobile-390" && theme === "light") ||
          (vp.name === "mobile-320" && theme === "light" && locale === "ko"))
      ) {
        await mkdir(CAPTURE_DIR, { recursive: true });
        const servicesSection = page.locator("#services");
        await servicesSection.scrollIntoViewIfNeeded();
        await page.waitForTimeout(100);
        await servicesSection.screenshot({
          path: path.join(CAPTURE_DIR, `${locale}-${vp.name}-${theme}.png`),
        });
      }
    }
  }

  // 6. Verify locale toggle preserves switching between /ko and /en
  await page.setViewportSize({ width: 1280, height: 800 });
  const targetLocale = locale === "ko" ? "en" : "ko";
  const toggleLabel = locale === "ko" ? "English" : "Korean";
  await page.locator(`button[aria-label="${toggleLabel}"]`).click();
  await page.waitForURL(new RegExp(`/${targetLocale}/?$`));

  assert.deepEqual(consoleErrors, [], `Console errors on /${locale}: ${consoleErrors.join("; ")}`);
  assert.deepEqual(pageErrors, [], `Page errors on /${locale}: ${pageErrors.join("; ")}`);
  assert.deepEqual(
    failedRequests,
    [],
    `Failed requests on /${locale}: ${failedRequests.join("; ")}`
  );

  // 7. Verify clicking the HIRO link actually navigates to the locale-scoped route
  await page.goto(`${baseUrl}/${locale}`, { waitUntil: "networkidle" });
  const [hiroResponse] = await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded" }),
    page.locator(`#services > div.grid > a[href="${spec.hiroHref}"]`).click(),
  ]);
  assert.equal(
    new URL(page.url()).pathname,
    spec.hiroHref,
    `Expected HIRO link on /${locale} to navigate to ${spec.hiroHref}`
  );
  if (EXPECT_HIRO_LIVE) {
    assert.ok(hiroResponse, `Expected HTTP response for ${spec.hiroHref}`);
    assert.equal(
      hiroResponse.status(),
      200,
      `Expected HTTP 200 on live HIRO route ${spec.hiroHref}`
    );
  }

  await context.close();
}

async function main() {
  const localServer = BASE_URL_ENV ? null : await startLocalServer();
  const baseUrl = (BASE_URL_ENV || localServer.baseUrl).replace(/\/$/, "");
  const browser = await chromium.launch();

  try {
    await verifyLocale(browser, baseUrl, "ko");
    await verifyLocale(browser, baseUrl, "en");
    console.log(`Portfolio home browser verification passed against ${baseUrl}`);
  } finally {
    await browser.close();
    if (localServer) {
      await localServer.stop();
    }
  }
}

await main();
