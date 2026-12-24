/**
 * Replaces a long text field with the part that fits into the response and adds where that part
 * sits in the full text, so the rest can be requested with an offset.
 */
export declare function windowJsonField<T extends object>(data: T, field: keyof T & string, offset: number): T;
/**
 * Markdown section for a long text. `usedLength` is the length of everything before it, so that this
 * part ends where the notice says it does instead of being cut again by the response limit.
 *
 * The notice names the reading tool, because create and update results show it too and must not be
 * repeated. It asks to read everything first, since writing back a single part would lose the rest.
 */
export declare function formatTextSection(heading: string, content: string, options: {
    offset: number;
    usedLength: number;
    readTool: string;
    offsetParam: string;
}): string;
//# sourceMappingURL=long-text-window.d.ts.map