import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { comment, notification, pullRequest } from "./helpers/backlog-fixtures.js";
import { startHarness, type Harness } from "./helpers/backlog-test-harness.js";

const KEY = { issue_key: "DEMO-1" };
const PR = { project_id_or_key: "DEMO", repo_id_or_name: "app", pr_number: 12 };

let harness: Harness;
before(async () => { harness = await startHarness(); });
afterEach(() => harness.resetReplies());
after(() => harness.close());

test("comments show the field changes made with them", async () => {
  const changeLog = [
    { field: "status", originalValue: "Open", newValue: "Closed" },
    { field: "description", originalValue: "a".repeat(5000), newValue: "b".repeat(5000) },
    { field: "notification", originalValue: null, newValue: null },
    { field: "limitDate", originalValue: "2026-12-31", newValue: null },
  ];
  const replies = [comment({ content: null, changeLog })];
  harness.reply("GET /issues/DEMO-1/comments", { body: replies });
  harness.reply("GET /projects/DEMO/git/repositories/app/pullRequests/12/comments", { body: replies });

  for (const { text } of [await harness.call("backlog_get_comments", KEY), await harness.call("backlog_get_pull_request_comments", PR)]) {
    assert.match(text, /- \*\*status\*\*: Open → Closed/);
    assert.match(text, /- \*\*dueDate\*\*: 2026-12-31 → —/);
    assert.doesNotMatch(text, /no content|notification/);
    assert.ok(text.length < 1000, "long values are shortened");
  }
});

test("a comment without text or changes says so", async () => {
  harness.reply("GET /issues/DEMO-1/comments", { body: [comment({ content: null, changeLog: null })] });
  assert.match((await harness.call("backlog_get_comments", KEY)).text, /\*\(no content\)\*/);
});

test("a comment can notify users and carry attachments", async () => {
  const { requests } = await harness.call("backlog_add_comment", { ...KEY, content: "hi", attachment_id: [9], notified_user_id: 5 });
  assert.deepEqual(requests[0].form, { content: "hi", "attachmentId[0]": "9", "notifiedUserId[0]": "5" });
});

test("comment lists respect Backlog's page limit and point to the right next page", async () => {
  assert.equal((await harness.call("backlog_get_comments", { ...KEY, count: 101 })).isError, true);
  assert.equal((await harness.call("backlog_get_pull_request_comments", { ...PR, count: 101 })).isError, true);
  assert.match((await harness.call("backlog_get_comments", { ...KEY, count: 1 })).text, /older comments, use max_id: 6586/);
  assert.match((await harness.call("backlog_get_comments", { ...KEY, count: 1, order: "asc" })).text, /newer comments, use min_id: 6586/);
});

test("the unread count ignores notifications that were already opened", async () => {
  const { requests } = await harness.call("backlog_get_notifications", { count_only: true });
  assert.deepEqual(requests[0].query, { resourceAlreadyRead: "false" });
});

test("unread notifications are found within a full page, and paging continues without gaps", async () => {
  // Every third notification is unread: IDs 1000, 997, 994, …
  const all = Array.from({ length: 250 }, (_, i) => notification({ id: 1000 - i, resourceAlreadyRead: i % 3 !== 0 }));
  harness.reply("GET /notifications", ({ query }) => ({
    body: all.filter((n) => !query.maxId || n.id < Number(query.maxId)).slice(0, Number(query.count)),
  }));

  const seen: number[] = [];
  let maxId: number | undefined;
  for (let calls = 0; calls < 20; calls++) {
    const { text } = await harness.call("backlog_get_notifications", { already_read: false, limit: 20, ...(maxId && { max_id: maxId }) });
    seen.push(...[...text.matchAll(/Notification ID\*\*: (\d+)/g)].map((match) => Number(match[1])));
    const next = text.match(/use max_id: (\d+)/);
    if (!next) break;
    maxId = Number(next[1]);
  }
  assert.deepEqual(seen, all.filter((n) => !n.resourceAlreadyRead).map((n) => n.id));
});

test("a page without matches still tells how to look further back", async () => {
  harness.reply("GET /notifications", { body: Array.from({ length: 100 }, (_, i) => notification({ id: 500 - i, resourceAlreadyRead: true })) });
  const { text } = await harness.call("backlog_get_notifications", { already_read: false });
  assert.match(text, /No matching notifications among the 100 checked\.\n> To see older notifications, use max_id: 401/);

  const { content } = (await harness.client.callTool({
    name: "backlog_get_notifications",
    arguments: { already_read: false, response_format: "json" },
  })) as { content: Array<{ text: string }> };
  assert.deepEqual(JSON.parse(content[0].text), []);
  assert.match(content[1].text, /use max_id: 401/);
});

test("pull request notifications show the pull request, reason, sender and comment", async () => {
  harness.reply("GET /notifications", {
    body: [notification({ issue: null, comment: null, reason: 11, pullRequest: pullRequest(), pullRequestComment: comment({ content: "Please rebase" }) })],
  });
  const { text } = await harness.call("backlog_get_notifications");
  for (const line of ["● Unread — Demo project", "**Reason**: Pull request commented (by Sender)", "**Pull Request**: #12 Fix login", '**Comment**: "Please rebase"']) {
    assert.ok(text.includes(line), `missing "${line}" in:\n${text}`);
  }
});

test("resetting the counter does not claim that notifications were read", async () => {
  const { text, requests } = await harness.call("backlog_mark_notification_as_read");
  assert.equal(requests[0].path, "/notifications/markAsRead");
  assert.match(text, /counter reset.*stays unread/);
});
