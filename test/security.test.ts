import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, test } from "node:test";
import { startHarness, TEST_API_KEY, type Harness } from "./helpers/backlog-test-harness.js";

let harness: Harness;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "backlog-mcp-test-"));
before(async () => { harness = await startHarness(); });
afterEach(() => harness.resetReplies());
after(async () => {
  await harness.close();
  fs.rmSync(folder, { recursive: true });
});

function writeFile(name: string, content = "some text"): string {
  const filePath = path.join(folder, name);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
  return filePath;
}

test("the stand-in accepts the API key in the header only", async () => {
  // Every other test relies on this check to notice a key that moved into the URL
  const { backlogClient } = await import("../src/services/backlog-client.js");
  const url = `${backlogClient.defaults.baseURL}/space`;
  const headers = { "Backlog-API-Key": TEST_API_KEY };
  assert.equal((await fetch(url, { headers })).status, 200);
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(`${url}?apiKey=${TEST_API_KEY}`, { headers })).status, 400);
});

test("a redirect does not carry the API key to another server", async () => {
  let received = 0;
  const other = http.createServer((_, res) => { received++; res.end("{}"); });
  await new Promise<void>((resolve) => other.listen(0, "127.0.0.1", resolve));
  try {
    const location = `http://127.0.0.1:${(other.address() as AddressInfo).port}/`;
    harness.reply("GET /space", { status: 302, headers: { location }, body: {} });
    assert.equal((await harness.call("backlog_get_space")).isError, true);
    assert.equal(received, 0);
  } finally {
    other.close();
  }
});

test("credential files are not uploaded", async () => {
  const privateKey = "-----BEGIN OPENSSH PRIVATE KEY-----\nabc";
  const files = [
    writeFile(".env"), writeFile(".env.local"), writeFile(".env.production"), writeFile(".npmrc"), writeFile(".git-credentials"),
    writeFile("store.p12"), writeFile(".ssh/config"), writeFile(".aws/credentials"),
    writeFile("deploy", privateKey), writeFile("notes.txt", privateKey),
    writeFile("service-account.json", JSON.stringify({ type: "service_account", private_key: "-----BEGIN PRIVATE KEY-----\nabc" })),
  ];
  for (const file_path of files) {
    const { text, isError, requests } = await harness.call("backlog_upload_attachment", { file_path });
    assert.equal(isError, true, file_path);
    assert.match(text, /looks like a credential file/);
    assert.equal(requests.length, 0);
  }
});

test("a link to a credential file is not uploaded either", (t) => {
  const link = path.join(folder, "report.txt");
  try {
    fs.symlinkSync(writeFile(".env"), link);
  } catch {
    return t.skip("creating links needs extra rights on this system");
  }
  return harness.call("backlog_upload_attachment", { file_path: link }).then(({ isError }) => assert.equal(isError, true));
});

test("ordinary files with similar names are uploaded", async () => {
  const certificate = "-----BEGIN CERTIFICATE-----\nabc";
  for (const file_path of [writeFile(".env.example"), writeFile("environment.md"), writeFile("server.pem", certificate), writeFile("ssh-guide.txt"), writeFile("slides.key")]) {
    assert.equal((await harness.call("backlog_upload_attachment", { file_path })).isError, false, file_path);
  }
});
