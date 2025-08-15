import * as fs from 'node:fs/promises';
import * as fss from 'node:fs';
import * as path from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { FsGuard } from '../security/fs-guard';
import { setReadFilesTracker } from './validators';

const execAsync = promisify(exec);

export interface ToolResult {
  success: boolean;
  content?: any;
  message?: string;
  error?: string;
}

export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export interface TaskUpdate {
  id: string;
  status: TaskStatus;
  notes?: string;
}

export interface Task {
  id: string;
  description: string;
  status: TaskStatus;
  notes?: string;
  updated_at?: string;
}

export function createToolResponse(success: boolean, content?: any, message = '', error = ''): ToolResult {
  const res: ToolResult = { success };
  if (success) {
    if (content !== undefined) res.content = content;
    if (message) res.message = message;
  } else {
    if (error) res.error = error;
    if (message) res.message = message;
  }
  return res;
}

export class ToolRunner {
  private readFiles = new Set<string>();
  private taskList: { user_query: string; tasks: Task[]; created_at: string } | null = null;

  constructor(private fsGuard: FsGuard) {
    setReadFilesTracker(this.readFiles);
  }

  // Filesystem helpers using FsGuard
  private async statWithinRoot(rel: string) {
    const abs = (this as any).fsGuard["resolve"].call(this.fsGuard, rel);
    return { abs, stat: await fs.stat(abs) };
  }

  async read_file(args: { file_path: string; start_line?: number; end_line?: number }): Promise<ToolResult> {
    try {
      const content = await this.fsGuard.readFile(args.file_path);
      const lines = content.split('\n');
      if (args.start_line !== undefined) {
        const startIdx = Math.max(0, args.start_line - 1);
        const endIdx = args.end_line ? Math.min(lines.length, args.end_line) : lines.length;
        if (startIdx >= lines.length) return createToolResponse(false, undefined, '', 'Error: Start line exceeds file length');
        const selected = lines.slice(startIdx, endIdx).join('\n');
        this.readFiles.add(path.resolve((this as any).fsGuard["resolve"].call(this.fsGuard, args.file_path)));
        return createToolResponse(true, selected, `Read lines ${args.start_line}-${endIdx} from ${args.file_path}`);
      }
      this.readFiles.add(path.resolve((this as any).fsGuard["resolve"].call(this.fsGuard, args.file_path)));
      return createToolResponse(true, content, `Read ${lines.length} lines from ${args.file_path}`);
    } catch (e: any) {
      if (e?.code === 'ENOENT') return createToolResponse(false, undefined, '', 'Error: File not found');
      return createToolResponse(false, undefined, '', 'Error: Failed to read file');
    }
  }

  async create_file(args: { file_path: string; content: string; file_type?: 'file' | 'directory'; overwrite?: boolean }): Promise<ToolResult> {
    try {
      const abs = (this as any).fsGuard["resolve"].call(this.fsGuard, args.file_path);
      const exists = await fs.access(abs).then(() => true).catch(() => false);
      const overwrite = !!args.overwrite;
      const type = args.file_type ?? 'file';
      if (exists && !overwrite) return createToolResponse(false, undefined, '', 'Error: File already exists, use overwrite=true');
      await fs.mkdir(path.dirname(abs), { recursive: true });
      if (type === 'directory') {
        await fs.mkdir(abs, { recursive: true });
        return createToolResponse(true, { path: args.file_path, type: 'directory' }, `Directory created: ${args.file_path}`);
      }
      await fs.writeFile(abs, args.content ?? '', 'utf8');
      return createToolResponse(true, undefined, `File created: ${args.file_path}`);
    } catch {
      return createToolResponse(false, undefined, '', 'Error: Failed to create file or directory');
    }
  }

  async edit_file(args: { file_path: string; old_text: string; new_text: string; replace_all?: boolean }): Promise<ToolResult> {
    try {
      const abs = (this as any).fsGuard["resolve"].call(this.fsGuard, args.file_path);
      const content = await fs.readFile(abs, 'utf8');
      const replaceAll = !!args.replace_all;
      if (!content.includes(args.old_text)) return createToolResponse(false, undefined, '', 'Error: old_text not found');
      const updated = replaceAll ? content.split(args.old_text).join(args.new_text) : content.replace(args.old_text, args.new_text);
      await fs.writeFile(abs, updated, 'utf8');
      const count = replaceAll ? content.split(args.old_text).length - 1 : 1;
      return createToolResponse(true, undefined, `Replaced ${count} occurrence(s) in ${args.file_path}`);
    } catch (e) {
      return createToolResponse(false, undefined, '', 'Error: Failed to edit file');
    }
  }

