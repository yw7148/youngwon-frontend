type TextItem = {
  str: string;
  dir: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL: boolean;
  fontName?: string;
};

export type PdfBox = { left: number; top: number; width: number; height: number };
type Run = { start: number; end: number; box: PdfBox | null };

function separatedBySpace(previous: TextItem, current: TextItem) {
  if (previous.dir !== "ltr" || current.dir !== "ltr") return false;
  if (/\s$/.test(previous.str) || /^\s/.test(current.str)) return false;

  const size = Math.min(previous.height, current.height);
  const gap = current.transform[4] - (previous.transform[4] + previous.width);
  return size > 0 && Math.abs(previous.transform[1]) < 0.01 && Math.abs(current.transform[1]) < 0.01
    && Math.abs(previous.transform[5] - current.transform[5]) < size * 0.25 && gap > size * 0.23;
}

export function indexPdfText(
  items: (TextItem | { type: string })[],
  limit: number,
  locate: (item: TextItem) => PdfBox | null,
) {
  let text = "";
  const runs: Run[] = [];
  let previous: TextItem | undefined;
  for (const item of items) {
    if (!("str" in item)) continue;
    // PDF.js emits actual spaces and may split a word into several glyph runs.
    if (item.str && previous && separatedBySpace(previous, item)) text += " ";
    if (item.str.trim()) {
      runs.push({ start: text.length, end: text.length + item.str.length, box: locate(item) });
    }
    text += item.str;
    if (item.hasEOL) {
      text += "\n";
      previous = undefined;
    } else if (item.str) {
      previous = item;
    }
    if (text.length > limit) return null;
  }
  const leading = text.length - text.trimStart().length;
  for (const run of runs) {
    run.start -= leading;
    run.end -= leading;
  }
  return { text: text.trim(), runs };
}

export function joinPdfText(items: (TextItem | { type: string })[], limit: number) {
  return indexPdfText(items, limit, () => null)?.text ?? null;
}

// PDF.js reports whole glyph runs, not per-character advances. Never guess a
// partial width across two sentences, missing text, or a second page.
export function passageBoxes(source: { text: string; runs: Run[] }, start: number, end: number) {
  const { text, runs } = source;
  if (start < 0 || end > text.length || start >= end) return [];
  const boxes: PdfBox[] = [];
  let covered = start;
  for (const run of runs) {
    if (run.end <= start || run.start >= end) continue;
    const { box } = run;
    if (!box || (run.start > covered && text.slice(covered, run.start).trim()) ||
      (run.start < start && text.slice(Math.max(0, run.start), start).trim()) ||
      (run.end > end && text.slice(end, run.end).trim())) return [];
    covered = Math.min(end, run.end);
    const last = boxes.at(-1);
    const gap = last && box.left - (last.left + last.width);
    if (last && gap !== undefined && Math.abs(last.top - box.top) < last.height * 0.3 &&
        Math.abs(last.height - box.height) < last.height * 0.35 && gap >= -0.003 && gap < 0.02) {
      last.width = Math.max(last.width, box.left + box.width - last.left);
      last.height = Math.max(last.height, box.top + box.height - last.top);
    } else {
      boxes.push({ ...box });
    }
  }
  return text.slice(covered, end).trim() ? [] : boxes;
}

export function hasDamagedPdfText(text: string) {
  return Array.from(text).some((character) => {
    if (character === "\t" || character === "\n" || character === "\r") return false;
    return /[\p{Cc}\p{Co}\uFFFD\uFFFE\uFFFF]/u.test(character);
  });
}

export function hasReadablePdfText(text: string) {
  return /[\p{L}\p{N}]/u.test(text);
}
