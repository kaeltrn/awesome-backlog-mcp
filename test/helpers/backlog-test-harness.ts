import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { defaultReplies } from "./backlog-fixtures.js";

export const TEST_API_KEY = "test-api-key";

// The API client reads these when it is first imported, hence the dynamic imports below
process.env.BACKLOG_HOST = "backlog.invalid";
process.env.BACKLOG_API_KEY = TEST_API_KEY;

export interface RecordedRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  /** Decoded form body, empty for other content types. */
  form: Record<string, string>;
  contentType: string;
  rawBody: string;
}

export interface Reply {
  status?: number;
  headers?: Record<string, string>;
  body: unknown;
}

const { endpoints: documentedEndpoints } = JSON.parse(
  fs.readFileSync(new URL("../fixtures/documented-api-parameters.json", import.meta.url), "utf8")
) as { endpoints: Record<string, string[]> };

function findDocumentedParameters(request: RecordedRequest): string[] | undefined {
  const matches = Object.keys(documentedEndpoints).filter((endpoint) => {
    const [method, pattern] = endpoint.split(" ");
    return method === request.method && new RegExp(`^${pattern.replace(/:\w+/g, "[^/]+")}$`).test(request.path);
  });
  // Prefer /users/myself over /users/:userId
  const best = matches.sort((a, b) => a.split(":").length - b.split(":").length)[0];
  return best === undefined ? undefined : documentedEndpoints[best];
}

const apiError = (status: number, message: string): Reply => ({ status, body: { errors: [{ message, code: 7, moreInfo: "" }] } });

/** The key belongs in the header: in a URL it would end up in access logs, and here it is an unknown parameter. */
function rejectMissingKey(headers: http.IncomingHttpHeaders): Reply | undefined {
  return headers["backlog-api-key"] === TEST_API_KEY ? undefined : apiError(401, "Authentication failure.");
}

/** Backlog answers 400 to any parameter it does not know, so a typo here must fail in tests as well. */
function rejectUnknownParameter(request: RecordedRequest): Reply | undefined {
  const documented = findDocumentedParameters(request);
  if (!documented) return apiError(404, `not a documented endpoint: ${request.method} ${request.path}`);
  const unknown = [...Object.keys(request.query), ...Object.keys(request.form)].find(
    (name) => !documented.includes(name.replace(/\[\d*\]$/, "[]").replace(/^customField_\d+(\[\])?/, "customField_{id}"))
  );
  return unknown === undefined ? undefined : apiError(400, `error.unknownParameter : ${unknown}`);
}

export interface ToolCall {
  text: string;
  isError: boolean;
  requests: RecordedRequest[];
}

/**
 * Runs the real MCP server and API client against a local HTTP server that stands in for Backlog.
 * Requests go through axios and Node's HTTP stack, so the recorded paths and forms are what Backlog would receive.
 */
export async function startHarness() {
  const recorded: RecordedRequest[] = [];
  const custom = new Map<string, (request: RecordedRequest) => Reply>();

  const api = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const rawBody = Buffer.concat(chunks).toString("utf8");
      const contentType = req.headers["content-type"] ?? "";
      const query = Object.fromEntries(url.searchParams);
      const request: RecordedRequest = {
        method: req.method ?? "",
        path: url.pathname.replace(/^\/api\/v2/, ""),
        query,
        form: contentType.includes("urlencoded") ? Object.fromEntries(new URLSearchParams(rawBody)) : {},
        contentType,
        rawBody,
      };
      recorded.push(request);

      const fallback = defaultReplies.find(([method, path]) => method === request.method && path.test(request.path));
      const reply: Reply =
        rejectMissingKey(req.headers) ??
        rejectUnknownParameter(request) ??
        custom.get(`${request.method} ${request.path}`)?.(request) ??
        (fallback ? { body: fallback[2] } : apiError(404, "No such resource."));

      const isRaw = typeof reply.body === "string" || Buffer.isBuffer(reply.body);
      res.writeHead(reply.status ?? 200, {
        "content-type": isRaw ? "application/octet-stream" : "application/json;charset=utf-8",
        ...reply.headers,
      });
      res.end(isRaw ? (reply.body as string | Buffer) : JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));

  const { backlogClient } = await import("../../src/services/backlog-client.js");
  const { createBacklogMcpServer } = await import("../../src/server.js");
  backlogClient.defaults.baseURL = `http://127.0.0.1:${(api.address() as AddressInfo).port}/api/v2`;

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1.0.0" });
  await createBacklogMcpServer().connect(serverTransport);
  await client.connect(clientTransport);

  return {
    client,

    /** Overrides the answer of one endpoint until resetReplies() is called. */
    reply(endpoint: string, reply: Reply | ((request: RecordedRequest) => Reply)) {
      custom.set(endpoint, typeof reply === "function" ? reply : () => reply);
    },

    resetReplies() {
      custom.clear();
    },

    /** Calls a tool and returns its text together with the API requests it caused. */
    async call(name: string, args: Record<string, unknown> = {}): Promise<ToolCall> {
      const start = recorded.length;
      const result = await client.callTool({ name, arguments: args });
      const content = result.content as Array<{ type: string; text: string }>;
      return {
        text: content.map((part) => part.text).join("\n"),
        isError: result.isError === true,
        requests: recorded.slice(start),
      };
    },

    async close() {
      await client.close();
      api.closeAllConnections();
      await new Promise((resolve) => api.close(resolve));
    },
  };
}

export type Harness = Awaited<ReturnType<typeof startHarness>>;
