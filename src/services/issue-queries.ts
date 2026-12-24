import { CLOSED_STATUS_ID } from "../constants.js";
import type { BacklogIssue, BacklogProject, BacklogStatus } from "../types.js";
import { apiGet, apiPath } from "./backlog-client.js";
import { getCurrentUser } from "./current-user.js";

/** Not in the API docs, but the live API returns exactly the issues without an assignee for it. */
const UNASSIGNED_ID = -1;

const PAGE_SIZE = 100;
const MAX_REPORT_ISSUES = 2000;

/** Projects whose statuses are requested at the same time. */
const STATUS_BATCH_SIZE = 10;

export async function resolveAssigneeId(assignee: "me" | "unassigned"): Promise<number> {
  return assignee === "me" ? (await getCurrentUser()).id : UNASSIGNED_ID;
}

/**
 * Backlog cannot exclude a status, so ask for all others. Projects define their own statuses,
 * hence the lookup: a fixed list would silently miss issues in a custom status.
 */
export async function getStatusIdsExceptClosed(projectKey?: string): Promise<number[]> {
  const projects = projectKey
    ? [projectKey]
    : (await apiGet<BacklogProject[]>("/projects", { archived: false })).map((project) => project.id);

  const ids = new Set<number>();
  for (let i = 0; i < projects.length; i += STATUS_BATCH_SIZE) {
    const batch = projects.slice(i, i + STATUS_BATCH_SIZE);
    const statuses = await Promise.all(
      batch.map((project) => apiGet<BacklogStatus[]>(apiPath`/projects/${project}/statuses`))
    );
    statuses.flat().forEach((status) => ids.add(status.id));
  }
  ids.delete(CLOSED_STATUS_ID);
  return [...ids];
}

/** Loads every matching issue, newest first, up to a limit that keeps the report within the rate limit. */
export async function fetchIssuesForReport(
  filters: Record<string, unknown>
): Promise<{ issues: BacklogIssue[]; isComplete: boolean }> {
  // Keyed by ID: an issue created while paging moves the others and would be counted twice
  const issues = new Map<number, BacklogIssue>();
  for (let offset = 0; offset < MAX_REPORT_ISSUES; offset += PAGE_SIZE) {
    const page = await apiGet<BacklogIssue[]>("/issues", {
      ...filters,
      sort: "created",
      order: "desc",
      count: PAGE_SIZE,
      offset,
    });
    page.forEach((issue) => issues.set(issue.id, issue));
    if (page.length < PAGE_SIZE) return { issues: [...issues.values()], isComplete: true };
  }
  return { issues: [...issues.values()], isComplete: false };
}
