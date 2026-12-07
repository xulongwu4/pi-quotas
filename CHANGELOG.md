# Changelog

All notable changes to this project will be documented in this file.

## [0.10.2] - 2026-12-07

### Changed
- **Footer plan name & account format**: prefix the usage status footer with the provider plan name matching `/quotas` (e.g. `Antigravity`, `Anthropic`, `OpenAI Codex`). Pooled `pi-multiprovider` accounts append `(default)` for `Pi default` or `(<label>)` for named accounts.
## [0.10.1] - 2026-12-07

### Fixed
- **Antigravity Gemini quota group**: updated `ANTIGRAVITY_USER_AGENT` to `antigravity/cli/1.5.5` (matching `pi-antigravity` 0.16.0) so `retrieveUserQuotaSummary` returns both the `Gemini Models` and `Claude and GPT models` pools instead of omitting Gemini.

### Changed
- **Antigravity footer quotas**: filter footer windows to the quota group consumed by the active model (`Gemini` for `gemini-*`, `Claude/GPT` for `claude-*`/`gpt-*`) and drop the `Gem-`/`3p-` prefix to display `5h` and `7d`. Unrecognized models or missing groups fail open and retain the prefixes.
## [0.10.0] - 2026-10-06

### Added
- Support Pi's `openai` Sign in with ChatGPT provider: its footer and warnings show the shared ChatGPT subscription's Codex quotas (via the `openai-codex` login). OpenAI API keys stay silent.

## [0.9.0] - 2026-09-29

### Added
- **pi-multiprovider account support**: quota credentials, footer labels, dashboard headings, provider commands, and warnings follow the session's selected account. Caches and warning state are keyed by provider and account ID. No additional dependency.
- Explicit account switches and restored pins clear stale footer data and cancel old refreshes; implicit-affinity failovers are picked up on turn end or the next footer tick. Explicit-pin failovers can remain invisible to the upstream service. Credential lookups retry detected switches, fail closed on resolution errors, and release service subscriptions on shutdown.
- Review fixes: check account-specific caches/in-flight requests before OAuth resolution; skip credential resolution entirely for unsupported pooled Copilot quotas. Unknown service selections now show `account unknown` instead of potentially unrelated default-login quotas.
- Preserve upstream warning cooldowns across service activation, ignore unrelated provider switches in the footer and credential resolver, and isolate test service state between tests.
- Retry account selection when the service is replaced or the same provider switches during identity lookup, bounded to three attempts. Ambiguous accounts are omitted from the combined dashboard and no longer receive unconditional `/switch-account` advice.
- Use optional upstream `hasPool()` to restore normal quotas for confirmed unpooled providers, and verify returned credential `accountId` to reject same-label identity mismatches. Older service versions remain supported with the documented conservative limitations.
- Distinguish transient reconciliation (`account_pending`) from a lost selection (`account_unknown`). Keep the footer stable and warning throttle intact on routine announcements; startup recovery, service replacement and explicit switches still refresh immediately.
- Cancel obsolete warnings, prefer the current model provider over alias pools, and let callers with valid credentials proceed despite a concurrent caller's cached auth failure.
- Back off failed credential refreshes for 10 seconds per account while preserving warm quotas; clear stale retry identities and hide not-applicable upstream API-key footers.
- Add `npm run test:multiprovider -- <checkout>` for repeatable offline verification against the real upstream service.
- Pooled Synthetic quotas use the selected key; Codex derives its account ID from the selected token. Ambient CLI credentials, dashboard cookies, and Antigravity project IDs are not borrowed for pooled accounts.
- Pooled GitHub Copilot quotas remain unavailable because its model token cannot query GitHub usage. Account labels remain visible even when quotas are unavailable. See README for selection and service atomicity limitations.

## [0.8.0] - 2026-09-20

