import type { BacklogActivity } from "../types.js";
import { ACTIVITY_TYPE_LABELS } from "./activity-type-labels.js";
import { formatDateTime, shorten } from "./formatters.js";

/** Activities contain only the ID of a status. These four exist in every project. */
const BUILT_IN_STATUSES: Record<string, string> = {
  "1": "Open", "2": "In Progress", "3": "Resolved", "4": "Closed",
};

function describeSubject(activity: BacklogActivity): string {
  const { content, project } = activity;
  // Built from the project itself, because the caller may only know its numeric ID
  const reference = content.key_id
    ? `[${project.projectKey}-${content.key_id}]`
    : content.number
    ? `#${content.number}`
    : "";
  return [reference, content.summary ?? content.name].filter(Boolean).join(" ");
}

function describeChanges(activity: BacklogActivity): string[] {
  return (activity.content.changes ?? []).map(({ field, field_text, new_value }) => {
    const value = field === "status" ? BUILT_IN_STATUSES[new_value] ?? `status id ${new_value}` : new_value;
    // Resolutions are reported by ID only, so naming the field is all that can be said for certain
    return field === "resolution" ? "Resolution" : `${field_text ?? field} → ${value ? shorten(value, 60) : "—"}`;
  });
}

export function formatActivity(activity: BacklogActivity, options: { showUser: boolean }): string {
  const label = ACTIVITY_TYPE_LABELS[activity.type] ?? `Type ${activity.type}`;
  const subject = describeSubject(activity);
  const comment = activity.content.comment?.content;
  const changes = describeChanges(activity);

  const details = [
    options.showUser ? `**By**: ${activity.createdUser.name}` : undefined,
    `**At**: ${formatDateTime(activity.created)}`,
    `ID: ${activity.id}`,
  ];
  return [
    `### ${[label, subject].filter(Boolean).join(": ")}${comment ? ` — "${shorten(comment, 80)}"` : ""}`,
    changes.length > 0 ? `Changed: ${changes.join(", ")}` : undefined,
    details.filter(Boolean).join(" | "),
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}
