/** Cuts long text at a line break and tells the caller how to get the rest. */
export declare function truncateIfNeeded(text: string, hint: string): string;
/**
 * Serializes API data as JSON that always parses. In a list that is too long, long texts are shortened,
 * then the leading items that fit are kept and the result reports how many were left out.
 */
export declare function jsonOutput(data: unknown, hint?: string): string;
/** Successful tool result; optional parts such as warnings are skipped when undefined. */
export declare function textResult(...parts: Array<string | undefined>): {
    content: {
        type: "text";
        text: string;
    }[];
};
/** Points to the next page of a list that Backlog pages by ID instead of offset. */
export declare function nextPageNotice(label: string, order: "asc" | "desc", lastId: number): string;
export declare const ID_PAGING_HINT = "Use a smaller 'count', or continue with 'max_id'.";
/** Single-line version of a text, for previews inside lists. */
export declare function shorten(text: string, maxLength: number): string;
export declare function formatSize(bytes: number): string;
/** The calendar day where this server runs, as YYYY-MM-DD. */
export declare function localDate(date?: Date): string;
export declare function formatDate(dateStr: string | null | undefined): string;
export declare function formatDateTime(dateStr: string | null | undefined): string;
//# sourceMappingURL=formatters.d.ts.map