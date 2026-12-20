"use client";

import {
  ArrowDown, ArrowLeft, ArrowRight, ChevronDown, ClipboardPaste, FileText,
  RotateCcw, ShieldCheck, Sparkles, Upload, X,
} from "lucide-react";
import { flushSync } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  getPassages, getRequirements, MAX_MODEL_PASSAGES, MAX_REQUIREMENTS, MAX_RESUME,
  practicePassages, practiceQuestion, reviewResume, validate, type Language, type Passage, type Review,
} from "./analysis";
import { copy } from "./copy";
import { examples } from "./examples";
import type { ModelReply, ModelRequest } from "./model-protocol";
import type { ResumePdf } from "./pdf";
import { PdfPreview } from "./pdf-preview";
import styles from "./hiro.module.css";

type ErrorKey = keyof typeof copy.en.errors;
type Analysis = { method: "keyword" | "semantic"; items: Review[] };
type ModelState = { status: "loading"; percent?: number } | { status: "comparing" | "unavailable" | "limit" };
type ModelRun = { id: number; listeners: AbortController; timeout?: number };
type ModelSession = { worker: Worker; ready: boolean; run: ModelRun | null };
type PdfJob = { controller: AbortController; timeout: number };

const MODEL_LOAD_IDLE_MS = 90_000;
const MODEL_COMPARE_MS = 90_000;

