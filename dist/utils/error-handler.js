import { AxiosError } from "axios";
/** Backlog reports some problems with an internal key or a misleading text; these say what is wrong. */
const MESSAGE_EXPLANATIONS = {
    "No comment content.": "Nothing was changed: the issue already has these values, or the IDs do not belong to this project.",
    "err.editIssue.parentChildIssue.1": "An issue cannot be its own parent.",
    "err.editIssue.parentChildIssue.2": "The parent issue was not found in this project.",
    "err.editIssue.parentChildIssue.3": "The parent issue is itself a subtask, and this project allows only one level of subtasks.",
    "msg.featureRestrictedError.title.git": "Git is turned off or not available in this project.",
    "msg.featureRestrictedError.title.wiki": "Wiki is turned off or not available in this project.",
};
/** Joins every message Backlog sent, so a request with several problems can be fixed in one go. */
function readApiMessages(data) {
    let body = data;
    // Downloads request binary data, so their error bodies arrive as a Buffer
    if (Buffer.isBuffer(body)) {
        try {
            body = JSON.parse(body.toString("utf8"));
        }
        catch {
            return "";
        }
    }
    const errors = body?.errors;
    if (!Array.isArray(errors))
        return "";
    return errors
        .map((e) => (e.message ? MESSAGE_EXPLANATIONS[e.message] ?? e.message : ""))
        .filter(Boolean)
        .join("; ");
}
/** X-RateLimit-Reset is in epoch seconds. Backlog's docs advise waiting a minute when it is unknown. */
function describeRetryDelay(resetHeader) {
    const seconds = Math.ceil(Number(resetHeader) - Date.now() / 1000);
    return seconds > 0 ? `Retry in ${seconds} seconds.` : "Retry in about one minute.";
}
export function handleApiError(error) {
    if (error instanceof AxiosError) {
        if (error.response) {
            const status = error.response.status;
            const detail = readApiMessages(error.response.data);
            switch (status) {
                case 400:
                    return `Error: Bad request. ${detail || "Check your parameters."}`;
                case 401:
                    return `Error: Authentication failed. ${detail ? `${detail} ` : ""}Check your BACKLOG_API_KEY.`;
                case 403:
                    return `Error: Permission denied. ${detail || "You don't have access to this resource."}`;
                case 404:
                    return `Error: Resource not found. ${detail || "Check the ID or key is correct."}`;
                case 429:
                    return `Error: Rate limit exceeded. ${describeRetryDelay(error.response.headers["x-ratelimit-reset"])}`;
                default:
                    return `Error: API request failed with status ${status}. ${detail}`.trim();
            }
        }
        else if (error.code === "ECONNABORTED") {
            return "Error: Request timed out. Please try again.";
        }
        else if (error.code === "ENOTFOUND") {
            return "Error: Cannot connect to Backlog. Check your BACKLOG_HOST.";
        }
        // A refused connection can carry an empty message, so fall back to the error code
        return `Error: ${error.message || error.code || "Cannot connect to Backlog."}`;
    }
    return `Error: ${error instanceof Error ? error.message : String(error)}`;
}
/** Tool result flagged as failed, so MCP clients do not treat the text as a successful answer. */
export function errorResult(message) {
    return { isError: true, content: [{ type: "text", text: message }] };
}
export function apiErrorResult(error) {
    return errorResult(handleApiError(error));
}
//# sourceMappingURL=error-handler.js.map