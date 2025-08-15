# MVP Plan (Electron + React Agent Desktop)

## Goals

- Deliver a working local desktop app that can chat with an LLM and safely make code edits in a user-selected workspace.
- Stream progress to the UI via IPC; require approval for file changes before applying.
- Keep security simple and explicit while enabling fast iteration.

## Scope & Constraints

- Single-window Electron app with React renderer.
- One model provider via OpenAI-compatible SDK (OpenAI or LM Studio/local).
- In-memory session state; no durable storage beyond temporary settings.
- No background servers; no network calls from renderer beyond dev tooling.

## Supported Models

- OpenAI-compatible HTTP API (choose one): OpenAI API, Groq, or LM Studio (local).
- Configure via env vars: `AI_PROVIDER=openai|groq|lmstudio`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`.
- MVP uses provider in Electron main (Node) and never exposes keys to renderer.

## Core Features

- Session lifecycle: create, chat, render streamed events, reset.
- Event stream: `thinking`, `tool_start`, `tool_end`, `final_message`, `error`.
- Streaming deltas: `delta` events to progressively render assistant text.
- Optional approval flow for file edits with diff preview.
- Max-iterations guard with a simple continue/stop modal; interrupt handling.
- Provider streaming: orchestrator aggregates streaming deltas and emits a single `final_message` for now.
- Projects: a project equals a folder; select a folder to create a project, and create multiple chat sessions under that project.

## IPC Contract (MVP)

- Renderer → Main (invoke): `agent:create_session`, `agent:chat`, `agent:approve`, `agent:continue`, `agent:interrupt`, `agent:clear`.
- Main → Renderer (events): `agent:thinking`, `agent:tool_start`, `agent:tool_end`, `agent:final_message`, `agent:error`.
- Optional (if implemented): `agent:approval_required`, `agent:usage`, `agent:max_iterations`.

## Tools (MVP Subset)

- `read_file(path)` — read within `WORKSPACE_ROOT`.
- `create_file(path, contents)` — approval required if enabled.
- `edit_file(path, patch)` — requires read-before-edit validation and diff preview; approval required.
- `execute_command(cmd, args)` — disabled or stubbed in MVP (no background processes).
- Path guard: deny traversal outside `WORKSPACE_ROOT`; normalized paths only.

## Security Baseline

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false` in renderer.
- Strict `preload` that only exposes whitelisted IPC methods.
- API key never exposed to renderer; stored in memory in main process.
- Rate limit chat calls in orchestrator to avoid rapid reentry.

## UI Components

- `ChatView` — shows messages and tool events.
- `MessageInput` — supports `/model`, `/clear` commands.
- `ToolExecutionCard` — name, args, status, result, diff preview.
- `TokenMetrics` — optional: elapsed time, token usage if available.
- Modals — `Login/Key`, `ModelSelector`, `PendingToolApproval`, `MaxIterationsContinue`.

## Dev Workflow

- Run renderer via Vite; run Electron main with hot reload.
- `pnpm dev` to start both with `concurrently` (example; scripts as per repo).
- No packaging required for MVP; run locally from source.

### Quickstart

- Install deps: `pnpm install` (requires network). Alternative: `npm i`.
- Optional: `export WORKSPACE_ROOT=$(pwd)` to restrict file tools to this folder.
- Start dev: `pnpm dev`.
- Try commands in chat: `create file examples/hello.txt ::: Hello MVP` then approve; `edit file examples/hello.txt ::: REPLACE\nNew content`.
- To enable LLM replies, set env vars before starting, e.g.:
  - `export AI_PROVIDER=openai`
  - `export AI_API_KEY=sk-...`
  - `export AI_MODEL=gpt-4o-mini` (or for Groq: `llama-3.1-70b-versatile`)

## Acceptance Checklist

- Start app, enter key, select model; create session successfully.
- Send a prompt; UI shows `thinking` and receives a `final_message`.
- Ask the model to create/edit a file; app shows diff preview and requires approval; applying writes inside `WORKSPACE_ROOT` only.
- Interrupt works; hitting max iterations prompts to continue.
- No crash on invalid inputs; errors surface via `agent:error`.

## Out of Scope (MVP)

- Multiple providers and model fallbacks.
- Command execution and long-running background tasks.
- Persistent audit logs, undo/rollback, multi-file batch edits.
- Auto-update, code signing, or installers.
- Projects: click "Choose Folder" to pick your project directory. A new session is created bound to that project's working dir. You can change the folder anytime to start fresh sessions for another project.
