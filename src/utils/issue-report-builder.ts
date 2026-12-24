import { CLOSED_STATUS_ID } from "../constants.js";
import type { BacklogIssue } from "../types.js";
import { formatDate, shorten } from "./formatters.js";

const DAYS_AHEAD = 7;
const MAX_LISTED_OVERDUE = 10;

interface IssueTotals {
  name: string;
  open: number;
  overdue: number;
  closed: number;
  actualHours: number;
  estimatedHours: number;
}

interface OverdueIssue {
  issueKey: string;
  summary: string;
  assignee: string | null;
  status: string;
  dueDate: string;
}

export interface IssueReport {
  total: IssueTotals;
  dueWithin7Days: number;
  openWithoutAssignee: number;
  byStatus: Array<{ name: string; issues: number }>;
  byAssignee: IssueTotals[];
  byMilestone: IssueTotals[];
  overdue: OverdueIssue[];
}

const isClosed = (issue: BacklogIssue) => issue.status.id === CLOSED_STATUS_ID;
const dueDay = (issue: BacklogIssue) => issue.dueDate?.slice(0, 10);

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Adding fractions such as 0.1 leaves tiny errors; Backlog itself stores two decimals. */
const roundHours = (hours: number) => Math.round(hours * 100) / 100;

function sumUp(name: string, issues: BacklogIssue[], today: string): IssueTotals {
  const open = issues.filter((issue) => !isClosed(issue));
  return {
    name,
    open: open.length,
    overdue: open.filter((issue) => (dueDay(issue) ?? today) < today).length,
    closed: issues.length - open.length,
    actualHours: roundHours(issues.reduce((sum, issue) => sum + (issue.actualHours ?? 0), 0)),
    estimatedHours: roundHours(issues.reduce((sum, issue) => sum + (issue.estimatedHours ?? 0), 0)),
  };
}

/** Two people or milestones can share a name; the ID keeps them apart and can be used in a search. */
const withId = ({ name, id }: { name: string; id: number }) => `${name} (id: ${id})`;

function groupBy(issues: BacklogIssue[], getNames: (issue: BacklogIssue) => string[]): Array<[string, BacklogIssue[]]> {
  const groups = new Map<string, BacklogIssue[]>();
  for (const issue of issues) {
    for (const name of getNames(issue)) groups.set(name, [...(groups.get(name) ?? []), issue]);
  }
  return [...groups];
}

/** `today` is passed in (YYYY-MM-DD) because "overdue" depends on the user's own calendar day. */
export function buildIssueReport(issues: BacklogIssue[], today: string): IssueReport {
  const open = issues.filter((issue) => !isClosed(issue));
  const lastDay = addDays(today, DAYS_AHEAD);
  const byStatusOrder = [...issues].sort((a, b) => a.status.displayOrder - b.status.displayOrder);

  return {
    total: sumUp("Total", issues, today),
    dueWithin7Days: open.filter((issue) => {
      const day = dueDay(issue);
      return day !== undefined && day >= today && day <= lastDay;
    }).length,
    openWithoutAssignee: open.filter((issue) => !issue.assignee).length,
    byStatus: groupBy(byStatusOrder, (issue) => [issue.status.name]).map(([name, group]) => ({ name, issues: group.length })),
    byAssignee: groupBy(issues, (issue) => [issue.assignee ? withId(issue.assignee) : "(nobody)"])
      .map(([name, group]) => sumUp(name, group, today))
      .sort((a, b) => b.open - a.open),
    byMilestone: groupBy(issues, (issue) => (issue.milestone.length > 0 ? issue.milestone.map(withId) : ["(none)"]))
      .map(([name, group]) => sumUp(name, group, today))
      .sort((a, b) => a.name.localeCompare(b.name)),
    overdue: open
      .filter((issue) => (dueDay(issue) ?? today) < today)
      .sort((a, b) => dueDay(a)!.localeCompare(dueDay(b)!))
      .map((issue) => ({
        issueKey: issue.issueKey,
        summary: issue.summary,
        assignee: issue.assignee?.name ?? null,
        status: issue.status.name,
        dueDate: dueDay(issue)!,
      })),
  };
}

function formatTable(title: string, column: string, rows: IssueTotals[]): string[] {
  return [
    `## ${title}`,
    `| ${column} | Open | Overdue | Closed | Hours spent | Hours estimated |`,
    "|---|---|---|---|---|---|",
    // A "|" in a name would split the cell
    ...rows.map(
      (row) =>
        `| ${row.name.replace(/\|/g, "/")} | ${row.open} | ${row.overdue} | ${row.closed} | ${row.actualHours} | ${row.estimatedHours} |`
    ),
    "",
  ];
}

export function formatIssueReport(report: IssueReport): string {
  const { total } = report;
  const lines = [
    `**Issues**: ${total.open + total.closed} (${total.open} open, ${total.closed} closed) | **Overdue**: ${total.overdue} | ` +
      `**Due within ${DAYS_AHEAD} days**: ${report.dueWithin7Days} | **Open without assignee**: ${report.openWithoutAssignee}`,
    `**Hours**: ${total.actualHours} spent, ${total.estimatedHours} estimated`,
    "",
    "## By status",
    ...report.byStatus.map((status) => `- ${status.name}: ${status.issues}`),
    "",
    ...formatTable("By assignee", "Assignee", report.byAssignee),
    ...formatTable("By milestone", "Milestone", report.byMilestone),
  ];

  if (report.overdue.length > 0) {
    lines.push(`## Overdue (${report.overdue.length}, oldest first)`);
    for (const issue of report.overdue.slice(0, MAX_LISTED_OVERDUE)) {
      lines.push(
        `- [${issue.issueKey}] ${shorten(issue.summary, 80)} — ${issue.assignee ?? "nobody"}, ${issue.status}, due ${formatDate(`${issue.dueDate}T00:00:00Z`)}`
      );
    }
    if (report.overdue.length > MAX_LISTED_OVERDUE) {
      lines.push(`- …and ${report.overdue.length - MAX_LISTED_OVERDUE} more. List them with backlog_search_issues (due_date_until, exclude_closed).`);
    }
  }
  return lines.join("\n");
}
