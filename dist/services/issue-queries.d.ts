import type { BacklogIssue } from "../types.js";
export declare function resolveAssigneeId(assignee: "me" | "unassigned"): Promise<number>;
/**
 * Backlog cannot exclude a status, so ask for all others. Projects define their own statuses,
 * hence the lookup: a fixed list would silently miss issues in a custom status.
 */
export declare function getStatusIdsExceptClosed(projectKey?: string): Promise<number[]>;
/** Loads every matching issue, newest first, up to a limit that keeps the report within the rate limit. */
export declare function fetchIssuesForReport(filters: Record<string, unknown>): Promise<{
    issues: BacklogIssue[];
    isComplete: boolean;
}>;
//# sourceMappingURL=issue-queries.d.ts.map