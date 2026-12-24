import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSpaceTools } from "./tools/space.js";
import { registerUserTools } from "./tools/users.js";
import { registerProjectTools } from "./tools/projects.js";
import { registerIssueTools } from "./tools/issues.js";
import { registerIssueReportTools } from "./tools/issue-report.js";
import { registerActivityTools } from "./tools/activities.js";
import { registerCommentTools } from "./tools/comments.js";
import { registerWikiTools } from "./tools/wikis.js";
import { registerGitTools } from "./tools/git.js";
import { registerNotificationTools } from "./tools/notifications.js";
import { registerAttachmentTools } from "./tools/attachments.js";
// Read at runtime so the version reported to clients always matches the published package
const { version } = createRequire(import.meta.url)("../package.json");
/** Creates the MCP server with every tool registered, not yet connected to a transport. */
export function createBacklogMcpServer() {
    const server = new McpServer({ name: "awesome-backlog-mcp", version });
    registerSpaceTools(server);
    registerUserTools(server);
    registerProjectTools(server);
    registerIssueTools(server);
    registerIssueReportTools(server);
    registerActivityTools(server);
    registerCommentTools(server);
    registerWikiTools(server);
    registerGitTools(server);
    registerNotificationTools(server);
    registerAttachmentTools(server);
    return server;
}
//# sourceMappingURL=server.js.map