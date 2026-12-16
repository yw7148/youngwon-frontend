import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

const assetHost = /^https:\/\/(huggingface\.co|cdn\.jsdelivr\.net|[^/]+\.hf\.co)\//;

export async function measureModel(context, page, marker) {
  const client = await context.newCDPSession(page);
  const active = new Map();
  const finished = [];
  const workerSessions = new Set();
  const leaks = [];
  let nextCommand = 0;

  function record(scope, method, params) {
    const key = `${scope}:${params.requestId}`;
    if (method === "Network.requestWillBeSent" || method === "Network.requestWillBeSentExtraInfo") {
      if (JSON.stringify(params).includes(marker)) leaks.push(method);
    }
    if (method === "Network.requestWillBeSent") {
      active.set(key, params.request.url);
    } else if (method === "Network.loadingFinished") {
      const url = active.get(key);
      if (url) finished.push({ url, bytes: params.encodedDataLength, scope });
      active.delete(key);
    }
  }

  const networkEvents = ["Network.requestWillBeSent", "Network.requestWillBeSentExtraInfo", "Network.loadingFinished"];
  for (const event of networkEvents) client.on(event, (params) => record("page", event, params));
  await client.send("Network.enable");
  client.on("Target.receivedMessageFromTarget", ({ sessionId, message }) => {
    const { method, params } = JSON.parse(message);
    if (method && networkEvents.includes(method)) record(sessionId, method, params);
  });
  client.on("Target.attachedToTarget", async ({ sessionId, targetInfo }) => {
    const send = (method) => client.send("Target.sendMessageToTarget", {
      sessionId, message: JSON.stringify({ id: ++nextCommand, method }),
    });
    if (targetInfo.type === "worker") {
      workerSessions.add(sessionId);
      await send("Network.enable");
    }
    await send("Runtime.runIfWaitingForDebugger");
  });
  await client.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: false });

  return {
    finished,
    workerSessions,
    leaks,
    sample(from) {
      const requests = finished.slice(from).filter(({ url }) => assetHost.test(url));
      return {
        bytes: requests.reduce((bytes, entry) => bytes + entry.bytes, 0),
        downloads: requests.length,
      };
    },
  };
}

