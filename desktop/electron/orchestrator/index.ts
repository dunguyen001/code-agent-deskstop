import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { ToolRun } from './tools';
import { FsGuard } from '../security/fs-guard';
import { AIProvider, makeProviderFromEnv } from './providers';
import { Projects, Project } from './projects';
import { ToolRunner, makeToolRegistry } from '../tools/tools';
import { ALL_TOOL_SCHEMAS, APPROVAL_REQUIRED_TOOLS, DANGEROUS_TOOLS } from '../tools/tool-schemas';
import { buildDefaultSystemMessage } from './system';

export type Message = { role: 'user' | 'assistant' | 'system' | 'tool'; content: string; meta?: any };

type SessionState = {
  id: string;
  messages: Message[];
  interrupted?: boolean;
  pendingApproval?: {
    name: string;
    args: any;
    resolve?: (approved: boolean) => void;
  } | null;
  tools: ToolRun[];
  provider?: AIProvider;
  model?: string;
};

export class AgentOrchestrator {
  private ee = new EventEmitter();
  private sessions = new Map<string, SessionState>();
  private projects = new Projects();

  onAny(cb: (event: string, payload: any) => void) {
    const emit = this.ee.emit.bind(this.ee);
    this.ee.emit = (event: string, ...args: any[]) => {
      cb(event, args[0]);
      return emit(event, ...args);
    };
  }

  createSession(payload?: { projectId?: string }) {
    let project: Project | undefined;
    const projectId = payload?.projectId;
    if (projectId) {
      project = this.projects.get(projectId);
      if (!project) throw new Error('invalid project');
    } else {
      const fallbackDir = process.env.WORKSPACE_ROOT || process.cwd();
      project = this.projects.ensureByDir(fallbackDir);
    }
    const id = randomUUID();
    const fsGuard = new FsGuard(project!.dir);
    const runner = new ToolRunner(fsGuard);

    const envProv = makeProviderFromEnv();

    const systemMsg = buildDefaultSystemMessage({
      providerName: envProv?.provider?.name,
      model: envProv?.model,
      project: project!,
    });

    this.sessions.set(id, { id, messages: [{ role: 'system', content: systemMsg }], tools: [], provider: envProv?.provider, model: envProv?.model });
    // Store tool runner per session
    (this as any)[`runner:${id}`] = runner;
    return id;
  }

  async chat({ sessionId, message }: { sessionId: string; message: string }) {
    const s = this.sessions.get(sessionId);
    if (!s) throw new Error('invalid session');
    s.messages.push({ role: 'user', content: message });
    this.ee.emit('thinking', { sessionId });

    // Try provider streaming first; fallback to stub
    const streamed = await this.tryProviderStream(sessionId);
    if (!streamed) {
      // MVP: stubbed behavior + simple tool trigger by command-like text
      const toolTriggered = await this.maybeRunTool(sessionId, message);
      const reply = toolTriggered ?? (await this.fakeModelRespond(message));
      s.messages.push({ role: 'assistant', content: reply });
      this.ee.emit('final_message', { sessionId, message: reply });
    }
  }

  approve({ sessionId, approved }: { sessionId: string; approved: boolean }) {
    const s = this.sessions.get(sessionId);
    if (s?.pendingApproval?.resolve) {
      s.pendingApproval.resolve(approved);
      s.pendingApproval = null;
    }
  }

  continue(_payload: { sessionId: string; continue: boolean }) {
    // Placeholder for max-iteration gating
  }

  interrupt({ sessionId }: { sessionId: string }) {
    const s = this.sessions.get(sessionId);
    if (s) s.interrupted = true;
  }

  clear({ sessionId }: { sessionId: string }) {
    const s = this.sessions.get(sessionId);
    if (s) s.messages = [];
  }

  // --- internals ---
  private async fakeModelRespond(user: string) {
    // Simple demo behavior: echo and suggest a file tool
    if (/create\s+file/i.test(user)) {
      const suggestion = 'I can create a file via tool: create_file("hello.txt").';
      return `${suggestion} (Stubbed response)`;
    }
    return `You said: ${user} (Stubbed response)`;
  }

  private async maybeRunTool(sessionId: string, input: string) {
    const s = this.sessions.get(sessionId);
    if (!s) return null;
    // Simple hints for manual tool-like commands when provider is unavailable
    if (/^create file\s+/i.test(input)) {
      const m = input.match(/^create file\s+(.+?)\s+:::\s+([\s\S]+)/i);
      if (!m) return 'Usage: create file <path> ::: <contents>';
      const [, rel] = m;
      return `Provider unavailable. Would create file: ${rel.trim()}.`;
    }

    if (/^edit file\s+/i.test(input)) {
      const m = input.match(/^edit file\s+(.+?)\s+:::\s+([\s\S]+)/i);
      if (!m) return 'Usage: edit file <path> ::: <patch>';
      const [, rel] = m;
      return `Provider unavailable. Would edit file: ${rel.trim()}.`;
    }

    return null;
  }

  private requestApproval(sessionId: string, run: ToolRun): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const s = this.sessions.get(sessionId)!;
      s.pendingApproval = { name: run.name, args: run.args, resolve };
      this.ee.emit('approval_required', { sessionId, run });
    });
  }

  private async tryProviderStream(sessionId: string): Promise<boolean> {
    const s = this.sessions.get(sessionId);
    if (!s || !s.provider || !s.model) return false;
    try {
      const runner: ToolRunner = (this as any)[`runner:${sessionId}`];
      const registry = makeToolRegistry(runner);
      const shouldApprove = async (name: string, args: any) => {
        if (APPROVAL_REQUIRED_TOOLS.includes(name) || DANGEROUS_TOOLS.includes(name)) {
          const run: ToolRun = { name, args, status: 'pending' } as any;
          this.ee.emit('tool_start', { sessionId, run });
          const approved = await this.requestApproval(sessionId, run);
          if (!approved) {
            this.ee.emit('tool_end', { sessionId, run: { ...run, status: 'error', error: 'User denied' } });
            return false;
          }
          // Note: actual application is direct execution; we still emit end after execution below
          return true;
        }
        return true;
      };

      const iterator = s.provider.streamChat({
        model: s.model,
        messages: s.messages,
        tools: ALL_TOOL_SCHEMAS,
        toolRegistry: registry,
        shouldApprove,
      });
      let acc = '';
      for await (const chunk of iterator) {
        if (chunk.type === 'delta') {
          acc += chunk.content;
          this.ee.emit('delta', { sessionId, text: chunk.content });
        } else if (chunk.type === 'done') {
          acc = chunk.message ?? acc;
        }
      }
      s.messages.push({ role: 'assistant', content: acc });
      this.ee.emit('final_message', { sessionId, message: acc });
      return true;
    } catch (err: any) {
      this.ee.emit('error', { sessionId, message: String(err?.message ?? err) });
      return false;
    }
  }
}

// Project management APIs
export interface ProjectAPI {
  listProjects(): Project[];
  createProjectFromDir(dir: string): Project;
}

export interface OrchestratorWithProjects extends AgentOrchestrator, ProjectAPI {}

// Mixin-like augmentation (simple delegation)
(AgentOrchestrator as any).prototype.listProjects = function (): Project[] {
  return (this as any).projects.list();
};

(AgentOrchestrator as any).prototype.createProjectFromDir = function (dir: string): Project {
  return (this as any).projects.ensureByDir(dir);
};