export function HiroWorkspace({ language }: { language: Language }) {
  const t = copy[language];
  const initial = examples[language][0];
  const [resume, setResume] = useState(initial.resume);
  const [requirements, setRequirements] = useState(initial.requirements);
  const [sample, setSample] = useState<number | null>(0);
  const [analysis, setAnalysis] = useState<Analysis | null>(
    () => ({ method: "keyword", items: reviewResume(initial.resume, initial.requirements, language) }),
  );
  const [error, setError] = useState<ErrorKey | null>(null);
  const [model, setModel] = useState<ModelState | null>(null);
  const [pdf, setPdf] = useState<"reading" | "ready" | null>(null);
  const [doc, setDoc] = useState<ResumePdf | null>(null);
  const [page, setPage] = useState<number | null>(null);
  const [source, setSource] = useState<Passage | null>(null);
  const [picked, setPicked] = useState(0);
  const [revision, setRevision] = useState(0);
  const passages = useMemo(() => practicePassages(resume, doc?.pageAt), [resume, doc]);
  const active = passages[picked] ?? passages[0];
  const selection = useMemo(() => {
    const passage = analysis ? source : active;
    if (!doc || !passage) return null;
    const index = passages.findIndex(p => p.start === passage.start && p.end === passage.end);
    return { passage, number: index >= 0 ? index + 1 : undefined, requested: source !== null };
  }, [doc, analysis, source, active, passages]);
  const sourcePage = doc && selection ? doc.pageAt(selection.passage.start) : 1;
  const shownPage = page ?? sourcePage;
  useEffect(() => () => doc?.dispose(), [doc]);

  const resumeField = useRef<HTMLTextAreaElement>(null);
  const requirementField = useRef<HTMLTextAreaElement>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const fileField = useRef<HTMLInputElement>(null);
  const pdfJob = useRef<PdfJob | null>(null);
  const modelSession = useRef<ModelSession | null>(null);
  const nextModelRun = useRef(0);

  const disposeModel = useCallback(() => {
    const session = modelSession.current;
    if (!session) return;
    modelSession.current = null;
    window.clearTimeout(session.run?.timeout);
    session.run?.listeners.abort();
    session.worker.terminate();
  }, []);

  function invalidateAnalysis() {
    setSource(null);
    setPage(null);
    // A running inference can only be interrupted by terminating its worker.
    if (modelSession.current?.run) disposeModel();
    setModel(null);
    setAnalysis(null);
  }

  const stopPdf = useCallback(() => {
    const job = pdfJob.current;
    pdfJob.current = null;
    if (job) {
      window.clearTimeout(job.timeout);
      job.controller.abort();
    }
    if (fileField.current) fileField.current.value = "";
  }, []);

  const reset = useCallback(() => {
    disposeModel();
    stopPdf();
    setSource(null);
    setPage(null);
    setDoc(null);
    setPicked(0);
    setResume("");
    setRequirements("");
    setSample(null);
    setAnalysis(null);
    setModel(null);
    setPdf(null);
    setError(null);
  }, [disposeModel, stopPdf]);

  useEffect(() => {
    // Clear the rendered inputs and results before the browser takes a BFCache snapshot.
    const onPageHide = () => flushSync(reset);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      disposeModel();
      stopPdf();
    };
  }, [reset, disposeModel, stopPdf]);

  function cancelPdf() {
    stopPdf();
    setPdf(null);
  }

  function updateInput(value: string, field: "resume" | "requirements") {
    invalidateAnalysis();
    const max = field === "resume" ? MAX_RESUME : MAX_REQUIREMENTS;
    if (value.length > max) {
      cancelPdf();
      setError(field === "resume" ? "resumeLength" : "requirementLength");
      return;
    }
    if (field === "resume") {
      cancelPdf();
      setDoc(null);
      setPicked(0);
      if (sample !== null && requirements === examples[language][sample].requirements) setRequirements("");
      setSample(null);
      setResume(value);
    } else {
      setRequirements(value);
    }
    setError(null);
  }

  function loadExample(index: number) {
    const example = examples[language][index];
    invalidateAnalysis();
    cancelPdf();
    setError(null);
    setDoc(null);
    setPicked(0);
    setSample(index);
    setResume(example.resume);
    setRequirements(example.requirements);
    setAnalysis({ method: "keyword", items: reviewResume(example.resume, example.requirements, language) });
  }

  function choosePdf() {
    fileField.current?.click();
  }

  async function importPdf(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    // Preserve completed results while validating a replacement.
    if (modelSession.current?.run) {
      disposeModel();
      setModel(null);
    }
    stopPdf();
    const controller = new AbortController();
    const job = { controller, timeout: window.setTimeout(() => controller.abort(), 20_000) };
    pdfJob.current = job;
    setPdf("reading");
    setError(null);

    try {
      const { readPdf, PdfError } = await import("./pdf");
      if (pdfJob.current !== job) return;
      try {
        const next = await readPdf(file, controller.signal);
        if (pdfJob.current !== job) {
          next.dispose();
          return;
        }
        disposeModel();
        invalidateAnalysis();
        setDoc(next);
        setRevision(previous => previous + 1);
        setPicked(0);
        setResume(next.text);
        if (sample !== null) {
          setRequirements(current => current === examples[language][sample].requirements ? "" : current);
        }
        setSample(null);
        setPdf("ready");
      } catch (reason) {
        if (reason instanceof PdfError && pdfJob.current === job) {
          setPdf(null);
          setError(reason.code);
          return;
        }
        throw reason;
      }
    } catch {
      if (pdfJob.current === job) {
        setPdf(null);
        setError("pdfRead");
      }
    } finally {
      window.clearTimeout(job.timeout);
      if (pdfJob.current === job) pdfJob.current = null;
    }
  }

  function compare(withModel: boolean) {
    invalidateAnalysis();
    const validation = validate(resume, requirements);
    setError(validation);
    if (validation) {
      const field = validation === "resume" ? resumeField : requirementField;
      field.current?.focus();
      return;
    }

    setAnalysis({ method: "keyword", items: reviewResume(resume, requirements, language) });
    if (!withModel) {
      resultTitle.current?.focus();
      return;
    }

    const passages = getPassages(resume).map(({ text }) => text);
    if (passages.length > MAX_MODEL_PASSAGES) {
      setModel({ status: "limit" });
      return;
    }

    try {
      const cached = modelSession.current;
      const worker = cached?.worker ?? new Worker(new URL("./model.worker.ts", import.meta.url), { type: "module", name: "hiro-model" });
      const id = ++nextModelRun.current;
      const listeners = new AbortController();
      const options = { signal: listeners.signal };
      modelSession.current = { worker, ready: cached?.ready ?? false, run: { id, listeners } };

      const currentSession = () => {
        const session = modelSession.current;
        return session?.worker === worker && session.run?.id === id ? session : null;
      };
      const fail = () => {
        if (!currentSession()) return;
        disposeModel();
        setModel({ status: "unavailable" });
      };
      const armTimeout = (ms: number, ready: boolean) => {
        window.clearTimeout(currentSession()?.run?.timeout);
        modelSession.current = { worker, ready, run: { id, listeners, timeout: window.setTimeout(fail, ms) } };
      };
      const sendComparison = () => {
        setModel({ status: "comparing" });
        armTimeout(MODEL_COMPARE_MS, true);
        worker.postMessage({ id, type: "compare", requirements: getRequirements(requirements), passages } satisfies ModelRequest);
      };

      worker.addEventListener("error", fail, options);
      worker.addEventListener("messageerror", fail, options);
      worker.addEventListener("message", ({ data }: MessageEvent<ModelReply>) => {
        const session = currentSession();
        if (!session || data.id !== id) return;
        switch (data.type) {
          case "progress":
            armTimeout(MODEL_LOAD_IDLE_MS, false);
            if (data.percent !== undefined) setModel({ status: "loading", percent: data.percent });
            break;
          case "ready":
            sendComparison();
            break;
          case "result":
            window.clearTimeout(session.run?.timeout);
            // Retain only the loaded model. These callbacks close over the current input.
            listeners.abort();
            modelSession.current = { worker, ready: true, run: null };
            setAnalysis({ method: "semantic", items: reviewResume(resume, requirements, language, data.similarities) });
            setModel(null);
            break;
          case "unavailable":
            fail();
        }
      }, options);

      if (cached?.ready) {
        sendComparison();
      } else {
        setModel({ status: "loading" });
        armTimeout(MODEL_LOAD_IDLE_MS, false);
        worker.postMessage({ id, type: "load" } satisfies ModelRequest);
      }
    } catch {
      disposeModel();
      setModel({ status: "unavailable" });
    }
  }

  function viewSource(passage: Passage) {
    const { start, end } = passage;
    if (doc) {
      setSource({ ...passage });
      setPage(null);
      if (doc.boxesFor(start, end).length) {
        resumeField.current?.setSelectionRange(start, end);
        return;
      }
    }
    selectText(passage);
  }

  function selectText({ start, end }: Passage) {
    const field = resumeField.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(start, end);

    if (field.scrollHeight > field.clientHeight) {
      // Selection alone does not scroll a textarea. Measure the wrapped source above the excerpt.
      const computed = window.getComputedStyle(field);
      const mirror = document.createElement("div");
      const target = document.createElement("span");
      mirror.setAttribute("aria-hidden", "true");
      Object.assign(mirror.style, {
        position: "fixed",
        inset: "0 auto auto 0",
        visibility: "hidden",
        boxSizing: "border-box",
        width: `${field.clientWidth}px`,
        padding: computed.padding,
        font: computed.font,
        lineHeight: computed.lineHeight,
        whiteSpace: computed.whiteSpace,
        overflowWrap: computed.overflowWrap,
      });
      target.textContent = field.value.slice(start, end);
      mirror.append(field.value.slice(0, start), target);
      field.parentElement?.append(mirror);
      const offset = target.getBoundingClientRect().top - mirror.getBoundingClientRect().top;
      mirror.remove();
      field.scrollTop = Math.max(0, offset - field.clientHeight / 2);
    }

    field.scrollIntoView({ block: "center" });
  }

  const modelRunning = model?.status === "loading" || model?.status === "comparing";
  const modelStatus = model?.status === "loading"
    ? `${t.preparing}${model.percent === undefined ? "" : ` ${model.percent}%`}`
    : model?.status === "comparing" ? t.comparing
      : model?.status === "unavailable" ? t.unavailable
        : model?.status === "limit" ? t.modelLimit : "";
  const resumeInvalid = error === "resume" || error === "resumeLength";
  const requirementsInvalid = error === "requirements" || error === "lines" || error === "requirementLength";
  const inputs = (
    <div className={styles.panelBody}>
      <div className={styles.examples}>
        <p>{doc ? t.other : t.examples}</p>
        <div className={styles.exampleButtons}>
          {examples[language].map((example, index) => (
            <button key={example.name} type="button" aria-pressed={sample === index} onClick={() => loadExample(index)}>
              {example.name}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.field}>
        <div className={styles.fieldHead}>
          <label htmlFor="hiro-resume"><FileText size={17} aria-hidden />{doc ? t.extracted : t.resume}</label>
          <button type="button" className={styles.textButton} onClick={() => {
            resumeField.current?.focus();
            resumeField.current?.select();
          }}>
            <ClipboardPaste size={15} aria-hidden />{t.paste}
          </button>
        </div>
        {pdf === "ready" && <p className={styles.status} role="status">{t.pdfReady}</p>}
        <textarea key={revision} ref={resumeField} id="hiro-resume" className={styles.resume} value={resume}
          aria-label={t.resume} placeholder={t.resumePlaceholder} autoComplete="off" spellCheck={false}
          aria-invalid={resumeInvalid} aria-describedby={resumeInvalid ? "hiro-error hiro-pdf-hint" : "hiro-pdf-hint"}
          onChange={(event) => updateInput(event.target.value, "resume")} />
        <div className={styles.fieldFoot}>
          <span>{doc ? t.editHint : sample !== null ? t.sample : t.local}</span>
          <span>{resume.length.toLocaleString(language)} / 12,000</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className={styles.shell} lang={language}>
      <main id="hiro-workspace" className={styles.main} tabIndex={-1}>
        <header className={styles.hero}>
          <div>
            <h1><span>HIRO</span>{t.hero}</h1>
            <p>{t.description}</p>
            <p className={styles.desktopHint}>{t.desktopHint}</p>
          </div>
          <div className={styles.tools}>
            <button type="button" className={styles.textButton} onClick={() => { reset(); resumeField.current?.focus({ preventScroll: true }); }}>
              <RotateCcw size={15} aria-hidden />{t.reset}
            </button>
            {pdf === "reading" ? (
              <button type="button" className={styles.upload} onClick={cancelPdf}>
                <X size={17} aria-hidden />{t.pdfCancel}
              </button>
            ) : (
              <button type="button" className={styles.upload} onClick={choosePdf} aria-describedby="hiro-pdf-hint">
                <Upload size={17} aria-hidden />{doc ? t.replace : t.pdf}
              </button>
            )}
            <input ref={fileField} type="file" accept=".pdf,application/pdf" hidden onChange={importPdf} />
          </div>
        </header>
        <div className={styles.info}>
          <span><ShieldCheck size={16} aria-hidden />{t.local}</span>
          <span id="hiro-pdf-hint">{t.pdfHint}</span>
        </div>
        {error && <p className={styles.error} id="hiro-error" role="alert">{t.errors[error]}</p>}
        {pdf === "reading" && <p className={styles.status} role="status">{t.pdfReading}</p>}

        <div className={styles.workspace}>
          {doc ? (
            <section key="viewer" className={styles.panel} aria-label={t.original}>
              <a className={styles.jump} href="#hiro-results">{analysis ? t.results : t.overview}<ArrowDown size={16} aria-hidden /></a>
              <PdfPreview key={revision} language={language} doc={doc} page={shownPage} onPage={setPage}
                selection={sourcePage === shownPage ? selection : null} onText={selectText} />
              <button type="button" className={styles.editJump} onClick={() => {
                resumeField.current?.focus({ preventScroll: true });
                resumeField.current?.scrollIntoView({ block: "center" });
              }}>{t.editText}</button>
            </section>
          ) : <section key="inputs" className={styles.panel} aria-label={t.inputs}>{inputs}</section>}

          <section className={`${styles.panel} ${styles.reviewPanel}`} aria-labelledby="hiro-results">
            <div className={styles.panelHead}>
              <h2 ref={resultTitle} tabIndex={-1} id="hiro-results">
                <Sparkles size={20} aria-hidden />{analysis ? t.results : t.overview}
              </h2>
              {sample !== null && <span className={styles.method}>{t.sample}</span>}
              {analysis && <span className={styles.method} role="status">
                {analysis.method === "semantic" ? t.semanticMode : t.keywordMode}
              </span>}
            </div>
            {analysis ? (
              <div className={styles.resultsBody}>
                <p className={styles.resultHint}>{t.resultsHint}</p>
                {analysis.items.map((item, index) => (
                  <details key={`${item.requirement}-${index}`} className={styles.requirement} open={index === 0 ? true : undefined}>
                    <summary>
                      <span>{item.requirement}</span>
                      <ChevronDown size={18} aria-hidden="true" />
                    </summary>
                    <div className={styles.review}>
                      <h3>{t.related}</h3>
                      {item.evidence.length ? item.evidence.map((evidence) => (
                        <figure key={evidence.start} className={styles.quote}>
                          <blockquote>{evidence.text}</blockquote>
                          <figcaption>
                            <span>{evidence.kind === "keyword" ? t.term : t.meaning}</span>
                            <button type="button" onClick={() => viewSource(evidence)} className={styles.textButton}>
                              {t.source(evidence.line)}<ArrowLeft size={13} aria-hidden="true" />
                            </button>
                          </figcaption>
                        </figure>
                      )) : <p className={styles.missing}>{t.missing}</p>}
                      <h3>{t.check}</h3>
                      <p>{item.check}</p>
                      <div className={styles.question}>
                        <h3>{t.question}</h3>
                        <p>{item.question}</p>
                      </div>
                    </div>
                  </details>
                ))}
              </div>
            ) : active ? (
              <div className={styles.panelBody}>
                <div className={styles.excerpts}>
                  <h3>{t.excerpts}</h3>
                  {passages.map((passage, index) => (
                    <button type="button" key={passage.start} aria-pressed={active === passage}
                      onClick={() => {
                        setPicked(index);
                        if (doc) viewSource(passage);
                      }}>
                      <span>{index + 1}</span>{passage.text}
                    </button>
                  ))}
                </div>
                <div className={styles.practice}>
                  <h3>{t.practice}</h3>
                  <p>{practiceQuestion(active, language)}</p>
                  <div className={styles.fieldFoot}>
                    <button type="button" className={styles.textButton} onClick={() => viewSource(active)}>
                      <FileText size={15} aria-hidden />{doc && t.page(doc.pageAt(active.start)) + " · "}{t.source(active.line)}
                    </button>
                    <span>{t.template}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className={styles.empty}>
                <span><ArrowDown size={20} aria-hidden /></span>
                <h3>{resume.trim() ? t.resume : t.emptyTitle}</h3>
                <p>{resume.trim() ? t.noExcerpt : t.empty}</p>
              </div>
            )}
            <div className={styles.comparison}>
              <div className={styles.field}>
                <div className={styles.fieldHead}>
                  <label htmlFor="hiro-requirements">{t.requirements}</label>
                  <span className={styles.optional}>{t.optional}</span>
                </div>
                <textarea ref={requirementField} id="hiro-requirements" value={requirements}
                  placeholder={t.requirementsPlaceholder} autoComplete="off" spellCheck={false}
                  aria-invalid={requirementsInvalid}
                  aria-describedby={requirementsInvalid ? "hiro-error hiro-requirements-hint" : "hiro-requirements-hint"}
                  onChange={(event) => updateInput(event.target.value, "requirements")} />
                <div className={styles.fieldFoot}>
                  <span id="hiro-requirements-hint">{t.requirementsHint}</span>
                  <span>{requirements.length.toLocaleString(language)} / 2,400</span>
                </div>
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.primary} disabled={pdf === "reading"} onClick={() => compare(false)}>
                  {t.run}<ArrowRight size={18} aria-hidden="true" />
                </button>
                {modelRunning ? (
                  <button type="button" className={styles.secondary} onClick={() => { disposeModel(); setModel(null); }}>
                    <X size={16} aria-hidden="true" />{t.cancel}
                  </button>
                ) : (
                  <button type="button" className={styles.secondary} aria-describedby="hiro-model-hint"
                    disabled={pdf === "reading"} onClick={() => compare(true)}>
                    <Sparkles size={16} aria-hidden="true" />{t.model}
                  </button>
                )}
              </div>
              <p id="hiro-model-hint" className={styles.modelHint}>{t.modelHint}</p>
              {modelStatus && <p className={styles.status} role="status">{modelStatus}</p>}
            </div>
          </section>
          {doc && <section key="inputs" className={styles.panel} aria-label={t.extracted}>{inputs}</section>}
        </div>

        <details className={styles.about}>
          <summary>{t.method}<ChevronDown size={17} aria-hidden="true" /></summary>
          <p>{t.details}</p>
        </details>
      </main>
    </div>
  );
}
