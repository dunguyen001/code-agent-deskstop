import fs from 'node:fs/promises';
import path from 'node:path';

export class FsGuard {
  constructor(private workspaceRoot: string) {}

  private resolve(p: string) {
    const abs = path.resolve(this.workspaceRoot, p);
    const rel = path.relative(this.workspaceRoot, abs);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error('Path escapes workspace root');
    }
    return abs;
  }

  async readFile(p: string) {
    const abs = this.resolve(p);
    return fs.readFile(abs, 'utf8');
  }

  async writeFile(p: string, contents: string, { createOnly = false } = {}) {
    const abs = this.resolve(p);
    if (createOnly) {
      try {
        await fs.stat(abs);
        throw new Error('File already exists');
      } catch {
        // ok if not exists
      }
    }
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, contents, 'utf8');
  }
}

