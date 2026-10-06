import type {
  ExtensionAPI,
  ExtensionContext,
} from "@mariozechner/pi-coding-agent";
import {
  QUOTAS_CONFIG_UPDATED_EVENT,
  QUOTAS_EXTENSIONS_REGISTER_EVENT,
  QUOTAS_EXTENSIONS_REQUEST_EVENT,
  type QuotasConfigUpdatedPayload,
  configLoader,
} from "../../config.js";
import { trackMultiProvider } from "../../lib/multiprovider.js";
import {
  fetchContextQuotas,
  normalizeQuotaProvider,
  PROVIDER_LABELS,
} from "../../lib/quotas.js";
import { formatQuotaUsage } from "../../utils/quotas-format.js";
import {
  assessWindow,
  formatResetTiming,
  type RiskSeverity,
} from "../../utils/quotas-severity.js";

const COOLDOWN_MS = 60 * 60 * 1000;
const MIN_FETCH_INTERVAL_MS = 30_000;

type AlertState = { lastSeverity: RiskSeverity; lastNotifiedAt: number };
const alertState = new Map<string, AlertState>();
let lastFetchAt = 0;

function shouldNotify(key: string, severity: RiskSeverity): boolean {
  const current = alertState.get(key);
  if (!current) return true;
  const order: RiskSeverity[] = ["none", "warning", "high", "critical"];
  if (order.indexOf(severity) > order.indexOf(current.lastSeverity))
    return true;
  if (severity === "high" || severity === "critical") return true;
  if (severity === "warning")
    return Date.now() - current.lastNotifiedAt >= COOLDOWN_MS;
  return false;
}

function markNotified(key: string, severity: RiskSeverity): void {
  alertState.set(key, { lastSeverity: severity, lastNotifiedAt: Date.now() });
}

function clearAlertState(): void {
  alertState.clear();
  lastFetchAt = 0;
}

export default async function (pi: ExtensionAPI) {
  await configLoader.load();
  let enabled = configLoader.getConfig().quotaWarnings;
  let currentContext: ExtensionContext | undefined;
  let controller: AbortController | undefined;
  let needsRefresh = true;
  const stopTracking = trackMultiProvider(pi, (ctx, changedProvider, replaced) => {
    const next = ctx ?? currentContext;
    if (!next || !enabled) return;
    if (changedProvider && normalizeQuotaProvider(changedProvider) !== normalizeQuotaProvider(next.model?.provider)) return;
    currentContext = next;
    controller?.abort();
    if (changedProvider || replaced || needsRefresh) lastFetchAt = -Infinity;
    scheduleCheck(next, true);
  });
  async function check(ctx: ExtensionContext, onlyNew: boolean): Promise<void> {
    const provider = normalizeQuotaProvider(ctx.model?.provider);
    if (!ctx.hasUI || !provider) return;
    const now = Date.now();
    if (onlyNew && now - lastFetchAt < MIN_FETCH_INTERVAL_MS) return;
    lastFetchAt = now;
    needsRefresh = true;

    controller?.abort();
    const pending = new AbortController();
    controller = pending;
    const { result, account, accountId } = await fetchContextQuotas(ctx, ctx.model?.provider ?? provider, { signal: pending.signal });
    if (pending.signal.aborted || currentContext !== ctx || !enabled) return;
    needsRefresh = !result.success && (result.error.kind === "account_unknown" || result.error.kind === "account_pending");
    if (!result.success) return;
    // Alert state is per account: another account's windows are fresh news.
    const identity = accountId ?? `${ctx.model?.provider ?? provider}:pi:default`;
    const scope = `${provider}@${identity}`;

    const risky = result.data.windows
      .map((window) => ({ window, assessment: assessWindow(window) }))
      .filter((entry) => entry.assessment.severity !== "none");
    if (risky.length === 0) return;

    const toNotify = onlyNew
      ? risky.filter((entry) =>
        shouldNotify(
          `${scope}:${entry.window.label}`,
          entry.assessment.severity,
        ),
      )
      : risky;
    if (toNotify.length === 0) return;

    for (const entry of toNotify) {
      markNotified(
        `${scope}:${entry.window.label}`,
        entry.assessment.severity,
      );
    }

    const providerName = account ? `${PROVIDER_LABELS[provider]} (${account})` : PROVIDER_LABELS[provider];

    const lines = toNotify.map(({ window, assessment }) => {
      const projected = Math.round(assessment.projectedPercent);
      // Balance-style windows have no reset to announce
      const resetText = window.resetsAt != null
        ? `, resets ${formatResetTiming(window.resetsAt)}`
        : "";
      const usage = formatQuotaUsage(window);
      return `- ${window.label}: ${usage}, projected ${projected}% (${assessment.severity})${resetText}`;
    });

    const level = toNotify.some(
      (entry) =>
        entry.assessment.severity === "critical" ||
        entry.assessment.severity === "high",
    )
      ? "error"
      : "warning";
    ctx.ui.notify(`${providerName} quota warning:\n${lines.join("\n")}`, level);
  }

  function scheduleCheck(ctx: ExtensionContext, onlyNew: boolean): void {
    void check(ctx, onlyNew).catch(() => {
      // Quota warnings are opportunistic; never let a failed quota check block Pi events.
    });
  }

  pi.events.on(QUOTAS_CONFIG_UPDATED_EVENT, (data: unknown) => {
    enabled = (data as QuotasConfigUpdatedPayload).config.quotaWarnings;
    if (!enabled) {
      controller?.abort();
      clearAlertState();
      return;
    }
    if (currentContext) {
      clearAlertState();
      scheduleCheck(currentContext, false);
    }
  });

  pi.on("session_start", (_event, ctx) => {
    currentContext = ctx;
    clearAlertState();
    if (!enabled) return;
    scheduleCheck(ctx, false);
  });

  pi.on("turn_end", (_event, ctx) => {
    currentContext = ctx;
    if (!enabled) return;
    scheduleCheck(ctx, true);
  });

  pi.on("model_select", async (_event, ctx) => {
    currentContext = ctx;
    controller?.abort();
    clearAlertState();
  });

  pi.on("session_shutdown", async () => {
    currentContext = undefined;
    controller?.abort();
    stopTracking();
    clearAlertState();
  });

  pi.events.on(QUOTAS_EXTENSIONS_REQUEST_EVENT, () => {
    if (configLoader.getConfig().quotaWarnings) {
      pi.events.emit(QUOTAS_EXTENSIONS_REGISTER_EVENT, {
        feature: "quotaWarnings",
      });
    }
  });
}
