import { CHARACTER_LIMIT } from "../constants.js";

/** Smallest part worth returning; guarantees progress even when other fields use up the response. */
const MIN_PART_LENGTH = 1000;

/** Room for the section heading and the notice about the remaining parts. */
const NOTICE_RESERVE = 400;

interface TextWindow {
  text: string;
  start: number;
  end: number;
  total: number;
  isPartial: boolean;
}

/** Cuts one part out of a text. Consecutive parts join back into the exact original. */
function getTextWindow(content: string, offset: number, maxLength: number): TextWindow {
  const start = Math.min(offset, content.length);
  let end = Math.min(start + maxLength, content.length);
  // Do not split an emoji (surrogate pair) between two parts
  if (end < content.length && /[\uD800-\uDBFF]/.test(content[end - 1])) end -= 1;
  return {
    text: content.slice(start, end),
    start,
    end,
    total: content.length,
    isPartial: start > 0 || end < content.length,
  };
}

/**
 * Replaces a long text field with the part that fits into the response and adds where that part
 * sits in the full text, so the rest can be requested with an offset.
 */
export function windowJsonField<T extends object>(data: T, field: keyof T & string, offset: number): T {
  const value = data[field];
  const content = typeof value === "string" ? value : "";
  // Quotes and line breaks grow when serialized, so measure the JSON instead of the text
  for (let maxLength = CHARACTER_LIMIT; ; maxLength = Math.floor(maxLength * 0.8)) {
    const { text, start, end, total, isPartial } = getTextWindow(content, offset, maxLength);
    const result = isPartial ? { ...data, [field]: text, [`${field}Range`]: { start, end, total } } : data;
    if (JSON.stringify(result).length <= CHARACTER_LIMIT || maxLength <= MIN_PART_LENGTH) return result;
  }
}

/**
 * Markdown section for a long text. `usedLength` is the length of everything before it, so that this
 * part ends where the notice says it does instead of being cut again by the response limit.
 *
 * The notice names the reading tool, because create and update results show it too and must not be
 * repeated. It asks to read everything first, since writing back a single part would lose the rest.
 */
export function formatTextSection(
  heading: string,
  content: string,
  options: { offset: number; usedLength: number; readTool: string; offsetParam: string }
): string {
  const available = CHARACTER_LIMIT - options.usedLength - NOTICE_RESERVE;
  const part = getTextWindow(content, options.offset, Math.max(available, MIN_PART_LENGTH));
  const lines = ["", `### ${heading}`, ""];

  if (part.isPartial) {
    const next =
      part.end < part.total
        ? `Call ${options.readTool} with ${options.offsetParam}: ${part.end} for the next part.`
        : "This is the last part.";
    lines.push(
      `> Characters ${part.start}-${part.end} of ${part.total}. ${next} ` +
        `Read every part before updating: an update replaces the whole text.`,
      ""
    );
  }
  return [...lines, part.text].join("\n");
}
