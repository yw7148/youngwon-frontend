import { ChevronLeft, ChevronRight, FileText, Minus, Plus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Language, Passage } from "./analysis";
import { copy } from "./copy";
import type { ResumePdf } from "./pdf";
import styles from "./hiro.module.css";

type Props = {
  language: Language;
  doc: ResumePdf;
  page: number;
  onPage: (page: number) => void;
  selection: { passage: Passage; number?: number; requested: boolean } | null;
  onText: (passage: Passage) => void;
};

function PdfPage({ language, doc, page, selection, onText, zoom }: Props & { zoom: number }) {
  const t = copy[language];
  const frame = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const boxes = selection ? doc.boxesFor(selection.passage.start, selection.passage.end) : [];

  useEffect(() => {
    const target = surface.current!;
    const controller = new AbortController();
    const { signal } = controller;
    async function draw() {
      try {
        const canvas = await (page === 1 ? doc.first : doc.render(page, signal));
        if (signal.aborted) return;
        target.replaceChildren(canvas);
        setStatus("ready");
      } catch {
        if (!signal.aborted) setStatus("error");
      }
    }
    void draw();
    return () => {
      controller.abort();
      target.replaceChildren();
    };
  }, [doc, page]);

  useLayoutEffect(() => {
    const panel = frame.current;
    const first = marker.current;
    if (!panel || !first || status !== "ready") return;

    // Keep the first line in view even when zooming or resizing the PDF pane.
    function reveal() {
      if (!panel || !first) return;
      panel.scrollTop = first.offsetTop - panel.clientHeight / 3;
      panel.scrollLeft = first.offsetLeft - 32;
    }
    reveal();
    if (selection?.requested) first.scrollIntoView({ block: "nearest", inline: "nearest" });
    const resize = new ResizeObserver(reveal);
    resize.observe(panel);
    resize.observe(surface.current!);
    return () => resize.disconnect();
  }, [selection, status]);

  return <>
    <div ref={frame} className={styles.preview} role="region" tabIndex={0}
      aria-label={`${t.original} · ${t.page(page)}`}>
      {status !== "ready" && <p role="status">{status === "error" ? t.pageError : t.pdfReading}</p>}
      <div className={styles.sheet} style={{ width: zoom + "%" }}>
        <div ref={surface} />
        {status === "ready" && boxes.map((box, i) => (
          <span key={i} aria-hidden="true" className={styles.highlight} ref={i === 0 ? marker : null}
            style={{
              left: box.left * 100 + "%", top: box.top * 100 + "%",
              width: box.width * 100 + "%", height: box.height * 100 + "%",
            }}>
            {i === 0 && selection?.number && <b>{selection.number}</b>}
          </span>
        ))}
      </div>
    </div>
    {selection && status !== "loading" && (!boxes.length || status === "error") &&
      <div className={styles.fallback}>
        {status === "ready" && <p role="status">{t.uncertain}</p>}
        <button type="button" className={styles.textButton} onClick={() => onText(selection.passage)}>{t.seeText}</button>
      </div>}
  </>;
}

export function PdfPreview(props: Props) {
  const { language, doc, page, onPage } = props;
  const t = copy[language];
  const [zoom, setZoom] = useState(100);
  return <div>
    <div className={styles.fileBar}>
      <span className={styles.fileName}><FileText size={20} aria-hidden /><bdi title={doc.name}>{doc.name}</bdi></span>
      <div className={styles.controls}>
        <button type="button" disabled={page === 1} aria-label={t.prev} onClick={() => onPage(page - 1)}><ChevronLeft /></button>
        <span aria-live="polite">{page} / {doc.count}</span>
        <button type="button" disabled={page === doc.count} aria-label={t.next} onClick={() => onPage(page + 1)}><ChevronRight /></button>
        <button type="button" disabled={zoom <= 75} aria-label={t.zoomOut} onClick={() => setZoom(zoom - 25)}><Minus /></button>
        <span>{zoom}%</span>
        <button type="button" disabled={zoom >= 200} aria-label={t.zoomIn} onClick={() => setZoom(zoom + 25)}><Plus /></button>
      </div>
    </div>
    <PdfPage key={page} {...props} zoom={zoom} />
  </div>;
}
