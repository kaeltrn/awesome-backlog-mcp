import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { apiGet, apiPath } from "../services/backlog-client.js";
import { apiErrorResult, handleApiError } from "../utils/error-handler.js";
import { jsonOutput, truncateIfNeeded } from "../utils/formatters.js";
import {
  ResponseFormat,
  type BacklogCategory,
  type BacklogCustomField,
  type BacklogIssueType,
  type BacklogPriority,
  type BacklogProject,
  type BacklogResolution,
  type BacklogStatus,
  type BacklogVersion,
} from "../types.js";

const CUSTOM_FIELD_TYPE_LABELS: Record<number, string> = {
  1: "Text", 2: "Sentence", 3: "Number", 4: "Date",
  5: "Single list", 6: "Multiple list", 7: "Checkbox", 8: "Radio",
};

interface ConfigSection<T> {
  items: T[];
  error?: string;
}

/** A section that fails (e.g. a feature the space's plan does not include) must not hide the others. */
async function loadSection<T>(request: Promise<T[]>): Promise<ConfigSection<T>> {
  try {
    return { items: await request };
  } catch (error) {
    return { items: [], error: handleApiError(error) };
  }
}

function formatSection<T>(title: string, section: ConfigSection<T>, formatItem: (item: T) => string): string[] {
  const lines = section.error ? [`*(not available — ${section.error})*`] : section.items.map(formatItem);
  return [`## ${title}`, ...lines, ""];
}

function formatCustomField(field: BacklogCustomField): string {
  const type = CUSTOM_FIELD_TYPE_LABELS[field.typeId] ?? `type ${field.typeId}`;
  return [
    `- **${field.name}** (id: ${field.id}, type: ${type}, required: ${field.required})`,
    ...(field.items ?? []).map((item) => `  - ${item.name} (id: ${item.id})`),
  ].join("\n");
}

export function registerProjectTools(server: McpServer): void {
  server.registerTool(
    "backlog_get_projects",
    {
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
    },
    async ({ project_key, archived, response_format }) => {
      try {
        if (project_key !== undefined) {
          const project = await apiGet<BacklogProject>(
            apiPath`/projects/${project_key}`
          );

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

        const params: Record<string, unknown> = {};
        if (archived !== undefined) params["archived"] = archived;

        const projects = await apiGet<BacklogProject[]>("/projects", params);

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
      } catch (error) {
        return apiErrorResult(error);
      }
    }
  );

  server.registerTool(
    "backlog_get_project_config",
    {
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
    },
    async ({ project_key, response_format }) => {
      try {
        const [project, statuses, priorities, resolutions, issueTypes, categories, versions, customFields] =
          await Promise.all([
            // Not wrapped: if the project itself fails, the key is wrong or not accessible
            apiGet<BacklogProject>(apiPath`/projects/${project_key}`),
            loadSection(apiGet<BacklogStatus[]>(apiPath`/projects/${project_key}/statuses`)),
            loadSection(apiGet<BacklogPriority[]>("/priorities")),
            loadSection(apiGet<BacklogResolution[]>("/resolutions")),
            loadSection(apiGet<BacklogIssueType[]>(apiPath`/projects/${project_key}/issueTypes`)),
            loadSection(apiGet<BacklogCategory[]>(apiPath`/projects/${project_key}/categories`)),
            loadSection(apiGet<BacklogVersion[]>(apiPath`/projects/${project_key}/versions`)),
            loadSection(apiGet<BacklogCustomField[]>(apiPath`/projects/${project_key}/customFields`)),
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
          ...formatSection(
            "Versions / Milestones",
            versions,
            (v) => `- **${v.name}** (id: ${v.id}) archived: ${v.archived}`
          ),
        ];

        return {
          content: [
            { type: "text", text: truncateIfNeeded(lines.join("\n"), "The remaining milestones are only visible in Backlog.") },
          ],
        };
      } catch (error) {
        return apiErrorResult(error);
      }
    }
  );
}