### Added
- **ClinePass provider**: the 5-hour, weekly and monthly ClinePass utilization percentages and their reset times, surfaced in the dashboard, `/cline:quotas`, footer status, and quota warnings. Read from `GET /api/v1/users/me/plan/usage-limits` — the undocumented endpoint the Cline web dashboard itself uses — in a single request per refresh. Credentials come from the `cline-pass` (or `cline`) entry in `auth.json` written by the pi-cline-pass extension, falling back to `CLINE_API_KEY`; the `cline`, `cline-free` and `clinepass` provider ids all map to the same account. An account without a ClinePass plan returns an empty limits array and reports no windows rather than an error.

## [0.7.0] - 2026-09-17

### Added
- **Cursor provider**: Cursor's usage percent counters and on-demand spend, surfaced in the dashboard, `/cursor:quotas`, footer status, and quota warnings. Primary source is the Connect `aiserver.v1.DashboardService/GetCurrentPeriodUsage` RPC on `api2.cursor.sh` using the `cursor` credential Pi stores after `/login cursor` (`CURSOR_ACCESS_TOKEN` as a fallback); `CURSOR_USAGE_SESSION_TOKEN` enables the cookie-authenticated `cursor.com/api/usage-summary` fallback. The token is read straight from the `cursor` OAuth credential in `auth.json` (pi-ai has no `cursor` OAuth provider, so `getApiKey("cursor")` returns nothing usable), and a rejected credential reports an actionable message instead of Cursor's bare `{"message":"Error"}` 401 body. `Cursor models` and `Other models` mirror cursor.com/dashboard/spending's Auto-selected vs named-model split (`autoPercentUsed`/`apiPercentUsed`), and `Total` is Cursor's own combined counter (`totalPercentUsed`), which is not their sum. The `includedSpend`/`limit` cents pair is not surfaced: it is a separate spend ratio matching only the payload's own `displayMessage`, with no verified dashboard surface.

## [0.6.1] - 2026-09-17

### Fixed
- **Back off when a provider rate-limits its own quota endpoint**: HTTP 429 responses now map to a dedicated `rate_limit` error kind and are cached for 5 minutes instead of the 10-second error TTL, so the 60-second footer refresh stops re-poking a throttled endpoint and keeping the limiter tripped. Prompted by `api.anthropic.com/api/oauth/usage` returning `Rate limited. Please try again later.` (`retry-after: 0`) while `/v1/messages` and `/api/oauth/profile` stayed healthy — i.e. an endpoint-specific limit, not an account or token problem.

## [0.6.0] - 2026-09-17

### Changed
- **`/quotas` only lists configured providers**: providers with no credentials anywhere Pi looks (`auth.json`, resolved provider auth, environment variables, CLI config files) are hidden from the combined dashboard instead of rendering a "No … token found" row. Detection reuses the existing `config` error kind, which every fetcher returns before making a network call, so nothing extra is requested. Single-provider commands (`/grok:quotas`, `/devin:quotas`, …) still report missing credentials, since the user asked for that provider by name; an all-unconfigured dashboard shows "No configured providers".

## [0.5.0] - 2026-09-17

### Added
- **Devin provider**: Daily and Weekly quota windows (used percentages with reset times) plus the monthly prompt-credit balance, surfaced in the dashboard, `/devin:quotas`, footer status, and quota warnings. Queries the Connect `GetUserStatus` endpoint on the Windsurf backend pi-devin streams through (catalog-class routing: always the Codeium host, not the inference `models.json` baseUrl), using the `devin` OAuth credential Pi stores after `/login devin`; `DEVIN_API_KEY` is a token fallback and `DEVIN_API_SERVER_URL` an endpoint override.
- **Anthropic 7d Fable quota**: the dashboard, `/anthropic:quotas`, footer status, and warnings now surface the per-model weekly Fable window. Verified against a live `/api/oauth/usage` payload: Fable arrives as a `limits[]` entry with `kind: "weekly_scoped"` and `scope.model.display_name: "Fable"`; the legacy flat `seven_day_fable` key is still honoured, and generic `session`/`weekly_all` limit kinds are not duplicated. Scoped windows only appear when the subscription includes the model, so other plans are unchanged.

