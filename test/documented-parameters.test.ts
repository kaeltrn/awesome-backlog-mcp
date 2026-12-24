import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { startHarness, TEST_API_KEY, type Harness } from "./helpers/backlog-test-harness.js";

const REPO = { project_id_or_key: "DEMO", repo_id_or_name: "app" };
const ISSUE_FIELDS = {
  summary: "Lỗi đăng nhập", description: "a&b=c\n日本語", issue_type_id: 2, priority_id: 3, status_id: 1, assignee_id: 5,
  parent_issue_id: 99, category_id: [1, 2], version_id: [3], milestone_id: [4], start_date: "2026-12-01", due_date: "2026-12-31",
  estimated_hours: 3, custom_fields: [{ id: 11, value: "x" }], attachment_id: 9, notified_user_id: [5, 6],
};
const tempFolder = fs.mkdtempSync(path.join(os.tmpdir(), "backlog-mcp-test-"));
const uploadPath = path.join(tempFolder, "ảnh lỗi 画面.png");

/** Together these calls use every argument of every tool; a test below fails if one is missing. */
const CALLS: Array<[tool: string, args: Record<string, unknown>]> = [
  ["backlog_get_space", {}],
  ["backlog_get_myself", {}],
  ["backlog_get_users", { project_key: "DEMO", keyword: "admin" }],
  ["backlog_get_users", { user_id: 1 }],
  ["backlog_get_projects", { archived: false }],
  ["backlog_get_projects", { project_key: "DEMO" }],
  ["backlog_get_project_config", { project_key: "DEMO" }],
  ["backlog_get_project_activities", { project_key: "DEMO", activity_type_id: [1, 2], count: 20, min_id: 1, max_id: 99, order: "asc" }],
  ["backlog_search_issues", {
    project_key: "DEMO", status_id: [1, 2], assignee_id: 5, issue_type_id: 3, milestone_id: [7], keyword: "ログイン",
    updated_since: "2026-01-01", updated_until: "2026-12-31", due_date_since: "2026-01-01", due_date_until: "2026-12-31",
    limit: 20, offset: 0, sort: "updated", order: "desc",
  }],
  ["backlog_search_issues", { count_only: true }],
  ["backlog_search_issues", { project_key: "DEMO", exclude_closed: true, assignee: "me" }],
  ["backlog_get_issue_report", { project_key: "DEMO", milestone_id: [7], updated_since: "2026-12-01", updated_until: "2026-12-31" }],
  ["backlog_get_user_activities", { user_id: 1, since: "2026-12-01", activity_type_id: [1, 2], count: 20, max_id: 99 }],
  ["backlog_get_issue", { issue_key: "DEMO-1", description_offset: 0 }],
  ["backlog_create_issue", { project_id: 4242, ...ISSUE_FIELDS }],
  ["backlog_update_issue", { issue_key: "DEMO-1", preview: false, ...ISSUE_FIELDS, resolution_id: 0, actual_hours: 2, comment: "ok" }],
  ["backlog_delete_issue", { issue_key: "DEMO-1" }],
  ["backlog_get_comments", { issue_key: "DEMO-1", count: 20, min_id: 1, max_id: 99, order: "asc" }],
  ["backlog_add_comment", { issue_key: "DEMO-1", content: "hi", attachment_id: 9, notified_user_id: 5 }],
  ["backlog_update_comment", { issue_key: "DEMO-1", comment_id: 3, content: "hi" }],
  ["backlog_delete_comment", { issue_key: "DEMO-1", comment_id: 3 }],
  ["backlog_get_wikis", { project_id_or_key: "DEMO", keyword: "home" }],
  ["backlog_get_wikis", { wiki_id: 3, content_offset: 0 }],
  ["backlog_create_wiki", { project_id: 4242, name: "n", content: "c", mail_notify: false }],
  ["backlog_update_wiki", { wiki_id: 3, name: "n", content: "c", mail_notify: false }],
  ["backlog_get_git_repositories", { project_id_or_key: "DEMO" }],
  ["backlog_get_git_repositories", REPO],
  ["backlog_get_pull_requests", { ...REPO, status_id: [1], limit: 20, offset: 0 }],
  ["backlog_get_pull_requests", { ...REPO, pr_number: 12 }],
  ["backlog_add_pull_request", { ...REPO, summary: "s", description: "d", base: "main", branch: "x", assignee_id: 5, issue_id: 6 }],
  ["backlog_update_pull_request", { ...REPO, pr_number: 12, summary: "s", description: "d", assignee_id: 5, issue_id: 6, comment: "c" }],
  ["backlog_get_pull_request_comments", { ...REPO, pr_number: 12, count: 20, min_id: 1, max_id: 99, order: "asc" }],
  ["backlog_add_pull_request_comment", { ...REPO, pr_number: 12, content: "c" }],
  ["backlog_get_notifications", { already_read: false, limit: 20, max_id: 999 }],
  ["backlog_get_notifications", { count_only: true }],
  ["backlog_mark_notification_as_read", { notification_id: 5 }],
  ["backlog_mark_notification_as_read", {}],
  ["backlog_get_issue_attachments", { issue_key: "DEMO-1" }],
  ["backlog_download_attachment", { issue_key: "DEMO-1", attachment_id: 9 }],
  ["backlog_upload_attachment", { file_path: uploadPath }],
];