  async delete_file(args: { file_path: string; recursive?: boolean }): Promise<ToolResult> {
    try {
      const abs = (this as any).fsGuard["resolve"].call(this.fsGuard, args.file_path);
      const exists = await fs.access(abs).then(() => true).catch(() => false);
      if (!exists) return createToolResponse(false, undefined, '', 'Error: Path not found');
      const stat = await fs.stat(abs);
      if (stat.isDirectory()) {
        if (args.recursive) {
          await fs.rm(abs, { recursive: true, force: true });
        } else {
          const items = await fs.readdir(abs);
          if (items.length > 0) return createToolResponse(false, undefined, '', 'Error: Directory not empty, use recursive=true');
          await fs.rmdir(abs);
        }
        return createToolResponse(true, undefined, `Deleted directory: ${args.file_path}`);
      } else {
        await fs.unlink(abs);
        return createToolResponse(true, undefined, `Deleted file: ${args.file_path}`);
      }
    } catch {
      return createToolResponse(false, undefined, '', 'Error: Failed to delete');
    }
  }

  async list_files(args: { directory?: string; pattern?: string; recursive?: boolean; show_hidden?: boolean }): Promise<ToolResult> {
    try {
      const dir = args.directory ?? '.';
      const abs = (this as any).fsGuard["resolve"].call(this.fsGuard, dir);
      const st = await fs.stat(abs);
      if (!st.isDirectory()) return createToolResponse(false, undefined, '', 'Error: Path is not a directory');
      const items = await this.walk(abs, {
        recursive: !!args.recursive,
        showHidden: !!args.show_hidden,
        pattern: args.pattern ?? '*',
      });
      return createToolResponse(true, items, `Listed ${dir}`);
    } catch (e: any) {
      if (e?.code === 'ENOENT') return createToolResponse(false, undefined, '', 'Error: Directory not found');
      return createToolResponse(false, undefined, '', 'Error: Failed to list files');
    }
  }

