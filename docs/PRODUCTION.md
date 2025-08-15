# Production Plan (Electron + React Agent Desktop)

## Objectives

- Ship a secure, reliable, and updatable desktop app for agentic coding.
- Support multiple model providers with robust guardrails and observability.
- Improve UX with persistence, approvals queue, and recovery.

## Feature Summary

- Multi-provider model matrix (OpenAI, Groq, LM Studio/local) with per-model defaults and fallbacks.
- Hardened tool execution with approvals, whitelists, and timeouts.
- Session persistence, export/import, and audit logs.
- Installers, auto-updates, code signing, and telemetry (opt-in).

## Model Providers

- Providers: OpenAI, Groq, LM Studio (OpenAI-compatible API layer).
- UI: Model selector with cost/latency hints and validation.
- Policy: Per-environment config for allowed providers/models.

## Tools & Guardrails

- File Tools: Multi-file diffs, batch apply, conflict detection, rollback/undo.
- Command Exec: Strict whitelist, per-command timeout, output capture; always approval-gated; no background daemons.
- Validators: Strong, schema-first argument validation; sanitized tool output and errors.
- Workspace Sandbox: Immutable `WORKSPACE_ROOT`, path normalization, deny symlinks out.

## Security & Secrets

- Secrets: Store API keys with Keytar (OS keystore); encrypt settings at rest.
- Renderer: No raw secret exposure; IPC payload redaction.
- Hardening: CSP, disabled `remote`, limited `shell`, input sanitization.
- Logging: Secret redaction in logs/events; secure log rotation.

## Reliability & Observability

- Audit Logs: Per-session structured logs (tool runs, approvals, errors, usage).
- Rate Limits & Backpressure: Prevent tool/LLM spam; queue management.
- Crash Handling: Crash reports, safe resume on restart, partial state recovery.
- Metrics: Token/time usage, model/provider performance; feature flags.

## UX & Productivity

- Session Persistence: Reopen sessions; search; export/import.
- Approvals: Queue UI, diff annotations, risk copy, keyboard shortcuts.
- Theming & A11y: Light/dark themes; accessibility pass; shortcuts.

## Packaging & Updates

- Build: `electron-builder` for macOS/Windows/Linux; universal x64/arm64 where applicable.
- Code Signing & Notarization: Per-OS configuration and CI secrets.
- Updates: Differential auto-updates with release channels and rollback.

## Quality & Testing

- Tests: Unit (orchestrator/tools/validators), IPC contract tests, and E2E smoke.
- CI: Lint, typecheck, unit, and packaging dry-run.
- Release: Changelogs, semver, and staged rollouts.

## Governance & Policy

- Tool Policy: Admin-configurable allow/deny lists, path policies, environment profiles (dev/prod).
- Privacy: Clear data handling; opt-in telemetry; offline mode support.

## Rollout Checklist

- Security review complete; secrets handled via OS keystore.
- Installer builds signed and verified; auto-update tested.
- Model provider quotas and fallbacks validated.
- Logs and metrics confirmed redacted and rotated.
- Docs and support playbooks published.
