import type { BacklogComment, BacklogIssue } from "../types.js";
import { type IssueFieldsInput } from "./issue-request-body.js";
export declare function warnAboutIgnoredIssueValues(input: IssueFieldsInput, saved: BacklogIssue, attachmentsBefore?: number): string | undefined;
export declare function warnAboutIgnoredCommentFiles(attachmentId: number | number[] | undefined, saved: BacklogComment): string | undefined;
//# sourceMappingURL=ignored-value-warning.d.ts.map