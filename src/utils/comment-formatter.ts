import type { BacklogChange } from "../types.js";
import { shorten } from "./formatters.js";

const MAX_VALUE_LENGTH = 100;

/** Change logs use Backlog's internal names, which differ from the names used everywhere else. */
const FIELD_LABELS: Record<string, string> = {
  assigner: "assignee",
  component: "category",
  limitDate: "dueDate",
};

/** One line per changed field. Values are shortened because a description change contains the full text twice. */
function formatChangeLog(changeLog: BacklogChange[] | null | undefined): string[] {
  return (changeLog ?? [])
    .filter((change) => change.originalValue || change.newValue)
    .map((change) => {
      const before = shorten(change.originalValue || "—", MAX_VALUE_LENGTH);
      const after = shorten(change.newValue || "—", MAX_VALUE_LENGTH);
      return `- **${FIELD_LABELS[change.field] ?? change.field}**: ${before} → ${after}`;
    });
}

/** Text and field changes of an issue or pull request comment. Status changes often have no text at all. */
export function formatCommentBody(comment: {
  content: string | null;
  changeLog: BacklogChange[] | null;
}): string {
  const parts = [comment.content, formatChangeLog(comment.changeLog).join("\n")].filter(Boolean);
  return parts.length > 0 ? parts.join("\n\n") : "*(no content)*";
}
