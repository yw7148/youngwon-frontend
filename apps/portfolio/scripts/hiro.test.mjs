import assert from "node:assert/strict";
import test from "node:test";
import {
  getPassages, getRequirements, MAX_REQUIREMENTS, MAX_RESUME, reviewResume, validate,
} from "../src/app/(hiro)/[locale]/hiro/analysis.ts";
import { hasDamagedPdfText, hasReadablePdfText, joinPdfText } from "../src/app/(hiro)/[locale]/hiro/pdf-text.ts";
import { examples } from "../src/app/(hiro)/[locale]/hiro/examples.ts";

test("fictional examples produce distinct evidence and questions, with checked source offsets", () => {
  for (const language of ["ko", "en"]) {
    const reports = examples[language].slice(0, 2).map(({ resume, requirements }) => {
      assert.equal(validate(resume, requirements), null);
      const reports = reviewResume(resume, requirements, language);
      assert.equal(reports.length, 4);
      assert.ok(reports[0].evidence.length > 0);
      assert.match(reports[2].question, language === "ko" ? /어떻게|결정/ : /how did you/iu);
      for (const report of reports) {
        for (const evidence of report.evidence) {
          assert.equal(resume.slice(evidence.start, evidence.end), evidence.text);
          assert.equal(resume.slice(0, evidence.start).split("\n").length, evidence.line);
        }
      }
      return reports;
    });
    assert.notEqual(reports[0][0].evidence[0].text, reports[1][0].evidence[0].text);
    assert.notEqual(reports[0][0].question, reports[1][0].question);
    assert.deepEqual(reports[0][3].evidence, []);
  }
});

test("keyword analysis recognizes aliases and draws questions from the current evidence", () => {
  const first = reviewResume("쿠버네티스로 이관했습니다.\nAPI 응답 시간을 33% 줄였습니다.", "Kubernetes\nlatency", "ko");
  const second = reviewResume("Managed k8s workloads.", "Kubernetes", "en");
  assert.match(first[0].evidence[0].text, /쿠버네티스/u);
  assert.match(first[1].question, /33%/u);
  assert.match(second[0].question, /Managed k8s workloads/u);
});

test("semantic results can add a genuine candidate excerpt without a keyword and cite the exact source", () => {
  const resume = "Closed the warehouse early.\nCut waiting at pickup by 70%.";
  const keyword = reviewResume(resume, "Queue management", "en");
  const semantic = reviewResume(resume, "Queue management", "en", [[0.10, 0.75]]);
  assert.deepEqual(keyword[0].evidence, []);
  assert.equal(semantic[0].evidence[0].kind, "semantic");
  assert.equal(semantic[0].evidence[0].text, "Cut waiting at pickup by 70%.");
  assert.match(semantic[0].question, /70%/u);
});

test("line parsing and validation respect source positions, empty input and limits", () => {
  assert.deepEqual(getRequirements("   - SQL\r\n2. Kotlin\r\n• Git"), ["SQL", "Kotlin", "Git"]);
  const source = "\r\n  Kotlin. Created a test.  \r\n";
  assert.deepEqual(getPassages(source).map(({ text, line }) => [text, line]), [["Kotlin.", 2], ["Created a test.", 2]]);
  for (const passage of getPassages(source)) assert.equal(source.slice(passage.start, passage.end), passage.text);
  assert.equal(validate(" ", "SQL"), "resume");
  assert.equal(validate("SQL", "•"), "requirements");
  assert.equal(validate("SQL", "SQL\n".repeat(13)), "lines");
  assert.equal(validate("x".repeat(MAX_RESUME + 1), "SQL"), "length");
  assert.equal(validate("SQL", "y".repeat(MAX_REQUIREMENTS + 1)), "length");
});

test("PDF text preserves explicit spaces, glyph runs, mixed scripts and line breaks", () => {
  const at = (str, x, width, hasEOL = false) => ({
    str, dir: "ltr", transform: [12, 0, 0, 12, x, 20], width, height: 12, hasEOL,
  });
  const items = [
    at("결", 0, 10), at("제", 10, 10), at(" ", 20, 4), at("승", 24, 10), at("인", 34, 10),
    at("API", 48, 24), at("", 72, 0, true), at("Kotlin과", 0, 40), at("Spring", 44, 35),
  ];
  assert.equal(joinPdfText(items, 80), "결제 승인 API\nKotlin과 Spring");
  assert.equal(joinPdfText(items, 10), null);
  assert.ok(hasReadablePdfText("Kotlin과 결제 시스템"));
  assert.ok(!hasReadablePdfText("— • ※"));
  assert.ok(!hasDamagedPdfText("— • ※"));
  assert.ok(hasDamagedPdfText("‹°¨\u001c"));
  assert.ok(hasDamagedPdfText("Korean text \ufffd"));
});

test("company and role labels do not become evidence, including when the title names the technology", () => {
  const source = "Orbit Cart · Kubernetes Engineer\nPlatform Engineer at Paper Road\nBuilt a service that sends text messages to phones.";
  const [gap, sms] = reviewResume(source, "Kubernetes operations\nSMS 알림 기능 구축", "ko", [
    [0.98, 0.72, 0.14],
    [0.83, 0.76, 0.69],
  ]);
  assert.deepEqual(gap.evidence, []);
  assert.equal(sms.evidence[0].text, "Built a service that sends text messages to phones.");
  assert.equal(sms.evidence[0].kind, "semantic");
  assert.match(sms.question, /구축’ 요건과 관련해/u);

  const [measured] = reviewResume("응답 시간을 33% 줄였습니다.", "응답 시간 단축", "ko");
  assert.match(measured.question, /단축’ 요건과 관련해/u);
});

test("location qualifiers and company-prefixed job titles never stand in for Kubernetes work", () => {
  const titles = [
    "오빗카트 · 백엔드 엔지니어 (서울 오피스)",
    "가상 기업 백엔드 플랫폼 엔지니어",
    "Northern Lights — Senior Platform Engineer II (Toronto).",
    "Kubernetes 엔지니어 (재택) (임시)",
  ];
  for (const title of titles) {
    assert.deepEqual(reviewResume(title, "Kubernetes 운영", "ko", [[0.99]])[0].evidence, [], title);
  }

  const fullExperience = "Deployed Kubernetes clusters as a backend engineer at a startup";
  assert.equal(reviewResume(fullExperience, "Kubernetes operations", "en")[0].evidence[0].text, fullExperience);
  const sms = "사용자의 휴대전화로 문자 메시지를 보내는 서비스를 개발했습니다.";
  const review = reviewResume(`${titles[0]}\n${sms}`, "Developed SMS notifications", "ko", [[0.82, 0.622012]]);
  assert.equal(review[0].evidence[0].text, sms);
  assert.equal(review[0].evidence[0].kind, "semantic");
});
