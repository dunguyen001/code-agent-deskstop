# Kiến trúc đề xuất (Electron + React)

* **Shell desktop:** Electron

  * **Main process:** quản lý cửa sổ, quyền truy cập hệ thống, sandbox thư mục làm việc.
  * **Preload (contextBridge):** expose API an toàn cho renderer (React) qua IPC.
* **Renderer:** ReactJS (SPA) cho Chat UI, ToolExecutionCard, Modals…
* **Orchestrator cục bộ (Node trong main):** vòng lặp agent (LangChain + OpenAI SDK tương thích Groq/LM Studio/OpenAI) + thực thi tool.
  → Không cần WebSocket hay SSE; **dùng IPC** (event-based) để stream tiến trình/thông điệp.

## Dòng dữ liệu

1. React gọi `window.agent.startSession()` → trả `sessionId`.
2. React gửi tin `window.agent.chat({ sessionId, message, settings })`.
3. Orchestrator chạy LLM + tools và **emit sự kiện** theo tiến trình:

   * `thinking`, `tool_start`, `approval_required`, `tool_end`, `final_message`, `usage`, `max_iterations`, `error`.
4. Preload chuyển tiếp các event này lên React qua callbacks `onEvent((evt) => …)`.
5. Người dùng có thể **approve/deny** khi có yêu cầu, **interrupt**, **continue** vòng lặp.

---

# IPC thay cho SSE (mapping sự kiện)

| Sự kiện UI             | IPC từ main → renderer               |
| ---------------------- | ------------------------------------ |
| show “đang suy nghĩ”   | `agent:thinking`                     |
| tool bắt đầu/kết thúc  | `agent:tool_start`, `agent:tool_end` |
| yêu cầu duyệt          | `agent:approval_required`            |
| tin cuối               | `agent:final_message`                |
| token/time             | `agent:usage`                        |
| chạm giới hạn vòng lặp | `agent:max_iterations`               |
| lỗi                    | `agent:error`                        |

Renderer gửi lệnh qua `ipcRenderer.invoke`:

* `agent:create_session`
* `agent:chat`
* `agent:approve`
* `agent:continue`
* `agent:interrupt`
* `agent:clear`

---

# Sơ đồ thư mục tối thiểu

```
desktop/
  electron/
    main.ts
    orchestrator/
      index.ts
      tools.ts
      schemas.ts
      validators.ts
    security/
      fs-guard.ts
    preload.ts
  web/
    src/
      App.tsx
      components/ChatView.tsx
      components/MessageInput.tsx
      components/ToolExecutionCard.tsx
      components/TokenMetrics.tsx
      modals/Login.tsx
      modals/ModelSelector.tsx
      modals/PendingToolApproval.tsx
      modals/MaxIterationsContinue.tsx
      state/session.ts
```

---

# Mẫu code quan trọng

### 1) `main.ts` (Electron main)

