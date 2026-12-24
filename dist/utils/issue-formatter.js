import { formatDate, formatDateTime, formatSize } from "./formatters.js";
import { formatTextSection } from "./long-text-window.js";
function formatCustomFieldItem(value) {
    if (typeof value === "object" && value !== null && "name" in value) {
        // List fields return the selected item; its ID is what an update needs
        return "id" in value ? `${value.name} (id: ${value.id})` : String(value.name);
    }
    return typeof value === "object" ? JSON.stringify(value) : String(value);
}
export function formatCustomFieldValue(field) {
    const { value, otherValue } = field;
    const isEmpty = value === null || value === undefined || (Array.isArray(value) && value.length === 0);
    const text = isEmpty
        ? "—"
        : (Array.isArray(value) ? value : [value]).map(formatCustomFieldItem).join(", ");
    return otherValue ? `${text} (other: ${otherValue})` : text;
}
/** Every field of an issue except its title and description. */
export function formatIssueDetails(issue) {
    const lines = [
        `- **Issue ID**: ${issue.id}`,
        `- **Status**: ${issue.status.name} (id: ${issue.status.id})`,
        `- **Resolution**: ${issue.resolution?.name ?? "—"}`,
        `- **Type**: ${issue.issueType.name}`,
        `- **Priority**: ${issue.priority.name}`,
        `- **Assignee**: ${issue.assignee ? `${issue.assignee.name} (id: ${issue.assignee.id})` : "Unassigned"}`,
        `- **Created by**: ${issue.createdUser.name}`,
        `- **Created**: ${formatDateTime(issue.created)}`,
        `- **Updated**: ${formatDateTime(issue.updated)}`,
        `- **Start Date**: ${formatDate(issue.startDate)}`,
        `- **Due Date**: ${formatDate(issue.dueDate)}`,
        `- **Estimated Hours**: ${issue.estimatedHours ?? "—"}`,
        `- **Actual Hours**: ${issue.actualHours ?? "—"}`,
    ];
    if (issue.parentIssueId) {
        lines.push(`- **Parent Issue ID**: ${issue.parentIssueId}`);
    }
    if (issue.category.length > 0) {
        lines.push(`- **Categories**: ${issue.category.map((c) => c.name).join(", ")}`);
    }
    if (issue.versions.length > 0) {
        lines.push(`- **Versions**: ${issue.versions.map((v) => v.name).join(", ")}`);
    }
    if (issue.milestone.length > 0) {
        lines.push(`- **Milestones**: ${issue.milestone.map((m) => m.name).join(", ")}`);
    }
    if (issue.customFields.length > 0) {
        lines.push("", "### Custom Fields");
        for (const field of issue.customFields) {
            lines.push(`- **${field.name}**: ${formatCustomFieldValue(field)}`);
        }
    }
    if (issue.attachments.length > 0) {
        lines.push("", `### Attachments (${issue.attachments.length})`);
        for (const attachment of issue.attachments) {
            lines.push(`- ${attachment.name} (id: ${attachment.id}, ${formatSize(attachment.size)})`);
        }
    }
    return lines;
}
/** Two lines per issue, with everything needed to sort, group or add up a list without opening each issue. */
export function formatIssueListItem(issue) {
    const hasHours = issue.estimatedHours !== null || issue.actualHours !== null;
    const details = [
        `Status: **${issue.status.name}**`,
        `Type: ${issue.issueType.name}`,
        `Priority: ${issue.priority.name}`,
        `Assignee: ${issue.assignee?.name ?? "—"}`,
        `Due: ${formatDate(issue.dueDate)}`,
        issue.milestone.length > 0 ? `Milestone: ${issue.milestone.map((m) => m.name).join(", ")}` : undefined,
        hasHours ? `Hours: ${issue.actualHours ?? 0} spent, ${issue.estimatedHours ?? "none"} estimated` : undefined,
    ];
    return `### [${issue.issueKey}] ${issue.summary}\n${details.filter(Boolean).join(" | ")}`;
}
/** The description goes last so that a long one cannot push the other fields out of the response. */
export function formatIssue(issue, descriptionOffset = 0) {
    const details = [`## [${issue.issueKey}] ${issue.summary}`, "", ...formatIssueDetails(issue)].join("\n");
    if (!issue.description)
        return details;
    const description = formatTextSection("Description", issue.description, {
        offset: descriptionOffset,
        usedLength: details.length,
        readTool: "backlog_get_issue",
        offsetParam: "description_offset",
    });
    return `${details}\n${description}`;
}
//# sourceMappingURL=issue-formatter.js.map