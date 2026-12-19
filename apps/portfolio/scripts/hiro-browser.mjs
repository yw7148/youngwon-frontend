import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, devices, webkit } from "playwright";
import { runModelRaces, runRealModel } from "./hiro-browser-model.mjs";

const baseUrl = process.env.HIRO_BASE_URL ?? "http://127.0.0.1:3094";
const origin = new URL(baseUrl).origin;
const captures = process.env.HIRO_CAPTURES;
const marker = "FictionalHiroPrivate17";
const testRealModel = process.env.HIRO_REAL_MODEL === "1";

function pdfFixture(text, encoding, brokenFont = false) {
  const operand = encoding ? `<${Buffer.from(text, "utf16le").swap16().toString("hex")}>` : `(${text})`;
  const stream = `BT /F1 14 Tf 30 140 Td ${operand} Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    encoding
      ? `<< /Type /Font /Subtype /Type0 /BaseFont /HYGoThic-Medium /Encoding /${encoding} /DescendantFonts [6 0 R] >>`
      : "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  if (encoding) {
    const descriptor = brokenFont ? "" : "/FontDescriptor 7 0 R";
    objects.push(`<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HYGoThic-Medium /CIDSystemInfo << /Registry (Adobe) /Ordering (Korea1) /Supplement 1 >> /DW 1000 ${descriptor} >>`);
    if (!brokenFont) {
      objects.push("<< /Type /FontDescriptor /FontName /HYGoThic-Medium /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>");
    }
  }
  let pdf = "%PDF-1.4\n";
  const records = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  return Buffer.from(`${pdf}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${records.join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`);
}

async function storage(context, page) {
  const browserStorage = await page.evaluate(async () => {
    const directory = navigator.storage.getDirectory && await navigator.storage.getDirectory();
    const opfs = [];
    if (directory) for await (const key of directory.keys()) opfs.push(key);
    return {
      local: { ...localStorage },
      session: { ...sessionStorage },
      caches: window.caches ? await window.caches.keys() : [],
      databases: indexedDB.databases ? await indexedDB.databases() : [],
      opfs,
    };
  });
  return { ...browserStorage, cookies: await context.cookies() };
}

async function capture(page, name) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  await page.screenshot({ path: path.join(captures, name), fullPage: true });
}

const koreanLines = [
  "가상 이력서",
  "결제 승인 시스템을 개발하고 멱등 키를 적용했습니다.",
  "슬로우 쿼리를 추적하고 인덱스를 재설계해 응답 시간을 줄였습니다.",
  "장애 대응과 Grafana 모니터링 대시보드를 구축했습니다.",
  "PostgreSQL 인덱스와 HTTP/2 API를 개선했습니다.",
];
const koreanRequirements = ["결제 승인 시스템 개발", "쿼리 성능 최적화", "운영 장애 대응과 모니터링"];

async function printKoreanPdf(browser, pages) {
  const printTab = await browser.newPage();
  try {
    const font = await readFile(new URL("../public/assets/fonts/WantedSansVariable.woff2", import.meta.url));
    await printTab.setContent(`<!DOCTYPE html><html lang="ko"><meta charset="utf-8">
      <style>@font-face { font-family: FixtureKorean; src: url(data:font/woff2;base64,${font.toString("base64")}); }
        body { font-family: Arial, FixtureKorean, sans-serif; } section+section { break-before: page; }</style>
      ${pages.map((lines) => `<section>${lines.map((line) => `<p>${line}</p>`).join("")}</section>`).join("")}`);
    await printTab.evaluate(() => document.fonts.ready);
    return await printTab.pdf({ format: "A4" });
  } finally {
    await printTab.close();
  }
}

async function checkKoreanPdf(browser, context, page) {
  const buffer = await printKoreanPdf(browser, [koreanLines]);
  if (captures) {
    await mkdir(captures, { recursive: true });
    await writeFile(path.join(captures, "hiro-korean-chromium-fixture.pdf"), buffer);
  }
  const resume = page.getByRole("textbox", { name: "이력서", exact: true });
  const input = page.locator("input[type=file]");
  await input.setInputFiles({ name: "chromium-print-ko.pdf", mimeType: "application/pdf", buffer });
  await page.getByText("PDF 텍스트를 읽었습니다.", { exact: false }).waitFor();
  assert.equal(await resume.inputValue(), koreanLines.join("\n"));
  await page.getByRole("textbox", { name: "채용 요건" }).fill(koreanRequirements.join("\n"));
  await page.getByRole("button", { name: "근거 대조하기" }).click();
  for (const [index, requirement] of koreanRequirements.entries()) {
    const card = page.locator("details").filter({ has: page.locator("summary").getByText(requirement, { exact: true }) });
    if (!await card.evaluate((el) => el.open)) await card.locator("summary").click();
    assert.ok((await card.locator("blockquote").allTextContents()).includes(koreanLines[index + 1]), requirement);
  }
  await capture(page, "hiro-ko-pdf-evidence.png");

  const decoration = "— • ※";
  const newerText = "가상B PostgreSQL 인덱스를 재설계했습니다.";
  const coverPdf = await printKoreanPdf(browser, [[decoration], [koreanLines[1]], [newerText]]);
  const ordinaryPdf = await printKoreanPdf(browser, [[newerText]]);
  const ready = page.getByText("PDF 텍스트를 읽었습니다.", { exact: false });
  const cmapRequests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("cmap")) cmapRequests.push(request.url());
  });
  await input.setInputFiles({ name: "decorative-cover.pdf", mimeType: "application/pdf", buffer: coverPdf });
  await ready.waitFor();
  assert.equal(await resume.inputValue(), [decoration, koreanLines[1], newerText].join("\n"));
  await capture(page, "hiro-ko-pdf-cover.png");

  await context.setOffline(true);
  await input.setInputFiles({ name: "offline.pdf", mimeType: "application/pdf", buffer: ordinaryPdf });
  await ready.waitFor();
  assert.equal(await resume.inputValue(), newerText);
  await context.setOffline(false);

  const refuseMaps = (route) => route.fulfill({ status: 503, body: "unavailable" });
  await context.route("**/hiro-korean-cmaps.json", refuseMaps);
  await input.setInputFiles({ name: "unaffected-by-cmap.pdf", mimeType: "application/pdf", buffer: buffer });
  await ready.waitFor();
  assert.equal(await resume.inputValue(), koreanLines.join("\n"));
  assert.deepEqual(cmapRequests, [], "embedded and standard-font PDFs do not request a CMap resource");

  const encoding = "UniKS-UTF16-H";
  const mappedPdf = pdfFixture(koreanLines[1], encoding);
  await input.setInputFiles({ name: "required-cmap-503.pdf", mimeType: "application/pdf", buffer: mappedPdf });
  await page.getByRole("alert").filter({ hasText: "필요한 글자 매핑 데이터를 불러오지 못했습니다" }).waitFor();
  assert.equal(await resume.inputValue(), koreanLines.join("\n"));
  assert.deepEqual(cmapRequests, [`${origin}/hiro-korean-cmaps.json`]);
  await context.unroute("**/hiro-korean-cmaps.json", refuseMaps);

  await input.setInputFiles({ name: "korean-cmap.pdf", mimeType: "application/pdf", buffer: mappedPdf });
  await page.getByText("PDF 텍스트를 읽었습니다.", { exact: false }).waitFor();
  assert.equal(await resume.inputValue(), koreanLines[1]);

  for (const [name, buffer] of [
    ["unsupported-cmap.pdf", pdfFixture(koreanLines[1], "UniJIS-UTF16-H")],
    ["broken-font.pdf", pdfFixture(koreanLines[1], encoding, true)],
  ]) {
    await input.setInputFiles({ name, mimeType: "application/pdf", buffer });
    await page.getByRole("alert").filter({ hasText: "복사해 이력서 칸에 붙여넣으세요" }).waitFor();
    assert.equal(await resume.inputValue(), koreanLines[1]);
    assert.equal(await ready.count(), 0);
  }

  const decorationOnly = await printKoreanPdf(browser, [[decoration]]);
  await input.setInputFiles({ name: "no-readable-body.pdf", mimeType: "application/pdf", buffer: decorationOnly });
  await page.getByRole("alert").filter({ hasText: "읽을 수 있는 본문을 찾지 못했습니다" }).waitFor();
  assert.equal(await resume.inputValue(), koreanLines[1]);
}

async function checkNavigationPrivacy(browser) {
  const context = await browser.newContext();
  try {
    await context.addInitScript(() => {
      window.hiroRestorations = [];
      addEventListener("pageshow", (event) => {
        const elements = [...document.querySelectorAll("textarea")];
        const file = document.querySelector("input[type=file]");
        window.hiroRestorations.push({
          persisted: event.persisted,
          fields: elements.map(({ value, defaultValue }) => [value, defaultValue]),
          selectedFiles: file?.files.length ?? 0,
          markerInResults: /LeavingHIROResume|LeavingHIRORequirement/.test(document.querySelector("main")?.innerText ?? ""),
        });
      });
    });
    const page = await context.newPage();
    await page.goto(`${baseUrl}/ko/hiro`);
    await page.getByRole("textbox", { name: "이력서", exact: true }).fill("PostgreSQL 인덱스를 분석했습니다. LeavingHIROResume");
    await page.getByRole("textbox", { name: "채용 요건" }).fill("PostgreSQL LeavingHIRORequirement");
    await page.getByRole("button", { name: "근거 대조하기" }).click();
    await page.locator("details[open]").filter({ hasText: "LeavingHIRORequirement" }).waitFor();
    await page.locator("input[type=file]").evaluate((input) => {
      const files = new DataTransfer();
      files.items.add(new File(["synthetic"], "LeavingHIROResume.pdf"));
      input.files = files.files;
    });
    await page.locator(".dock-more > summary").click();
    await page.getByRole("link", { name: "English" }).click();
    await page.waitForURL("**/en/hiro");
    await page.goBack({ waitUntil: "commit" });
    await page.waitForURL("**/ko/hiro", { waitUntil: "commit" });
    await page.waitForFunction(() => window.hiroRestorations?.length > 0);
    const restored = await page.evaluate(() => window.hiroRestorations.at(-1));
    assert.deepEqual(restored, { persisted: true, fields: [["", ""], ["", ""]], selectedFiles: 0, markerInResults: false });
    console.log("BFCache pageshow started with empty values, default values, results and file selection.");
  } finally {
    await context.close();
  }
}

async function desktop() {
  const browser = await chromium.launch({ channel: "chromium", ignoreDefaultArgs: ["--disable-back-forward-cache"] });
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
    const koreanPdfRequests = traffic.length;
    await checkKoreanPdf(browser, context, page);
    assert.ok(traffic.slice(koreanPdfRequests).every(({ url, body, method }) => {
      const asset = new URL(url);
      return asset.origin === origin && (asset.pathname.startsWith("/_next/") || asset.pathname === "/hiro-korean-cmaps.json")
        && !asset.search && body === null && method === "GET";
    }));
    await page.locator(".dock-more > summary").click();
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
    await page.getByRole("alert").filter({ hasText: "12,000 characters or fewer" }).waitFor();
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

    const blockModel = (route) => route.abort("blockedbyclient");
    const afterPdf = traffic.length;
    await context.route("https://cdn.jsdelivr.net/**", blockModel);
    await model.click();
    await page.getByText("The model couldn’t run", { exact: false }).waitFor({ timeout: 15_000 });
    await page.getByText("Keyword matching", { exact: true }).waitFor();
    const failureRequests = traffic.slice(afterPdf);
    assert.ok(failureRequests.some(({ url }) => url.includes("cdn.jsdelivr.net") && url.endsWith(".mjs")));
    assert.ok(!failureRequests.some(({ url }) => /huggingface\.co|\.hf\.co/u.test(url)));
    await context.unroute("https://cdn.jsdelivr.net/**", blockModel);
    assert.deepEqual(await storage(context, page), before);
    for (const { url, method, body } of traffic.slice(requestCount)) {
      assert.equal(method, "GET", url);
      assert.equal(body, null, url);
      assert.ok(!decodeURIComponent(url).includes(marker), url);
      assert.ok(
        url.startsWith(`${origin}/_next/`) || url === `${origin}/hiro-korean-cmaps.json` || /^https:\/\/(huggingface\.co|cdn\.jsdelivr\.net|[^/]+\.hf\.co)\//.test(url),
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
    console.log("Desktop Chromium passed (printed Korean PDF, CMaps, offline keyword comparison, model fallback, network, storage and errors).");
    await runModelRaces(browser, baseUrl, pdfFixture("Fictional PDF input.", "UniKS-UTF16-H"));
    await checkNavigationPrivacy(browser);
    if (testRealModel) await runRealModel(browser, baseUrl, storage, capture, marker);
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
    await page.locator(".dock-more > summary").click();
    await page.getByRole("link", { name: "한국어" }).click();
    await page.waitForURL("**/ko/hiro");
    await page.locator("details[open] blockquote").filter({ hasText: "결제 승인 API" }).waitFor();
    await capture(page, "hiro-ko-mobile.png");
    await page.setViewportSize({ width: 320, height: 568 });
    await page.locator("input[type=file]").setInputFiles({
      name: "korean-cmap.pdf", mimeType: "application/pdf", buffer: pdfFixture(koreanLines[1], "UniKS-UTF16-H"),
    });
    await page.getByText("PDF 텍스트를 읽었습니다.", { exact: false }).waitFor();
    assert.equal(await page.getByRole("textbox", { name: "이력서", exact: true }).inputValue(), koreanLines[1]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    console.log("Mobile WebKit passed (both locales, examples, reset, validation and Korean PDF at widths 390 and 320).");
  } finally {
    await browser.close();
  }
}

await Promise.all([desktop(), mobile()]);