## [0.4.1] - 2026-09-16

### Fixed
- **Antigravity quotas**: `/antigravity:quotas` now returns data. Quota calls target `daily-cloudcode-pa.googleapis.com` (the host pi-antigravity actually sends traffic to; production only echoes a static catalog) with the CLI User-Agent and `{ project }` body, honouring `ANTIGRAVITY_BASE_URL`. Token resolution now goes through `authStorage.getApiKey()` (which refreshes expired OAuth tokens) and unwraps pi-antigravity's JSON `{ token, projectId }` key; plain `google`/`gemini` API keys are no longer tried since the endpoint is OAuth-only. `retrieveUserQuotaSummary` is tried first for exact 5h/7d buckets, falling back to per-model `fetchAvailableModels`. The parser no longer discards fully-unused (100% remaining) pools.
- **Stale extension ctx errors on session replacement**: the token status footer no longer throws "This extension ctx is stale after session replacement or reload" when a session replacement (`/new`, `/fork`, `/resume`) lands while a token-status update — or the shutdown handler itself — is touching the previous session's context. All context accesses now degrade gracefully, matching the guards already used by the usage-status extension.

## [0.4.0] - 2026-08-04

### Added
- **Kimi Code provider**: rolling five-hour and weekly Coding Plan usage windows, with the `/kimi:quotas` command, dashboard, footer status, and quota warnings. Contributed by @tdslot in #19.

### Fixed
- **Modern Pi authentication compatibility**: quota checks now resolve provider credentials through `ModelRegistry` instead of relying on its removed public `authStorage` property. This restores footer quota status, quota warnings, and `/codex:quotas` on newer Pi releases while remaining compatible with older releases, preserving stored OAuth metadata (GitHub Copilot `refresh`, Codex `accountId`) and adding `getProviderAuth()` header-based Bearer extraction. Contributed by @tdslot in #18.
- **Codex quota window labels**: footer and dashboard labels now follow the server-provided window duration instead of assuming every primary window is 5h. Weekly-only responses now correctly show `7d` alongside their reset countdown. Contributed by @tdslot in #20.

## [0.3.1] - 2026-07-09

### Fixed
- **Direct Anthropic API key users**: quota monitoring no longer fails for users who registered a direct API key (`sk-ant-...`) via `pi /login` rather than an OAuth subscription token. The `/api/oauth/usage` endpoint requires OAuth credentials, so the fetch is now skipped for direct keys with a silent "not applicable" result — the footer shows nothing instead of a persistent "usage unavailable" warning, and the dashboard shows a dim note instead of a raw JSON error body. Fixes #14 (reported by @vkarasen).
- **Raw JSON error bodies**: HTTP error responses that return a JSON object (e.g. `{"error":{"message":"..."}}`) are now reduced to a clean, human-readable message across all providers, so the dashboard and notifications no longer leak raw JSON.
- **Non-interactive `/quotas` fallback**: when the TUI custom view is unavailable, the command now renders a readable per-provider summary instead of dumping raw JSON snapshots (which previously included raw HTTP error bodies).

## [0.3.0] - 2026-07-09

### Added
- **Z.ai (GLM Coding Plan) provider**: 5h/7d rolling token windows and a monthly web-search count window, with the `/zai:quotas` command and footer status. Contributed by @tdslot in #15.
- **OpenCode Go provider**: dashboard scraper for rolling 5h / weekly / monthly USD usage against Go tier limits, with the `/opencode-go:quotas` command and a token-status footer for `opencode-go*` models. Configured via `OPENCODE_GO_WORKSPACE_ID` + `OPENCODE_GO_AUTH_COOKIE` (env or config file). Contributed by @gretel (DO2THX) in #11.
- **Token usage tracking**: `/tokens` command with cross-session token/cost aggregation from JSONL session files. Contributed by @gretel (DO2THX) in #11.
- **Token usage status** footer extension and a per-feature toggle in `/quotas:settings`.
- ESLint linting is now part of the repo (`npm run lint` / `npm run lint:fix`), codifying the existing 2-space / double-quote / semicolon style as the enforced default.

