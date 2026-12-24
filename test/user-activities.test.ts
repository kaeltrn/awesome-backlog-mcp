import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { project, user } from "./helpers/backlog-fixtures.js";
import { startHarness, type Harness } from "./helpers/backlog-test-harness.js";

let harness: Harness;
before(async () => { harness = await startHarness(); });
afterEach(() => harness.resetReplies());
after(() => harness.close());

const activity = (id: number, created: string, type = 1, content: object = { key_id: id, summary: `Issue ${id}` }) => ({
  id, project: project(), type, content, notifications: [], createdUser: user({ name: "Sơn" }), created,
});

test("my activities are the default", async () => {
  const { text, requests } = await harness.call("backlog_get_user_activities");
  assert.equal(requests.at(-1)!.path, "/users/1/activities");
  assert.match(text, /^# Activities of Admin \(1 returned\)/);
});

test("since starts at local midnight and ends the list", async () => {
  const original = process.env.TZ;
  process.env.TZ = "Asia/Saigon";
  try {
    // 17:30 UTC is already the next day in Saigon, 16:30 UTC is not
    harness.reply("GET /users/5/activities", { body: [activity(3, "2026-12-24T05:00:00Z"), activity(2, "2026-12-23T17:30:00Z"), activity(1, "2026-12-23T16:30:00Z")] });
    const { text } = await harness.call("backlog_get_user_activities", { user_id: 5, since: "2026-12-24", count: 3 });
    assert.deepEqual([...text.matchAll(/ID: (\d+)/g)].map((match) => match[1]), ["3", "2"]);
    assert.match(text, /# Activities of Sơn since 2026-12-24 \(2 returned\)/);
    assert.doesNotMatch(text, /use max_id/, "an older activity was seen, so nothing newer is missing");
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("a full page of matching activities points to the next one", async () => {
  harness.reply("GET /users/5/activities", { body: [activity(3, "2026-12-24T05:00:00Z"), activity(2, "2026-12-24T04:00:00Z")] });
  const args = { user_id: 5, since: "2026-12-01", count: 2 };
  assert.match((await harness.call("backlog_get_user_activities", args)).text, /To see older activities, use max_id: 2/);
  assert.match((await harness.call("backlog_get_user_activities", { ...args, response_format: "json" })).text, /use max_id: 2/);
});

test("a day without activities says so", async () => {
  harness.reply("GET /users/5/activities", { body: [activity(1, "2026-12-01T05:00:00Z")] });
  assert.equal((await harness.call("backlog_get_user_activities", { user_id: 5, since: "2026-12-24" })).text, "No activities found since 2026-12-24.");
});

test("activities say what was changed, in the words Backlog shows", async () => {
  const changes = [
    { field: "status", field_text: "Status", new_value: "4", old_value: "1", type: "standard" },
    { field: "status", field_text: "Status", new_value: "34580", old_value: "1", type: "standard" },
    { field: "limitDate", field_text: "Due date", new_value: "", old_value: "2026-12-31", type: "standard" },
    { field: "resolution", field_text: "Resolution", new_value: "0", old_value: "", type: "standard" },
    { field: "description", field_text: "Description", new_value: "x".repeat(5000), old_value: "", type: "standard" },
  ];
  const updated = activity(9, "2026-12-24T05:00:00Z", 2, { key_id: 5, summary: "Login", comment: { id: 1, content: "xong rồi" }, changes });
  const deleted = activity(8, "2026-12-24T04:00:00Z", 4, { key_id: 6 });
  harness.reply("GET /users/5/activities", { body: [updated, deleted] });
  harness.reply("GET /projects/DEMO/activities", { body: [updated] });

  const { text } = await harness.call("backlog_get_user_activities", { user_id: 5 });
  assert.match(text, /### Issue updated: \[DEMO-5\] Login — "xong rồi"\nChanged: Status → Closed, Status → status id 34580, Due date → —, Resolution, Description → x{60}…\n\*\*At\*\*/);
  assert.match(text, /### Issue deleted: \[DEMO-6\]\n/);
  assert.match((await harness.call("backlog_get_project_activities", { project_key: "DEMO" })).text, /\*\*By\*\*: Sơn \| \*\*At\*\*/);
});
