import type { BacklogIssue, BacklogIssueCustomField } from "../types.js";
export declare function formatCustomFieldValue(field: BacklogIssueCustomField): string;
/** Every field of an issue except its title and description. */
export declare function formatIssueDetails(issue: BacklogIssue): string[];
/** Two lines per issue, with everything needed to sort, group or add up a list without opening each issue. */
export declare function formatIssueListItem(issue: BacklogIssue): string;
/** The description goes last so that a long one cannot push the other fields out of the response. */
export declare function formatIssue(issue: BacklogIssue, descriptionOffset?: number): string;
//# sourceMappingURL=issue-formatter.d.ts.map