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
    question: "이 서비스들은 어떻게 동작할까요?",
    action: "서버 뒷면 보기",
    newTab: "새 탭에서 열기",
    navLabel: "사이트 메뉴",
    more: "더보기",
    theme: "테마 전환",
    language: "English",
  },
  en: {
    hiroHref: "/en/hiro",
    question: "How do these services work?",
    action: "View server map (in Korean)",
    newTab: "Opens in a new tab",
    navLabel: "Site navigation",
    more: "More",
    theme: "Toggle theme",
    language: "한국어",
  },
};

const SERVER_MAP = "https://devhub.youngwon.me/lab/server-map";

const EXPECTED_WRITING = [
  "https://blog.youngwon.me/posts/payment-migration/",
  "https://blog.youngwon.me/posts/toefl-recommendation-v2-migration/",
  "https://blog.youngwon.me/posts/transaction-boundaries-and-events/",
  "https://blog.youngwon.me/posts/",
];

const VIEWPORTS = [
  { name: "desktop-1505", width: 1505, height: 900, desktop: true },
  { name: "desktop-1280", width: 1280, height: 900, desktop: true },
  { name: "tablet-768", width: 768, height: 1024, desktop: true },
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
  const context = await browser.newContext({
    viewport: { width: 1505, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("response", response => {
    if (response.url().startsWith(baseUrl) && response.status() >= 400) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });

  assert.equal((await page.goto(`${baseUrl}/${locale}`)).status(), 200);
  await page.waitForFunction(locale => document.documentElement.lang === locale, locale);
  await page.evaluate(() => document.fonts.ready);
  const main = page.locator("main");
  assert.equal(await main.getByRole("heading", { level: 1 }).textContent(), "youngwon");
  const serviceLinks = main.locator("#services a");
  const serviceHrefs = ["https://blog.youngwon.me/", "https://devhub.youngwon.me/", spec.hiroHref];
  const experimentHref = "https://devhub.youngwon.me/lab/serendipity";
  const hrefs = links => links.evaluateAll(elements => elements.map(link => link.getAttribute("href")));
  assert.deepEqual(await hrefs(serviceLinks), serviceHrefs);
  assert.equal(await main.getByText("Beta", { exact: true }).count(), 1);
  assert.deepEqual(await hrefs(page.locator(".home-experiment a")), [experimentHref]);
  assert.equal(await page.locator("#contact a[href^='mailto:']").getAttribute("href"), "mailto:youngwon@youngwon.me");

  const navigation = page.getByRole("navigation", { name: spec.navLabel });
  const more = navigation.locator("summary");
  const panel = navigation.locator(".dock-panel");
  const targetLocale = locale === "ko" ? "en" : "ko";
  assert.equal(await more.textContent(), spec.more);
  assert.deepEqual(await hrefs(navigation.locator(":scope > a")),
    [`/${locale}`, `/${locale}/about`, serviceHrefs[1], "https://github.com/yw7148"]);
  assert.equal(await navigation.locator("[aria-current=page]").getAttribute("href"), `/${locale}`);
  assert.equal(await navigation.locator('[href="https://github.com/yw7148"]').getAttribute("rel"), "noopener noreferrer");
  assert.equal(await panel.isVisible(), false);

  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").getAttribute("href"), "#main-content");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(":focus").getAttribute("id"), "main-content");
  await more.focus();
  await page.keyboard.press("Enter");
  await panel.waitFor();
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").getAttribute("href"), serviceHrefs[0]);
  await page.keyboard.press("Escape");
  assert.equal(await panel.isVisible(), false);
  assert.ok(await more.evaluate(element => element === document.activeElement));

  for (const [index, link] of (await serviceLinks.all()).entries()) {
    if (index === 0) await link.focus();
    else await page.keyboard.press("Tab");
    assert.ok(await link.evaluate(element => {
      const style = getComputedStyle(element);
      return element === document.activeElement && style.outlineStyle !== "none";
    }));
  }

  for (const theme of ["light", "dark"]) {
    if (theme === "dark") {
      await more.click();
      await navigation.getByRole("button", { name: spec.theme }).click();
      await page.locator("html.dark").waitFor({ state: "attached" });
      await page.locator(".flight-hero").click({ position: { x: 4, y: 135 } });
      assert.equal(await panel.isVisible(), false);
    }
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, `Horizontal overflow (${overflow}px) on /${locale} ${vp.name} ${theme}`);
      const cardBoxes = await serviceLinks.evaluateAll(elements => elements.map(element => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return { x, y, width, height };
      }));
      const navTargets = await navigation.locator(".dock-item").evaluateAll(elements => elements.map(element => {
        const { width, height } = element.getBoundingClientRect();
        return { width, height };
      }));
      assert.ok(navTargets.every(({ width, height }) => width >= 44 && height >= 44), vp.name);
      for (const box of cardBoxes) {
        assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= vp.width + 1, vp.name);
      }
      assert.ok(!boxesOverlap(cardBoxes[0], cardBoxes[1]) && !boxesOverlap(cardBoxes[1], cardBoxes[2]));
      const singleRow = Math.abs(cardBoxes[0].y - cardBoxes[2].y) <= 2;
      assert.equal(singleRow, vp.desktop, `Service layout on ${vp.name}`);
      assert.equal(await navigation.locator(".dock-item").first().evaluate(el => getComputedStyle(el).flexDirection),
        vp.desktop ? "row" : "column");
      assert.equal(await page.locator(".flight-plane").evaluate(el => getComputedStyle(el).animationName), "none");
      if (CAPTURE_DIR && (vp.name === "desktop-1280" || vp.name === "mobile-390")) {
        await mkdir(CAPTURE_DIR, { recursive: true });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(CAPTURE_DIR, `${locale}-${vp.name}-${theme}.png`) });
      }
    }
  }

  await more.click();
  await navigation.getByRole("link", { name: spec.language }).click();
  await page.waitForURL(`**/${targetLocale}`);
  await page.goto(`${baseUrl}/${locale}#writing`);
  await page.waitForURL(`**/${locale}/about#writing`);
  assert.deepEqual(await hrefs(page.locator("#writing a")), EXPECTED_WRITING);
  assert.equal(await page.locator("#contact a").getAttribute("href"), "mailto:youngwon@youngwon.me");
  const services = page.locator("#services");
  assert.deepEqual(await hrefs(services.locator("a")), [...serviceHrefs, SERVER_MAP]);
  const banner = services.getByRole("link", { name: [spec.question, spec.action, spec.newTab].join(" "), exact: true });
  assert.equal(await banner.getAttribute("href"), SERVER_MAP);
  assert.equal(await banner.getAttribute("target"), "_blank");
  assert.match(await banner.getAttribute("rel"), /\bnoopener\b/);
  assert.equal(await banner.locator("a,button").count(), 0);
  await services.locator(`a[href="${spec.hiroHref}"]`).focus();
  await page.keyboard.press("Tab");
  assert.ok(await banner.evaluate(el => el === document.activeElement && getComputedStyle(el).outlineStyle !== "none"));
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const [label, drawing] = await banner.locator(":scope > span, :scope > svg").all();
    assert.ok(!boxesOverlap(await label.boundingBox(), await drawing.boundingBox()), vp.name);
    assert.ok(await banner.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await drawing.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  }

  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.ok(await banner.evaluate(el => {
    const diagram = el.querySelector(":scope > svg");
    return diagram.getAnimations({ subtree: true }).some(animation => {
      const frames = animation.effect.getKeyframes().filter(frame => frame.transform);
      return frames.length > 2 && frames[0].transform === frames.at(-1).transform &&
        frames.some(frame => frame.transform !== frames[0].transform);
    });
  }), "The packet travels out and returns when motion is enabled");
  await page.emulateMedia({ reducedMotion: "reduce" });

  await page.goto(`${baseUrl}/${locale}`);
  await page.locator(`#services a[href="${spec.hiroHref}"]`).click();
  await page.waitForURL(`**${spec.hiroHref}`);
  if (EXPECT_HIRO_LIVE) await page.getByRole("main").getByRole("heading", { level: 1 }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
}

async function verifyMissingRoute(browser, baseUrl) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const [locale, title] of [["ko", "페이지를 찾을 수 없어요"], ["en", "Page not found"]]) {
    const response = await page.goto(`${baseUrl}/${locale}/_test_missing_page`);
    assert.equal(response.status(), 404);
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    await page.waitForFunction(locale => document.documentElement.lang === locale, locale);
  }
  assert.deepEqual(errors, []);
  await page.close();
}

async function main() {
  const localServer = BASE_URL_ENV ? null : await startLocalServer();
  const baseUrl = (BASE_URL_ENV || localServer.baseUrl).replace(/\/$/, "");
  const browser = await chromium.launch();

  try {
    await verifyLocale(browser, baseUrl, "ko");
    await verifyLocale(browser, baseUrl, "en");
    await verifyMissingRoute(browser, baseUrl);
    console.log(`Portfolio home browser verification passed against ${baseUrl}`);
  } finally {
    await browser.close();
    if (localServer) {
      await localServer.stop();
    }
  }
}

await main();
