type TextItem = {
  str: string;
  dir: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL: boolean;
};

function separatedBySpace(previous: TextItem, current: TextItem) {
  if (previous.dir !== "ltr" || current.dir !== "ltr") return false;
  if (/\s$/.test(previous.str) || /^\s/.test(current.str)) return false;

  const size = Math.min(previous.height, current.height);
  const gap = current.transform[4] - (previous.transform[4] + previous.width);
  return size > 0 && Math.abs(previous.transform[1]) < 0.01 && Math.abs(current.transform[1]) < 0.01
    && Math.abs(previous.transform[5] - current.transform[5]) < size * 0.25 && gap > size * 0.23;
}

export function joinPdfText(items: (TextItem | { type: string })[], limit: number) {
  let text = "";
  let previous: TextItem | undefined;
  for (const item of items) {
    if (!("str" in item)) continue;
    // PDF.js emits actual spaces and may split a word into several glyph runs.
    if (item.str && previous && separatedBySpace(previous, item)) text += " ";
    text += item.str;
    if (item.hasEOL) {
      text += "\n";
      previous = undefined;
    } else if (item.str) {
      previous = item;
    }
    if (text.length > limit) return null;
  }
  return text.trim();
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
