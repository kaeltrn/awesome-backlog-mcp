import { CHARACTER_LIMIT } from "../constants.js";

/** Room kept for the wrapper around a shortened JSON list. */
const JSON_WRAPPER_RESERVE = 500;

/** Longest text kept per field in a JSON list that is too long. */
const LIST_TEXT_LIMIT = 1000;

/** Cuts long text at a line break and tells the caller how to get the rest. */
export function truncateIfNeeded(text: string, hint: string): string {
  if (text.length <= CHARACTER_LIMIT) return text;
  const lineBreak = text.lastIndexOf("\n", CHARACTER_LIMIT);
  const end = lineBreak > CHARACTER_LIMIT * 0.8 ? lineBreak : CHARACTER_LIMIT;
  return (
    text.slice(0, end) +
    `\n\n[TRUNCATED: Response exceeded ${CHARACTER_LIMIT} characters. ${hint}]`
  );
}

/** Without this, one item with a very long description could fill a page alone and block paging. */
function shortenLongTexts(item: unknown): unknown {
  const text = JSON.stringify(item, (_key, value: unknown) =>
    typeof value === "string" && value.length > LIST_TEXT_LIMIT
      ? `${value.slice(0, LIST_TEXT_LIMIT)}… [${value.length - LIST_TEXT_LIMIT} more characters]`
      : value
  );
  return JSON.parse(text);
}

function takeLeadingItems(items: unknown[], budget: number): unknown[] {
  const kept: unknown[] = [];
  let used = 0;
  for (const item of items) {
    used += JSON.stringify(item).length + 1;
    if (used > budget) break;
    kept.push(item);
  }
  return kept;
}

/**
 * Serializes API data as JSON that always parses. In a list that is too long, long texts are shortened,
 * then the leading items that fit are kept and the result reports how many were left out.
 */
export function jsonOutput(data: unknown, hint = "Request less data, or use response_format 'markdown'."): string {
  const text = JSON.stringify(data);
  if (text.length <= CHARACTER_LIMIT) return text;

  if (Array.isArray(data)) {
    const items = takeLeadingItems(data.map(shortenLongTexts), CHARACTER_LIMIT - JSON_WRAPPER_RESERVE);
    if (items.length > 0) {
      const note = `Texts over ${LIST_TEXT_LIMIT} characters are shortened in this list. ${hint}`;
      return JSON.stringify({ truncated: true, returned: items.length, total: data.length, hint: note, items });
    }
  }
  return JSON.stringify({ truncated: true, hint, partial: text.slice(0, CHARACTER_LIMIT / 2) });
}

/** Successful tool result; optional parts such as warnings are skipped when undefined. */
export function textResult(...parts: Array<string | undefined>) {
  return {
    content: parts
      .filter((part) => part !== undefined)
      .map((part) => ({ type: "text" as const, text: part })),
  };
}

/** Points to the next page of a list that Backlog pages by ID instead of offset. */
export function nextPageNotice(label: string, order: "asc" | "desc", lastId: number): string {
  return order === "desc"
    ? `> To see older ${label}, use max_id: ${lastId}`
    : `> To see newer ${label}, use min_id: ${lastId}`;
}

export const ID_PAGING_HINT = "Use a smaller 'count', or continue with 'max_id'.";

/** Single-line version of a text, for previews inside lists. */
export function shorten(text: string, maxLength: number): string {
  const singleLine = text.replace(/\s+/g, " ").trim();
  return singleLine.length > maxLength ? `${singleLine.slice(0, maxLength)}…` : singleLine;
}

export function formatSize(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/** The calendar day where this server runs, as YYYY-MM-DD. */
export function localDate(date = new Date()): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  // Start/due dates are midnight UTC; local formatting would show the day before anywhere west of UTC
  const timeZone = dateStr.includes("T00:00:00") ? "UTC" : undefined;
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone,
  });
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
