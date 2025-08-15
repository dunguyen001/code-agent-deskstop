const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agent', {
  startSession: () => ipcRenderer.invoke('agent:create_session'),
  chat: (payload) => ipcRenderer.invoke('agent:chat', payload),
  approve: (payload) => ipcRenderer.invoke('agent:approve', payload),
  continue: (payload) => ipcRenderer.invoke('agent:continue', payload),
  interrupt: (payload) => ipcRenderer.invoke('agent:interrupt', payload),
  clear: (payload) => ipcRenderer.invoke('agent:clear', payload),
  // Projects
  listProjects: () => ipcRenderer.invoke('agent:list_projects'),
  createProject: (dir) => ipcRenderer.invoke('agent:create_project', { dir }),
  pickProjectDir: () => ipcRenderer.invoke('agent:pick_project_dir'),
  onEvent: (handler) => {
    const names = [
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
      const fn = (_e, data) => handler({ type: n, data });
      ipcRenderer.on(ch, fn);
      return () => ipcRenderer.removeListener(ch, fn);
    });
    return () => offs.forEach((off) => off());
  },
});
