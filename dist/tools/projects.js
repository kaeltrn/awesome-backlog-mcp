import { z } from "zod";
import { apiGet, apiPath } from "../services/backlog-client.js";
import { ACTIVITY_TYPE_LABELS } from "../utils/activity-type-labels.js";
import { apiErrorResult, handleApiError } from "../utils/error-handler.js";
import { formatDateTime, ID_PAGING_HINT, jsonOutput, nextPageNotice, truncateIfNeeded, } from "../utils/formatters.js";
import { ResponseFormat, } from "../types.js";
const CUSTOM_FIELD_TYPE_LABELS = {
    1: "Text", 2: "Sentence", 3: "Number", 4: "Date",
    5: "Single list", 6: "Multiple list", 7: "Checkbox", 8: "Radio",
};
/** A section that fails (e.g. a feature the space's plan does not include) must not hide the others. */
async function loadSection(request) {
    try {
        return { items: await request };
    }
    catch (error) {
        return { items: [], error: handleApiError(error) };
    }
}
function formatSection(title, section, formatItem) {
    const lines = section.error ? [`*(not available — ${section.error})*`] : section.items.map(formatItem);
    return [`## ${title}`, ...lines, ""];
}
function formatCustomField(field) {
    const type = CUSTOM_FIELD_TYPE_LABELS[field.typeId] ?? `type ${field.typeId}`;
    return [
        `- **${field.name}** (id: ${field.id}, type: ${type}, required: ${field.required})`,
        ...(field.items ?? []).map((item) => `  - ${item.name} (id: ${item.id})`),
    ].join("\n");
}
export function registerProjectTools(server) {
    server.registerTool("backlog_get_projects", {
        title: "Get Backlog Projects",
        description: `Returns a list of accessible projects, or a single project by ID or key.

Use this to get project keys (e.g., "PROJ") needed for other tools.

Args:
  - project_key (optional): Project key string (e.g., "MYPROJ") or numeric ID. Omit to list all.
  - archived (optional): Filter by archived status (true/false). Only applies when listing all.
  - response_format: 'markdown' (default) or 'json'

Returns: id, projectKey, name, archived, textFormattingRule`,
        inputSchema: z.strictObject({
            project_key: z
                .string()
                .optional()
                .describe("Project key string (e.g. 'MYPROJ') or numeric ID. Omit to list all projects."),
            archived: z
                .boolean()
                .optional()
                .describe("Filter by archived status. Omit to return all projects."),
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
    }, async ({ project_key, archived, response_format }) => {
        try {
            if (project_key !== undefined) {
                const project = await apiGet(apiPath `/projects/${project_key}`);
                if (response_format === ResponseFormat.JSON) {
                    return { content: [{ type: "text", text: jsonOutput(project) }] };
                }
                const text = [
                    `# Project: ${project.name}`,
                    "",
                    `- **Key**: ${project.projectKey}`,
                    `- **ID**: ${project.id}`,
                    `- **Archived**: ${project.archived}`,
                    `- **Text Format**: ${project.textFormattingRule}`,
                    `- **Subtasking**: ${project.subtaskingEnabled}`,
                ].join("\n");
                return { content: [{ type: "text", text }] };
            }
            const params = {};
            if (archived !== undefined)
                params["archived"] = archived;
            const projects = await apiGet("/projects", params);
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(projects) }] };
            }
            const lines = [`# Projects (${projects.length})`, ""];
            for (const p of projects) {
                lines.push(`## ${p.name} [${p.projectKey}]`);
                lines.push(`- **ID**: ${p.id} | **Archived**: ${p.archived}`);
                lines.push("");
            }
            return {
                content: [
                    { type: "text", text: truncateIfNeeded(lines.join("\n"), "Pass 'project_key' to get one project.") },
                ],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_get_project_config", {
        title: "Get Backlog Project Configuration",
        description: `Returns all project configuration in one call: numeric project ID, text format, statuses, issue types, priorities, resolutions, categories, versions/milestones, and custom fields.

Use this to discover valid IDs before creating or updating issues.

Args:
  - project_key (required): Project key string (e.g., "MYPROJ") or numeric project ID
  - response_format: 'markdown' (default) or 'json'

Returns: { project, statuses, priorities, resolutions, issueTypes, categories, versions, customFields }
  - project includes: id (needed by backlog_create_issue), projectKey, name, textFormattingRule, subtaskingEnabled
  - customFields includes: id, name, typeId, required, items (for list-type fields)
  - unavailable: sections that could not be loaded, with the reason`,
        inputSchema: z.strictObject({
            project_key: z
                .string()
                .describe("Project key string (e.g., 'MYPROJ') or numeric project ID"),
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
    }, async ({ project_key, response_format }) => {
        try {
            const [project, statuses, priorities, resolutions, issueTypes, categories, versions, customFields] = await Promise.all([
                // Not wrapped: if the project itself fails, the key is wrong or not accessible
                apiGet(apiPath `/projects/${project_key}`),
                loadSection(apiGet(apiPath `/projects/${project_key}/statuses`)),
                loadSection(apiGet("/priorities")),
                loadSection(apiGet("/resolutions")),
                loadSection(apiGet(apiPath `/projects/${project_key}/issueTypes`)),
                loadSection(apiGet(apiPath `/projects/${project_key}/categories`)),
                loadSection(apiGet(apiPath `/projects/${project_key}/versions`)),
                loadSection(apiGet(apiPath `/projects/${project_key}/customFields`)),
            ]);
            if (response_format === ResponseFormat.JSON) {
                const { id, projectKey, name, textFormattingRule, subtaskingEnabled } = project;
                const sections = { statuses, priorities, resolutions, issueTypes, categories, versions, customFields };
                const failed = Object.entries(sections).filter(([, section]) => section.error);
                const config = {
                    project: { id, projectKey, name, textFormattingRule, subtaskingEnabled },
                    ...Object.fromEntries(Object.entries(sections).map(([key, section]) => [key, section.items])),
                    ...(failed.length > 0 && {
                        unavailable: Object.fromEntries(failed.map(([key, section]) => [key, section.error])),
                    }),
                };
                return { content: [{ type: "text", text: jsonOutput(config) }] };
            }
            const lines = [
                `# Project Config: ${project.name} [${project.projectKey}]`,
                "",
                `- **Project ID**: ${project.id}`,
                `- **Text Format**: ${project.textFormattingRule}`,
                `- **Subtasking**: ${project.subtaskingEnabled}`,
                "",
                ...formatSection("Statuses", statuses, (s) => `- **${s.name}** (id: ${s.id})`),
                ...formatSection("Issue Types", issueTypes, (t) => `- **${t.name}** (id: ${t.id})`),
                ...formatSection("Priorities", priorities, (p) => `- **${p.name}** (id: ${p.id})`),
                ...formatSection("Resolutions", resolutions, (r) => `- **${r.name}** (id: ${r.id})`),
                ...formatSection("Categories", categories, (c) => `- **${c.name}** (id: ${c.id})`),
                ...formatSection("Custom Fields", customFields, formatCustomField),
                // Last, because old projects collect enough milestones to push other sections out
                ...formatSection("Versions / Milestones", versions, (v) => `- **${v.name}** (id: ${v.id}) archived: ${v.archived}`),
            ];
            return {
                content: [
                    { type: "text", text: truncateIfNeeded(lines.join("\n"), "The remaining milestones are only visible in Backlog.") },
                ],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_get_project_activities", {
        title: "Get Backlog Project Activities",
        description: `Returns the recent activity log for a project — issues created/updated, comments, PRs, wiki changes, etc.

Useful for standup summaries, sprint retrospectives, and monitoring project health.

Activity type IDs:
  1=Issue created, 2=Issue updated, 3=Issue commented, 4=Issue deleted
  5=Wiki created, 6=Wiki updated, 7=Wiki deleted
  12=Git pushed, 13=Git repository created
  14=Issue bulk-updated, 15=Project joined, 16=Project left
  18=PR created, 19=PR updated, 20=PR commented, 21=PR deleted
  22=Milestone created, 23=Milestone updated, 24=Milestone deleted
  36=Document created, 39=Document updated, 40=Document commented
  47=Issues bulk-created, 50=Related issue added, 51=Related issue removed

Args:
  - project_key (required): Project key string (e.g., "MYPROJ") or numeric project ID
  - activity_type_id (optional): Filter by activity type ID(s) — single number or array
  - count (optional): Max results to return (1-100, default 20)
  - min_id (optional): Return activities with ID greater than this (pagination forward)
  - max_id (optional): Return activities with ID less than this (pagination backward)
  - order (optional): "asc" or "desc" (default "desc" = newest first)
  - response_format: 'markdown' (default) or 'json'`,
        inputSchema: z.strictObject({
            project_key: z
                .string()
                .describe("Project key string (e.g., 'MYPROJ') or numeric project ID"),
            activity_type_id: z
                .union([z.number().int().positive(), z.array(z.number().int().positive())])
                .optional()
                .describe("Filter by activity type ID(s). See description for type codes."),
            count: z
                .number()
                .int()
                .min(1)
                .max(100)
                .default(20)
                .describe("Max results to return (1-100, default 20)"),
            min_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Return activities with ID greater than this (pagination: get newer)"),
            max_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Return activities with ID less than this (pagination: get older)"),
            order: z
                .enum(["asc", "desc"])
                .default("desc")
                .describe("Sort order: 'desc' (newest first, default) or 'asc'"),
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
    }, async ({ project_key, activity_type_id, count, min_id, max_id, order, response_format }) => {
        try {
            const params = { count, order };
            if (min_id !== undefined)
                params["minId"] = min_id;
            if (max_id !== undefined)
                params["maxId"] = max_id;
            const typeIds = Array.isArray(activity_type_id)
                ? activity_type_id
                : activity_type_id !== undefined
                    ? [activity_type_id]
                    : undefined;
            typeIds?.forEach((id, i) => { params[`activityTypeId[${i}]`] = id; });
            const activities = await apiGet(apiPath `/projects/${project_key}/activities`, params);
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(activities, ID_PAGING_HINT) }] };
            }
            if (activities.length === 0) {
                return {
                    content: [{ type: "text", text: "No activities found for this project." }],
                };
            }
            const lines = [`# Project Activities: ${project_key} (${activities.length} returned)`, ""];
            for (const a of activities) {
                const typeLabel = ACTIVITY_TYPE_LABELS[a.type] ?? `Type ${a.type}`;
                const content = a.content;
                let detail = "";
                if (content.summary) {
                    // project_key may be a numeric ID, which would not form a valid issue key
                    const reference = content.key_id
                        ? `[${a.project.projectKey}-${content.key_id}] `
                        : content.number
                            ? `#${content.number} `
                            : "";
                    detail = `${reference}${content.summary}`;
                }
                else if (content.name) {
                    detail = String(content.name);
                }
                if (content.comment?.content) {
                    detail += detail ? ` — "${content.comment.content.slice(0, 80)}"` : `"${content.comment.content.slice(0, 80)}"`;
                }
                lines.push(`### ${typeLabel}${detail ? `: ${detail}` : ""}`);
                lines.push(`**By**: ${a.createdUser.name} | **At**: ${formatDateTime(a.created)} | ID: ${a.id}`);
                lines.push("");
            }
            if (activities.length === count) {
                lines.push(nextPageNotice("activities", order, activities[activities.length - 1].id));
            }
            return {
                content: [{ type: "text", text: truncateIfNeeded(lines.join("\n"), ID_PAGING_HINT) }],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
}
//# sourceMappingURL=projects.js.map