  async search_files(args: {
    pattern: string;
    file_pattern?: string;
    directory?: string;
    case_sensitive?: boolean;
    pattern_type?: 'substring' | 'regex' | 'exact' | 'fuzzy';
    file_types?: string[];
    exclude_dirs?: string[];
    exclude_files?: string[];
    max_results?: number;
    context_lines?: number;
    group_by_file?: boolean;
  }): Promise<ToolResult> {
    try {
      const dir = args.directory ?? '.';
      const abs = (this as any).fsGuard["resolve"].call(this.fsGuard, dir);
      const st = await fs.stat(abs);
      if (!st.isDirectory()) return createToolResponse(false, undefined, '', 'Error: Path is not a directory');

      const defaultExcludeDirs = ['.git', 'node_modules', '.next', 'dist', 'build', '.cache'];
      const defaultExcludeFiles = ['*.log', '*.tmp', '*.cache', '*.lock'];
      const excludeDirs = [...defaultExcludeDirs, ...(args.exclude_dirs || [])];
      const excludeFiles = [...defaultExcludeFiles, ...(args.exclude_files || [])];
      const filePattern = args.file_pattern ?? '*';
      const files = await this.collectFiles(abs, filePattern, args.file_types, excludeDirs, excludeFiles);

      const caseSensitive = !!args.case_sensitive;
      const patternType = args.pattern_type ?? 'substring';
      let searchRegex: RegExp;
      try {
        switch (patternType) {
          case 'exact':
            searchRegex = new RegExp(this.escapeRegex(args.pattern), caseSensitive ? 'g' : 'gi');
            break;
          case 'regex':
            searchRegex = new RegExp(args.pattern, caseSensitive ? 'g' : 'gi');
            break;
          case 'fuzzy':
            searchRegex = new RegExp(args.pattern.split('').map(this.escapeRegex).join('.*'), caseSensitive ? 'g' : 'gi');
            break;
          default:
            searchRegex = new RegExp(this.escapeRegex(args.pattern), caseSensitive ? 'g' : 'gi');
        }
      } catch {
        return createToolResponse(false, undefined, '', 'Error: Invalid regex pattern');
      }

      const maxResults = Math.max(1, Math.min(args.max_results ?? 100, 1000));
      const context = Math.max(0, Math.min(args.context_lines ?? 0, 10));
      const grouped = !!args.group_by_file;

      const results: any[] = [];
      let totalMatches = 0;
      for (const f of files) {
        if (totalMatches >= maxResults) break;
        try {
          const content = await fs.readFile(f, 'utf8');
          const lines = content.split('\n');
          const fileMatches: any[] = [];
          for (let i = 0; i < lines.length && totalMatches < maxResults; i++) {
            const line = lines[i];
            const matches = Array.from(line.matchAll(searchRegex));
            if (!matches.length) continue;
            const ctxStart = Math.max(0, i - context);
            const ctxEnd = Math.min(lines.length - 1, i + context);
            fileMatches.push({
              lineNumber: i + 1,
              lineContent: line,
              contextLines: context > 0 ? lines.slice(ctxStart, ctxEnd + 1) : undefined,
              matchPositions: matches.map(m => ({ start: m.index || 0, end: (m.index || 0) + m[0].length, text: m[0] })),
            });
            totalMatches++;
          }
          if (fileMatches.length) {
            results.push({ filePath: path.relative(process.cwd(), f), matches: fileMatches, totalMatches: fileMatches.length });
          }
        } catch {}
      }

      const content = grouped
        ? results
        : results.flatMap((fr) => fr.matches.map((m: any) => ({ filePath: fr.filePath, ...m })));
      return createToolResponse(true, content, `Found ${totalMatches} match(es) in ${results.length} file(s)`);
    } catch {
      return createToolResponse(false, undefined, '', 'Error: Failed to search files');
    }
  }

  async execute_command(args: { command: string; command_type: 'bash' | 'python' | 'setup' | 'run'; working_directory?: string; timeout?: number }): Promise<ToolResult> {
    try {
      if (!['bash', 'python', 'setup', 'run'].includes(args.command_type)) return createToolResponse(false, undefined, '', 'Error: Invalid command_type');
      const origCwd = process.cwd();
      if (args.working_directory) {
        const abs = (this as any).fsGuard["resolve"].call(this.fsGuard, args.working_directory);
        process.chdir(abs);
      }
      try {
        const timeout = Math.max(1000, Math.min((args.timeout ?? 30) * 1000, 300000));
        const execCommand = args.command_type === 'python' ? `python -c "${args.command.replace(/"/g, '\\"')}"` : args.command;
        const { stdout, stderr } = await execAsync(execCommand, { timeout });
        return createToolResponse(true, `stdout: ${stdout}\nstderr: ${stderr}`, 'Command executed successfully');
      } finally {
        process.chdir(origCwd);
      }
    } catch (e: any) {
      if (e?.killed && e?.signal === 'SIGTERM') return createToolResponse(false, undefined, '', 'Error: Command timed out');
      return createToolResponse(false, undefined, '', 'Error: Failed to execute command');
    }
  }

  async create_tasks(args: { user_query: string; tasks: Task[] }): Promise<ToolResult> {
    for (const t of args.tasks) {
      if (!t.id || !t.description) return createToolResponse(false, undefined, '', 'Error: Task missing id/description');
      if (!t.status) t.status = 'pending';
      if (!['pending', 'in_progress', 'completed'].includes(t.status)) return createToolResponse(false, undefined, '', `Error: Invalid status '${t.status}'`);
    }
    this.taskList = { user_query: args.user_query, tasks: args.tasks.map((t) => ({ ...t })), created_at: new Date().toISOString() };
    return createToolResponse(true, { ...this.taskList }, `Created task list with ${args.tasks.length} tasks`);
  }

