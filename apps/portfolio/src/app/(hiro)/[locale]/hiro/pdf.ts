import { MAX_RESUME } from "./analysis";

export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 15;

export class PdfError extends Error {
  constructor(readonly code: "pdfType" | "pdfSize" | "pdfPages" | "pdfEmpty" | "pdfLong") {
    super(code);
  }
}

export async function readPdf(file: File, signal: AbortSignal) {
  if (!file.name.toLowerCase().endsWith(".pdf")) throw new PdfError("pdfType");
  if (file.size > MAX_PDF_BYTES) throw new PdfError("pdfSize");
  const data = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes("%PDF-")) throw new PdfError("pdfType");

  const { getDocument, PDFWorker, VerbosityLevel } = await import("pdfjs-dist");
  signal.throwIfAborted();
  const port = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  const worker = PDFWorker.create({ port, verbosity: VerbosityLevel.ERRORS });
  const task = getDocument({ data, worker, isEvalSupported: false, useWasm: false, verbosity: VerbosityLevel.ERRORS });
  let removeAbortListener = () => {};
  let removeErrorListener = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    removeAbortListener = () => signal.removeEventListener("abort", abort);
    const fail = () => reject(new Error());
    port.addEventListener("error", fail, { once: true });
    removeErrorListener = () => port.removeEventListener("error", fail);
  });

  async function extract() {
    const doc = await task.promise;
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfError("pdfPages");

    let text = "";
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
        if (text.length > MAX_RESUME + MAX_PDF_PAGES) throw new PdfError("pdfLong");
      }
      if (pageNumber < doc.numPages) text += "\n";
    }

    const result = text.trim();
    if (result.length > MAX_RESUME) throw new PdfError("pdfLong");
    if (!result) throw new PdfError("pdfEmpty");
    return result;
  }

  try {
    return await Promise.race([extract(), cancelled]);
  } finally {
    removeAbortListener();
    removeErrorListener();
    // Terminate even when the worker is still parsing a page.
    void task.destroy().catch(() => {});
    worker.destroy();
    port.terminate();
  }
}
