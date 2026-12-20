export const MAX_RESUME = 12_000;
export const MAX_REQUIREMENTS = 2_400;
export const MAX_REQUIREMENT_LINES = 12;
export const MAX_MODEL_PASSAGES = 64;

export type Language = "ko" | "en";
export type Passage = { text: string; start: number; end: number; line: number };
export type Evidence = Passage & { kind: "keyword" | "semantic" };
export type Review = { requirement: string; evidence: Evidence[]; question: string; check: string };

const stopWords = new Set(
  ("a an and are as at be by for from has have in is it of on or that the their to using was were with " +
    "ability able candidate experience experienced good hands knowledge must need required requirements role skills strong " +
    "및 또는 등 하는 위한 통한 있는 보유 우대 필수 요건 활용 가능 경험 기술 역량 이상 사용 수행 업무 대한").split(" "),
);

const concepts = [
  ["deployment", "deploy", "deployed", "deployments", "배포", "릴리스", "rollout", "rolling update"],
  ["incident", "incidents", "outage", "장애", "장애대응", "사고대응", "incident response"],
  ["performance", "optimization", "optimized", "최적화", "성능", "튜닝"],
  ["latency", "response time", "응답시간", "응답 시간", "지연", "지연시간", "지연 시간"],
  ["accessibility", "a11y", "접근성"],
  ["experimentation", "experiment", "experiments", "a/b", "실험"],
  ["monitoring", "observability", "모니터링", "관측성"],
  ["analytics", "분석", "데이터 분석"],
  ["dashboard", "dashboards", "대시보드"],
  ["automation", "automated", "automate", "자동화"],
  ["test", "tests", "testing", "테스트"],
  ["kubernetes", "k8s", "쿠버네티스"],
  ["postgresql", "postgres", "포스트그레스"],
  ["collaboration", "collaborated", "collaborate", "협업"],
];

