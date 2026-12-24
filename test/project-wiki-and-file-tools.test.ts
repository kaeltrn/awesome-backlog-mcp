import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, test } from "node:test";
import { attachment, project, user, wiki } from "./helpers/backlog-fixtures.js";
import { startHarness, TEST_API_KEY, type Harness } from "./helpers/backlog-test-harness.js";

let harness: Harness;
before(async () => { harness = await startHarness(); });
afterEach(() => harness.resetReplies());
after(() => harness.close());

test("project config includes the project ID needed to create issues", async () => {
  const { text } = await harness.call("backlog_get_project_config", { project_key: "DEMO" });
  assert.match(text, /\*\*Project ID\*\*: 4242/);
  assert.match(text, /\*\*OS\*\* \(id: 11, type: Multiple list, required: false\)\n {2}- iOS \(id: 1\)/);
});

test("one failing config section does not hide the others", async () => {
  harness.reply("GET /projects/DEMO/customFields", { status: 403, body: { errors: [{ message: "Not in your plan." }] } });
  const { text, isError } = await harness.call("backlog_get_project_config", { project_key: "DEMO" });
  assert.equal(isError, false);
  assert.match(text, /\*\*Open\*\* \(id: 1\)/);
  assert.match(text, /## Custom Fields\n\*\(not available — .*Not in your plan\./);

  const json = await harness.call("backlog_get_project_config", { project_key: "DEMO", response_format: "json" });
  const config = JSON.parse(json.text) as { project: { id: number }; statuses: unknown[]; customFields: unknown[]; unavailable: Record<string, string> };
  assert.deepEqual([config.project.id, config.statuses.length, config.customFields.length], [4242, 2, 0]);
  assert.deepEqual(Object.keys(config.unavailable), ["customFields"]);
});

test("an unknown project is still an error", async () => {
  harness.reply("GET /projects/NOPE", { status: 404, body: { errors: [{ message: "No project." }] } });
  const { text, isError } = await harness.call("backlog_get_project_config", { project_key: "NOPE" });
  assert.equal(isError, true);
  assert.match(text, /No project\./);
});

test("users can be found by name without exact case or accents", async () => {
  const users = [user({ id: 1, name: "Vũ Sơn" }), user({ id: 2, name: "Đức Anh" }), user({ id: 3, name: "田中" }), user({ id: 4, name: "Long", mailAddress: null as unknown as string })];
  harness.reply("GET /users", { body: users });
  for (const [keyword, id] of [["son", 1], ["duc", 2], ["ĐỨC", 2], ["田中", 3]] as const) {
    const { text } = await harness.call("backlog_get_users", { keyword });
    assert.deepEqual([...text.matchAll(/\(ID: (\d+)\)/g)].map((match) => Number(match[1])), [id], `keyword "${keyword}"`);
  }
});

test("a user list that is too long suggests the name filter", async () => {
  harness.reply("GET /users", { body: Array.from({ length: 400 }, (_, i) => user({ id: 5000 + i, name: `User ${i}` })) });
  assert.match((await harness.call("backlog_get_users")).text, /\[TRUNCATED: .*Pass 'keyword'/);
});

test("activities use real issue keys and the documented type names", async () => {
  const activity = (type: number, content: object) => ({ id: type, project: project(), type, content, notifications: [], createdUser: user(), created: "2026-12-02T03:00:00Z" });
  harness.reply("GET /projects/4242/activities", { body: [activity(2, { key_id: 5, summary: "Login" }), activity(21, { number: 12, summary: "Fix login" }), activity(22, { name: "v2" })] });
  const { text } = await harness.call("backlog_get_project_activities", { project_key: "4242" });
  assert.match(text, /### Issue updated: \[DEMO-5\] Login/);
  assert.match(text, /### PR deleted: #12 Fix login/);
  assert.match(text, /### Milestone created: v2/);
});

test("a long wiki page can be read completely before it is rewritten", async () => {
  const content = "🐛 ghi chú\n".repeat(4500);
  harness.reply("GET /wikis/3", { body: wiki({ content }) });
  let offset = 0, joined = "";
  while (offset < content.length) {
    const { text } = await harness.call("backlog_get_wikis", { wiki_id: 3, content_offset: offset });
    assert.ok(text.length <= 25000 && !text.includes("TRUNCATED"), "the part is not cut a second time");
    const [, start, end, next, page] = text.match(/> Characters (\d+)-(\d+) of \d+\. (.*?) Read every part before updating.*?\n\n([\s\S]*)$/)!;
    assert.equal(Number(start), offset);
    assert.equal(next, Number(end) < content.length ? `Call backlog_get_wikis with content_offset: ${end} for the next part.` : "This is the last part.");
    joined += page;
    offset = Number(end);
  }
  assert.equal(joined, content);
});

test("attachment lists never contain the API key", async () => {
  for (const response_format of ["markdown", "json"]) {
    const { text } = await harness.call("backlog_get_issue_attachments", { issue_key: "DEMO-1", response_format });
    assert.ok(text.includes("screen.png"));
    assert.ok(!text.includes(TEST_API_KEY) && !text.includes("apiKey"), text);
  }
});

test("downloads keep binary content and cannot leave their folder", async () => {
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0xfe, 0x0d, 0x0a]);
  harness.reply("GET /issues/DEMO-1/attachments", { body: [{ ...attachment, name: "..\\..\\../ảnh:lỗi.png" }] });
  harness.reply("GET /issues/DEMO-1/attachments/9", { body: bytes });
  const { text } = await harness.call("backlog_download_attachment", { issue_key: "DEMO-1", attachment_id: 9 });
  const filePath = text.match(/\*\*Saved to\*\*: (.*)$/m)![1];
  try {
    assert.deepEqual(fs.readFileSync(filePath), bytes);
    assert.equal(path.basename(filePath), "9-.._.._.._ảnh_lỗi.png");
    assert.equal(path.dirname(path.dirname(filePath)), path.resolve(os.tmpdir()));
  } finally {
    fs.rmSync(path.dirname(filePath), { recursive: true });
  }
});

test("a wrong attachment ID lists the available ones and downloads nothing", async () => {
  const { text, isError, requests } = await harness.call("backlog_download_attachment", { issue_key: "DEMO-1", attachment_id: 404 });
  assert.equal(isError, true);
  assert.match(text, /Available: 9 \(screen\.png\)/);
  assert.equal(requests.length, 1);
});

test("uploads send the file as multipart; a missing file is an error", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "backlog-mcp-test-"));
  const filePath = path.join(folder, "ảnh lỗi.txt");
  try {
    fs.writeFileSync(filePath, "nội dung");
    const { text, requests } = await harness.call("backlog_upload_attachment", { file_path: filePath });
    assert.match(requests[0].contentType, /^multipart\/form-data/);
    assert.ok(requests[0].rawBody.includes('filename="ảnh lỗi.txt"') && requests[0].rawBody.includes("nội dung"));
    assert.match(text, /attachment_id: 9/);
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
  assert.equal((await harness.call("backlog_upload_attachment", { file_path: filePath })).isError, true);
});
