import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { attachment, issue, status } from "./helpers/backlog-fixtures.js";
import { startHarness, type Harness } from "./helpers/backlog-test-harness.js";

const KEY = { issue_key: "DEMO-1" };
const NEW_ISSUE = { project_id: 4242, summary: "New", issue_type_id: 2, priority_id: 3 };

let harness: Harness;
before(async () => { harness = await startHarness(); });
afterEach(() => harness.resetReplies());
after(() => harness.close());

test("create sends attachments, parent issue and notified users", async () => {
  const { requests } = await harness.call("backlog_create_issue", {
    ...NEW_ISSUE, attachment_id: 123, parent_issue_id: 9, notified_user_id: [5, 6],
  });
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].form, {
    projectId: "4242", summary: "New", issueTypeId: "2", priorityId: "3", parentIssueId: "9",
    "attachmentId[0]": "123", "notifiedUserId[0]": "5", "notifiedUserId[1]": "6",
  });
});

test("create treats empty lists as not set", async () => {
  const { requests } = await harness.call("backlog_create_issue", { ...NEW_ISSUE, category_id: [], attachment_id: [], notified_user_id: [] });
  assert.deepEqual(requests[0].form, { projectId: "4242", summary: "New", issueTypeId: "2", priorityId: "3" });
});

test("create applies a non-default status with a follow-up update", async () => {
  harness.reply("PATCH /issues/DEMO-1", { body: issue({ status: status(2, "In Progress") }) });
  const { text, requests } = await harness.call("backlog_create_issue", { ...NEW_ISSUE, status_id: 2 });
  assert.equal(requests[0].form.statusId, undefined);
  assert.deepEqual([requests[1].method, requests[1].path, requests[1].form], ["PATCH", "/issues/DEMO-1", { statusId: "2" }]);
  assert.match(text, /In Progress \(id: 2\)/);
});

test("create reports the new issue even when its status cannot be set", async () => {
  harness.reply("PATCH /issues/DEMO-1", { status: 400, body: { errors: [{ message: "Unknown status." }] } });
  const { text, isError } = await harness.call("backlog_create_issue", { ...NEW_ISSUE, status_id: 77 });
  assert.equal(isError, false);
  assert.match(text, /WARNING: DEMO-1 was created, but its status could not be set to id 77\. Do not create it again\..*Unknown status\./);
});

test("update clears fields with null and empty lists", async () => {
  const { requests } = await harness.call("backlog_update_issue", {
    ...KEY, assignee_id: null, resolution_id: null, parent_issue_id: null, start_date: null, due_date: null,
    estimated_hours: null, actual_hours: null, category_id: [], version_id: [], milestone_id: [],
  });
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].form, {
    assigneeId: "", resolutionId: "", parentIssueId: "", startDate: "", dueDate: "", estimatedHours: "", actualHours: "",
    "categoryId[]": "", "versionId[]": "", "milestoneId[]": "",
  });
});

test("update accepts resolution 0, which is Backlog's 'Fixed'", async () => {
  const { requests } = await harness.call("backlog_update_issue", { ...KEY, resolution_id: 0 });
  assert.deepEqual(requests[0].form, { resolutionId: "0" });
});

test("custom fields accept values, lists, items as read from an issue, and null", async () => {
  const { requests } = await harness.call("backlog_update_issue", {
    ...KEY,
    custom_fields: [
      { id: 10, value: "text" }, { id: 11, value: [1, 2] }, { id: 12, value: { id: 3, name: "Major" } },
      { id: 13, value: [{ id: 4, name: "iOS" }] }, { id: 14, value: null }, { id: 15, value: [] }, { id: 16, value: 0 },
    ],
  });
  assert.deepEqual(requests[0].form, {
    customField_10: "text", "customField_11[0]": "1", "customField_11[1]": "2", customField_12: "3",
    "customField_13[0]": "4", customField_14: "", customField_15: "", customField_16: "0",
  });
});

test("custom field values that cannot be sent are refused", async () => {
  for (const [field, expected] of [
    [{ id: 12, value: { name: "Major" } }, /Custom field 12: unsupported value/],
    [{ id: 12 }, /custom_fields\[0\]\.value/],
  ] as const) {
    const { text, isError, requests } = await harness.call("backlog_update_issue", { ...KEY, custom_fields: [field] });
    assert.equal(isError, true);
    assert.match(text, expected);
    assert.equal(requests.length, 0);
  }
});

test("issue details show the numeric ID, parent, resolution, hours, attachments and custom field items", async () => {
  harness.reply("GET /issues/DEMO-1", {
    body: issue({
      parentIssueId: 77, resolution: { id: 0, name: "Fixed" }, estimatedHours: 8, actualHours: 5,
      attachments: [{ id: 9, name: "screen.png", size: 2048, createdUser: issue().createdUser, created: "" }],
      customFields: [
        { id: 2, fieldTypeId: 5, name: "Severity", value: { id: 3, name: "Major" }, otherValue: null },
        { id: 3, fieldTypeId: 6, name: "OS", value: [{ id: 1, name: "iOS" }, { id: 2, name: "Android" }], otherValue: "HarmonyOS" },
        { id: 4, fieldTypeId: 1, name: "Note", value: null, otherValue: null },
      ],
    }),
  });
  const { text } = await harness.call("backlog_get_issue", KEY);
  for (const line of [
    "**Issue ID**: 100", "**Parent Issue ID**: 77", "**Resolution**: Fixed", "**Estimated Hours**: 8", "**Actual Hours**: 5", "screen.png (id: 9, 2.0 KB)",
    "**Severity**: Major (id: 3)", "**OS**: iOS (id: 1), Android (id: 2) (other: HarmonyOS)", "**Note**: —",
  ]) assert.ok(text.includes(line), `missing "${line}" in:\n${text}`);
});

