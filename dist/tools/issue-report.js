import { z } from "zod";
import { apiGet, apiPath } from "../services/backlog-client.js";
import { fetchIssuesForReport } from "../services/issue-queries.js";
import { apiErrorResult } from "../utils/error-handler.js";
import { jsonOutput, localDate, textResult, truncateIfNeeded } from "../utils/formatters.js";
import { dateSchema, numOrArray } from "../utils/issue-input-schemas.js";
import { buildIssueReport, formatIssueReport } from "../utils/issue-report-builder.js";
import { toArray } from "../utils/issue-request-body.js";
import { ResponseFormat } from "../types.js";
export function registerIssueReportTools(server) {
    server.registerTool("backlog_get_issue_report", {
        title: "Get Backlog Issue Report",
        description: `Returns totals for a project: issues by status, assignee and milestone, overdue issues, and hours spent and estimated.

Use this for weekly reports, workload and progress questions instead of listing all issues and counting them.

Args:
  - project_key (required): Project key (e.g., "MYPROJ") or numeric project ID
  - milestone_id (optional): Only issues in these milestones
  - updated_since (optional): Only issues updated on or after this date (YYYY-MM-DD)
  - updated_until (optional): Only issues updated on or before this date (YYYY-MM-DD)
  - response_format: 'markdown' (default) or 'json'`,
        inputSchema: z.strictObject({
            project_key: z
                .string()
                .describe("Project key (e.g., 'MYPROJ') or numeric project ID"),
            milestone_id: numOrArray().describe("Only issues in these milestones. Use backlog_get_project_config to get valid IDs."),
            updated_since: dateSchema()
                .optional()
                .describe("Only issues updated on or after this date (YYYY-MM-DD)"),
            updated_until: dateSchema()
                .optional()
                .describe("Only issues updated on or before this date (YYYY-MM-DD)"),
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
    }, async ({ project_key, milestone_id, updated_since, updated_until, response_format }) => {
        try {
            const project = await apiGet(apiPath `/projects/${project_key}`);
            const filters = { "projectId[0]": project.id };
            toArray(milestone_id)?.forEach((id, i) => { filters[`milestoneId[${i}]`] = id; });
            if (updated_since)
                filters["updatedSince"] = updated_since;
            if (updated_until)
                filters["updatedUntil"] = updated_until;
            const { issues, isComplete } = await fetchIssuesForReport(filters);
            const report = buildIssueReport(issues, localDate());
            const warning = isComplete
                ? undefined
                : `WARNING: Only the newest ${issues.length} issues were counted. Narrow the report with milestone_id or updated_since.`;
            if (response_format === ResponseFormat.JSON) {
                const { id, projectKey, name } = project;
                return textResult(jsonOutput({ project: { id, projectKey, name }, ...report }), warning);
            }
            const title = `# Issue report: ${project.name} [${project.projectKey}]`;
            return textResult(truncateIfNeeded(`${title}\n\n${formatIssueReport(report)}`, "Narrow the report with 'milestone_id' or 'updated_since'."), warning);
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
}
//# sourceMappingURL=issue-report.js.map