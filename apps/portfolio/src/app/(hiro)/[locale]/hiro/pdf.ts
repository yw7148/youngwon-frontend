import { MAX_RESUME } from "./analysis";
import { hasDamagedPdfText, hasReadablePdfText, indexPdfText, passageBoxes } from "./pdf-text";

export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 15;
export type ResumePdf = Awaited<ReturnType<typeof readPdf>>;

export class PdfError extends Error {
  constructor(readonly code: "pdfType" | "pdfSize" | "pdfPages" | "pdfEmpty" | "pdfLong" | "pdfUnreadable" | "pdfCMapUnavailable") {
    super(code);
  }
}

export async function readPdf(file: File, signal: AbortSignal) {
  if (!file.name.toLowerCase().endsWith(".pdf")) throw new PdfError("pdfType");
  if (file.size > MAX_PDF_BYTES) throw new PdfError("pdfSize");
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes("%PDF-")) throw new PdfError("pdfType");

  const { getDocument, PDFWorker, Util, VerbosityLevel } = await import("pdfjs-dist");
  signal.throwIfAborted();

  // Only documents that need a predefined map load this fixed table. Names stay in memory.
  let maps: Promise<Map<string, string>> | undefined;
  let mapError: PdfError | undefined;
  class LocalCMapReader {
    async fetch({ name }: { name: string }) {
      maps ??= fetch("/hiro-korean-cmaps.json", { signal, credentials: "omit", redirect: "error" }).then(async (response) => {
        if (!response.ok) throw new Error();
        return new Map<string, string>(Object.entries(await response.json()));
      }).catch((error) => {
        if (signal.aborted) throw error;
        mapError = new PdfError("pdfCMapUnavailable");
        throw mapError;
      });
      const value = (await maps).get(name);
      if (!value) {
        mapError = new PdfError("pdfUnreadable");
        throw mapError;
      }
      return { cMapData: Uint8Array.from(atob(value), (character) => character.charCodeAt(0)), isCompressed: true };
    }
  }

  const port = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  const worker = PDFWorker.create({ port, verbosity: VerbosityLevel.ERRORS });
  const task = getDocument({
    data, worker, CMapReaderFactory: LocalCMapReader, useWorkerFetch: false,
    stopAtErrors: true, isEvalSupported: false, useWasm: false, verbosity: VerbosityLevel.ERRORS,
  });
  const fail = new AbortController();
  const cancelled = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true, signal: fail.signal });
    port.addEventListener("error", () => reject(new Error()), { once: true, signal: fail.signal });
  });

  function dispose() {
    fail.abort();
    void task.destroy().catch(() => {});
    worker.destroy();
    port.terminate();
  }

  async function extract() {
    const doc = await task.promise;
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfError("pdfPages");

    const pages: string[] = [];
    const ranges: { start: number; page: number; source: NonNullable<ReturnType<typeof indexPdfText>> }[] = [];
    let remaining = MAX_RESUME;
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      if (mapError) throw mapError;
      const viewport = page.getViewport({ scale: 1 });
      const source = indexPdfText(content.items, MAX_RESUME + MAX_PDF_PAGES, item => {
        const [a, b, c, d, x, y] = Util.transform(viewport.transform, item.transform);
        const font = item.fontName && content.styles[item.fontName];
        if (!font || font.vertical || page.userUnit !== 1 || item.dir !== "ltr" || a <= 0 || d >= 0 ||
            Math.abs(b) > 0.01 || Math.abs(c) > 0.01 || /[\r\n]/u.test(item.str)) return null;
        // Subset fonts in printed PDFs can omit ascent/descent. Their baseline,
        // em size and advance still come directly from the PDF text matrix.
        const ascent = Number.isFinite(font.ascent) ? font.ascent : 0.9;
        const descent = Number.isFinite(font.descent) ? font.descent : -0.23;
        const left = x / viewport.width;
        const top = (y + d * ascent) / viewport.height;
        const width = item.width * viewport.scale / viewport.width;
        const height = -d * (ascent - descent) / viewport.height;
        if (!(left >= 0 && top >= 0 && width > 0 && height > 0 && left + width <= 1 && top + height <= 1)) return null;
        return { left, top, width, height };
      });
      if (!source) throw new PdfError("pdfLong");
      const { text } = source;
      if (!text) continue;
      remaining -= text.length + (pages.length ? 1 : 0);
      if (remaining < 0) throw new PdfError("pdfLong");
      if (hasDamagedPdfText(text)) throw new PdfError("pdfUnreadable");
      ranges.push({ start: MAX_RESUME - remaining - text.length, page: pageNumber, source });
      pages.push(text);
    }

    const text = pages.join("\n");
    if (!hasReadablePdfText(text)) throw new PdfError("pdfEmpty");
    // Render page pixels only. No embedded links, scripts, forms or remote viewer.
    async function render(number: number, cancel: AbortSignal) {
      const page = await doc.getPage(number);
      cancel.throwIfAborted();
      const { width, height } = page.getViewport({ scale: 1 });
      const scale = Math.min(1600 / width, 2600 / height);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const renderTask = page.render({ canvas, viewport });
      const stop = () => renderTask.cancel();
      cancel.addEventListener("abort", stop);
      try {
        await renderTask.promise;
        return canvas;
      } finally {
        cancel.removeEventListener("abort", stop);
      }
    }

    // Validate the preview before replacing the current document.
    const first = await render(1, signal);
    return {
      name: file.name, text, first, render, dispose, count: doc.numPages,
      pageAt: (offset: number) => ranges.findLast(range => range.start <= offset)?.page ?? 1,
      boxesFor(start: number, end: number) {
        const range = ranges.findLast(entry => entry.start <= start);
        return range ? passageBoxes(range.source, start - range.start, end - range.start) : [];
      },
    };
  }

  try {
    const result = await Promise.race([extract(), cancelled]);
    fail.abort();
    return result;
  } catch (error) {
    dispose();
    if (mapError) throw mapError;
    throw error;
  }
}
