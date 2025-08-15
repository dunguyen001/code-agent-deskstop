require('dotenv').config();
import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import { AgentOrchestrator } from './orchestrator';

let win: BrowserWindow | null = null;
const orchestrator = new AgentOrchestrator();

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, '../preload.js')
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  if (process.env.NODE_ENV !== 'production') {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '../../web/dist/index.html'));
  }

  // Bridge orchestrator events to renderer via `agent:*`
  orchestrator.onAny((eventName, payload) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send(`agent:${eventName}`, payload);
    }
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());

// IPC handlers
ipcMain.handle('agent:create_session', (_e, payload?: { projectId?: string }) => orchestrator.createSession(payload));
ipcMain.handle('agent:chat', (_e, payload) => orchestrator.chat(payload));
ipcMain.handle('agent:approve', (_e, payload) => orchestrator.approve(payload));
ipcMain.handle('agent:continue', (_e, payload) => orchestrator.continue(payload));
ipcMain.handle('agent:interrupt', (_e, payload) => orchestrator.interrupt(payload));
ipcMain.handle('agent:clear', (_e, payload) => orchestrator.clear(payload));

// Project management
ipcMain.handle('agent:list_projects', () => (orchestrator as any).listProjects());
ipcMain.handle('agent:create_project', (_e, payload: { dir: string }) => (orchestrator as any).createProjectFromDir(payload.dir));
ipcMain.handle('agent:pick_project_dir', async () => {
  const res = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
  if (res.canceled || res.filePaths.length === 0) return null;
  return res.filePaths[0];
});
