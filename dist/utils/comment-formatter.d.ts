import type { BacklogChange } from "../types.js";
/** Text and field changes of an issue or pull request comment. Status changes often have no text at all. */
export declare function formatCommentBody(comment: {
    content: string | null;
    changeLog: BacklogChange[] | null;
}): string;
//# sourceMappingURL=comment-formatter.d.ts.map