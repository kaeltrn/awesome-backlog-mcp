import { z } from "zod";
import { apiGet, apiPatch, apiPath, apiPost } from "../services/backlog-client.js";
import { apiErrorResult } from "../utils/error-handler.js";
import { formatCommentBody } from "../utils/comment-formatter.js";
import { formatDateTime, ID_PAGING_HINT, jsonOutput, nextPageNotice, truncateIfNeeded, } from "../utils/formatters.js";
import { ResponseFormat } from "../types.js";
function formatRepo(repo) {
    return [
        `## ${repo.name} (ID: ${repo.id})`,
        `- **HTTP URL**: ${repo.httpUrl}`,
        `- **SSH URL**: ${repo.sshUrl}`,
        `- **Description**: ${repo.description ?? "—"}`,
        `- **Last Push**: ${formatDateTime(repo.pushedAt)}`,
    ].join("\n");
}
function formatPRComment(comment) {
    return [
        `### Comment #${comment.id}`,
        `**By**: ${comment.createdUser.name} | **Posted**: ${formatDateTime(comment.created)}`,
        "",
        formatCommentBody(comment),
    ].join("\n");
}
function formatPR(pr) {
    return [
        `## PR #${pr.number}: ${pr.summary}`,
        `- **Status**: ${pr.status.name}`,
        `- **Branch**: \`${pr.branch}\` → \`${pr.base}\``,
        `- **Assignee**: ${pr.assignee ? pr.assignee.name : "—"}`,
        `- **Created by**: ${pr.createdUser.name} on ${formatDateTime(pr.created)}`,
        `- **Updated**: ${formatDateTime(pr.updated)}`,
        ...(pr.description ? ["", "### Description", "", pr.description] : []),
    ].join("\n");
}
const PR_PAGING_HINT = "Use a smaller 'limit', or continue with 'offset'.";
export function registerGitTools(server) {
    server.registerTool("backlog_get_git_repositories", {
        title: "Get Backlog Git Repositories",
        description: `Returns git repositories for a project, or a single repository by name/ID.

Args:
  - project_id_or_key (required): Project ID or key (e.g., "MYPROJ")
  - repo_id_or_name (optional): Repository ID or name. If provided, returns that single repository.
  - response_format: 'markdown' (default) or 'json'

Returns: id, name, httpUrl, sshUrl, description, pushedAt`,
        inputSchema: z.strictObject({
            project_id_or_key: z
                .string()
                .describe("Project ID or key (e.g., 'MYPROJ')"),
            repo_id_or_name: z
                .string()
                .optional()
                .describe("Repository ID or name. Omit to list all repositories."),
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
    }, async ({ project_id_or_key, repo_id_or_name, response_format }) => {
        try {
            if (repo_id_or_name !== undefined) {
                const repo = await apiGet(apiPath `/projects/${project_id_or_key}/git/repositories/${repo_id_or_name}`);
                if (response_format === ResponseFormat.JSON) {
                    return { content: [{ type: "text", text: jsonOutput(repo) }] };
                }
                return {
                    content: [{ type: "text", text: `# Repository\n\n${formatRepo(repo)}` }],
                };
            }
            const repos = await apiGet(apiPath `/projects/${project_id_or_key}/git/repositories`);
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(repos) }] };
            }
            const lines = [`# Git Repositories (${repos.length})`, ""];
            for (const repo of repos) {
                lines.push(formatRepo(repo));
                lines.push("");
            }
            return {
                content: [
                    { type: "text", text: truncateIfNeeded(lines.join("\n"), "Pass 'repo_id_or_name' to get one repository.") },
                ],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_get_pull_requests", {
        title: "Get Backlog Pull Requests",
        description: `Returns pull requests for a repository, or a single PR by number.

Args:
  - project_id_or_key (required): Project ID or key (e.g., "MYPROJ")
  - repo_id_or_name (required): Repository ID or name
  - pr_number (optional): PR number. If provided, returns that single PR with full details.
  - status_id (optional): Filter by status (1=Open, 2=Closed, 3=Merged) — only when listing
  - limit (optional): Max results (1-100, default 20)
  - offset (optional): Pagination offset (default 0)
  - response_format: 'markdown' (default) or 'json'`,
        inputSchema: z.strictObject({
            project_id_or_key: z
                .string()
                .describe("Project ID or key (e.g., 'MYPROJ')"),
            repo_id_or_name: z
                .string()
                .describe("Repository ID or name"),
            pr_number: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("PR number. If provided, returns that single pull request."),
            status_id: z
                .array(z.number().int().min(1).max(3))
                .optional()
                .describe("Filter by status ID(s): 1=Open, 2=Closed, 3=Merged"),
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
    }, async ({ project_id_or_key, repo_id_or_name, pr_number, status_id, limit, offset, response_format, }) => {
        try {
            const basePath = apiPath `/projects/${project_id_or_key}/git/repositories/${repo_id_or_name}/pullRequests`;
            if (pr_number !== undefined) {
                const pr = await apiGet(`${basePath}/${pr_number}`);
                if (response_format === ResponseFormat.JSON) {
                    return { content: [{ type: "text", text: jsonOutput(pr) }] };
                }
                return {
                    content: [
                        { type: "text", text: truncateIfNeeded(formatPR(pr), "The rest of the description is only available in Backlog.") },
                    ],
                };
            }
            const params = { count: limit, offset };
            if (status_id?.length) {
                status_id.forEach((id, i) => {
                    params[`statusId[${i}]`] = id;
                });
            }
            const prs = await apiGet(basePath, params);
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(prs, PR_PAGING_HINT) }] };
            }
            if (prs.length === 0) {
                return {
                    content: [{ type: "text", text: "No pull requests found." }],
                };
            }
            const lines = [`# Pull Requests (${prs.length} returned)`, ""];
            for (const pr of prs) {
                lines.push(`### PR #${pr.number}: ${pr.summary}`);
                lines.push(`Status: **${pr.status.name}** | Branch: \`${pr.branch}\` → \`${pr.base}\` | By: ${pr.createdUser.name}`);
                lines.push("");
            }
            return {
                content: [
                    { type: "text", text: truncateIfNeeded(lines.join("\n"), PR_PAGING_HINT) },
                ],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_add_pull_request", {
        title: "Create Backlog Pull Request",
        description: `Creates a new pull request in a repository.

Args:
  - project_id_or_key (required): Project ID or key (e.g., "MYPROJ")
  - repo_id_or_name (required): Repository ID or name
  - summary (required): PR title
  - description (required): PR description
  - base (required): Target branch name (e.g., "main")
  - branch (required): Source branch name (e.g., "feature/my-feature")
  - assignee_id (optional): Assignee user ID
  - issue_id (optional): Related Backlog issue ID to link
  - response_format: 'markdown' (default) or 'json'`,
        inputSchema: z.strictObject({
            project_id_or_key: z
                .string()
                .describe("Project ID or key (e.g., 'MYPROJ')"),
            repo_id_or_name: z
                .string()
                .describe("Repository ID or name"),
            summary: z
                .string()
                .min(1)
                .describe("Pull request title"),
            description: z
                .string()
                .describe("Pull request description"),
            base: z
                .string()
                .min(1)
                .describe("Target/base branch name (e.g., 'main')"),
            branch: z
                .string()
                .min(1)
                .describe("Source branch name (e.g., 'feature/my-feature')"),
            assignee_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Assignee user ID"),
            issue_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Related Backlog issue numeric ID to link to this PR"),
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
    }, async ({ project_id_or_key, repo_id_or_name, summary, description, base, branch, assignee_id, issue_id, response_format, }) => {
        try {
            const body = { summary, description, base, branch };
            if (assignee_id !== undefined)
                body["assigneeId"] = assignee_id;
            if (issue_id !== undefined)
                body["issueId"] = issue_id;
            const pr = await apiPost(apiPath `/projects/${project_id_or_key}/git/repositories/${repo_id_or_name}/pullRequests`, body);
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(pr) }] };
            }
            return {
                content: [
                    {
                        type: "text",
                        text: `# Pull Request Created\n\n${formatPR(pr)}`,
                    },
                ],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_update_pull_request", {
        title: "Update Backlog Pull Request",
        description: `Updates an existing pull request. Backlog's API cannot close or merge a pull request; that has to be done in Backlog.

Args:
  - project_id_or_key (required): Project ID or key (e.g., "MYPROJ")
  - repo_id_or_name (required): Repository ID or name
  - pr_number (required): PR number to update
  - summary (optional): New PR title
  - description (optional): New PR description
  - assignee_id (optional): New assignee user ID. Pass null to unassign.
  - issue_id (optional): Related Backlog issue numeric ID
  - comment (optional): Comment to add with this update
  - response_format: 'markdown' (default) or 'json'`,
        inputSchema: z.strictObject({
            project_id_or_key: z
                .string()
                .describe("Project ID or key (e.g., 'MYPROJ')"),
            repo_id_or_name: z
                .string()
                .describe("Repository ID or name"),
            pr_number: z
                .number()
                .int()
                .positive()
                .describe("PR number to update"),
            summary: z.string().optional().describe("New pull request title"),
            description: z.string().optional().describe("New pull request description"),
            assignee_id: z
                .number()
                .int()
                .nullable()
                .optional()
                .describe("New assignee user ID. Pass null to unassign."),
            issue_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Related Backlog issue numeric ID"),
            comment: z
                .string()
                .optional()
                .describe("Comment to add with this update"),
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
    }, async ({ project_id_or_key, repo_id_or_name, pr_number, summary, description, assignee_id, issue_id, comment, response_format, }) => {
        try {
            const body = {};
            if (summary !== undefined)
                body["summary"] = summary;
            if (description !== undefined)
                body["description"] = description;
            if (assignee_id !== undefined)
                body["assigneeId"] = assignee_id;
            if (issue_id !== undefined)
                body["issueId"] = issue_id;
            if (comment !== undefined)
                body["comment"] = comment;
            const pr = await apiPatch(apiPath `/projects/${project_id_or_key}/git/repositories/${repo_id_or_name}/pullRequests/${pr_number}`, body);
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(pr) }] };
            }
            return {
                content: [{ type: "text", text: `# Pull Request Updated\n\n${formatPR(pr)}` }],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_get_pull_request_comments", {
        title: "Get Backlog Pull Request Comments",
        description: `Returns comments for a pull request.

Args:
  - project_id_or_key (required): Project ID or key (e.g., "MYPROJ")
  - repo_id_or_name (required): Repository ID or name
  - pr_number (required): PR number
  - count (optional): Max comments to return (1-100, default 20)
  - min_id (optional): Return comments with ID greater than this (pagination forward)
  - max_id (optional): Return comments with ID less than this (pagination backward)
  - order (optional): "asc" or "desc" (default "desc")
  - response_format: 'markdown' (default) or 'json'`,
        inputSchema: z.strictObject({
            project_id_or_key: z
                .string()
                .describe("Project ID or key (e.g., 'MYPROJ')"),
            repo_id_or_name: z
                .string()
                .describe("Repository ID or name"),
            pr_number: z
                .number()
                .int()
                .positive()
                .describe("PR number"),
            count: z
                .number()
                .int()
                .min(1)
                .max(100)
                .default(20)
                .describe("Max comments to return (1-100, default 20)"),
            min_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Return comments with ID greater than this (pagination: get next page)"),
            max_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Return comments with ID less than this (pagination: get previous page)"),
            order: z
                .enum(["asc", "desc"])
                .default("desc")
                .describe("Sort order: 'asc' (oldest first) or 'desc' (newest first, default)"),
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
    }, async ({ project_id_or_key, repo_id_or_name, pr_number, count, min_id, max_id, order, response_format }) => {
        try {
            const params = { count, order };
            if (min_id !== undefined)
                params["minId"] = min_id;
            if (max_id !== undefined)
                params["maxId"] = max_id;
            const comments = await apiGet(apiPath `/projects/${project_id_or_key}/git/repositories/${repo_id_or_name}/pullRequests/${pr_number}/comments`, params);
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(comments, ID_PAGING_HINT) }] };
            }
            if (comments.length === 0) {
                return {
                    content: [{ type: "text", text: "No comments found for this pull request." }],
                };
            }
            const lines = [
                `# PR #${pr_number} Comments (${comments.length} returned)`,
                "",
                ...comments.flatMap((c) => [formatPRComment(c), ""]),
            ];
            if (comments.length === count) {
                lines.push(nextPageNotice("comments", order, comments[comments.length - 1].id));
            }
            return {
                content: [{ type: "text", text: truncateIfNeeded(lines.join("\n"), ID_PAGING_HINT) }],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_add_pull_request_comment", {
        title: "Add Comment to Backlog Pull Request",
        description: `Adds a new comment to a pull request.

Args:
  - project_id_or_key (required): Project ID or key (e.g., "MYPROJ")
  - repo_id_or_name (required): Repository ID or name
  - pr_number (required): PR number
  - content (required): Comment text content
  - response_format: 'markdown' (default) or 'json'

Returns: The created comment with ID, author, and timestamp`,
        inputSchema: z.strictObject({
            project_id_or_key: z
                .string()
                .describe("Project ID or key (e.g., 'MYPROJ')"),
            repo_id_or_name: z
                .string()
                .describe("Repository ID or name"),
            pr_number: z
                .number()
                .int()
                .positive()
                .describe("PR number to comment on"),
            content: z
                .string()
                .min(1)
                .describe("Comment text content"),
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
    }, async ({ project_id_or_key, repo_id_or_name, pr_number, content, response_format }) => {
        try {
            const comment = await apiPost(apiPath `/projects/${project_id_or_key}/git/repositories/${repo_id_or_name}/pullRequests/${pr_number}/comments`, { content });
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(comment) }] };
            }
            return {
                content: [{ type: "text", text: `# Comment Added\n\n${formatPRComment(comment)}` }],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
}
//# sourceMappingURL=git.js.map