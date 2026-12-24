import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import type { BacklogIssue } from "../src/types.js";
import { buildIssueReport } from "../src/utils/issue-report-builder.js";
import { issue, project, status, user } from "./helpers/backlog-fixtures.js";
import { startHarness, type Harness } from "./helpers/backlog-test-harness.js";

const TODAY = "2026-12-24";
const OPEN = status(1, "Open"), REVIEW = status(34580, "Review"), CLOSED = status(4, "Closed");
const due = (day: string) => ({ dueDate: `${day}T00:00:00Z` });
const milestone = (id: number, name: string) => ({ id, projectId: 4242, name, description: null, startDate: null, releaseDueDate: null, archived: false, displayOrder: 0 });

let harness: Harness;
before(async () => { harness = await startHarness(); });
afterEach(() => harness.resetReplies());
after(() => harness.close());

const statusIds = (query: Record<string, string>) =>
  Object.entries(query).filter(([name]) => name.startsWith("statusId")).map(([, id]) => Number(id));

test("exclude_closed keeps custom statuses", async () => {
  harness.reply("GET /projects/DEMO/statuses", { body: [OPEN, status(2, "In Progress"), REVIEW, CLOSED] });
  const { requests } = await harness.call("backlog_search_issues", { project_key: "DEMO", exclude_closed: true });
  assert.deepEqual(statusIds(requests.at(-1)!.query), [1, 2, 34580]);
});

test("exclude_closed without a project covers the statuses of every active project", async () => {
  harness.reply("GET /projects", ({ query }) => ({ body: query.archived === "false" ? [project({ id: 10 }), project({ id: 11 })] : [] }));
  harness.reply("GET /projects/10/statuses", { body: [OPEN, CLOSED] });
  harness.reply("GET /projects/11/statuses", { body: [OPEN, REVIEW, CLOSED] });
  const { requests } = await harness.call("backlog_search_issues", { exclude_closed: true });
  assert.deepEqual(statusIds(requests.at(-1)!.query), [1, 34580]);
});

test("exclude_closed and status_id contradict each other", async () => {
  const { text, isError, requests } = await harness.call("backlog_search_issues", { exclude_closed: true, status_id: 1 });
  assert.equal(isError, true);
  assert.match(text, /either exclude_closed or status_id/);
  assert.equal(requests.length, 0);
});

test("assignee finds my issues and those without an assignee", async () => {
  const mine = await harness.call("backlog_search_issues", { assignee: "me" });
  assert.equal(mine.requests.at(-1)!.query["assigneeId[0]"], "1");
  const nobody = await harness.call("backlog_search_issues", { assignee: "unassigned" });
  assert.equal(nobody.requests.at(-1)!.query["assigneeId[0]"], "-1");
  const both = await harness.call("backlog_search_issues", { assignee: "me", assignee_id: [7] });
  assert.deepEqual([both.requests.at(-1)!.query["assigneeId[0]"], both.requests.at(-1)!.query["assigneeId[1]"]], ["7", "1"]);
});

test("issue lists show type, milestone and hours", async () => {
  harness.reply("GET /issues", { body: [issue({ milestone: [milestone(30, "v1")], estimatedHours: 5, actualHours: 3 }), issue({ issueKey: "DEMO-2" })] });
  const { text } = await harness.call("backlog_search_issues", {});
  assert.match(text, /\[DEMO-1\] First issue\nStatus: \*\*Open\*\* \| Type: Task \| Priority: Normal \| Assignee: — \| Due: — \| Milestone: v1 \| Hours: 3 spent, 5 estimated\n/);
  assert.match(text, /\[DEMO-2\] First issue\nStatus: \*\*Open\*\* \| Type: Task \| Priority: Normal \| Assignee: — \| Due: —\n/);
});

test("the report counts overdue, upcoming and unassigned issues by calendar day", () => {
  const report = buildIssueReport([
    issue({ id: 1, ...due("2026-12-23") }),
    issue({ id: 2, ...due("2026-12-24") }), // due today: not overdue yet
    issue({ id: 3, ...due("2026-12-31") }), // last day of the 7 day window
    issue({ id: 4, ...due("2027-01-01") }),
    issue({ id: 5, ...due("2026-12-01"), status: CLOSED }), // done, so no longer overdue
    issue({ id: 6, status: REVIEW, assignee: user() }),
  ], TODAY);
  assert.deepEqual([report.total.open, report.total.closed, report.total.overdue], [5, 1, 1]);
  assert.deepEqual([report.dueWithin7Days, report.openWithoutAssignee], [2, 4]);
  assert.deepEqual(report.byStatus, [{ name: "Open", issues: 4 }, { name: "Closed", issues: 1 }, { name: "Review", issues: 1 }]);
});