function tokens(value: string) {
  return (value.normalize("NFKC").toLowerCase().match(/[a-z][a-z0-9]*(?:[./-][a-z0-9]+)*(?:\+\+|#)?|[0-9]+[a-z]+|[가-힣]+/g) ?? [])
    .map((token) => /^[가-힣]+$/.test(token)
      ? token.replace(/^([가-힣]{2,}?)(?:에서|으로|까지|부터|에는|으로는|에게|하고|하며|했고|하는|했습니다|했다|와|과|에|로|를|을|은|는|이|가|도|의)$/u, "$1")
      : token);
}

function meaningfulTerms(value: string) {
  const words = tokens(value);
  const joined = ` ${words.join(" ")} `;
  const terms = new Set(words.filter((word) => word.length >= 2 && !stopWords.has(word)));

  for (const [concept, ...aliases] of concepts) {
    const matches = [concept, ...aliases].map((alias) => tokens(alias).join(" "))
      .filter((alias) => joined.includes(` ${alias} `));
    if (matches.length > 0) {
      for (const match of matches) {
        for (const word of match.split(" ")) terms.delete(word);
      }
      terms.add(concept);
    }
  }

  return terms;
}

export function getRequirements(text: string) {
  return text.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/u, "").trim()).filter(Boolean);
}

export function getPassages(source: string): Passage[] {
  const passages: Passage[] = [];
  let lineStart = 0;
  source.split("\n").forEach((line, index) => {
    for (const match of line.matchAll(/\S.*?(?:[.!?。](?=\s|$)|$)/gu)) {
      const sentence = match[0].trimEnd();
      let offset = 0;
      while (offset < sentence.length) {
        const remaining = sentence.slice(offset);
        const lastSpace = remaining.lastIndexOf(" ", 300);
        const length = remaining.length <= 300 ? remaining.length : lastSpace > 120 ? lastSpace : 300;
        const raw = remaining.slice(0, length);
        const text = raw.trim();
        const start = lineStart + match.index + offset + (raw.length - raw.trimStart().length);
        if (text && tokens(text).length > 0) {
          passages.push({ text, start, end: start + text.length, line: index + 1 });
        }
        offset += length;
      }
    }
    lineStart += line.length + 1;
  });
  return passages;
}

export function validate(resume: string, requirements: string) {
  if (resume.length > MAX_RESUME || requirements.length > MAX_REQUIREMENTS) return "length";
  if (!tokens(resume).length) return "resume";
  const lines = getRequirements(requirements);
  if (!lines.length || lines.some((line) => !tokens(line).length)) return "requirements";
  if (lines.length > MAX_REQUIREMENT_LINES) return "lines";
  return null;
}

type Match = { passage: Passage; overlap: number; rank: number; similarity: number };

function isTitle(text: string) {
  // Work verbs distinguish an account of experience from a company/role label.
  if (/\b(?:built|led|ran|wrote|designed|developed|managed|maintained|implemented|deployed|operated|supported|improved|reduced|created|delivered|worked|collaborated)\b|[가-힣](?:했습니다|하였습니다|했다|했어요|했음|하였다)(?=\P{L}|$)/iu.test(text)) {
    return false;
  }

  return text.split(/\s+(?:[·|–—]|at)\s+/iu).some((part) => {
    const label = part.replace(/[.!?。]+$/u, "").replace(/(?:\s*[（(][^()（）]*[)）])+\s*$/u, "").trim();
    return /(?:\b(?:engineer|designer|analyst|manager|developer|architect|consultant|specialist|lead|director|intern)|엔지니어|개발자|디자이너|분석가|매니저|연구원|인턴)(?:\s+(?:[ivx]+|\d+))?$/iu.test(label);
  });
}

function findEvidence(matches: Match[]): Evidence[] {
  const keywords = matches.filter(({ overlap }) => overlap > 0).sort((a, b) => b.rank - a.rank);
  const semantic = matches.filter(({ overlap, similarity }) => overlap === 0 && similarity >= 0.55)
    .sort((a, b) => b.similarity - a.similarity);
  const first = keywords[0] ?? semantic[0];
  if (!first) return [];
  const secondary = keywords.includes(first) && semantic.length > 0 ? [...semantic, ...keywords] : [...keywords, ...semantic];

  return [first, secondary.find((match) => match.passage.line !== first.passage.line && match.passage.text !== first.passage.text)]
    .filter((match): match is Match => match !== undefined)
    .map(({ passage, overlap }) => ({ ...passage, kind: overlap > 0 ? "keyword" : "semantic" }));
}

const measured = /\d[\d,.]*\s?(?:%|ms\b|GB\b|초|건|배|명|개|시간|minutes?\b|hours?\b)/iu;

// Keep the original offsets for the source button. Prefer concrete statements over headings.
export function practicePassages(resume: string, pageAt?: (offset: number) => number) {
  const score = (text: string) => Number(measured.test(text)) * 2 + Number(/[.!?。]$/u.test(text));
  return getPassages(resume)
    .map(passage => {
      // A PDF can wrap the final metric onto a line without any words.
      const tail = /^\n[ \t]*\d[\d,.]*\s?(?:%|ms|GB|초|건|배|명|개|시간)[.!。]?(?=\n|$)/iu.exec(resume.slice(passage.end));
      if (!tail || /[.!?。]$/u.test(passage.text)) return passage;
      const end = passage.end + tail[0].length;
      if (pageAt?.(passage.start) !== pageAt?.(end - 1)) return passage;
      return { ...passage, end, text: resume.slice(passage.start, end) };
    })
    .filter(({ text }) => !isTitle(text) && !/@|https?:\/\//iu.test(text) && tokens(text).length >= 3)
    .sort((a, b) => score(b.text) - score(a.text))
    .slice(0, 3);
}

export function practiceQuestion(passage: Passage, language: Language) {
  const metric = passage.text.match(/\d[\d,.]*\s?(?:%|ms|GB|초|건|배|명|개|시간)/giu)?.at(-1);
  if (metric) {
    return language === "ko"
      ? `어떤 조건에서 ${metric}라는 결과가 나왔나요? 직접 맡은 작업의 효과를 어떻게 확인했나요?`
      : `How did you measure the ${metric} result? How did you verify the impact of your own work?`;
  }
  if (measured.test(passage.text)) {
    return language === "ko"
      ? "이 수치는 어떤 조건에서 측정했나요? 직접 맡은 작업의 효과를 어떻게 확인했나요?"
      : "Under what conditions did you measure this result? How did you verify the impact of your own work?";
  }
  return language === "ko"
    ? "이 경험에서 직접 내린 결정은 무엇인가요? 다른 방법과 비교해 왜 그 방법을 택했나요?"
    : "What decision did you make in this situation? Why did you choose that approach over the alternatives?";
}

function writeInterview(requirement: string, evidence: Evidence[], language: Language) {
  const primary = evidence[0];
  if (!primary) {
    return language === "ko" ? {
      check: "관련 근거를 찾지 못했습니다. 다른 표현으로 적었거나 이력서에 생략했을 수 있습니다.",
      question: `‘${requirement}’에 해당하는 구체적인 사례가 있나요? 상황, 직접 맡은 역할, 결과를 차례로 설명해 주세요.`,
    } : {
      check: "No related excerpt surfaced. The experience may be worded differently or omitted from the résumé.",
      question: `Which project best demonstrates “${requirement}”? Describe the situation, your own contribution, and the outcome.`,
    };
  }

  const excerpt = primary.text.length > 150 ? `${primary.text.slice(0, 150).trimEnd()}…` : primary.text;
  const measurable = measured.test(primary.text);
  if (language === "ko") {
    return measurable ? {
      check: "수치의 기준선, 측정 범위와 기간, 본인이 기여한 부분을 확인하세요.",
      question: `원문의 ‘${excerpt}’에서 어떤 변경을 직접 맡았나요? ‘${requirement}’ 요건과 관련해 결과를 어떻게 측정했고 무엇과 비교했나요?`,
    } : {
      check: "업무를 맡은 범위, 선택한 접근 방식, 결과를 확인할 방법을 질문하세요.",
      question: `원문의 ‘${excerpt}’에 적힌 경험에서 ‘${requirement}’ 요건과 관련해 본인이 내린 결정은 무엇이고, 그 결과를 어떻게 확인했나요?`,
    };
  }

  return measurable ? {
    check: "Verify the baseline, measurement window and scope, and the candidate’s own contribution.",
    question: `In “${excerpt}”, which change did you own? For “${requirement}”, how did you measure the result and what did you compare it against?`,
  } : {
    check: "Confirm the scope of ownership, the approach taken, and how the outcome was verified.",
    question: `In “${excerpt}”, what decision did you make that relates to “${requirement}”, and how did you verify the outcome?`,
  };
}

export function reviewResume(resume: string, requirements: string, language: Language, similarities?: number[][]): Review[] {
  const passages = getPassages(resume);
  const byPassage = passages.flatMap((passage, index) => {
    const wordCount = tokens(passage.text).length;
    if (isTitle(passage.text)) return [];
    return [{ passage, index, terms: meaningfulTerms(passage.text), wordCount }];
  });
  const frequencies = new Map<string, number>();
  for (const { terms } of byPassage) {
    for (const term of terms) frequencies.set(term, (frequencies.get(term) ?? 0) + 1);
  }

  return getRequirements(requirements).map((requirement, requirementIndex) => {
    const wanted = [...meaningfulTerms(requirement)];
    const matches = byPassage.map(({ passage, index, terms, wordCount }) => {
      const shared = wanted.filter((term) => terms.has(term));
      const rank = shared.reduce((sum, term) => sum + 1 + Math.log((byPassage.length + 1) / ((frequencies.get(term) ?? 0) + 1)), 0);
      // Short labels rarely contain enough context for semantic evidence.
      const similarity = wordCount >= 4 ? (similarities?.[requirementIndex]?.[index] ?? 0) : 0;
      return { passage, overlap: shared.length, rank, similarity };
    });
    const evidence = findEvidence(matches);
    return { requirement, evidence, ...writeInterview(requirement, evidence, language) };
  });
}
