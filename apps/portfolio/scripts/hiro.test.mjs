import assert from "node:assert/strict";
import test from "node:test";
import {
  getPassages, getRequirements, MAX_REQUIREMENTS, MAX_RESUME, reviewResume, validate,
} from "../src/app/(hiro)/[locale]/hiro/analysis.ts";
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
