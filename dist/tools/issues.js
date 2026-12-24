import { AxiosError } from "axios";
import { z } from "zod";
import { apiDelete, apiGet, apiPatch, apiPath, apiPost } from "../services/backlog-client.js";
import { getStatusIdsExceptClosed, resolveAssigneeId } from "../services/issue-queries.js";
import { apiErrorResult, errorResult, handleApiError } from "../utils/error-handler.js";
import { jsonOutput, textResult, truncateIfNeeded } from "../utils/formatters.js";
import { formatIssue, formatIssueDetails, formatIssueListItem } from "../utils/issue-formatter.js";
import { attachmentIdSchema, customFieldsSchema, dateSchema, issueSortSchema, notifiedUserIdSchema, numOrArray, } from "../utils/issue-input-schemas.js";
import { warnAboutIgnoredIssueValues } from "../utils/ignored-value-warning.js";
import { buildIssueBody, describeIssueChanges, toArray } from "../utils/issue-request-body.js";
import { windowJsonField } from "../utils/long-text-window.js";
import { ResponseFormat } from "../types.js";
const SEARCH_PAGING_HINT = "Use a smaller 'limit', or continue with 'offset'.";
/** Backlog updates its keyword index with a delay; an empty result must not lead to a duplicate issue. */
const KEYWORD_DELAY_NOTE = "Note: issues created in the last minute may be missing here. Search without 'keyword' to include them.";
export function registerIssueTools(server) {
    server.registerTool("backlog_search_issues", {
        title: "Search Backlog Issues",
        description: `Search, filter, and list issues. Supports rich filtering. Can also return just a count.

Args:
  - project_key (optional): Filter by project key string, e.g. "MYPROJ". The key is resolved to a project ID automatically.
  - status_id (optional): Filter by status ID — single number (e.g. 1) or array (e.g. [1,2]). Use backlog_get_project_config to get IDs.
  - exclude_closed (optional): true to leave out closed issues. Works with custom statuses, so no status IDs are needed.
  - assignee (optional): "me" (owner of the API key) or "unassigned"
  - assignee_id (optional): Filter by assignee user ID — single number or array.
  - issue_type_id (optional): Filter by issue type ID — single number or array. Use backlog_get_project_config to get IDs.
  - milestone_id (optional): Filter by milestone ID — single number or array. Use backlog_get_project_config to get IDs.
  - keyword (optional): Full-text search keyword. New issues can take about a minute to show up in keyword searches.
  - updated_since (optional): Only issues updated on or after this date (YYYY-MM-DD)
  - updated_until (optional): Only issues updated on or before this date (YYYY-MM-DD)
  - due_date_since (optional): Only issues with due date on or after this date (YYYY-MM-DD)
  - due_date_until (optional): Only issues with due date on or before this date (YYYY-MM-DD)
  - count_only (optional): If true, returns only the count of matching issues
  - limit (optional): Max results (1-100, default 20)
  - offset (optional): Pagination offset (default 0)
  - sort (optional): Sort field — "created", "updated", "dueDate", "startDate", "status", "priority", "assignee"
  - order (optional): "asc" or "desc" (default "desc")
  - response_format: 'markdown' (default) or 'json'`,
        inputSchema: z.strictObject({
            project_key: z
                .string()
                .optional()
                .describe("Project key string (e.g., 'MYPROJ'). Auto-resolved to project ID."),
            status_id: numOrArray().describe("Filter by status ID(s). Pass a single number (e.g. 1) or array (e.g. [1,2]). Use backlog_get_project_config to get valid IDs."),
            exclude_closed: z
                .boolean()
                .optional()
                .describe("If true, leaves out issues with status Closed. Cannot be combined with status_id."),
            assignee: z
                .enum(["me", "unassigned"])
                .optional()
                .describe("'me' = owner of the API key, 'unassigned' = issues without an assignee"),
            assignee_id: numOrArray().describe("Filter by assignee user ID(s). Pass a single number or array."),
            issue_type_id: numOrArray().describe("Filter by issue type ID(s). Pass a single number or array. Use backlog_get_project_config to get valid IDs."),
            milestone_id: numOrArray().describe("Filter by milestone ID(s). Pass a single number or array. Use backlog_get_project_config to get valid IDs."),
            keyword: z.string().optional().describe("Full-text search keyword"),
            updated_since: dateSchema()
                .optional()
                .describe("Only issues updated on or after this date (YYYY-MM-DD)"),
            updated_until: dateSchema()
                .optional()
                .describe("Only issues updated on or before this date (YYYY-MM-DD)"),
            due_date_since: dateSchema()
                .optional()
                .describe("Only issues with due date on or after this date (YYYY-MM-DD)"),
            due_date_until: dateSchema()
                .optional()
                .describe("Only issues with due date on or before this date (YYYY-MM-DD)"),
            count_only: z
                .boolean()
                .optional()
                .describe("If true, returns only the count of matching issues"),
            limit: z
                .number()
                .int()
                .min(1)
                .max(100)
                .default(20)
                .describe("Max results to return (1-100, default 20)"),
            offset: z
                .number()
                .int()
                .min(0)
                .default(0)
                .describe("Pagination offset (default 0)"),
            sort: issueSortSchema()
                .optional()
                .describe("Sort field: 'created', 'updated', 'dueDate', 'startDate', 'status', 'priority', 'assignee'"),
            order: z
                .enum(["asc", "desc"])
                .default("desc")
                .describe("Sort order: 'asc' or 'desc' (default 'desc')"),
            response_format: z
                .nativeEnum(ResponseFormat)
                .default(ResponseFormat.MARKDOWN)
                .describe("Output format: 'markdown' or 'json'"),
        }),
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
    }, async ({ project_key, status_id, exclude_closed, assignee, assignee_id, issue_type_id, milestone_id, keyword, updated_since, updated_until, due_date_since, due_date_until, count_only, limit, offset, sort, order, response_format, }) => {
        try {
            if (exclude_closed && status_id !== undefined) {
                return errorResult("Error: Use either exclude_closed or status_id, not both.");
            }
            const params = { count: limit, offset, order };
            const statusIds = exclude_closed ? await getStatusIdsExceptClosed(project_key) : toArray(status_id);
            const assigneeIds = [
                ...(toArray(assignee_id) ?? []),
                ...(assignee ? [await resolveAssigneeId(assignee)] : []),
            ];
            // Resolve project key → numeric project ID (Backlog issues API only accepts projectId[])
            if (project_key) {
                const project = await apiGet(apiPath `/projects/${project_key}`);
                params["projectId[0]"] = project.id;
            }
            // Normalize single value or array → indexed params (e.g. statusId[0], statusId[1])
            statusIds?.forEach((id, i) => { params[`statusId[${i}]`] = id; });
            assigneeIds.forEach((id, i) => { params[`assigneeId[${i}]`] = id; });
            toArray(issue_type_id)?.forEach((id, i) => { params[`issueTypeId[${i}]`] = id; });
            toArray(milestone_id)?.forEach((id, i) => { params[`milestoneId[${i}]`] = id; });
            if (keyword)
                params["keyword"] = keyword;
            if (sort)
                params["sort"] = sort;
            if (updated_since)
                params["updatedSince"] = updated_since;
            if (updated_until)
                params["updatedUntil"] = updated_until;
            if (due_date_since)
                params["dueDateSince"] = due_date_since;
            if (due_date_until)
                params["dueDateUntil"] = due_date_until;
            if (count_only) {
                const result = await apiGet("/issues/count", params);
                return textResult(`**Issue count**: ${result.count}`, keyword ? KEYWORD_DELAY_NOTE : undefined);
            }
            const issues = await apiGet("/issues", params);
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(issues, SEARCH_PAGING_HINT) }] };
            }
            if (issues.length === 0) {
                return textResult("No issues found matching your criteria.", keyword ? KEYWORD_DELAY_NOTE : undefined);
            }
            const lines = [`# Issues (${issues.length} returned, offset: ${offset})`, ""];
            for (const issue of issues) {
                lines.push(formatIssueListItem(issue), "");
            }
            if (issues.length === limit) {
                lines.push(`> Use offset: ${offset + limit} to see more results.`);
            }
            return {
                content: [{ type: "text", text: truncateIfNeeded(lines.join("\n"), SEARCH_PAGING_HINT) }],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_get_issue", {
        title: "Get Backlog Issue",
        description: `Returns full details of a single issue including description, status, assignee, parent issue, hours, custom fields, and attachments.

Args:
  - issue_key (required): Issue ID (number) or issue key (e.g., "MYPROJ-123", "ATMA_MYKOMON-456")
  - description_offset (optional): Start position for reading the rest of a very long description
  - response_format: 'markdown' (default) or 'json'

Returns: Full issue with all fields including customFields array`,
        inputSchema: z.strictObject({
            issue_key: z
                .string()
                .min(1)
                .describe("Issue ID (number) or key (e.g., 'MYPROJ-123', 'ATMA_MYKOMON-456')"),
            description_offset: z
                .number()
                .int()
                .min(0)
                .default(0)
                .describe("Character position to continue reading a long description from (default 0)"),
            response_format: z
                .nativeEnum(ResponseFormat)
                .default(ResponseFormat.MARKDOWN)
                .describe("Output format: 'markdown' or 'json'"),
        }),
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
    }, async ({ issue_key, description_offset, response_format }) => {
        try {
            const issue = await apiGet(apiPath `/issues/${issue_key}`);
            if (response_format === ResponseFormat.JSON) {
                const data = windowJsonField(issue, "description", description_offset);
                return { content: [{ type: "text", text: jsonOutput(data) }] };
            }
            return {
                content: [
                    {
                        type: "text",
                        text: truncateIfNeeded(formatIssue(issue, description_offset), "Continue with 'description_offset'."),
                    },
                ],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_create_issue", {
        title: "Create Backlog Issue",
        description: `Creates a new issue in a Backlog project.

IMPORTANT: Call backlog_get_project_config first to get valid projectId, issueTypeId, statusId, priorityId, categoryId, versionId, and customField IDs.

Args:
  - project_id (required): Numeric project ID
  - summary (required): Issue title/summary
  - issue_type_id (required): Issue type ID (from backlog_get_project_config)
  - priority_id (required): Priority ID (from backlog_get_project_config)
  - description (optional): Issue body/description
  - status_id (optional): Status ID (from backlog_get_project_config)
  - assignee_id (optional): Assignee user ID
  - parent_issue_id (optional): Numeric ID of the parent issue, to create a subtask
  - category_id (optional): Category ID(s) array
  - version_id (optional): Version ID(s) array
  - milestone_id (optional): Milestone ID(s) array
  - start_date (optional): Start date in "YYYY-MM-DD" format
  - due_date (optional): Due date in "YYYY-MM-DD" format
  - estimated_hours (optional): Estimated hours
  - custom_fields (optional): Array of { id, value } for custom fields
  - attachment_id (optional): ID(s) from backlog_upload_attachment
  - notified_user_id (optional): User ID(s) to notify
  - response_format: 'markdown' (default) or 'json'`,
        inputSchema: z.strictObject({
            project_id: z.number().int().positive().describe("Numeric project ID"),
            summary: z.string().min(1).describe("Issue title/summary"),
            issue_type_id: z
                .number()
                .int()
                .positive()
                .describe("Issue type ID (from backlog_get_project_config)"),
            priority_id: z
                .number()
                .int()
                .positive()
                .describe("Priority ID (from backlog_get_project_config)"),
            description: z.string().optional().describe("Issue description/body"),
            status_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Status ID (from backlog_get_project_config). Set right after creation, because Backlog always creates issues in the default status."),
            assignee_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Assignee user ID"),
            parent_issue_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Numeric ID (not key) of the parent issue, to create a subtask"),
            category_id: z
                .array(z.number().int().positive())
                .optional()
                .describe("Category ID(s)"),
            version_id: z
                .array(z.number().int().positive())
                .optional()
                .describe("Version ID(s)"),
            milestone_id: z
                .array(z.number().int().positive())
                .optional()
                .describe("Milestone ID(s)"),
            start_date: dateSchema()
                .optional()
                .describe("Start date in YYYY-MM-DD format"),
            due_date: dateSchema()
                .optional()
                .describe("Due date in YYYY-MM-DD format"),
            estimated_hours: z
                .number()
                .positive()
                .optional()
                .describe("Estimated hours"),
            custom_fields: customFieldsSchema().describe("Custom field values: [{ id, value }]. Use backlog_get_project_config to get valid field IDs and list options."),
            attachment_id: attachmentIdSchema(),
            notified_user_id: notifiedUserIdSchema(),
            response_format: z
                .nativeEnum(ResponseFormat)
                .default(ResponseFormat.MARKDOWN)
                .describe("Output format: 'markdown' or 'json'"),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: true,
        },
    }, async ({ project_id, status_id, response_format, ...fields }) => {
        try {
            // On create an empty list simply means "none"; only an update needs it to clear a field
            const body = Object.fromEntries(Object.entries(buildIssueBody(fields)).filter(([, value]) => !Array.isArray(value) || value.length > 0));
            let issue = await apiPost("/issues", { projectId: project_id, ...body });
            // The create endpoint has no status parameter, so another status needs a follow-up update.
            // The issue exists by now: a failure here must not look like a failed create, or it gets created twice.
            let statusWarning;
            if (status_id !== undefined && issue.status.id !== status_id) {
                try {
                    issue = await apiPatch(apiPath `/issues/${issue.issueKey}`, { statusId: status_id });
                }
                catch (error) {
                    statusWarning =
                        `WARNING: ${issue.issueKey} was created, but its status could not be set to id ${status_id}. ` +
                            `Do not create it again. ${handleApiError(error)}`;
                }
            }
            const text = response_format === ResponseFormat.JSON
                ? jsonOutput(windowJsonField(issue, "description", 0))
                : `# Issue Created\n\n${formatIssue(issue)}`;
            return textResult(text, warnAboutIgnoredIssueValues(fields, issue), statusWarning);
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_update_issue", {
        title: "Update Backlog Issue",
        description: `Updates an existing issue. Only provide fields you want to change.

WORKFLOW FOR STATUS CHANGES — ALWAYS follow these steps when changing status_id:
  1. Call with preview: true first → shows current values and proposed changes
  2. Present the preview to the user and ask them to confirm:
     - Is the assignee correct? (or who should it be assigned to?)
     - Any other fields to update? (comment, resolution, due date, etc.)
  3. Once confirmed, call again with preview: false (or omit preview) to apply

IMPORTANT: Call backlog_get_project_config first to get valid status IDs, issue type IDs, etc.

Args:
  - issue_key (required): Issue ID or key (e.g., "MYPROJ-123")
  - preview (optional): If true, shows current state + proposed changes WITHOUT applying. Use this before any status change to confirm with user. Default: false.
  - summary (optional): New title
  - description (optional): New description
  - status_id (optional): New status ID (from backlog_get_project_config)
  - assignee_id (optional): New assignee user ID. Pass null to unassign.
  - issue_type_id (optional): New issue type ID
  - priority_id (optional): New priority ID
  - resolution_id (optional): Resolution ID (use when closing/resolving an issue; 0 = Fixed). Pass null to clear.
  - parent_issue_id (optional): Numeric ID of the new parent issue. Pass null to detach.
  - category_id (optional): Category ID(s), replacing the current ones. Pass [] to clear.
  - version_id (optional): Version ID(s), replacing the current ones. Pass [] to clear.
  - milestone_id (optional): Milestone ID(s), replacing the current ones. Pass [] to clear.
  - start_date (optional): New start date in "YYYY-MM-DD". Pass null to clear.
  - due_date (optional): New due date in "YYYY-MM-DD". Pass null to clear.
  - estimated_hours (optional): New estimated hours. Pass null to clear.
  - actual_hours (optional): Actual hours spent. Pass null to clear.
  - custom_fields (optional): Array of { id, value } for custom fields to update
  - attachment_id (optional): ID(s) from backlog_upload_attachment to add to the issue
  - notified_user_id (optional): User ID(s) to notify about this update
  - comment (optional): Comment to add with this update
  - response_format: 'markdown' (default) or 'json'`,
        inputSchema: z.strictObject({
            issue_key: z
                .string()
                .min(1)
                .describe("Issue ID (number) or key (e.g., 'MYPROJ-123', 'ATMA_MYKOMON-456')"),
            preview: z
                .boolean()
                .default(false)
                .describe("If true, fetches current issue and shows a before/after diff WITHOUT applying changes. " +
                "ALWAYS set preview: true when changing status_id so user can confirm assignee and other fields first."),
            summary: z.string().optional().describe("New issue title"),
            description: z.string().optional().describe("New description"),
            status_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("New status ID (from backlog_get_project_config)"),
            assignee_id: z
                .number()
                .int()
                .nullable()
                .optional()
                .describe("New assignee user ID. Pass null to unassign."),
            issue_type_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("New issue type ID"),
            priority_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("New priority ID"),
            resolution_id: z
                .number()
                .int()
                .min(0) // Backlog's "Fixed" resolution has ID 0
                .nullable()
                .optional()
                .describe("Resolution ID (use when closing/resolving an issue; 0 = Fixed). Pass null to clear."),
            parent_issue_id: z
                .number()
                .int()
                .positive()
                .nullable()
                .optional()
                .describe("Numeric ID (not key) of the new parent issue. Pass null to detach."),
            category_id: z
                .array(z.number().int().positive())
                .optional()
                .describe("New category ID(s). Pass [] to clear."),
            version_id: z
                .array(z.number().int().positive())
                .optional()
                .describe("New version ID(s). Pass [] to clear."),
            milestone_id: z
                .array(z.number().int().positive())
                .optional()
                .describe("New milestone ID(s). Pass [] to clear."),
            start_date: dateSchema()
                .nullable()
                .optional()
                .describe("New start date in YYYY-MM-DD format. Pass null to clear."),
            due_date: dateSchema()
                .nullable()
                .optional()
                .describe("New due date in YYYY-MM-DD format. Pass null to clear."),
            estimated_hours: z
                .number()
                .positive()
                .nullable()
                .optional()
                .describe("New estimated hours. Pass null to clear."),
            actual_hours: z
                .number()
                .min(0)
                .nullable()
                .optional()
                .describe("Actual hours spent. Pass null to clear."),
            custom_fields: customFieldsSchema().describe("Custom field values to update: [{ id, value }]"),
            attachment_id: attachmentIdSchema(),
            notified_user_id: notifiedUserIdSchema(),
            comment: z
                .string()
                .optional()
                .describe("Comment to add alongside this update"),
            response_format: z
                .nativeEnum(ResponseFormat)
                .default(ResponseFormat.MARKDOWN)
                .describe("Output format: 'markdown' or 'json'"),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: true,
        },
    }, async ({ issue_key, preview, response_format, ...changes }) => {
        try {
            const path = apiPath `/issues/${issue_key}`;
            if (preview) {
                const current = await apiGet(path);
                const changeLines = describeIssueChanges(changes);
                const lines = [
                    `# Preview: Changes to [${current.issueKey}] ${current.summary}`,
                    "",
                    "> ⚠️ No changes applied yet. Confirm the details below, then call again with preview: false.",
                    "",
                    "## Current State",
                    ...formatIssueDetails(current),
                    "",
                    "## Proposed Changes",
                    ...(changeLines.length > 0 ? changeLines : ["*(no changes specified)*"]),
                ];
                lines.push("", "## Action Required", "Please confirm:", "1. Is the **assignee** correct? If not, specify who to assign to.", "2. Are there any other fields to update? (comment, resolution, due date, etc.)", "3. Once confirmed, call `backlog_update_issue` again with `preview: false` to apply.");
                return {
                    content: [{ type: "text", text: lines.join("\n") }],
                };
            }
            // The updated issue lists old and new files together, so count the old ones first
            const attachmentsBefore = changes.attachment_id === undefined ? 0 : (await apiGet(path)).attachments.length;
            const updated = await apiPatch(path, buildIssueBody(changes));
            const text = response_format === ResponseFormat.JSON
                ? jsonOutput(windowJsonField(updated, "description", 0))
                : `# Issue Updated\n\n${formatIssue(updated)}`;
            return textResult(text, warnAboutIgnoredIssueValues(changes, updated, attachmentsBefore));
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_delete_issue", {
        title: "Delete Backlog Issue",
        description: `Permanently deletes an issue. This action cannot be undone.

Args:
  - issue_key (required): Issue ID or key (e.g., "MYPROJ-123")

Returns: The deleted issue's key and summary as confirmation.`,
        inputSchema: z.strictObject({
            issue_key: z
                .string()
                .min(1)
                .describe("Issue ID (number) or key (e.g., 'MYPROJ-123', 'ATMA_MYKOMON-456')"),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: true,
        },
    }, async ({ issue_key }) => {
        try {
            const issue = await apiDelete(apiPath `/issues/${issue_key}`);
            return {
                content: [
                    {
                        type: "text",
                        text: `Deleted issue **${issue.issueKey}**: ${issue.summary}`,
                    },
                ],
            };
        }
        catch (error) {
            // Backlog refuses this without giving a reason
            if (error instanceof AxiosError && error.response?.status === 400) {
                return errorResult(`Error: ${issue_key} was not deleted. An issue that still has subtasks cannot be deleted; delete or detach them first.`);
            }
            return apiErrorResult(error);
        }
    });
}
//# sourceMappingURL=issues.js.map