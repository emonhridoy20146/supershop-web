import {
  isErrorCode,
  type ErrorCode,
  type ListMeta,
  type ValidationIssue,
} from "@supershop/shared";

/**
 * The browser's only way to the API: same-origin `/api/v1/*`, proxied by Next.js to the API
 * server so the session cookie stays first-party (docs/02-architecture.md §5).
 */

export class ApiError extends Error {
  constructor(
    /** HTTP status; 0 when the server could not be reached. */
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details: unknown,
    readonly requestId: string | null,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** `details.rule` of a BUSINESS_RULE (or rule-based FORBIDDEN) error. */
  get rule(): string | undefined {
    return isRecord(this.details) && typeof this.details.rule === "string"
      ? this.details.rule
      : undefined;
  }

  /** `details.reason` of a CONFLICT. */
  get reason(): string | undefined {
    return isRecord(this.details) && typeof this.details.reason === "string"
      ? this.details.reason
      : undefined;
  }

  /**
   * Errors to show under form fields: validation issues, and rule or conflict errors that name
   * the field they concern (`details.field`).
   */
  get fieldErrors(): ValidationIssue[] {
    if (this.code === "VALIDATION_FAILED" && Array.isArray(this.details)) {
      return this.details.filter(
        (issue): issue is ValidationIssue =>
          isRecord(issue) && typeof issue.path === "string" && typeof issue.message === "string",
      );
    }
    if (isRecord(this.details) && typeof this.details.field === "string") {
      return [{ path: this.details.field, message: this.message }];
    }
    return [];
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export type QueryValue = string | number | boolean | null | undefined;
export type Query = Readonly<Record<string, QueryValue>>;

/** Builds `?a=1&b=x`, skipping empty values so defaults stay on the server. */
export function toQueryString(query: Query | undefined): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function parseErrorBody(status: number, payload: unknown): ApiError {
  const error = isRecord(payload) && isRecord(payload.error) ? payload.error : undefined;
  const code =
    error && isErrorCode(error.code)
      ? error.code
      : status >= 500
        ? "INTERNAL"
        : "VALIDATION_FAILED";
  const message =
    error && typeof error.message === "string" ? error.message : "Something went wrong. Try again.";
  const requestId = error && typeof error.requestId === "string" ? error.requestId : null;
  return new ApiError(status, code, message, error?.details ?? null, requestId);
}

let activeBranchId: string | null = null;

/** The branch chosen in the branch switcher; sent as `X-Branch-Id` (docs/04 §2). */
export function setActiveBranchId(branchId: string | null): void {
  activeBranchId = branchId;
}

const unauthenticatedListeners = new Set<() => void>();

/** Called when any request answers 401: the session is gone, so the app returns to sign-in. */
export function onUnauthenticated(listener: () => void): () => void {
  unauthenticatedListeners.add(listener);
  return () => unauthenticatedListeners.delete(listener);
}

export interface RequestOptions {
  readonly query?: Query;
  readonly body?: unknown;
  readonly formData?: FormData;
  /** Overrides the active branch for this call; `null` sends none. */
  readonly branchId?: string | null;
  readonly signal?: AbortSignal;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function send(
  method: Method,
  path: string,
  options: RequestOptions,
  accept = "application/json",
): Promise<Response> {
  const headers: Record<string, string> = { Accept: accept, "X-Client": "web" };
  const branchId = options.branchId === undefined ? activeBranchId : options.branchId;
  if (branchId) headers["X-Branch-Id"] = branchId;
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  try {
    return await fetch(`/api/v1${path}${toQueryString(options.query)}`, {
      method,
      headers,
      body,
      credentials: "same-origin",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      0,
      "INTERNAL",
      "Cannot reach the server. Check the connection and try again.",
      null,
      null,
    );
  }
}

async function failure(response: Response): Promise<ApiError> {
  const payload: unknown = await response.json().catch(() => null);
  const error = parseErrorBody(response.status, payload);
  if (response.status === 401) for (const listener of unauthenticatedListeners) listener();
  return error;
}

/** The file name from `Content-Disposition`, or the fallback. */
function fileNameOf(response: Response, fallback: string): string {
  const header = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(header);
  return match?.[1] ?? fallback;
}

async function request<T>(method: Method, path: string, options: RequestOptions = {}) {
  const response = await send(method, path, options);
  if (response.status === 204) return { data: undefined as T, meta: undefined };
  if (!response.ok) throw await failure(response);
  const payload: unknown = await response.json().catch(() => null);
  if (!isRecord(payload) || !("data" in payload)) {
    throw new ApiError(
      response.status,
      "INTERNAL",
      "The server sent an unexpected response. Try again.",
      null,
      null,
    );
  }
  const envelope = payload as { data: T; meta?: ListMeta };
  return { data: envelope.data, meta: envelope.meta };
}

export interface ListResult<T> {
  readonly data: readonly T[];
  readonly meta: ListMeta;
}

export const api = {
  get: async <T>(path: string, options?: RequestOptions): Promise<T> =>
    (await request<T>("GET", path, options)).data,
  list: async <T>(path: string, options?: RequestOptions): Promise<ListResult<T>> => {
    const result = await request<T[]>("GET", path, options);
    return {
      data: result.data,
      meta: result.meta ?? { page: 1, pageSize: result.data.length, total: result.data.length },
    };
  },
  /** A single object that comes with paging meta (a statement with its entries). */
  getPage: async <T>(
    path: string,
    options?: RequestOptions,
  ): Promise<{ data: T; meta: ListMeta | undefined }> => request<T>("GET", path, options),
  post: async <T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> =>
    (await request<T>("POST", path, { ...options, body })).data,
  put: async <T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> =>
    (await request<T>("PUT", path, { ...options, body })).data,
  patch: async <T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> =>
    (await request<T>("PATCH", path, { ...options, body })).data,
  delete: async <T>(path: string, options?: RequestOptions): Promise<T> =>
    (await request<T>("DELETE", path, options)).data,
  upload: async <T>(path: string, formData: FormData, options?: RequestOptions): Promise<T> =>
    (await request<T>("POST", path, { ...options, formData })).data,
  /** A POST whose answer carries `meta` beside the record (e.g. references a file did not match). */
  postWithMeta: async <T, M>(
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<{ data: T; meta: M | undefined }> => {
    const result = await request<T>("POST", path, { ...options, body });
    return { data: result.data, meta: result.meta as M | undefined };
  },
  uploadWithMeta: async <T, M>(
    path: string,
    formData: FormData,
    options?: RequestOptions,
  ): Promise<{ data: T; meta: M | undefined }> => {
    const result = await request<T>("POST", path, { ...options, formData });
    return { data: result.data, meta: result.meta as M | undefined };
  },
  /** A file (PDF, CSV, XLSX) with the name the server gives it; errors arrive as `ApiError`. */
  download: async (
    path: string,
    fallbackName: string,
    options: RequestOptions = {},
    /** POST for an export whose question travels in the body (`options.body`). */
    method: "GET" | "POST" = "GET",
  ): Promise<{ blob: Blob; fileName: string }> => {
    const response = await send(method, path, options, "*/*");
    if (!response.ok) throw await failure(response);
    return { blob: await response.blob(), fileName: fileNameOf(response, fallbackName) };
  },
};
