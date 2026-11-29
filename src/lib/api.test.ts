import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  api,
  ApiError,
  onUnauthenticated,
  parseErrorBody,
  setActiveBranchId,
  toQueryString,
} from "./api";

function respond(status: number, body?: unknown) {
  return vi.fn().mockImplementation(
    async () =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
}

describe("toQueryString", () => {
  it("skips empty values and encodes the rest", () => {
    expect(
      toQueryString({ q: "rice & dal", page: 2, empty: "", none: undefined, flag: false }),
    ).toBe("?q=rice+%26+dal&page=2&flag=false");
    expect(toQueryString({})).toBe("");
    expect(toQueryString(undefined)).toBe("");
  });
});

describe("ApiError", () => {
  it("maps the error envelope", () => {
    const error = parseErrorBody(422, {
      error: {
        code: "BUSINESS_RULE",
        message: "Credit limit exceeded",
        details: { rule: "CREDIT_LIMIT" },
        requestId: "r-1",
      },
    });
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: "BUSINESS_RULE",
      message: "Credit limit exceeded",
      requestId: "r-1",
    });
    expect(error.rule).toBe("CREDIT_LIMIT");
  });

  it("falls back to a safe message for unexpected bodies", () => {
    const error = parseErrorBody(502, "<html>Bad gateway</html>");
    expect(error).toMatchObject({ code: "INTERNAL", message: "Something went wrong. Try again." });
  });

  it("exposes field errors for validation and field-specific rules", () => {
    const validation = parseErrorBody(400, {
      error: {
        code: "VALIDATION_FAILED",
        message: "Check",
        details: [{ path: "name", message: "Required" }, { bad: 1 }],
      },
    });
    expect(validation.fieldErrors).toEqual([{ path: "name", message: "Required" }]);
    const duplicate = parseErrorBody(409, {
      error: {
        code: "CONFLICT",
        message: "Code taken",
        details: { reason: "DUPLICATE", field: "code" },
      },
    });
    expect(duplicate.reason).toBe("DUPLICATE");
    expect(duplicate.fieldErrors).toEqual([{ path: "code", message: "Code taken" }]);
  });
});

describe("api", () => {
  beforeEach(() => {
    setActiveBranchId(null);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls same-origin /api/v1 with the active branch and unwraps data", async () => {
    const fetchMock = respond(200, { data: { id: "1" } });
    vi.stubGlobal("fetch", fetchMock);
    setActiveBranchId("branch-1");
    await expect(api.get("/things/1", { query: { full: true } })).resolves.toEqual({ id: "1" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/things/1?full=true");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers).toMatchObject({ "X-Branch-Id": "branch-1", "X-Client": "web" });
  });

  it("sends JSON bodies and returns list metadata", async () => {
    const fetchMock = respond(200, {
      data: [{ id: "a" }],
      meta: { page: 1, pageSize: 25, total: 1 },
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await api.list("/things", { branchId: null });
    expect(result.meta.total).toBe(1);
    await api.post("/things", { name: "x" });
    const init = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect(init.body).toBe('{"name":"x"}');
    expect(init.headers).toMatchObject({ "Content-Type": "application/json" });
  });

  it("handles 204 and throws ApiError on failures", async () => {
    vi.stubGlobal("fetch", respond(204));
    await expect(api.post("/auth/logout")).resolves.toBeUndefined();
    vi.stubGlobal(
      "fetch",
      respond(403, { error: { code: "FORBIDDEN", message: "No", details: { missing: ["x"] } } }),
    );
    await expect(api.get("/x")).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("tells listeners when the session is gone", async () => {
    const listener = vi.fn();
    const stop = onUnauthenticated(listener);
    vi.stubGlobal(
      "fetch",
      respond(401, { error: { code: "UNAUTHENTICATED", message: "Sign in" } }),
    );
    await expect(api.get("/auth/me")).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });

  it("treats a success without the data envelope as an error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => new Response("<html></html>", { status: 200 })),
    );
    await expect(api.get("/x")).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("reports an unreachable server in plain words", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(api.get("/x")).rejects.toMatchObject({
      status: 0,
      message: expect.stringContaining("Cannot reach"),
    });
  });
});