test("a long description can be read completely in both formats, whatever else the issue contains", async () => {
  // Quotes and line breaks grow in JSON; many attachments and long custom fields leave less room for the text
  const description = Array.from({ length: 3000 }, (_, i) => `line ${i} 🐛 {"level": "error"}`).join("\n");
  const attachments = Array.from({ length: 25 }, (_, i) => ({ ...attachment, id: i, name: `screenshot-${i}-${"x".repeat(60)}.png` }));
  const customFields = [{ id: 1, fieldTypeId: 2, name: "Log", value: "y".repeat(4000), otherValue: null }];
  for (const extra of [{}, { attachments, customFields }]) {
    harness.reply("GET /issues/DEMO-1", { body: issue({ description, ...extra }) });
    const read = { json: "", markdown: "" };

    for (let offset = 0; offset < description.length; ) {
      const { text } = await harness.call("backlog_get_issue", { ...KEY, description_offset: offset, response_format: "json" });
      const data = JSON.parse(text) as { description: string; descriptionRange: { start: number; end: number } };
      assert.ok(text.length <= 25000);
      assert.equal(data.descriptionRange.start, offset);
      read.json += data.description;
      offset = data.descriptionRange.end;
    }
    for (let offset = 0; offset < description.length; ) {
      const { text } = await harness.call("backlog_get_issue", { ...KEY, description_offset: offset });
      assert.ok(text.length <= 25000 && !text.includes("TRUNCATED"), "the part is not cut a second time");
      const [, end, part] = text.match(/> Characters \d+-(\d+) of .*\n\n([\s\S]*)$/)!;
      read.markdown += part;
      offset = Number(end);
    }
    assert.ok(read.json === description && read.markdown === description, "the parts join back into the original");
  }
});

test("the result of creating a long issue points to the reading tool, not to creating it again", async () => {
  harness.reply("POST /issues", { body: issue({ description: "x".repeat(30000) }) });
  const { text } = await harness.call("backlog_create_issue", { ...NEW_ISSUE, description: "x".repeat(30000) });
  assert.match(text, /Call backlog_get_issue with description_offset: \d+ for the next part/);
  assert.doesNotMatch(text, /call again/i);
});

test("preview lists every requested change and sends no update", async () => {
  const changes = {
    summary: "S", description: "D", status_id: 2, assignee_id: null, issue_type_id: 2, priority_id: 3, resolution_id: 0, parent_issue_id: 9,
    category_id: [1], version_id: [2], milestone_id: [], start_date: "2026-12-01", due_date: null, estimated_hours: 3, actual_hours: 2,
    attachment_id: 9, notified_user_id: 5, comment: "C", custom_fields: [{ id: 11, value: [1, 2] }],
  };
  const { text, requests } = await harness.call("backlog_update_issue", { ...KEY, preview: true, ...changes });
  assert.deepEqual(requests.map((r) => r.method), ["GET"]);
  const proposed = text.split("## Proposed Changes")[1].split("##")[0].trim().split("\n");
  assert.equal(proposed.length, Object.keys(changes).length, proposed.join("\n"));
  for (const line of ["**Milestones** → (cleared)", "**Categories** → ids: 1", "**Assignee** → Unassigned", "**Due Date** → (cleared)", "**Custom Field id:11** → 1, 2"]) {
    assert.ok(text.includes(line), `missing "${line}"`);
  }
});

test("long JSON results stay valid and say how much is missing", async () => {
  const issues = Array.from({ length: 100 }, (_, i) => issue({ id: 1000 + i, issueKey: `DEMO-${1000 + i}`, description: "x".repeat(500) }));
  harness.reply("GET /issues", { body: issues });
  const { text } = await harness.call("backlog_search_issues", { limit: 100, response_format: "json" });
  const data = JSON.parse(text) as { truncated: boolean; returned: number; total: number; hint: string; items: Array<{ issueKey: string }> };
  assert.equal(data.truncated, true);
  assert.equal(data.total, 100);
  assert.equal(data.returned, data.items.length);
  assert.ok(data.returned > 0 && data.returned < 100);
  assert.match(data.hint, /offset/);
});

test("one issue with a very long description does not block a JSON list", async () => {
  const issues = [50000, 10, 60000].map((length, i) => issue({ issueKey: `DEMO-${i + 1}`, description: "x".repeat(length) }));
  harness.reply("GET /issues", { body: issues });
  const { text } = await harness.call("backlog_search_issues", { response_format: "json" });
  const data = JSON.parse(text) as { returned: number; total: number; hint: string; items: Array<{ issueKey: string; description: string }> };
  assert.deepEqual([data.returned, data.total, data.items.map((item) => item.issueKey)], [3, 3, ["DEMO-1", "DEMO-2", "DEMO-3"]]);
  assert.match(data.items[0].description, /^x{1000}… \[49000 more characters\]$/);
  assert.equal(data.items[1].description, "x".repeat(10));
  assert.match(data.hint, /shortened/);
});

test("an issue key cannot reach another endpoint", async () => {
  const outside = await harness.call("backlog_delete_issue", { issue_key: "../projects/DEMO" });
  assert.deepEqual(outside.requests.map((r) => r.path), ["/issues/..%2Fprojects%2FDEMO"]);

  const parent = await harness.call("backlog_delete_issue", { issue_key: ".." });
  assert.equal(parent.isError, true);
  assert.equal(parent.requests.length, 0);
});