test("the report keeps people with the same name apart and adds hours exactly", () => {
  const issues = [
    issue({ id: 1, assignee: user({ id: 5, name: "Nguyen Van A" }), actualHours: 0.1, estimatedHours: 1 }),
    issue({ id: 2, assignee: user({ id: 5, name: "Nguyen Van A" }), actualHours: 0.2, estimatedHours: null }),
    issue({ id: 3, assignee: user({ id: 6, name: "Nguyen Van A" }), milestone: [milestone(30, "v1"), milestone(31, "v2")] }),
  ];
  const report = buildIssueReport(issues, TODAY);
  assert.deepEqual(report.byAssignee.map((row) => [row.name, row.open, row.actualHours]), [["Nguyen Van A (id: 5)", 2, 0.3], ["Nguyen Van A (id: 6)", 1, 0]]);
  assert.deepEqual(report.byMilestone.map((row) => [row.name, row.open]), [["(none)", 2], ["v1 (id: 30)", 1], ["v2 (id: 31)", 1]]);
});

/** Answers like Backlog: newest first, cut by offset and count. */
function serveIssues(all: BacklogIssue[]) {
  harness.reply("GET /issues", ({ query }) => ({ body: all.slice(Number(query.offset), Number(query.offset) + Number(query.count)) }));
}

test("the report covers every page and respects its filters", async () => {
  serveIssues(Array.from({ length: 250 }, (_, i) => issue({ id: i + 1, status: i % 5 === 0 ? CLOSED : OPEN, estimatedHours: 2 })));
  const { text, requests } = await harness.call("backlog_get_issue_report", { project_key: "DEMO", milestone_id: 7, updated_since: "2026-12-01" });
  const searches = requests.filter((request) => request.path === "/issues");
  assert.deepEqual(searches.map(({ query }) => query.offset), ["0", "100", "200"]);
  assert.ok(searches.every(({ query }) => query["milestoneId[0]"] === "7" && query.updatedSince === "2026-12-01" && query["projectId[0]"] === "4242"));
  assert.match(text, /\*\*Issues\*\*: 250 \(200 open, 50 closed\)/);
  assert.match(text, /\*\*Hours\*\*: 0 spent, 500 estimated/);
  assert.doesNotMatch(text, /WARNING/);
});

test("an issue created while the report is loading is not counted twice", async () => {
  const all = Array.from({ length: 150 }, (_, i) => issue({ id: 1000 - i }));
  harness.reply("GET /issues", ({ query }) => {
    // After the first page a new issue arrives on top and shifts everything by one
    const current = query.offset === "0" ? all : [issue({ id: 1001 }), ...all];
    return { body: current.slice(Number(query.offset), Number(query.offset) + 100) };
  });
  assert.match((await harness.call("backlog_get_issue_report", { project_key: "DEMO" })).text, /\*\*Issues\*\*: 150 /);
});

test("a project that is too large is reported as incomplete", async () => {
  serveIssues(Array.from({ length: 2500 }, (_, i) => issue({ id: i + 1 })));
  const { text, requests } = await harness.call("backlog_get_issue_report", { project_key: "DEMO", response_format: "json" });
  assert.equal(requests.filter((request) => request.path === "/issues").length, 20);
  assert.match(text, /WARNING: Only the newest 2000 issues were counted/);
});

test("the overdue list is short and names the way to see the rest", async () => {
  serveIssues(Array.from({ length: 14 }, (_, i) => issue({ id: i + 1, issueKey: `DEMO-${i + 1}`, ...due(`2020-01-${String(14 - i).padStart(2, "0")}`) })));
  const { text } = await harness.call("backlog_get_issue_report", { project_key: "DEMO" });
  const listed = [...text.matchAll(/^- \[(DEMO-\d+)\]/gm)].map((match) => match[1]);
  assert.equal(listed.length, 10);
  assert.equal(listed[0], "DEMO-14", "oldest due date first");
  assert.match(text, /and 4 more\. List them with backlog_search_issues/);
});
