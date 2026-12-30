import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import {
  fetchFromBackend,
  handleBackendError,
  validateSnowflakeId,
  validateNumericId,
  BackendError,
} from "../lib/backend-client";

let lastFetchInit: RequestInit | undefined;

global.fetch = async (url: string | URL | Request, init?: RequestInit) => {
  lastFetchInit = init;
  const urlStr = typeof url === "string" ? url : url.toString();

  if (init?.signal?.aborted) {
    const error = new Error("The operation was aborted");
    error.name = "AbortError";
    throw error;
  }

  if (urlStr.includes("/timeout")) {
    return new Promise((_, reject) => {
      setTimeout(() => {
        const error = new Error("The operation was aborted");
        error.name = "AbortError";
        reject(error);
      }, 100);
    });
  }

  if (urlStr.includes("/slow")) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve({ ok: true, status: 200, json: async () => ({}) } as Response), 50);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        const error = new Error("The operation was aborted");
        error.name = "AbortError";
        reject(error);
      });
    });
  }

  if (urlStr.includes("/network-error")) {
    throw new Error("Network connection failed");
  }

  if (urlStr.includes("/api/guilds/123/raids")) {
    return {
      ok: true,
      status: 200,
      json: async () => ({ raids: [] }),
    } as Response;
  }

  if (urlStr.includes("/api/raids/456")) {
    return {
      ok: false,
      status: 404,
      json: async () => ({
        error: "NOT_FOUND",
        message: "Raid not found",
      }),
    } as Response;
  }

  if (urlStr.includes("/api/guilds")) {
    return {
      ok: true,
      status: 200,
      json: async () => ({ guilds: [] }),
    } as Response;
  }

  return {
    ok: false,
    status: 500,
    json: async () => ({ error: "UNKNOWN" }),
  } as Response;
};

