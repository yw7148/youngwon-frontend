import { MAX_RESUME } from "./analysis";
import { hasDamagedPdfText, hasReadablePdfText, joinPdfText } from "./pdf-text";

export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 15;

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

  const { getDocument, PDFWorker, VerbosityLevel } = await import("pdfjs-dist");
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

  async function extract() {
    const doc = await task.promise;
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfError("pdfPages");

    const pages: string[] = [];
    let remaining = MAX_RESUME;
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      if (mapError) throw mapError;
      const text = joinPdfText(content.items, MAX_RESUME + MAX_PDF_PAGES);
      if (text === null) throw new PdfError("pdfLong");
      if (!text) continue;
      remaining -= text.length + (pages.length ? 1 : 0);
      if (remaining < 0) throw new PdfError("pdfLong");
      if (hasDamagedPdfText(text)) throw new PdfError("pdfUnreadable");
      pages.push(text);
    }

    const text = pages.join("\n");
    if (!hasReadablePdfText(text)) throw new PdfError("pdfEmpty");
    return text;
  }

  try {
    return await Promise.race([extract(), cancelled]);
  } catch (error) {
    if (mapError) throw mapError;
    throw error;
  } finally {
    fail.abort();
    // Terminate even when the worker is still parsing a page.
    void task.destroy().catch(() => {});
    worker.destroy();
    port.terminate();
  }
}
