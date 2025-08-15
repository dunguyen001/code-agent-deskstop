import { FsGuard } from '../security/fs-guard';

export type ToolRun = {
  name: string;
  args: any;
  status: 'pending' | 'done' | 'error';
  result?: any;
  error?: string;
  diff?: { path: string; before?: string; after: string };
};

export class Tools {
  constructor(private fsGuard: FsGuard) {}

  async read_file(args: { path: string }): Promise<ToolRun> {
    const before = await this.fsGuard.readFile(args.path);
    return { name: 'read_file', args, status: 'done', result: before };
  }

  async create_file(args: { path: string; contents: string }): Promise<ToolRun> {
    const diff = { path: args.path, before: '', after: args.contents };
    return { name: 'create_file', args, status: 'pending', diff };
  }

  async edit_file(args: { path: string; patch: string }): Promise<ToolRun> {
    const before = await this.fsGuard.readFile(args.path).catch(() => '');
    const after = this.applyPatch(before, args.patch);
    const diff = { path: args.path, before, after };
    return { name: 'edit_file', args, status: 'pending', diff };
  }

  async apply_approved(run: ToolRun): Promise<ToolRun> {
    if (run.name === 'create_file') {
      await this.fsGuard.writeFile(run.args.path, run.args.contents, { createOnly: true });
      return { ...run, status: 'done', result: 'created' };
    }
    if (run.name === 'edit_file') {
      await this.fsGuard.writeFile(run.args.path, run.diff!.after);
      return { ...run, status: 'done', result: 'edited' };
    }
    return run;
  }

  private applyPatch(before: string, patch: string) {
    // Naive patch: if patch starts with 'REPLACE\n', replace body, else append
    if (patch.startsWith('REPLACE\n')) return patch.slice('REPLACE\n'.length);
    return before + '\n' + patch;
  }
}

