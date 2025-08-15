import { contextBridge, ipcRenderer } from 'electron';

type AgentEventName =
  | 'thinking'
  | 'tool_start'
  | 'approval_required'
  | 'tool_end'
  | 'final_message'
  | 'usage'
  | 'max_iterations'
  | 'error'
  | 'delta';

contextBridge.exposeInMainWorld('agent', {
  startSession: (payload?: { projectId?: string }) => ipcRenderer.invoke('agent:create_session', payload),
  chat: (payload: any) => ipcRenderer.invoke('agent:chat', payload),
  approve: (payload: any) => ipcRenderer.invoke('agent:approve', payload),
  continue: (payload: any) => ipcRenderer.invoke('agent:continue', payload),
  interrupt: (payload: any) => ipcRenderer.invoke('agent:interrupt', payload),
  clear: (payload: any) => ipcRenderer.invoke('agent:clear', payload),
  // Projects
  listProjects: () => ipcRenderer.invoke('agent:list_projects'),
  createProject: (dir: string) => ipcRenderer.invoke('agent:create_project', { dir }),
  pickProjectDir: () => ipcRenderer.invoke('agent:pick_project_dir'),
  onEvent: (handler: (evt: { type: AgentEventName; data: any }) => void) => {
    const names: AgentEventName[] = [
      'thinking',
      'tool_start',
      'approval_required',
      'tool_end',
      'final_message',
      'usage',
      'max_iterations',
      'error',
      'delta',
    ];
    const offs = names.map((n) => {
      const ch = `agent:${n}`;
      const fn = (_: any, data: any) => handler({ type: n, data });
      ipcRenderer.on(ch, fn);
      return () => ipcRenderer.removeListener(ch, fn);
    });
    return () => offs.forEach((off) => off());
  },
});

declare global {
  interface Window {
    agent: {
      startSession: (payload?: { projectId?: string }) => Promise<string>;
      chat: (payload: any) => Promise<any>;
      approve: (payload: any) => Promise<any>;
      continue: (payload: any) => Promise<any>;
      interrupt: (payload: any) => Promise<any>;
      clear: (payload: any) => Promise<any>;
      onEvent: (handler: (evt: { type: AgentEventName; data: any }) => void) => () => void;
      // Projects
      listProjects: () => Promise<Array<{ id: string; name: string; dir: string }>>;
      createProject: (dir: string) => Promise<{ id: string; name: string; dir: string }>;
      pickProjectDir: () => Promise<string | null>;
    };
  }
}
