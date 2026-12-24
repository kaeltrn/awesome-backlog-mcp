import { z } from "zod";
import { apiGet, apiPath, apiPost } from "../services/backlog-client.js";
import { apiErrorResult } from "../utils/error-handler.js";
import { formatDateTime, jsonOutput, nextPageNotice, shorten, textResult, truncateIfNeeded } from "../utils/formatters.js";
import { ResponseFormat } from "../types.js";
const REASON_LABELS = {
    1: "Assigned to issue", 2: "Issue commented", 3: "Issue created", 4: "Issue updated",
    5: "File added", 6: "Added to project", 9: "Other",
    10: "Assigned to pull request", 11: "Pull request commented",
    12: "Pull request created", 13: "Pull request updated",
    14: "Document commented", 15: "Document comment replied", 17: "Mentioned in document",
};
/** Largest page Backlog returns, used when the read state has to be filtered here. */
const MAX_PAGE_SIZE = 100;
const PAGING_HINT = "Use a smaller 'limit', or continue with 'max_id'.";
function formatNotification(n) {
    const comment = n.comment?.content ?? n.pullRequestComment?.content;
    const lines = [
        `### ${n.resourceAlreadyRead ? "✓ Read" : "● Unread"} — ${n.project.name}`,
        `- **Reason**: ${REASON_LABELS[n.reason] ?? `Type ${n.reason}`}${n.sender ? ` (by ${n.sender.name})` : ""}`,
    ];
    if (n.issue)
        lines.push(`- **Issue**: [${n.issue.issueKey}] ${n.issue.summary}`);
    if (n.pullRequest)
        lines.push(`- **Pull Request**: #${n.pullRequest.number} ${n.pullRequest.summary}`);
    if (comment)
        lines.push(`- **Comment**: "${shorten(comment, 80)}"`);
    lines.push(`- **Time**: ${formatDateTime(n.created)}`, `- **Notification ID**: ${n.id}`);
    return lines.join("\n");
}
export function registerNotificationTools(server) {
    server.registerTool("backlog_get_notifications", {
        title: "Get Backlog Notifications",
        description: `Returns your notifications (newest first), or just a count of unread notifications.

Args:
  - count_only (optional): If true, returns only the count of unread notifications
  - already_read (optional): Filter by read status. Omit for all, true for read, false for unread.
    Looks through the latest 100 notifications per call; use max_id to go further back.
  - limit (optional): Max results (1-100, default 20)
  - max_id (optional): Return notifications with ID less than this value (for pagination)
  - response_format: 'markdown' (default) or 'json'

Returns: List of notifications with reason, sender, project, issue or pull request, and comment`,
        inputSchema: z.strictObject({
            count_only: z
                .boolean()
                .optional()
                .describe("If true, returns only the count of unread notifications"),
            already_read: z
                .boolean()
                .optional()
                .describe("Filter: true = read only, false = unread only. Omit for all."),
            limit: z
                .number()
                .int()
                .min(1)
                .max(MAX_PAGE_SIZE)
                .default(20)
                .describe("Max results to return (1-100, default 20)"),
            max_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Return notifications with ID less than this (pagination: get older)"),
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
    }, async ({ count_only, already_read, limit, max_id, response_format }) => {
        try {
            if (count_only) {
                const result = await apiGet("/notifications/count", {
                    resourceAlreadyRead: false,
                });
                return {
                    content: [{ type: "text", text: `**Unread notifications**: ${result.count}` }],
                };
            }
            // Backlog cannot filter by read state, so fetch the largest page and filter it here
            const pageSize = already_read === undefined ? limit : MAX_PAGE_SIZE;
            const params = { count: pageSize };
            if (max_id !== undefined)
                params["maxId"] = max_id;
            const page = await apiGet("/notifications", params);
            const matches = already_read === undefined ? page : page.filter((n) => n.resourceAlreadyRead === already_read);
            const shown = matches.slice(0, limit);
            // Continue after the last one shown, or after the whole page when all its matches were shown
            const lastChecked = matches.length > shown.length ? shown.at(-1) : page.at(-1);
            const hasMore = matches.length > shown.length || page.length === pageSize;
            const pagingNotice = lastChecked && hasMore ? nextPageNotice("notifications", "desc", lastChecked.id) : undefined;
            if (response_format === ResponseFormat.JSON) {
                return textResult(jsonOutput(shown, PAGING_HINT), pagingNotice);
            }
            const lines = shown.length > 0
                ? [`# Notifications (${shown.length} returned)`, "", ...shown.flatMap((n) => [formatNotification(n), ""])]
                : [already_read === undefined ? "No notifications found." : `No matching notifications among the ${page.length} checked.`];
            if (pagingNotice)
                lines.push(pagingNotice);
            return {
                content: [{ type: "text", text: truncateIfNeeded(lines.join("\n"), PAGING_HINT) }],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_mark_notification_as_read", {
        title: "Mark Backlog Notification as Read",
        description: `Marks one notification as read, or resets the unread counter.

Args:
  - notification_id (optional): Numeric notification ID to mark as read. Omit to reset the unread counter shown in Backlog; the notifications themselves then stay unread.

Returns: Confirmation message`,
        inputSchema: z.strictObject({
            notification_id: z
                .number()
                .int()
                .positive()
                .optional()
                .describe("Notification ID to mark as read. Omit to only reset the unread counter."),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
    }, async ({ notification_id }) => {
        try {
            if (notification_id !== undefined) {
                await apiPost(apiPath `/notifications/${notification_id}/markAsRead`, {});
                return {
                    content: [
                        {
                            type: "text",
                            text: `Marked notification #${notification_id} as read.`,
                        },
                    ],
                };
            }
            await apiPost("/notifications/markAsRead", {});
            return {
                content: [{ type: "text", text: "Unread counter reset. Each notification stays unread until it is opened or marked with notification_id." }],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
}
//# sourceMappingURL=notifications.js.map