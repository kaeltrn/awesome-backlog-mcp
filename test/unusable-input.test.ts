import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, test } from "node:test";
import { attachment, comment, issue } from "./helpers/backlog-fixtures.js";
import { startHarness, type Harness } from "./helpers/backlog-test-harness.js";

/**
 * Backlog often accepts input it cannot use and drops it, or answers with an unhelpful message.
 * The replies below are what a real Backlog space returned in each case.
 */

const KEY = { issue_key: "DEMO-1" };
const NEW_ISSUE = { project_id: 4242, summary: "New", issue_type_id: 2, priority_id: 3 };
const category = { id: 8, name: "Backend", displayOrder: 0 };

let harness: Harness;
before(async () => { harness = await startHarness(); });
afterEach(() => harness.resetReplies());
after(() => harness.close());

test("values that Backlog dropped while saving an issue are reported", async () => {
  harness.reply("POST /issues", { body: issue({ category: [category], attachments: [attachment] }) });
  const { text, isError } = await harness.call("backlog_create_issue", {
    ...NEW_ISSUE, category_id: [8, 999], milestone_id: [777], custom_fields: [{ id: 555, value: "x" }], attachment_id: [1, 2],
  });
  assert.equal(isError, false);
  assert.match(text, /WARNING: DEMO-1 was saved, but Backlog ignored: category_id 999 .*milestone_id 777 .*custom_fields 555 .*attachment_id \(1 of 2 files attached/);
});

test("nothing is reported when everything was saved", async () => {
  harness.reply("POST /issues", { body: issue({ category: [category], attachments: [attachment] }) });
  const { text } = await harness.call("backlog_create_issue", { ...NEW_ISSUE, category_id: [8], attachment_id: 1 });
  assert.doesNotMatch(text, /WARNING/);
});

test("a file missing after an update is noticed although the issue already had files", async () => {
  harness.reply("GET /issues/DEMO-1", { body: issue({ attachments: [attachment] }) });
  harness.reply("PATCH /issues/DEMO-1", { body: issue({ attachments: [attachment] }) });
  assert.match((await harness.call("backlog_update_issue", { ...KEY, attachment_id: 5 })).text, /attachment_id \(0 of 1 files attached/);

  harness.reply("PATCH /issues/DEMO-1", { body: issue({ attachments: [attachment, { ...attachment, id: 10 }] }) });
  assert.doesNotMatch((await harness.call("backlog_update_issue", { ...KEY, attachment_id: 5 })).text, /WARNING/);
});

test("a file missing from a comment is reported", async () => {
  const added = (name: string) => ({ field: "attachment", newValue: name, originalValue: null });
  harness.reply("POST /issues/DEMO-1/comments", { body: comment({ changeLog: [added("a.txt")] }) });
  assert.match((await harness.call("backlog_add_comment", { ...KEY, content: "x", attachment_id: [1, 2] })).text, /Comment #6586 was saved, but .*1 of 2 files/);
  harness.reply("POST /issues/DEMO-1/comments", { body: comment({ changeLog: [added("a.txt"), added("b.txt")] }) });
  assert.doesNotMatch((await harness.call("backlog_add_comment", { ...KEY, content: "x", attachment_id: [1, 2] })).text, /WARNING/);
});

test("dates that do not exist are refused, because Backlog would store another day", async () => {
  for (const due_date of ["2026-02-30", "2026-11-31", "2026-13-01", "2027-02-29"]) {
    const { text, isError, requests } = await harness.call("backlog_update_issue", { ...KEY, due_date });
    assert.equal(isError, true, due_date);
    assert.match(text, /does not exist in the calendar/);
    assert.equal(requests.length, 0);
  }
  const { requests } = await harness.call("backlog_update_issue", { ...KEY, due_date: "2028-02-29" });
  assert.deepEqual(requests[0].form, { dueDate: "2028-02-29" });
});

test("an unknown sort field is refused, because Backlog would ignore it", async () => {
  const wrong = await harness.call("backlog_search_issues", { sort: "due_date" });
  assert.equal(wrong.isError, true);
  assert.match(wrong.text, /Unknown sort field\. Common ones: created, updated, dueDate/);
  assert.equal((await harness.call("backlog_search_issues", { sort: "customField_12" })).requests[0].query.sort, "customField_12");
});

test("an empty keyword search mentions the indexing delay", async () => {
  harness.reply("GET /issues", { body: [] });
  assert.match((await harness.call("backlog_search_issues", { keyword: "login" })).text, /No issues found.*\nNote: issues created in the last minute may be missing/);
  assert.doesNotMatch((await harness.call("backlog_search_issues", {})).text, /Note:/);
  assert.match((await harness.call("backlog_search_issues", { keyword: "login", count_only: true })).text, /\*\*Issue count\*\*: 3\nNote:/);
});

test("internal and misleading messages are explained", async () => {
  for (const [message, expected] of [
    ["No comment content.", /Nothing was changed: the issue already has these values/],
    ["err.editIssue.parentChildIssue.1", /cannot be its own parent/],
    ["err.editIssue.parentChildIssue.2", /parent issue was not found/],
    ["err.editIssue.parentChildIssue.3", /only one level of subtasks/],
    ["msg.featureRestrictedError.title.wiki", /Wiki is turned off or not available/],
    ["Start Date must be set before due date.", /Start Date must be set before due date\./],
  ] as const) {
    harness.reply("PATCH /issues/DEMO-1", { status: 400, body: { errors: [{ message, code: 7, moreInfo: "" }] } });
    const { text, isError } = await harness.call("backlog_update_issue", { ...KEY, summary: "x" });
    assert.equal(isError, true);
    assert.match(text, expected);
  }
});

test("deleting an issue with subtasks explains why it failed", async () => {
  harness.reply("DELETE /issues/DEMO-1", { status: 400, body: { errors: [{ message: null, code: 7, moreInfo: "" }] } });
  const { text, isError } = await harness.call("backlog_delete_issue", KEY);
  assert.equal(isError, true);
  assert.match(text, /DEMO-1 was not deleted\. An issue that still has subtasks cannot be deleted/);
});

test("files that Backlog cannot store are handled before the upload", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "backlog-mcp-test-"));
  try {
    const empty = path.join(folder, "empty.txt");
    fs.writeFileSync(empty, "");
    for (const [file_path, expected] of [[folder, /File not found/], [empty, /file is empty/]] as const) {
      const { text, isError, requests } = await harness.call("backlog_upload_attachment", { file_path });
      assert.equal(isError, true);
      assert.match(text, expected);
      assert.equal(requests.length, 0);
    }

    const emoji = path.join(folder, "lỗi 🐛.png");
    fs.writeFileSync(emoji, "x");
    const { requests } = await harness.call("backlog_upload_attachment", { file_path: emoji });
    assert.ok(requests[0].rawBody.includes('filename="lỗi _.png"'), requests[0].rawBody);
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
});

test("the host may be pasted as a browser address", async () => {
  const { normalizeHost } = await import("../src/services/backlog-client.js");
  for (const host of ["space.backlog.com", " space.backlog.com ", "https://space.backlog.com/", "https://space.backlog.com/projects/DEMO", "HTTPS://space.backlog.com"]) {
    assert.equal(normalizeHost(host), "space.backlog.com", host);
  }
});