```ts
import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { AgentOrchestrator } from './orchestrator';
let win: BrowserWindow;
const orchestrator = new AgentOrchestrator();

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true
    }
  });
  win.loadURL(process.env.VITE_DEV_SERVER_URL ?? `file://${path.join(__dirname, '../renderer/index.html')}`);

  // Bắt event từ orchestrator và chuyển lên renderer
  orchestrator.onAny((eventName, payload) => {
    win.webContents.send(`agent:${eventName}`, payload);
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());

// IPC commands từ renderer
ipcMain.handle('agent:create_session', () => orchestrator.createSession());
ipcMain.handle('agent:chat', (_e, args) => orchestrator.chat(args));
ipcMain.handle('agent:approve', (_e, args) => orchestrator.approve(args));
ipcMain.handle('agent:continue', (_e, args) => orchestrator.continue(args));
ipcMain.handle('agent:interrupt', (_e, args) => orchestrator.interrupt(args));
ipcMain.handle('agent:clear', (_e, args) => orchestrator.clear(args));
```

### 2) `preload.ts` (contextBridge)

```ts
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('agent', {
  startSession: () => ipcRenderer.invoke('agent:create_session'),
  chat: (payload) => ipcRenderer.invoke('agent:chat', payload),
  approve: (payload) => ipcRenderer.invoke('agent:approve', payload),
  continue: (payload) => ipcRenderer.invoke('agent:continue', payload),
  interrupt: (payload) => ipcRenderer.invoke('agent:interrupt', payload),
  clear: (payload) => ipcRenderer.invoke('agent:clear', payload),
  onEvent: (handler: (evt: { type: string; data: any }) => void) => {
    const names = [
      'thinking','tool_start','approval_required','tool_end',
      'final_message','usage','max_iterations','error'
    ];
    const offs = names.map(n => {
      const ch = `agent:${n}`;
      const fn = (_: any, data: any) => handler({ type: n, data });
      ipcRenderer.on(ch, fn);
      return () => ipcRenderer.removeListener(ch, fn);
    });
    return () => offs.forEach(off => off());
  }
});
```

### 3) Orchestrator rút gọn (event-based)

```ts
import { EventEmitter } from 'node:events';
import { ChatOpenAI } from '@langchain/openai'; // OpenAI SDK compatible
// import tool schemas/executors/validators như tài liệu mô tả

export class AgentOrchestrator {
  private ee = new EventEmitter();
  private sessions = new Map<string, SessionState>();

  onAny(cb: (event: string, payload: any) => void) {
    const emit = this.ee.emit.bind(this.ee);
    this.ee.emit = (event: string, ...args: any[]) => { cb(event, args[0]); return emit(event, ...args); };
  }

  createSession() { /* tạo sessionId; init state; */ }

  async chat({ sessionId, message, settings }) {
    // 1) push user message
    // 2) gọi model với tool schemas (tool_choice=auto)
    // 3) lặp: nếu có tool_calls → emit('thinking'), thực thi tool (guard + approve), emit('tool_start'/'tool_end'), quay lại 2)
    // 4) nếu không có tool_calls → emit('final_message'), emit('usage')
  }

  approve({ sessionId, approved, autoApproveSession }) { /* resume pending */ }
  continue({ sessionId, continue: go }) { /* tiếp tục sau max_iterations */ }
  interrupt({ sessionId }) { /* AbortController.abort */ }
  clear({ sessionId }) { /* reset messages */ }
}
```

---

# UI React: component & props tối thiểu

* `ChatView`
  Props: `messages: Array<{role: 'user'|'assistant'|'system'|'tool', content: string, meta?: any}>`
* `MessageInput`
  Props: `onSend(message: string)`, hỗ trợ slash `/login`, `/model`, `/clear`, `/reasoning`.
* `ToolExecutionCard`
  Props: `{ name, args, status: 'pending'|'done'|'error', result?, diff? }`
* `TokenMetrics`
  Props: `{ promptTokens, completionTokens, totalTokens, elapsedMs }`
* `Modal.Login`, `Modal.ModelSelector`, `Modal.PendingToolApproval`, `Modal.MaxIterationsContinue`

**State**: dùng React Context hoặc Zustand:

```ts
type SessionStore = {
  sessionId: string;
  messages: Message[];
  tools: ToolRun[];
  metrics?: Usage;
  pausedForApproval?: { name; args; approvable: boolean };
  showReasoning: boolean;
  actions: { send(msg: string): void; approve(b: boolean): void; interrupt(): void; continue(b: boolean): void; clear(): void; };
}
```

---

# LLM “code hộ” người dùng (nền tảng tính năng)

1. **Tool “create\_file” / “edit\_file”** + **read-before-edit validator** (như tài liệu).

   * Khi người dùng gõ: *“Tạo REST API CRUD cho Todo bằng Express + Prisma”*, agent:

     * tạo file `src/server.ts`, `src/routes/todos.ts`, `prisma/schema.prisma`, …
     * hiển thị **DiffPreview** trước khi áp dụng (yêu cầu approve).
2. **Tool “execute\_command”** (giới hạn, timeouts)

   * Ví dụ: `pnpm prisma migrate dev` → luôn có **approval**.
3. **Workspace sandbox**

   * Chỉ đọc/ghi trong `WORKSPACE_ROOT` do app cấu hình; chặn path traversal.
4. **Model selection**

   * OpenAI/Groq/LM Studio (local) qua OpenAI SDK interface (chọn trong UI).
5. **Max iteration & Interrupt**

   * Giống tài liệu CLI: giới hạn vòng lặp, hỏi tiếp tục, cho phép Esc để dừng.

---

# Bảo mật & ổn định trên desktop

* **API keys** lưu local (Keytar hoặc file mã hoá). Renderer **không** đọc key trực tiếp; chỉ gửi lệnh qua IPC.
* **Rate limiting** ở orchestrator để tránh spam.
* **Audit log** per-session (ghi sự kiện, tool runs; che khoá bí mật).
* **Command exec**: chỉ whitelist lệnh ngắn, đặt timeout, cấm spawn server nền.

---

# Build/Dev/Pack

* Dev: `pnpm dev` chạy Vite (renderer) + Electron (main) với `concurrently`.
* Pack: `electron-builder` tạo installer cho Win/macOS/Linux.
* Tùy chọn **Tauri + React** nếu bạn muốn footprint nhỏ hơn; IPC mapping tương tự (Tauri commands thay cho ipcMain).

---

# Bạn có thể bắt đầu ngay với 3 bước

1. **Scaffold Electron + React + Preload** (theo mẫu ở trên).
2. **Nhúng Orchestrator** (LangChain + OpenAI SDK) và port lại **tool schemas/executors/validators** từ tài liệu sang môi trường Node của main process.
3. **Nối UI ↔ IPC events**: render `thinking`, tool cards, diff preview, approve modal, metrics.

Nếu bạn muốn, mình có thể tạo skeleton repo (Electron + React + orchestrator + 1–2 tool mẫu `read_file/create_file`) để bạn chạy được “hello world” chat và thấy event stream trong UI.

---

# Lộ trình / Roadmap

- MVP: xem `docs/MVP.md` — phạm vi tối thiểu để chạy chat, stream sự kiện qua IPC, chỉnh sửa file có duyệt trước, bảo vệ thư mục làm việc, UI cơ bản và guard đơn giản.
- Production: xem `docs/PRODUCTION.md` — đa nhà cung cấp model, công cụ cứng hoá (whitelist/timeout), lưu phiên & audit log, bảo mật khóa bằng Keytar, packaging + auto-update, kiểm thử & quan sát.