let harness: Harness;
before(async () => {
  fs.writeFileSync(uploadPath, "file content");
  harness = await startHarness();
  harness.reply("GET /issues/DEMO-1/attachments/9", { body: "file content" });
});
after(async () => {
  await harness.close();
  fs.rmSync(tempFolder, { recursive: true });
});

for (const [tool, args] of CALLS) {
  test(`${tool} ${Object.keys(args).join(", ")}: only sends documented parameters`, async () => {
    const { text, isError, requests } = await harness.call(tool, args);
    assert.equal(isError, false, text);
    assert.notEqual(requests.length, 0, "no API request was sent");
    for (const leak of [TEST_API_KEY, "[object Object]", "undefined", "Invalid Date"]) {
      assert.ok(!text.includes(leak), `output contains "${leak}":\n${text}`);
    }
    const download = text.match(/\*\*Saved to\*\*: (.*)$/m);
    if (download) fs.rmSync(path.dirname(download[1]), { recursive: true });
  });
}

test("the stand-in refuses unknown parameters like Backlog does", async () => {
  const { apiGet } = await import("../src/services/backlog-client.js");
  await assert.rejects(apiGet("/issues", { foo: 1 }), /status code 400/);
  await apiGet("/issues", { "statusId[0]": 1 });
});

test("every tool argument is covered by the calls above", async () => {
  const { tools } = await harness.client.listTools();
  const missing = tools.flatMap((tool) => {
    const used = new Set(CALLS.filter(([name]) => name === tool.name).flatMap(([, args]) => Object.keys(args)));
    const names = Object.keys(tool.inputSchema.properties ?? {}).filter((name) => name !== "response_format");
    return CALLS.some(([name]) => name === tool.name) ? names.filter((n) => !used.has(n)).map((n) => `${tool.name}.${n}`) : [tool.name];
  });
  assert.deepEqual(missing, []);
});

test("every tool rejects unknown arguments instead of ignoring them", async () => {
  for (const [tool, args] of CALLS) {
    const { text, isError, requests } = await harness.call(tool, { ...args, not_a_parameter: 1 });
    assert.equal(isError, true, `${tool} accepted an unknown argument`);
    assert.match(text, /not_a_parameter/);
    assert.equal(requests.length, 0);
  }
});

test("every tool argument is described in place, without references that clients may not resolve", async () => {
  const { tools } = await harness.client.listTools();
  for (const tool of tools) {
    assert.ok(!JSON.stringify(tool.inputSchema).includes("$ref"), `${tool.name} contains a $ref`);
    for (const [name, property] of Object.entries(tool.inputSchema.properties ?? {})) {
      const { type, anyOf, description } = property as { type?: string; anyOf?: unknown[]; description?: string };
      assert.ok(type ?? anyOf, `${tool.name}.${name} has no type`);
      assert.ok(description, `${tool.name}.${name} has no description`);
    }
  }
});

test("README documents exactly the available tools", async () => {
  const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const listed = [...readme.matchAll(/^\| `(backlog_\w+)`/gm)].map((match) => match[1]).sort();
  const { tools } = await harness.client.listTools();
  assert.deepEqual(listed, tools.map((tool) => tool.name).sort());
  assert.match(readme, new RegExp(`\\*\\*${tools.length} tools\\*\\*`));
});
