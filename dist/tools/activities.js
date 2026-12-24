import { z } from "zod";
import { apiGet, apiPath } from "../services/backlog-client.js";
import { getCurrentUser } from "../services/current-user.js";
import { formatActivity } from "../utils/activity-formatter.js";
import { apiErrorResult } from "../utils/error-handler.js";
import { ID_PAGING_HINT, jsonOutput, nextPageNotice, textResult, truncateIfNeeded, } from "../utils/formatters.js";
import { dateSchema, numOrArray } from "../utils/issue-input-schemas.js";
import { toArray } from "../utils/issue-request-body.js";
import { ResponseFormat } from "../types.js";
export function registerActivityTools(server) {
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
            toArray(activity_type_id)?.forEach((id, i) => { params[`activityTypeId[${i}]`] = id; });
            const activities = await apiGet(apiPath `/projects/${project_key}/activities`, params);
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(activities, ID_PAGING_HINT) }] };
            }
            if (activities.length === 0) {
                return {
                    content: [{ type: "text", text: "No activities found for this project." }],
                };
            }
            const lines = [
                `# Project Activities: ${project_key} (${activities.length} returned)`,
                "",
                ...activities.flatMap((activity) => [formatActivity(activity, { showUser: true }), ""]),
            ];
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
    server.registerTool("backlog_get_user_activities", {
        title: "Get Backlog User Activities",
        description: `Returns what one person did across all projects: issues created, updated or commented, pull requests, documents and more.

Use this for daily reports, e.g. "what did I do today".

Args:
  - user_id (optional): Numeric user ID. Omit for yourself (the owner of the API key).
  - since (optional): Only activities on or after this date (YYYY-MM-DD, local time)
  - activity_type_id (optional): Activity type ID(s), as listed in backlog_get_project_activities
  - count (optional): Max activities to return (1-100, default 100)
  - max_id (optional): Return activities with ID less than this (pagination: get older)
  - response_format: 'markdown' (default) or 'json'`,
        inputSchema: z.strictObject({
            user_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Numeric user ID. Omit for yourself (the owner of the API key)."),
            since: dateSchema()
                .optional()
                .describe("Only activities on or after this date (YYYY-MM-DD, local time)"),
            activity_type_id: numOrArray().describe("Filter by activity type ID(s), as listed in backlog_get_project_activities"),
            count: z
                .number()
                .int()
                .min(1)
                .max(100)
                .default(100)
                .describe("Max activities to return (1-100, default 100)"),
            max_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Return activities with ID less than this (pagination: get older)"),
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
    }, async ({ user_id, since, activity_type_id, count, max_id, response_format }) => {
        try {
            const userId = user_id ?? (await getCurrentUser()).id;
            const params = { count };
            if (max_id !== undefined)
                params["maxId"] = max_id;
            toArray(activity_type_id)?.forEach((id, i) => { params[`activityTypeId[${i}]`] = id; });
            const page = await apiGet(apiPath `/users/${userId}/activities`, params);
            // Without a "Z" this is midnight in local time, which is what "today" means to the user
            const start = since ? new Date(`${since}T00:00:00`) : undefined;
            const activities = start ? page.filter((activity) => new Date(activity.created) >= start) : page;
            // The list is newest first: once an activity was too old, everything after it is too
            const mayHaveMore = page.length === count && activities.length === page.length;
            const notice = mayHaveMore ? nextPageNotice("activities", "desc", page[page.length - 1].id) : undefined;
            if (response_format === ResponseFormat.JSON) {
                return textResult(jsonOutput(activities, ID_PAGING_HINT), notice);
            }
            const period = since ? ` since ${since}` : "";
            if (activities.length === 0)
                return textResult(`No activities found${period}.`);
            const lines = [
                `# Activities of ${activities[0].createdUser.name}${period} (${activities.length} returned)`,
                "",
                ...activities.flatMap((activity) => [formatActivity(activity, { showUser: false }), ""]),
            ];
            if (notice)
                lines.push(notice);
            return textResult(truncateIfNeeded(lines.join("\n"), ID_PAGING_HINT));
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
}
//# sourceMappingURL=activities.js.map