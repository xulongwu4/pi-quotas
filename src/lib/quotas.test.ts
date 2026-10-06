import type { AuthStorage } from "@mariozechner/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PROVIDER_FETCHERS } from "../providers/fetch.js";
import type { QuotasResult } from "../types/quotas.js";
import { clearQuotaCache, fetchContextQuotas, fetchProviderQuotas } from "./quotas.js";

const authStorage = {} as AuthStorage;
const originalDevinFetcher = PROVIDER_FETCHERS.devin;
const success: QuotasResult = {
  success: true,
  data: { provider: "devin", windows: [] },
};
const cancelled: QuotasResult = {
  success: false,
  error: { message: "Request cancelled", kind: "cancelled" },
};

function setDevinFetcher(fetcher: typeof originalDevinFetcher): void {
  (PROVIDER_FETCHERS as { devin: typeof originalDevinFetcher }).devin = fetcher;
}

afterEach(() => {
  clearQuotaCache("devin");
  setDevinFetcher(originalDevinFetcher);
  vi.restoreAllMocks();
});

describe("fetchProviderQuotas shared cancellation", () => {
  it("does not start a fetch for an already-aborted caller", async () => {
    const fetcher = vi.fn(async () => success);
    setDevinFetcher(fetcher);
    const controller = new AbortController();
    controller.abort();

    const result = await fetchProviderQuotas(authStorage, "devin", {
      force: true,
      signal: controller.signal,
    });

    expect(result).toMatchObject({
      success: false,
      error: { kind: "cancelled" },
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("keeps the shared fetch alive while another waiter remains", async () => {
    let providerSignal: AbortSignal | undefined;
    let resolveFetch!: (result: QuotasResult) => void;
    const fetcher = vi.fn(
      async (_auth: AuthStorage, signal?: AbortSignal) =>
        new Promise<QuotasResult>((resolve) => {
          providerSignal = signal;
          resolveFetch = resolve;
          signal?.addEventListener("abort", () => resolve(cancelled), {
            once: true,
          });
        }),
    );
    setDevinFetcher(fetcher);
    const first = new AbortController();
    const second = new AbortController();

    const firstResult = fetchProviderQuotas(authStorage, "devin", {
      force: true,
      signal: first.signal,
    });
    const secondResult = fetchProviderQuotas(authStorage, "devin", {
      force: true,
      signal: second.signal,
    });
    first.abort();

    expect((await firstResult).success).toBe(false);
    expect(providerSignal?.aborted).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);

    resolveFetch(success);
    expect(await secondResult).toEqual(success);
  });

  it("aborts the provider fetch after its final waiter leaves", async () => {
    let providerSignal: AbortSignal | undefined;
    const fetcher = vi.fn(
      async (_auth: AuthStorage, signal?: AbortSignal) =>
        new Promise<QuotasResult>((resolve) => {
          providerSignal = signal;
          signal?.addEventListener("abort", () => resolve(cancelled), {
            once: true,
          });
        }),
    );
    setDevinFetcher(fetcher);
    const first = new AbortController();
    const second = new AbortController();

    const firstResult = fetchProviderQuotas(authStorage, "devin", {
      force: true,
      signal: first.signal,
    });
    const secondResult = fetchProviderQuotas(authStorage, "devin", {
      force: true,
      signal: second.signal,
    });
    first.abort();
    second.abort();

    expect((await firstResult).success).toBe(false);
    expect((await secondResult).success).toBe(false);
    expect(providerSignal?.aborted).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("rate-limit backoff", () => {
  it("does not refetch a 429 result at the normal error cadence", async () => {
    const rateLimited: QuotasResult = {
      success: false,
      error: { message: "Rate limited. Please try again later.", kind: "rate_limit" },
    };
    const fetcher = vi.fn(async () => rateLimited);
    setDevinFetcher(fetcher);

    expect(await fetchProviderQuotas(authStorage, "devin")).toMatchObject(rateLimited);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
    expect(await fetchProviderQuotas(authStorage, "devin")).toMatchObject(rateLimited);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("Sign in with ChatGPT (openai OAuth)", () => {
  const originalCodexFetcher = PROVIDER_FETCHERS["openai-codex"];
  afterEach(() => {
    clearQuotaCache("openai-codex");
    (PROVIDER_FETCHERS as Record<string, unknown>)["openai-codex"] = originalCodexFetcher;
  });

  function ctxWith(credential: unknown) {
    return {
      model: { provider: "openai" },
      modelRegistry: { authStorage: { get: () => credential, getApiKey: async () => undefined } },
    } as unknown as Parameters<typeof fetchContextQuotas>[0];
  }

  it("reports the shared Codex quota for an OAuth login", async () => {
    const codex: QuotasResult = { success: true, data: { provider: "openai-codex", windows: [] } };
    const fetcher = vi.fn(async () => codex);
    (PROVIDER_FETCHERS as Record<string, unknown>)["openai-codex"] = fetcher;
    const snapshot = await fetchContextQuotas(ctxWith({ type: "oauth" }), "openai");
    expect(snapshot).toMatchObject({ provider: "openai-codex", result: codex });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  // undefined = OPENAI_API_KEY from the environment, no auth.json entry.
  it.each([{ type: "api_key" }, undefined])("is not applicable for an OpenAI API key (%o)", async (credential) => {
    const fetcher = vi.fn();
    (PROVIDER_FETCHERS as Record<string, unknown>)["openai-codex"] = fetcher;
    const snapshot = await fetchContextQuotas(ctxWith(credential), "openai");
    expect(snapshot.result).toMatchObject({ success: false, error: { kind: "not_applicable" } });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
