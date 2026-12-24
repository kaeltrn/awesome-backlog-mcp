import assert from "node:assert/strict";
import fs from "node:fs";
import { after, afterEach, before, test } from "node:test";
import { formatDate, jsonOutput, truncateIfNeeded } from "../src/utils/formatters.js";
import { startHarness, type Harness } from "./helpers/backlog-test-harness.js";

let harness: Harness;
before(async () => { harness = await startHarness(); });
afterEach(() => harness.resetReplies());
after(() => harness.close());

const errors = (...messages: string[]) => ({ errors: messages.map((message) => ({ message, code: 7, moreInfo: "" })) });

test("API errors are flagged and keep every reason Backlog gave", async () => {
  const cases: Array<[status: number, body: unknown, expected: RegExp]> = [
    [400, errors("First.", "Second."), /Bad request\. First\.; Second\./],
    [401, errors("Authentication failure."), /Authentication failure\. Check your BACKLOG_API_KEY/],
    [403, errors("IP address not allowed."), /Permission denied\. IP address not allowed\./],
    [404, errors("No issue."), /not found\. No issue\./],
    [500, "<html>oops</html>", /failed with status 500/],
  ];
  for (const [status, body, expected] of cases) {
    harness.reply("GET /users/myself", { status, body });
    const { text, isError } = await harness.call("backlog_get_myself");
    assert.equal(isError, true, `status ${status}`);
    assert.match(text, expected);
  }
});

test("a failed download still shows Backlog's reason", async () => {
  harness.reply("GET /issues/DEMO-1/attachments/9", { status: 403, body: errors("File is locked.") });
  const { text, isError } = await harness.call("backlog_download_attachment", { issue_key: "DEMO-1", attachment_id: 9 });
  assert.equal(isError, true);
  assert.match(text, /File is locked\./);
});

test("the rate limit error says how long to wait", async () => {
  const reset = Math.floor(Date.now() / 1000) + 30;
  harness.reply("GET /users/myself", { status: 429, headers: { "X-RateLimit-Reset": String(reset) }, body: errors("Too many requests.") });
  const seconds = Number((await harness.call("backlog_get_myself")).text.match(/Retry in (\d+) seconds/)?.[1]);
  assert.ok(seconds > 25 && seconds <= 30, `got ${seconds}`);

  harness.reply("GET /users/myself", { status: 429, body: errors("Too many requests.") });
  assert.match((await harness.call("backlog_get_myself")).text, /Retry in about one minute/);
});

test("dates do not shift with the local time zone", () => {
  const original = process.env.TZ;
  try {
    for (const timeZone of ["America/New_York", "Asia/Saigon", "Pacific/Auckland"]) {
      process.env.TZ = timeZone;
      assert.equal(formatDate("2026-12-24T00:00:00Z"), "Dec 24, 2026", timeZone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("shortened output stays within the limit and keeps the hint", () => {
  const huge = { description: "x\"\n".repeat(20000) };
  for (const data of [huge, [huge], Array.from({ length: 5000 }, (_, id) => ({ id }))]) {
    const text = jsonOutput(data, "HINT");
    assert.ok(text.length < 30000, `${text.length} characters`);
    const parsed = JSON.parse(text) as { truncated: boolean; hint: string };
    assert.equal(parsed.truncated, true);
    assert.match(parsed.hint, /HINT$/);
  }
  assert.equal(jsonOutput([{ id: 1 }]), '[{"id":1}]');
  assert.match(truncateIfNeeded("line\n".repeat(10000), "HINT"), /line\n\n\[TRUNCATED: .*HINT\]$/);
});

test("the server reports the package version", () => {
  const { version } = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  assert.equal(harness.client.getServerVersion()?.version, version);
});
