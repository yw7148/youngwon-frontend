import { MAX_RESUME } from "./analysis";
import { isReadablePdfText, joinPdfText } from "./pdf-text";

export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 15;

export class PdfError extends Error {
  constructor(readonly code: "pdfType" | "pdfSize" | "pdfPages" | "pdfEmpty" | "pdfLong" | "pdfUnreadable") {
    super(code);
  }
}

export async function readPdf(file: File, signal: AbortSignal) {
  if (!file.name.toLowerCase().endsWith(".pdf")) throw new PdfError("pdfType");
  if (file.size > MAX_PDF_BYTES) throw new PdfError("pdfSize");
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes("%PDF-")) throw new PdfError("pdfType");

  // The same static table is loaded for every PDF. A PDF cannot ask us to fetch a named map.
  const [{ getDocument, PDFWorker, VerbosityLevel }, maps] = await Promise.all([
    import("pdfjs-dist"),
    fetch("/hiro-korean-cmaps.json", { signal, credentials: "omit" }).then(async (response) => {
      if (!response.ok) throw new PdfError("pdfUnreadable");
      return new Map<string, string>(Object.entries(await response.json()));
    }),
  ]);
  signal.throwIfAborted();

  let mapMissing = false;
  class LocalCMapReader {
    async fetch({ name }: { name: string }) {
      const value = maps.get(name);
      if (!value) {
        mapMissing = true;
        throw new PdfError("pdfUnreadable");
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

  async function extract() {
    const doc = await task.promise;
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfError("pdfPages");

    const pages: string[] = [];
    let remaining = MAX_RESUME;
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      if (mapMissing) throw new PdfError("pdfUnreadable");
      const text = joinPdfText(content.items, MAX_RESUME + MAX_PDF_PAGES);
      if (text === null) throw new PdfError("pdfLong");
      if (!text) continue;
      remaining -= text.length + (pages.length ? 1 : 0);
      if (remaining < 0) throw new PdfError("pdfLong");
      if (!isReadablePdfText(text)) throw new PdfError("pdfUnreadable");
      pages.push(text);
    }

    if (!pages.length) throw new PdfError("pdfEmpty");
    return pages.join("\n");
  }

  try {
    return await Promise.race([extract(), cancelled]);
  } catch (error) {
    if (mapMissing) throw new PdfError("pdfUnreadable");
    throw error;
  } finally {
    fail.abort();
    // Terminate even when the worker is still parsing a page.
    void task.destroy().catch(() => {});
    worker.destroy();
    port.terminate();
  }
}