  async update_tasks(args: { task_updates: TaskUpdate[] }): Promise<ToolResult> {
    if (!this.taskList) return createToolResponse(false, undefined, '', 'Error: No task list exists. Create tasks first.');
    const tasks = this.taskList.tasks;
    for (const upd of args.task_updates) {
      if (!upd.id || !upd.status) return createToolResponse(false, undefined, '', 'Error: Task update missing id/status');
      if (!['pending', 'in_progress', 'completed'].includes(upd.status)) return createToolResponse(false, undefined, '', `Error: Invalid status '${upd.status}'`);
      const t = tasks.find((x) => x.id === upd.id);
      if (!t) return createToolResponse(false, undefined, '', `Error: Task '${upd.id}' not found`);
      t.status = upd.status;
      if (upd.notes) t.notes = upd.notes;
      t.updated_at = new Date().toISOString();
    }
    return createToolResponse(true, { ...this.taskList, tasks: tasks.map((t) => ({ ...t })) }, `Updated ${args.task_updates.length} task(s)`);
  }

  // ---- internals ----
  private async walk(rootAbs: string, opts: { recursive: boolean; showHidden: boolean; pattern: string }) {
    const out: string[] = [];
    const isHidden = (n: string) => n.startsWith('.');
    const match = (name: string) => this.matchesPattern(name, opts.pattern);
    const recur = async (dir: string) => {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        if (!opts.showHidden && isHidden(e.name)) continue;
        const full = path.join(dir, e.name);
        const rel = path.relative(rootAbs, full);
        if (e.isDirectory()) {
          if (match(e.name)) out.push(rel + '/');
          if (opts.recursive) await recur(full);
        } else {
          if (match(e.name)) out.push(rel);
        }
      }
    };
    await recur(rootAbs);
    return out;
  }

  private async collectFiles(directory: string, filePattern: string, fileTypes?: string[], excludeDirs?: string[], excludeFiles?: string[]): Promise<string[]> {
    const files: string[] = [];
    const shouldSkipDir = (name: string) => (excludeDirs || []).some((d) => d.toLowerCase() === name.toLowerCase());
    const shouldSkipFile = (name: string) => (excludeFiles || []).some((p) => this.matchesPattern(name, p));
    const matchesTypes = (name: string) => !fileTypes || fileTypes.some((ext) => name.toLowerCase().endsWith(`.${ext.toLowerCase()}`));
    const isBinaryFile = (name: string) => {
      const binaryExt = ['.exe','.dll','.so','.dylib','.bin','.obj','.o','.a','.lib','.jpg','.jpeg','.png','.gif','.bmp','.ico','.svg','.webp','.mp3','.mp4','.avi','.mov','.wmv','.flv','.webm','.zip','.tar','.gz','.bz2','.rar','.7z','.pdf','.doc','.docx','.xls','.xlsx','.ppt','.pptx'];
      return binaryExt.includes(path.extname(name).toLowerCase());
    };
    const walk = async (dir: string) => {
      let entries: fss.Dirent[] = [];
      try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (shouldSkipDir(e.name)) continue;
          await walk(full);
        } else {
          if (!this.matchesPattern(e.name, filePattern)) continue;
          if (!matchesTypes(e.name)) continue;
          if (shouldSkipFile(e.name)) continue;
          if (isBinaryFile(e.name)) continue;
          files.push(full);
        }
      }
    };
    await walk(directory);
    return files;
  }

  private matchesPattern(filename: string, pattern: string): boolean {
    if (pattern === '*') return true;
    const regex = pattern.replace(/\./g, '\\.').replace(/\*/g, '.*').replace(/\?/g, '.');
    return new RegExp(`^${regex}$`, 'i').test(filename);
  }

  private escapeRegex(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}

// Optional registry-compatible mapping if needed elsewhere
export const makeToolRegistry = (runner: ToolRunner) => ({
  read_file: runner.read_file.bind(runner),
  create_file: runner.create_file.bind(runner),
  edit_file: runner.edit_file.bind(runner),
  delete_file: runner.delete_file.bind(runner),
  list_files: runner.list_files.bind(runner),
  search_files: runner.search_files.bind(runner),
  execute_command: runner.execute_command.bind(runner),
  create_tasks: runner.create_tasks.bind(runner),
  update_tasks: runner.update_tasks.bind(runner),
});

