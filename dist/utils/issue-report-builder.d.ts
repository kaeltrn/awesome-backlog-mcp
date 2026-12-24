import type { BacklogIssue } from "../types.js";
interface IssueTotals {
    name: string;
    open: number;
    overdue: number;
    closed: number;
    actualHours: number;
    estimatedHours: number;
}
interface OverdueIssue {
    issueKey: string;
    summary: string;
    assignee: string | null;
    status: string;
    dueDate: string;
}
export interface IssueReport {
    total: IssueTotals;
    dueWithin7Days: number;
    openWithoutAssignee: number;
    byStatus: Array<{
        name: string;
        issues: number;
    }>;
    byAssignee: IssueTotals[];
    byMilestone: IssueTotals[];
    overdue: OverdueIssue[];
}
/** `today` is passed in (YYYY-MM-DD) because "overdue" depends on the user's own calendar day. */
export declare function buildIssueReport(issues: BacklogIssue[], today: string): IssueReport;
export declare function formatIssueReport(report: IssueReport): string;
export {};
//# sourceMappingURL=issue-report-builder.d.ts.map