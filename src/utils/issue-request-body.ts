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
  custom_fields?: Array<{ id: number; value?: unknown }>;
}

type SimpleField = Exclude<keyof IssueFieldsInput, "custom_fields">;

/**
 * Maps every input to its API parameter and preview label. The request and the preview are both
 * built from this table, so a field cannot be sent without also showing up in the preview.
 */
const FIELDS: Record<SimpleField, { param: string; label: string }> = {
  summary: { param: "summary", label: "Summary" },
  description: { param: "description", label: "Description" },
  status_id: { param: "statusId", label: "Status" },
  resolution_id: { param: "resolutionId", label: "Resolution" },
  assignee_id: { param: "assigneeId", label: "Assignee" },
  issue_type_id: { param: "issueTypeId", label: "Issue Type" },
  priority_id: { param: "priorityId", label: "Priority" },
  parent_issue_id: { param: "parentIssueId", label: "Parent Issue" },
  category_id: { param: "categoryId", label: "Categories" },
  version_id: { param: "versionId", label: "Versions" },
  milestone_id: { param: "milestoneId", label: "Milestones" },
  start_date: { param: "startDate", label: "Start Date" },
  due_date: { param: "dueDate", label: "Due Date" },
  estimated_hours: { param: "estimatedHours", label: "Estimated Hours" },
  actual_hours: { param: "actualHours", label: "Actual Hours" },
  attachment_id: { param: "attachmentId", label: "New Attachments" },
  notified_user_id: { param: "notifiedUserId", label: "Notified Users" },
  comment: { param: "comment", label: "Comment" },
};

const FIELD_NAMES = Object.keys(FIELDS) as SimpleField[];

/** These only add something to the issue, so an empty list means "nothing to add", not "clear". */
const ADD_ONLY_FIELDS = new Set<SimpleField>(["attachment_id", "notified_user_id"]);

export function toArray(value: number | number[] | undefined): number[] | undefined {
  if (value === undefined) return undefined;
  return Array.isArray(value) ? value : [value];
}

/** Accepts plain values as well as the { id, name } items the model sees when it reads an issue. */
function toCustomFieldItem(fieldId: number, item: unknown): string | number | boolean {
  if (typeof item === "string" || typeof item === "number" || typeof item === "boolean") return item;
  if (typeof item === "object" && item !== null && "id" in item) {
    if (typeof item.id === "string" || typeof item.id === "number") return item.id;
  }
  throw new Error(
    `Custom field ${fieldId}: unsupported value ${JSON.stringify(item)}. ` +
      `Pass text, a number, a YYYY-MM-DD date, a list item ID, an array of item IDs, or null to clear.`
  );
}

function toCustomFieldValue(fieldId: number, value: unknown): unknown {
  if (value === null || (Array.isArray(value) && value.length === 0)) return null;
  return Array.isArray(value)
    ? value.map((item) => toCustomFieldItem(fieldId, item))
    : toCustomFieldItem(fieldId, value);
}

/** Values to send, keyed by input name, with single IDs normalized to lists. */
function readSimpleFields(input: IssueFieldsInput): Array<[SimpleField, unknown]> {
  return FIELD_NAMES.flatMap((name): Array<[SimpleField, unknown]> => {
    const value = ADD_ONLY_FIELDS.has(name) ? toArray(input[name] as number | number[] | undefined) : input[name];
    if (value === undefined) return [];
    if (ADD_ONLY_FIELDS.has(name) && (value as number[]).length === 0) return [];
    return [[name, value]];
  });
}

export function buildIssueBody(input: IssueFieldsInput): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const [name, value] of readSimpleFields(input)) {
    body[FIELDS[name].param] = value;
  }
  for (const field of input.custom_fields ?? []) {
    body[`customField_${field.id}`] = toCustomFieldValue(field.id, field.value);
  }
  return body;
}

function describeValue(name: SimpleField, value: unknown): string {
  if (name === "description") return "(updated)";
  if (value === null || (Array.isArray(value) && value.length === 0)) {
    return name === "assignee_id" ? "Unassigned" : "(cleared)";
  }
  if (Array.isArray(value)) return `ids: ${value.join(", ")}`;
  if (name.endsWith("_id")) return `id: ${value}`;
  return typeof value === "string" ? `"${value}"` : String(value);
}

/** Preview lines for exactly the values that buildIssueBody would send. */
export function describeIssueChanges(input: IssueFieldsInput): string[] {
  const lines = readSimpleFields(input).map(
    ([name, value]) => `- **${FIELDS[name].label}** → ${describeValue(name, value)}`
  );
  for (const field of input.custom_fields ?? []) {
    const value = toCustomFieldValue(field.id, field.value);
    const text = value === null ? "(cleared)" : Array.isArray(value) ? value.join(", ") : String(value);
    lines.push(`- **Custom Field id:${field.id}** → ${text}`);
  }
  return lines;
}
