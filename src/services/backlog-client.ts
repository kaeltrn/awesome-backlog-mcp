import axios, { type AxiosInstance } from "axios";
import http from "http";
import https from "https";

function getEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    console.error(`ERROR: ${key} environment variable is required`);
    process.exit(1);
  }
  return value;
}

/** Accepts an address copied from the browser, e.g. "https://space.backlog.com/dashboard". */
export function normalizeHost(host: string): string {
  return host.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
}

function createBacklogClient(): AxiosInstance {
  const host = normalizeHost(getEnv("BACKLOG_HOST"));
  const apiKey = getEnv("BACKLOG_API_KEY").trim();

  const client = axios.create({
    baseURL: `https://${host}/api/v2`,
    timeout: 30000,
    adapter: "http", // Force Node.js http adapter — avoids "fetch failed" in axios 1.7+
    maxRedirects: 0, // The API never redirects; following one would hand the key to another server
    httpAgent: new http.Agent({ keepAlive: true }),
    httpsAgent: new https.Agent({ keepAlive: true }),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      // Backlog also accepts the key as a URL parameter, but URLs end up in access logs
      "Backlog-API-Key": apiKey,
    },
  });

  return client;
}

export const backlogClient = createBacklogClient();

/**
 * Builds an API path and percent-encodes every inserted value.
 * IDs and keys come from the model, so "../projects/X" must stay a key that does not exist
 * instead of turning DELETE /issues/:key into DELETE /projects/X.
 */
export function apiPath(literals: TemplateStringsArray, ...values: Array<string | number>): string {
  return literals.reduce((path, literal, i) => {
    const value = String(values[i - 1]);
    // encodeURIComponent keeps dots, and a "." or ".." segment would still change the path
    if (["", ".", ".."].includes(value.trim())) {
      throw new Error(`Invalid ID or key: "${value}"`);
    }
    return path + encodeURIComponent(value) + literal;
  });
}

/**
 * Backlog API write operations (POST/PATCH) require application/x-www-form-urlencoded,
 * NOT JSON — especially for dynamic keys like customField_xxx.
 * null values are sent as empty string (Backlog's way to clear a field).
 * Lists are sent as key[0], key[1]…; an empty list is sent as "key[]=" to clear the field.
 */
function toFormEncoded(data: Record<string, unknown>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (value === null) {
      params.append(key, "");
    } else if (Array.isArray(value)) {
      if (value.length === 0) params.append(`${key}[]`, "");
      value.forEach((item, i) => params.append(`${key}[${i}]`, String(item)));
    } else {
      params.append(key, String(value));
    }
  }
  return params;
}

export async function apiGet<T>(
  path: string,
  params?: Record<string, unknown>
): Promise<T> {
  const response = await backlogClient.get<T>(path, { params });
  return response.data;
}

/** Downloads a file; the JSON helpers above would corrupt binary content. */
export async function apiDownload(path: string): Promise<Buffer> {
  const response = await backlogClient.get<ArrayBuffer>(path, { responseType: "arraybuffer" });
  return Buffer.from(response.data);
}

export async function apiPost<T>(
  path: string,
  data?: Record<string, unknown>,
  params?: Record<string, unknown>
): Promise<T> {
  const response = await backlogClient.post<T>(
    path,
    data ? toFormEncoded(data) : undefined,
    {
      params,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    }
  );
  return response.data;
}

export async function apiPatch<T>(
  path: string,
  data?: Record<string, unknown>
): Promise<T> {
  const response = await backlogClient.patch<T>(
    path,
    data ? toFormEncoded(data) : undefined,
    { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
  );
  return response.data;
}

export async function apiDelete<T>(
  path: string,
  params?: Record<string, unknown>
): Promise<T> {
  const response = await backlogClient.delete<T>(path, { params });
  return response.data;
}