export async function runRealModel(browser, baseUrl, storage, capture, marker) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
  try {
    const page = await context.newPage();
    const network = await measureModel(context, page, marker);
    const requestChecks = [];
    const consoleLeaks = [];
    const pageErrors = [];
    page.on("console", (message) => {
      if (message.text().includes(marker)) consoleLeaks.push(message.type());
    });
    page.on("pageerror", (error) => pageErrors.push(error.message));
    context.on("request", (request) => {
      requestChecks.push(request.allHeaders().then((headers) => {
        const raw = JSON.stringify({ url: request.url(), body: request.postData(), headers });
        return raw.includes(marker);
      }));
    });
    await page.goto(`${baseUrl}/ko/hiro`);
    const resume = page.getByRole("textbox", { name: "이력서", exact: true });
    const requirements = page.getByRole("textbox", { name: "채용 요건" });
    const model = page.getByRole("button", { name: "AI 의미 비교", exact: true });
    const compare = page.getByRole("button", { name: "근거 대조하기", exact: true });
    const originalResume = await resume.inputValue();
    const originalRequirements = await requirements.inputValue();
    const beforeStorage = await storage(context, page);

    await resume.fill(`${originalResume}\n${marker}Resume`);
    await requirements.fill(`${originalRequirements}\n${marker}Requirement`);

    const blocked = [];
    const modelRequests = [];
    const observeRequest = (request) => {
      if (/huggingface\.co|\.hf\.co/u.test(request.url())) modelRequests.push(request.url());
    };
    const refuseRuntime = (route) => {
      blocked.push(new URL(route.request().url()).pathname);
      return route.abort("blockedbyclient");
    };
    context.on("request", observeRequest);
    await context.route("https://cdn.jsdelivr.net/**", refuseRuntime);
    const blockedAt = performance.now();
    const blockedFrom = network.finished.length;
    await model.click();
    await page.getByText("이 기기에서 모델을 실행할 수 없었습니다.", { exact: false }).waitFor({ timeout: 15_000 });
    await page.getByText("문구 대조", { exact: true }).waitFor();
    assert.ok(blocked.some((url) => url.endsWith(".mjs")));
    assert.deepEqual(modelRequests, []);
    assert.equal(network.sample(blockedFrom).bytes, 0);
    await context.unroute("https://cdn.jsdelivr.net/**", refuseRuntime);
    context.off("request", observeRequest);
    console.log(`Runtime CDN blocked: ${JSON.stringify({ seconds: Number(((performance.now() - blockedAt) / 1000).toFixed(2)), requests: modelRequests.length, bytes: 0 })}`);

    const results = [];

    async function run() {
      const from = network.finished.length;
      const start = performance.now();
      await model.click();
      await page.getByText("문구 + AI 의미 비교", { exact: true }).waitFor({ timeout: 180_000 });
      results.push({ seconds: Number(((performance.now() - start) / 1000).toFixed(2)), ...network.sample(from) });
    }

    await run();
    await page.locator("summary").filter({ hasText: "Kubernetes 프로덕션 운영" }).click();
    await page.locator("details[open]").filter({ hasText: "Kubernetes 프로덕션 운영" })
      .getByText("관련 원문을 찾지 못했어요", { exact: true }).waitFor();
    await capture(page, "hiro-ko-unmatched.png");

    await run();
    await resume.fill(`운영팀 · 백엔드 엔지니어\n사용자의 휴대전화로 문자 메시지를 보내는 서비스를 개발했습니다.\n${marker}Resume`);
    await requirements.fill(`Developed SMS notifications\n${marker}Requirement`);
    await compare.click();
    await page.locator("details[open]").filter({ hasText: "Developed SMS notifications" })
      .getByText("관련 원문을 찾지 못했어요", { exact: true }).waitFor();
    await run();
    const sms = page.locator("details[open]").filter({ hasText: "Developed SMS notifications" });
    await sms.getByText("의미 유사", { exact: true }).waitFor();
    assert.match(await sms.locator("blockquote").innerText(), /문자 메시지를 보내는 서비스/u);
    await capture(page, "hiro-ko-ai-reuse.png");

    assert.equal(network.workerSessions.size, 2, "after retrying, all completed comparisons must reuse the second worker");
    assert.ok(network.finished.some(({ url, bytes, scope }) => scope !== "page" && assetHost.test(url) && bytes > 100_000_000), "CDP must observe model bytes in the worker");
    assert.ok(results[0].bytes > 100_000_000, JSON.stringify(results));
    assert.equal(results[1].downloads, 0);
    assert.equal(results[1].bytes, 0);
    assert.equal(results[2].downloads, 0);
    assert.equal(results[2].bytes, 0);

    for (const title of ["오빗카트 · 백엔드 엔지니어 (서울 오피스)", "가상 기업 백엔드 플랫폼 엔지니어"]) {
      await resume.fill(title);
      await requirements.fill("Kubernetes 운영");
      const from = network.finished.length;
      await model.click();
      await page.getByText("문구 + AI 의미 비교", { exact: true }).waitFor();
      await page.getByText("관련 원문을 찾지 못했어요", { exact: true }).waitFor();
      assert.equal(await page.locator("blockquote").count(), 0);
      assert.equal(network.sample(from).bytes, 0);
    }
    const experience = "Deployed and operated production Kubernetes clusters";
    await resume.fill(experience);
    await model.click();
    await page.getByText("문구 + AI 의미 비교", { exact: true }).waitFor();
    assert.equal(await page.locator("blockquote").innerText(), experience);

    assert.ok((await Promise.all(requestChecks)).every((leak) => !leak));
    assert.deepEqual(network.leaks, []);
    assert.deepEqual(consoleLeaks, []);
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(await storage(context, page), beforeStorage);
    assert.ok(!page.url().includes(marker));
    await page.getByRole("button", { name: "전체 초기화" }).click();
    assert.equal(await resume.inputValue(), "");
    assert.equal(await requirements.inputValue(), "");
    console.log(`Real model CDP (cold / same input / edited input): ${JSON.stringify(results)}`);
  } finally {
    await context.close();
  }
}

