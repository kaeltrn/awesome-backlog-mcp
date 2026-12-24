import { z } from "zod";
/*
 * Everything here is a function on purpose. When two arguments of a tool share one schema object, the
 * second one is published as a "$ref" to the first. Not every MCP client resolves it, and the model
 * then does not know which type to send.
 */
/** Accepts a single number or an array, because the model often passes a single value. */
export const numOrArray = () => z
    .union([z.number().int().positive(), z.array(z.number().int().positive())])
    .optional();
/** Backlog stores an impossible date such as 2026-02-30 as another day instead of rejecting it. */
export const dateSchema = () => z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
    .refine((date) => {
    const parsed = new Date(`${date}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}, "This date does not exist in the calendar");
/** Backlog ignores an unknown sort field and returns its default order without an error. */
export const issueSortSchema = () => z
    .string()
    .regex(/^(issueType|category|version|milestone|summary|status|priority|attachment|sharedFile|created|createdUser|updated|updatedUser|assignee|startDate|dueDate|estimatedHours|actualHours|childIssue|customField_\d+)$/, "Unknown sort field. Common ones: created, updated, dueDate, startDate, status, priority, assignee");
export const attachmentIdSchema = () => numOrArray().describe("ID(s) returned by backlog_upload_attachment, to attach those files. Each ID can be used only once.");
export const notifiedUserIdSchema = () => numOrArray().describe("User ID(s) to notify");
export const customFieldsSchema = () => z
    .array(z.strictObject({
    id: z.number().int().positive().describe("Custom field ID"),
    value: z
        .unknown()
        .describe("Text, number, YYYY-MM-DD date, or list item ID. Multi-select fields take an array of item IDs. null clears the field."),
}))
    .optional();
//# sourceMappingURL=issue-input-schemas.js.map