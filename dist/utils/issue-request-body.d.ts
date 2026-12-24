/** Issue fields accepted by the create and update tools. `null` or an empty list clears a field on update. */
export interface IssueFieldsInput {
    summary?: string;
    description?: string;
    status_id?: number;
    resolution_id?: number | null;
    assignee_id?: number | null;
    issue_type_id?: number;
    priority_id?: number;
    parent_issue_id?: number | null;
    category_id?: number[];
    version_id?: number[];
    milestone_id?: number[];
    start_date?: string | null;
    due_date?: string | null;
    estimated_hours?: number | null;
    actual_hours?: number | null;
    attachment_id?: number | number[];
    notified_user_id?: number | number[];
    comment?: string;
    custom_fields?: Array<{
        id: number;
        value?: unknown;
    }>;
}
export declare function toArray(value: number | number[] | undefined): number[] | undefined;
export declare function buildIssueBody(input: IssueFieldsInput): Record<string, unknown>;
/** Preview lines for exactly the values that buildIssueBody would send. */
export declare function describeIssueChanges(input: IssueFieldsInput): string[];
//# sourceMappingURL=issue-request-body.d.ts.map