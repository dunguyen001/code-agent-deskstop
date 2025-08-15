import path from 'node:path';
import { randomUUID } from 'node:crypto';

export type Project = { id: string; name: string; dir: string };

export class Projects {
  private items = new Map<string, Project>();

  list(): Project[] {
    return Array.from(this.items.values());
  }

  get(projectId: string): Project | undefined {
    return this.items.get(projectId);
  }

  ensureByDir(dir: string): Project {
    // normalize and dedupe by absolute path
    const abs = path.resolve(dir);
    for (const p of this.items.values()) {
      if (p.dir === abs) return p;
    }
    const id = randomUUID();
    const name = path.basename(abs) || abs;
    const proj: Project = { id, name, dir: abs };
    this.items.set(id, proj);
    return proj;
  }
}

