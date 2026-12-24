import { z } from "zod";
/** Accepts a single number or an array, because the model often passes a single value. */
export declare const numOrArray: () => z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>]>>;
/** Backlog stores an impossible date such as 2026-02-30 as another day instead of rejecting it. */
export declare const dateSchema: () => z.ZodString;
/** Backlog ignores an unknown sort field and returns its default order without an error. */
export declare const issueSortSchema: () => z.ZodString;
export declare const attachmentIdSchema: () => z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>]>>;
export declare const notifiedUserIdSchema: () => z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>]>>;
export declare const customFieldsSchema: () => z.ZodOptional<z.ZodArray<z.ZodObject<{
    id: z.ZodNumber;
    value: z.ZodUnknown;
}, z.core.$strict>>>;
//# sourceMappingURL=issue-input-schemas.d.ts.map