import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium, devices, webkit } from "playwright";

const baseUrl = process.env.HIRO_BASE_URL ?? "http://127.0.0.1:3094";
const origin = new URL(baseUrl).origin;
const captures = process.env.HIRO_CAPTURES;
const marker = "FictionalHiroPrivate17";
const testRealModel = process.env.HIRO_REAL_MODEL === "1";

function pdfFixture(text) {
  const stream = `BT /F1 14 Tf 30 140 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const records = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  return Buffer.from(`${pdf}xref\n0 6\n0000000000 65535 f \n${records.join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`);
}

async function storage(context, page) {
  const browserStorage = await page.evaluate(async () => ({
    local: { ...localStorage },
    session: { ...sessionStorage },
    caches: window.caches ? await window.caches.keys() : [],
    databases: indexedDB.databases ? await indexedDB.databases() : [],
  }));
  return { ...browserStorage, cookies: await context.cookies() };
}

async function capture(page, name) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  await page.screenshot({ path: path.join(captures, name), fullPage: true });
}

async function desktop() {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
    const page = await context.newPage();
    const traffic = [];
    const payloadLeaks = [];
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.text().includes(marker)) payloadLeaks.push(message.text());
    });
    context.on("request", (request) => {
      traffic.push({ method: request.method(), url: request.url(), body: request.postData() });
    });

    assert.equal((await page.goto(`${baseUrl}/ko/hiro`)).status(), 200);
    await page.getByRole("heading", { name: "검토 결과" }).waitFor();
    await page.locator("details[open] blockquote").filter({ hasText: "결제 승인 API" }).waitFor();
    await capture(page, "hiro-ko-desktop.png");
    const first = await page.locator("blockquote").first().innerText();
    await page.getByRole("button", { name: "프로덕트 디자이너", exact: true }).click();
    await page.locator("details[open] blockquote").filter({ hasText: "가입 흐름" }).waitFor();
    assert.notEqual(await page.locator("blockquote").first().innerText(), first);
    await page.getByRole("link", { name: "English" }).click();
    await page.waitForURL("**/en/hiro");
    await page.getByRole("heading", { name: "Review results" }).waitFor();
    await capture(page, "hiro-en-desktop.png");

    const resume = page.getByRole("textbox", { name: "Résumé", exact: true });
    const requirements = page.getByRole("textbox", { name: "Job requirements" });
    const compare = page.getByRole("button", { name: "Compare evidence" });
    const model = page.getByRole("button", { name: "Compare meaning with AI" });
    const before = await storage(context, page);
    const requestCount = traffic.length;

    await page.getByRole("button", { name: "Reset all" }).click();
    assert.equal(await resume.inputValue(), "");
    assert.equal(await requirements.inputValue(), "");
    assert.equal(await page.locator("blockquote").count(), 0);
    await compare.click();
    await page.getByRole("alert").filter({ hasText: "Enter the résumé" }).waitFor();

    await resume.fill(`Owned a PostgreSQL migration for ${marker}, reducing downtime by 40%.`);
    await requirements.fill("PostgreSQL migration\nKubernetes rollout");
    await context.setOffline(true);
    await compare.click();
    const quote = page.locator("details[open] blockquote").filter({ hasText: marker });
    await quote.waitFor();
    await page.getByRole("button", { name: "View source line 1" }).click();
    assert.equal(await resume.evaluate((field) => field.value.slice(field.selectionStart, field.selectionEnd)), await quote.innerText());
    await page.locator("summary").filter({ hasText: "Kubernetes rollout" }).click();
    await page.getByText("No related excerpt found", { exact: true }).waitFor();

    const distantSource = `Owned a PostgreSQL migration for ${marker}.`;
    await resume.fill(`${"Project notes for the review.\n".repeat(50)}${distantSource}`);
    await compare.click();
    await resume.evaluate((field) => { field.scrollTop = 0; });
    await page.getByRole("button", { name: "View source line 51" }).click();
    assert.ok(await resume.evaluate((field) => field.scrollTop > 0), "the source textarea must scroll to the selected passage");
    assert.equal(await resume.evaluate((field) => field.value.slice(field.selectionStart, field.selectionEnd)), distantSource);

    await context.setOffline(false);
    assert.equal(traffic.length, requestCount);

    await requirements.fill("SQL\n".repeat(13));
    await compare.click();
    await page.getByRole("alert").filter({ hasText: "up to 12" }).waitFor();
    await requirements.fill("PostgreSQL migration");
    await resume.fill("x".repeat(12_001));
    await page.getByRole("alert").filter({ hasText: "character limit" }).waitFor();
    assert.ok((await resume.inputValue()).includes(marker));

    const pdf = page.locator("input[type=file]");
    await pdf.setInputFiles({ name: "invalid.pdf", mimeType: "application/pdf", buffer: Buffer.from("invalid") });
    await page.getByRole("alert").filter({ hasText: "selectable text" }).waitFor();
    await pdf.setInputFiles({ name: "example.pdf", mimeType: "application/pdf", buffer: pdfFixture(`Improved PostgreSQL query latency at ${marker}.`) });
    await page.getByText("PDF text imported.", { exact: false }).waitFor();
    assert.match(await resume.inputValue(), new RegExp(marker));
    await requirements.fill("PostgreSQL query latency");
    await compare.click();
    await page.locator("details[open] blockquote").filter({ hasText: marker }).waitFor();

    if (testRealModel) {
      await resume.fill(`Built a service that sends text messages to phones.\n${marker}`);
      await requirements.fill("Developed SMS notifications");
      await compare.click();
      await page.getByText("No related excerpt found", { exact: true }).waitFor();
      await model.click();
      await page.getByText("Keywords + AI similarity", { exact: true }).waitFor({ timeout: 125_000 });
      await page.getByText("Similar meaning", { exact: true }).waitFor();
      await page.locator("details[open] blockquote").filter({ hasText: "sends text messages to phones" }).waitFor();
      assert.ok(traffic.some(({ url }) => url.includes("huggingface.co") && url.includes(".onnx")), "full model binary must be requested");
      await capture(page, "hiro-en-ai.png");
    }

    const blockModel = (route) => route.abort();
    await context.route("https://huggingface.co/**", blockModel);
    await model.click();
    await page.getByText("The model couldn’t run", { exact: false }).waitFor({ timeout: 15_000 });
    await page.getByText("Keyword matching", { exact: true }).waitFor();
    await context.unroute("https://huggingface.co/**", blockModel);
    assert.deepEqual(await storage(context, page), before);
    for (const { url, method, body } of traffic.slice(requestCount)) {
      assert.equal(method, "GET", url);
      assert.equal(body, null, url);
      assert.ok(!decodeURIComponent(url).includes(marker), url);
      assert.ok(
        url.startsWith(`${origin}/_next/`) || /^https:\/\/(huggingface\.co|cdn\.jsdelivr\.net|[^/]+\.hf\.co)\//.test(url),
        url,
      );
    }
    assert.deepEqual(payloadLeaks, []);
    assert.deepEqual(pageErrors, []);
    assert.ok(!page.url().includes(marker));
    await page.getByRole("button", { name: "Reset all" }).click();
    assert.equal(await resume.inputValue(), "");
    assert.equal(await requirements.inputValue(), "");
    assert.equal(await page.locator("blockquote").count(), 0);
    await page.reload();
    assert.ok(!(await resume.inputValue()).includes(marker));
    console.log(`Desktop Chromium passed (PDF, offline keyword comparison, model fallback${testRealModel ? ", real model" : ""}, network, storage, reset and errors).`);
  } finally {
    await browser.close();
  }
}

async function mobile() {
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage(devices["iPhone 13"]);
    assert.equal((await page.goto(`${baseUrl}/en/hiro`)).status(), 200);
    await page.getByRole("button", { name: "Data analyst", exact: true }).click();
    await page.locator("details[open] blockquote").filter({ hasText: "SQL and dbt" }).waitFor();
    await capture(page, "hiro-en-mobile.png");
    const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.ok(noOverflow, "mobile content fits the viewport");
    await page.locator("summary").filter({ hasText: "Running a real-time streaming pipeline" }).click();
    await page.getByText("No related excerpt found", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Reset all" }).click();
    await page.getByRole("button", { name: "Compare evidence" }).click();
    await page.getByRole("alert").filter({ hasText: "Enter the résumé" }).waitFor();
    await page.getByRole("link", { name: "한국어" }).click();
    await page.waitForURL("**/ko/hiro");
    await page.locator("details[open] blockquote").filter({ hasText: "결제 승인 API" }).waitFor();
    await capture(page, "hiro-ko-mobile.png");
    console.log("Mobile WebKit passed (both locales, examples, results, reset, validation and layout).");
  } finally {
    await browser.close();
  }
}

await Promise.all([desktop(), mobile()]);
