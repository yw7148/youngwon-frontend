"use client";

import {
  ArrowDown, ArrowLeft, ArrowRight, ChevronDown, ClipboardList, FileText, Languages,
  RotateCcw, ScanText, ShieldCheck, Sparkles, Upload, X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  getPassages, getRequirements, MAX_MODEL_PASSAGES, MAX_REQUIREMENTS, MAX_RESUME,
  reviewResume, validate, type Language, type Passage, type Review,
} from "./analysis";
import { copy } from "./copy";
import { examples } from "./examples";
import type { ModelReply, ModelRequest } from "./model-protocol";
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
    setResume("");
    setRequirements("");
    setSample(null);
    setAnalysis(null);
    setModel(null);
    setPdf(null);
    setError(null);
  }, [disposeModel, stopPdf]);

  useEffect(() => {
    const onPageHide = () => {
      disposeModel();
      stopPdf();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) reset();
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      onPageHide();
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
      setResume(value);
    } else {
      setRequirements(value);
    }
    setSample(null);
    setError(null);
  }

  function loadExample(index: number) {
    const example = examples[language][index];
    invalidateAnalysis();
    cancelPdf();
    setError(null);
    setSample(index);
    setResume(example.resume);
    setRequirements(example.requirements);
    setAnalysis({ method: "keyword", items: reviewResume(example.resume, example.requirements, language) });
  }

  function choosePdf() {
    invalidateAnalysis();
    setError(null);
    fileField.current?.click();
  }

  async function importPdf(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    invalidateAnalysis();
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
        const text = await readPdf(file, controller.signal);
        if (pdfJob.current !== job) return;
        setResume(text);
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
      const worker = cached?.worker ?? new Worker(new URL("./model.worker.ts", import.meta.url), { type: "module" });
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

  function viewSource({ start, end }: Passage) {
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
  const opposite = language === "ko" ? "en" : "ko";

  return (
    <div className={styles.shell} lang={language}>
      <a href="#hiro-workspace" className={styles.skip}>{t.skip}</a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <span className={styles.wordmark}><span><ScanText size={18} aria-hidden="true" /></span> HIRO</span>
          <nav className={styles.navigation}>
            <a href={`/${language}`}><ArrowLeft size={15} aria-hidden="true" />{t.portfolio}</a>
            <a href={`/${opposite}/hiro`} lang={opposite} hrefLang={opposite}>
              <Languages size={16} aria-hidden="true" />{opposite === "en" ? "English" : "한국어"}
            </a>
          </nav>
        </div>
      </header>

      <main id="hiro-workspace" className={styles.main}>
        <section className={styles.hero} aria-labelledby="hiro-heading">
          <div className={styles.heroCopy}>
            <span className={styles.privacy}><ShieldCheck size={16} aria-hidden="true" />{t.local}</span>
            <h1 id="hiro-heading">{t.hero}</h1>
            <p>{t.description}</p>
          </div>
          <div className={styles.heroArt} aria-hidden="true">
            <div className={styles.artBack} />
            <div className={styles.artPaper}>
              <FileText size={28} />
              <span /><span /><span />
            </div>
            <div className={styles.artScan}><ScanText size={28} /></div>
          </div>
        </section>

        <div className={styles.workspace}>
          <section className={styles.panel} aria-labelledby="hiro-inputs">
            <div className={styles.panelHead}>
              <h2 id="hiro-inputs"><FileText size={19} aria-hidden="true" />{t.inputs}</h2>
              <button type="button" className={styles.textButton} onClick={() => { reset(); resumeField.current?.focus(); }}>
                <RotateCcw size={15} aria-hidden="true" />{t.reset}
              </button>
            </div>

            <div className={styles.panelBody}>
              <div className={styles.examples}>
                <p>{t.examples}</p>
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
                  <label htmlFor="hiro-resume">{t.resume}</label>
                  {pdf === "reading" ? (
                    <button type="button" className={styles.textButton} onClick={cancelPdf}>
                      <X size={15} aria-hidden="true" />{t.pdfCancel}
                    </button>
                  ) : (
                    <button type="button" className={styles.textButton} onClick={choosePdf}>
                      <Upload size={15} aria-hidden="true" />{t.pdf}
                    </button>
                  )}
                  <input ref={fileField} type="file" accept=".pdf,application/pdf" hidden onChange={importPdf} />
                </div>
                <textarea ref={resumeField} id="hiro-resume" className={styles.resume} value={resume}
                  placeholder={t.resumePlaceholder} autoComplete="off" spellCheck={false}
                  aria-invalid={resumeInvalid} aria-describedby={resumeInvalid ? "hiro-error hiro-pdf-hint" : "hiro-pdf-hint"}
                  onChange={(event) => updateInput(event.target.value, "resume")} />
                <div className={styles.fieldFoot}>
                  <span id="hiro-pdf-hint">{t.pdfHint}</span>
                  <span>{resume.length.toLocaleString(language)} / 12,000</span>
                </div>
                {pdf && <p className={styles.status} role="status">{pdf === "reading" ? t.pdfReading : t.pdfReady}</p>}
              </div>

              <div className={styles.field}>
                <label htmlFor="hiro-requirements">{t.requirements}</label>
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

              {error && <p className={styles.error} id="hiro-error" role="alert">{t.errors[error]}</p>}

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

          <section className={styles.panel} aria-labelledby="hiro-results">
            <div className={styles.panelHead}>
              <h2 ref={resultTitle} tabIndex={-1} id="hiro-results">
                <ClipboardList size={19} aria-hidden="true" />{t.results}
              </h2>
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
            ) : (
              <div className={styles.empty}>
                <span><ArrowDown size={20} aria-hidden="true" /></span>
                <h3>{t.emptyTitle}</h3>
                <p>{t.empty}</p>
              </div>
            )}
          </section>
        </div>

        <details className={styles.about}>
          <summary>{t.method}<ChevronDown size={17} aria-hidden="true" /></summary>
          <p>{t.details}</p>
        </details>
      </main>
    </div>
  );
}