### Fixed
- **Stale usage-status context**: the footer no longer repaints stale provider data after a session reload or a switch to a deferred Synthetic footer, using a generation token to cancel in-flight fetches and guarding status writes against stale-context errors. Fix contributed by @aserper in #13, with an independent approach by @Fadouse in #12 (superseded by #13 and credited here).
- Quota warning labels now use `PROVIDER_LABELS` instead of a hardcoded Anthropic label. Contributed by @gretel in #11.
- `formatTimeRemaining` now shows days when the remaining time is >= 24h (e.g. `649h30m` → `27d1h30m`). Contributed by @gretel in #11.

### Changed
- Lint conformance is now required before merge; PR #11 was converted from tab to 2-space indentation to match the repo style.

## [0.2.6] - 2026-05-14

### Added
- Quotas dashboard footer now shows the running `pi-quotas` package version.
- Dashboard render tests cover version display and pace-marker edge cases.

### Fixed
- Pace-aware quota windows now still switch to warning/high/critical colors at absolute 80%/90%/100% usage thresholds, preventing high-usage monthly quotas from staying green.
- Quotas dashboard progress bars no longer show stray accent-colored pace markers inside filled warning bars or on zero-usage bars.

## [0.2.5] - 2026-05-14

### Fixed
- Pi startup and turn handling no longer wait for footer quota refreshes or quota warning checks; remote quota requests now run in the background.
- GitHub Copilot quota checks now use Pi's stored GitHub OAuth token for the `/copilot_internal/user` endpoint, fixing `401 Bad credentials` failures with Pi 0.74 auth credentials. Reported by @6aKa in #8.

## [0.2.4] - 2026-05-06

### Added
- **Defer to Synthetic**: When pi-synthetic's usage footer is active, pi-quotas now hides its own Synthetic footer to avoid duplicate quota displays. This behavior is enabled by default and can be toggled via `/quotas:settings` → "Defer to Synthetic".

## [0.2.3] - 2026-05-06

### Changed
- Version bump only.

## [0.2.2] - 2026-05-06

### Fixed
- Anthropic subscription quota windows are hidden from the footer status line while remaining available in quota dashboards and warnings.
- README updated with Synthetic provider commands, quota windows, and credential setup.

## [0.2.1] - 2026-05-06

### Added
- Synthetic quota monitoring support, including the `/synthetic:quotas` command.
- Synthetic quota parsing for subscription requests, hourly search limits, free tool calls, weekly tokens, and rolling five-hour limits.
- Synthetic API quota fetching via the `SYNTHETIC_API_KEY` environment variable.

### Fixed
- Footer reset times now use minute precision across supported providers, matching quota warning output.
- Footer status no longer shows misleading reset tags for non-reset windows such as Codex spend cap and credit balances.
- Elapsed reset times render as `now` instead of `in now`.

## [0.2.0] - 2026-04-22

### Added
- OpenRouter quota monitoring support
- `/openrouter:quotas` command
- OpenRouter footer usage status for active OpenRouter sessions
- OpenRouter daily, weekly, and monthly USD usage tracking
- Optional OpenRouter monthly budget display when per-key spending limits are configured
- OpenRouter fetch and parser test coverage

### Improved
- Currency values now display with cents precision across the UI
- Tracking-only usage windows now show `$X.XX used` instead of confusing `$X.XX/$0.00`
- OpenRouter tracking labels are clearer: `Daily`, `Weekly`, `Monthly`
- OpenRouter period rollover times use UTC-based calculations
- README updated with OpenRouter commands, credentials, and provider details

### Fixed
- Footer status formatting for OpenRouter currency windows
- Clarity of OpenRouter tracking window presentation in the TUI
- Package lockfile version synced for the 0.2.0 release
