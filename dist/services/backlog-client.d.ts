import { type AxiosInstance } from "axios";
/** Accepts an address copied from the browser, e.g. "https://space.backlog.com/dashboard". */
export declare function normalizeHost(host: string): string;
export declare const backlogClient: AxiosInstance;
/**
 * Builds an API path and percent-encodes every inserted value.
 * IDs and keys come from the model, so "../projects/X" must stay a key that does not exist
 * instead of turning DELETE /issues/:key into DELETE /projects/X.
 */
export declare function apiPath(literals: TemplateStringsArray, ...values: Array<string | number>): string;
export declare function apiGet<T>(path: string, params?: Record<string, unknown>): Promise<T>;
/** Downloads a file; the JSON helpers above would corrupt binary content. */
export declare function apiDownload(path: string): Promise<Buffer>;
export declare function apiPost<T>(path: string, data?: Record<string, unknown>, params?: Record<string, unknown>): Promise<T>;
export declare function apiPatch<T>(path: string, data?: Record<string, unknown>): Promise<T>;
export declare function apiDelete<T>(path: string, params?: Record<string, unknown>): Promise<T>;
//# sourceMappingURL=backlog-client.d.ts.map