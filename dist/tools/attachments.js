import { z } from "zod";
import FormData from "form-data";
import fs from "fs";
import os from "os";
import path from "path";
import { apiDownload, apiGet, apiPath, backlogClient } from "../services/backlog-client.js";
import { looksLikeCredentialFile } from "../utils/credential-file-guard.js";
import { apiErrorResult, errorResult } from "../utils/error-handler.js";
import { formatDateTime, formatSize, jsonOutput, textResult } from "../utils/formatters.js";
import { ResponseFormat } from "../types.js";
/** Backlog rejects uploads whose file name contains an emoji or another character outside the basic plane. */
function toUploadFileName(filePath) {
    return path.basename(filePath).replace(/[\u{10000}-\u{10FFFF}]/gu, "_");
}
/** Attachment names come from other users, so strip anything that could leave the download folder. */
function toSafeFileName(name) {
    return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/[. ]+$/, "").slice(-120);
}
export function registerAttachmentTools(server) {
    server.registerTool("backlog_get_issue_attachments", {
        title: "Get Issue Attachments",
        description: `Returns the list of attachments on an issue. To open or read a file, pass its ID to backlog_download_attachment.

Args:
  - issue_key (required): Issue ID or key (e.g., "MYPROJ-123")
  - response_format: 'markdown' (default) or 'json'

Returns: id, name, size, uploader, and uploaded date for each attachment`,
        inputSchema: z.strictObject({
            issue_key: z
                .string()
                .describe("Issue ID (number) or key (e.g., 'MYPROJ-123')"),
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
    }, async ({ issue_key, response_format }) => {
        try {
            const attachments = await apiGet(apiPath `/issues/${issue_key}/attachments`);
            if (attachments.length === 0) {
                return {
                    content: [{ type: "text", text: "No attachments found for this issue." }],
                };
            }
            if (response_format === ResponseFormat.JSON) {
                return { content: [{ type: "text", text: jsonOutput(attachments) }] };
            }
            const lines = [`# Attachments for ${issue_key} (${attachments.length})`, ""];
            for (const a of attachments) {
                lines.push(`### ${a.name}`);
                lines.push(`- **ID**: ${a.id}`);
                lines.push(`- **Size**: ${formatSize(a.size)}`);
                lines.push(`- **Uploaded by**: ${a.createdUser.name} on ${formatDateTime(a.created)}`);
                lines.push("");
            }
            return { content: [{ type: "text", text: lines.join("\n") }] };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_download_attachment", {
        title: "Download Issue Attachment",
        description: `Downloads one issue attachment to a new temporary folder on this computer and returns the file path, so the file can be opened or read.

Args:
  - issue_key (required): Issue ID or key (e.g., "MYPROJ-123")
  - attachment_id (required): Attachment ID (from backlog_get_issue or backlog_get_issue_attachments)

Returns: Local file path, name, and size`,
        inputSchema: z.strictObject({
            issue_key: z
                .string()
                .describe("Issue ID (number) or key (e.g., 'MYPROJ-123')"),
            attachment_id: z
                .number()
                .int()
                .positive()
                .describe("Attachment ID (from backlog_get_issue or backlog_get_issue_attachments)"),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: true,
        },
    }, async ({ issue_key, attachment_id }) => {
        try {
            const attachments = await apiGet(apiPath `/issues/${issue_key}/attachments`);
            const attachment = attachments.find((a) => a.id === attachment_id);
            if (!attachment) {
                const available = attachments.map((a) => `${a.id} (${a.name})`).join(", ") || "none";
                return errorResult(`Error: ${issue_key} has no attachment with ID ${attachment_id}. Available: ${available}`);
            }
            const data = await apiDownload(apiPath `/issues/${issue_key}/attachments/${attachment_id}`);
            const folder = await fs.promises.mkdtemp(path.join(os.tmpdir(), "backlog-attachment-"));
            const filePath = path.join(folder, `${attachment.id}-${toSafeFileName(attachment.name)}`);
            await fs.promises.writeFile(filePath, data);
            return textResult([
                "# Attachment Downloaded",
                "",
                `- **Name**: ${attachment.name}`,
                `- **Size**: ${formatSize(data.length)}`,
                `- **Saved to**: ${filePath}`,
            ].join("\n"));
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
    server.registerTool("backlog_upload_attachment", {
        title: "Upload Attachment to Backlog",
        description: `Uploads a file as an attachment. The returned attachment ID can then be used when creating or updating issues.

Typical workflow:
1. Call this tool with the local file path to upload
2. Note the returned attachment ID
3. Pass it as attachment_id to backlog_create_issue, backlog_update_issue or backlog_add_comment. Each ID can be used only once.

Args:
  - file_path (required): Absolute path to the local file to upload

Returns: attachment ID and file name (use the ID in issue create/update calls)`,
        inputSchema: z.strictObject({
            file_path: z
                .string()
                .min(1)
                .describe("Absolute path to the local file to upload"),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: true,
        },
    }, async ({ file_path }) => {
        try {
            const stats = fs.statSync(file_path, { throwIfNoEntry: false });
            if (!stats?.isFile()) {
                return errorResult(`Error: File not found: ${file_path}`);
            }
            if (looksLikeCredentialFile(file_path)) {
                return errorResult(`Error: Not uploaded, because this looks like a credential file and everyone in the project could read it: ${file_path}. ` +
                    `If it really has to be shared, the user can attach it in Backlog.`);
            }
            if (stats.size === 0) {
                return errorResult(`Error: The file is empty, and Backlog does not accept empty files: ${file_path}`);
            }
            const form = new FormData();
            form.append("file", fs.createReadStream(file_path), { filename: toUploadFileName(file_path) });
            const response = await backlogClient.post("/space/attachment", form, {
                headers: form.getHeaders(),
            });
            const attachment = response.data;
            return {
                content: [
                    {
                        type: "text",
                        text: [
                            `# Attachment Uploaded`,
                            "",
                            `- **ID**: ${attachment.id}`,
                            `- **Name**: ${attachment.name}`,
                            `- **Size**: ${attachment.size} bytes`,
                            "",
                            `Pass attachment_id: ${attachment.id} to backlog_create_issue, backlog_update_issue or backlog_add_comment.`,
                        ].join("\n"),
                    },
                ],
            };
        }
        catch (error) {
            return apiErrorResult(error);
        }
    });
}
//# sourceMappingURL=attachments.js.map