describe("backend-client", () => {
  let consoleErrorSpy: typeof console.error;
  let errorLogs: unknown[][] = [];

  beforeEach(() => {
    errorLogs = [];
    consoleErrorSpy = console.error;
    console.error = (...args: unknown[]) => {
      errorLogs.push(args);
    };
  });

  afterEach(() => {
    console.error = consoleErrorSpy;
  });

  describe("fetchFromBackend", () => {
    it("should fetch successfully from backend", async () => {
      const result = await fetchFromBackend("/api/guilds");
      assert.deepStrictEqual(result, { guilds: [] });
    });

    describe("internal API token", () => {
      const originalToken = process.env.INTERNAL_API_TOKEN;

      afterEach(() => {
        if (originalToken === undefined) {
          delete process.env.INTERNAL_API_TOKEN;
        } else {
          process.env.INTERNAL_API_TOKEN = originalToken;
        }
      });

      it("should send X-Internal-Api-Token header when configured", async () => {
        process.env.INTERNAL_API_TOKEN = "test-token";
        await fetchFromBackend("/api/guilds");
        const headers = new Headers(lastFetchInit?.headers);
        assert.strictEqual(headers.get("X-Internal-Api-Token"), "test-token");
      });

      it("should preserve caller headers and override a spoofed token header", async () => {
        process.env.INTERNAL_API_TOKEN = "test-token";
        await fetchFromBackend("/api/guilds", {
          headers: { "X-Custom": "1", "X-Internal-Api-Token": "spoofed" },
        });
        const headers = new Headers(lastFetchInit?.headers);
        assert.strictEqual(headers.get("X-Custom"), "1");
        assert.strictEqual(headers.get("X-Internal-Api-Token"), "test-token");
      });

      it("should not send the header and should warn when not configured", async () => {
        delete process.env.INTERNAL_API_TOKEN;
        const warnings: unknown[][] = [];
        const originalWarn = console.warn;
        console.warn = (...args: unknown[]) => {
          warnings.push(args);
        };
        try {
          await fetchFromBackend("/api/guilds");
        } finally {
          console.warn = originalWarn;
        }
        const headers = new Headers(lastFetchInit?.headers);
        assert.strictEqual(headers.has("X-Internal-Api-Token"), false);
        assert.ok(warnings.some((w) => w[0]?.toString().includes("INTERNAL_API_TOKEN")));
      });
    });

    it("should propagate 404 errors from backend", async () => {
      await assert.rejects(
        async () => {
          await fetchFromBackend("/api/raids/456");
        },
        (error: unknown) => {
          assert.ok(error instanceof BackendError);
          assert.strictEqual(error.status, 404);
          assert.strictEqual(error.errorData?.error, "NOT_FOUND");
          return true;
        }
      );
    });

    it("should handle network errors with 503 and fixed message", async () => {
      await assert.rejects(
        async () => {
          await fetchFromBackend("/network-error");
        },
        (error: unknown) => {
          assert.ok(error instanceof BackendError);
          assert.strictEqual(error.status, 503);
          assert.strictEqual(error.message, "Backend unavailable");
          assert.ok(errorLogs.some((log) => log[0]?.toString().includes("[Backend] Connection failed")));
          return true;
        }
      );
    });

    it("should handle timeout with 504 and fixed message", async () => {
      await assert.rejects(
        async () => {
          await fetchFromBackend("/timeout");
        },
        (error: unknown) => {
          assert.ok(error instanceof BackendError);
          assert.strictEqual(error.status, 504);
          assert.strictEqual(error.message, "Backend request timeout");
          assert.ok(errorLogs.some((log) => log[0]?.toString().includes("[Backend] Request timeout")));
          return true;
        }
      );
    });
  });

  describe("fetchFromBackend の timeoutMs", () => {
    it("指定した時間を過ぎたら 504", async () => {
      await assert.rejects(
        fetchFromBackend("/slow", {}, { timeoutMs: 5 }),
        (error: unknown) => error instanceof BackendError && error.status === 504
      );
    });

    it("指定した時間内なら成功する", async () => {
      assert.deepStrictEqual(await fetchFromBackend("/slow", {}, { timeoutMs: 5000 }), {});
    });
  });

  describe("handleBackendError", () => {
    it("should return proper response for BackendError with status 404", () => {
      const error = new BackendError(
        404,
        { error: "NOT_FOUND", message: "Resource not found" },
        "Resource not found"
      );
      const response = handleBackendError(error);
      assert.strictEqual(response.status, 404);
    });

    it("should return 503 for network errors without exposing details", () => {
      const error = new BackendError(503, null, "Backend unavailable");
      const response = handleBackendError(error);
      assert.strictEqual(response.status, 503);
    });

    it("should return 500 for unexpected errors", () => {
      const error = new Error("Something went wrong");
      const response = handleBackendError(error);
      assert.strictEqual(response.status, 500);
    });
  });

  describe("validateSnowflakeId", () => {
    it("should accept valid numeric string", () => {
      const error = validateSnowflakeId("123456789012345678", "guildId");
      assert.strictEqual(error, null);
    });

    it("should reject non-numeric string", () => {
      const error = validateSnowflakeId("abc123", "guildId");
      assert.ok(error?.includes("guildId"));
      assert.ok(error?.includes("numeric"));
    });

    it("先頭が 0 の ID は拒否する（bot が数値に変換すると別の文字列と同じ ID になるため）", () => {
      for (const id of ["0", "0123456789012345678"]) {
        assert.ok(validateSnowflakeId(id, "userId"), id);
      }
    });

    it("should reject empty string", () => {
      const error = validateSnowflakeId("", "guildId");
      assert.ok(error);
    });
  });

  describe("validateNumericId", () => {
    it("should accept valid numeric string", () => {
      const error = validateNumericId("123", "raidId");
      assert.strictEqual(error, null);
    });

    it("should reject non-numeric string", () => {
      const error = validateNumericId("12abc", "raidId");
      assert.ok(error?.includes("raidId"));
    });
  });
});