export async function runModelRaces(browser, baseUrl, pdfBytes) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const NativeWorker = window.Worker;
      window.hiroTestWorkers = [];
      window.Worker = class extends EventTarget {
        constructor(url, options) {
          super();
          if (options?.name !== "hiro-model") return new NativeWorker(url, options);
          window.hiroTestWorkers.push(this);
        }
        addEventListener(type, callback, options) {
          super.addEventListener(type, callback, options);
          if (type === "message") this.receive = callback;
        }
        postMessage({ type, id }) {
          this.last = { type, id };
        }
        terminate() {
          this.terminated = true;
        }
        emit(type, id = this.last.id) {
          this.receive({ data: { id, type, similarities: [] } });
        }
      };
    });
    await page.goto(`${baseUrl}/en/hiro`);
    const model = page.getByRole("button", { name: "Compare meaning with AI" });
    const stop = page.getByRole("button", { name: "Stop AI comparison" });
    const reset = page.getByRole("button", { name: "Reset all" });
    const resume = page.getByRole("textbox", { name: "Résumé", exact: true });
    const requirements = page.getByRole("textbox", { name: "Job requirements" });
    const file = page.locator("input[type=file]");
    const original = await resume.inputValue();
    const send = (index, type, id) => page.evaluate(({ index, type, id }) => window.hiroTestWorkers[index].emit(type, id),
      { index, type, id });
    const terminated = (index) => page.evaluate((i) => window.hiroTestWorkers[i].terminated, index);

    await model.click();
    await stop.waitFor();
    await resume.fill("x".repeat(12_001));
    await page.getByRole("alert").filter({ hasText: "12,000 characters or fewer" }).waitFor();
    assert.equal(await resume.inputValue(), original);
    assert.ok(await terminated(0));
    await send(0, "unavailable");
    assert.equal(await page.getByText("The model couldn’t run", { exact: false }).count(), 0);

    await model.click();
    await stop.waitFor();
    await file.setInputFiles({ name: "invalid.pdf", mimeType: "application/pdf", buffer: Buffer.from("invalid") });
    await page.getByRole("alert").filter({ hasText: "selectable text" }).waitFor();
    assert.ok(await terminated(1));
    await send(1, "result");
    assert.equal(await page.getByText("Keywords + AI similarity", { exact: true }).count(), 0);

    let release;
    const waitToContinue = new Promise((resolve) => { release = resolve; });
    let requested;
    const requestStarted = new Promise((resolve) => { requested = resolve; });
    await context.route("**/hiro-korean-cmaps.json", async (route) => {
      requested();
      await waitToContinue;
      await route.continue().catch(() => {});
    });
    await model.click();
    await stop.waitFor();
    await Promise.all([
      page.waitForRequest("**/hiro-korean-cmaps.json", { timeout: 10_000 }),
      file.setInputFiles({ name: "slow.pdf", mimeType: "application/pdf", buffer: pdfBytes }),
    ]);
    await requestStarted;
    assert.ok(await terminated(2));
    await page.getByRole("button", { name: "Cancel PDF import" }).click();
    release();
    await context.unroute("**/hiro-korean-cmaps.json");
    assert.equal(await resume.inputValue(), original);
    assert.equal(await page.getByText("PDF text imported.", { exact: false }).count(), 0);
    assert.equal(await page.getByText("Reading PDF…", { exact: true }).count(), 0);

    await model.click();
    await stop.click();
    assert.ok(await terminated(3));
    await send(3, "ready");
    assert.equal(await page.getByText("Comparing meaning on this device…", { exact: true }).count(), 0);

    await model.click();
    await send(4, "unavailable");
    await page.getByText("The model couldn’t run", { exact: false }).waitFor();
    await page.getByText("Keyword matching", { exact: true }).waitFor();
    assert.ok(await terminated(4));

    await model.click();
    await send(5, "ready");
    await send(5, "result");
    await page.getByText("Keywords + AI similarity", { exact: true }).waitFor();
    const previousId = await page.evaluate(() => window.hiroTestWorkers[5].last.id);
    await requirements.fill("PostgreSQL");
    await model.click();
    assert.equal(await page.evaluate(() => window.hiroTestWorkers.length), 6);
    await send(5, "unavailable", previousId);
    await stop.waitFor();
    assert.ok(!(await terminated(5)));
    await send(5, "result");
    await page.getByText("Keywords + AI similarity", { exact: true }).waitFor();

    await reset.click();
    assert.ok(await terminated(5));
    assert.equal(await resume.inputValue(), "");
    assert.equal(await requirements.inputValue(), "");
    assert.equal(await page.locator("blockquote").count(), 0);

    await resume.fill(original);
    await requirements.fill("PostgreSQL");
    await model.click();
    await send(6, "ready");
    await send(6, "result");
    await page.getByText("Keywords + AI similarity", { exact: true }).waitFor();
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    assert.ok(await terminated(6));
    assert.equal(await resume.inputValue(), "");
    assert.equal(await requirements.inputValue(), "");

    let finishResetPdf;
    let resetPdfStarted;
    const resetPdfPending = new Promise((resolve) => { resetPdfStarted = resolve; });
    await context.route("**/hiro-korean-cmaps.json", async (route) => {
      resetPdfStarted();
      await new Promise((resolve) => { finishResetPdf = resolve; });
      await route.continue().catch(() => {});
    });
    await Promise.all([
      page.waitForRequest("**/hiro-korean-cmaps.json", { timeout: 10_000 }),
      file.setInputFiles({ name: "reset.pdf", mimeType: "application/pdf", buffer: pdfBytes }),
    ]);
    await resetPdfPending;
    await reset.click();
    finishResetPdf();
    await context.unroute("**/hiro-korean-cmaps.json");
    assert.equal(await resume.inputValue(), "");
    assert.equal(await page.getByText("PDF text imported.", { exact: false }).count(), 0);
    console.log("Worker regression checks passed (overflow, invalid/slow PDF, cancel, failure/retry, stale messages, reset and pagehide).");
  } finally {
    await context.close();
  }
}
