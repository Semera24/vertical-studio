// KitStore on a directory handle (OPFS root in the app, or a picked folder).

import { normaliseRelativePath } from '../project/paths';
import type { KitStore } from './kit';

function parts(path: string): string[] {
  const r = normaliseRelativePath(path);
  if (!r.ok) throw new Error(r.error);
  return r.path.split('/');
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError');
}

export class DirectoryKitStore implements KitStore {
  constructor(private readonly root: FileSystemDirectoryHandle) {}

  private async dir(p: readonly string[], create: boolean): Promise<FileSystemDirectoryHandle> {
    let d = this.root;
    for (const name of p) d = await d.getDirectoryHandle(name, { create });
    return d;
  }

  private async file(path: string, create: boolean): Promise<FileSystemFileHandle> {
    const p = parts(path);
    const d = await this.dir(p.slice(0, -1), create);
    return d.getFileHandle(p.at(-1) ?? '', { create });
  }

  async readText(path: string): Promise<string> {
    return (await (await this.file(path, false)).getFile()).text();
  }

  async writeText(path: string, text: string): Promise<void> {
    const w = await (await this.file(path, true)).createWritable();
    await w.write(text);
    await w.close();
  }

  async exists(path: string): Promise<boolean> {
    try {
      await this.file(path, false);
      return true;
    } catch (e) {
      if (isNotFound(e)) return false;
      throw e;
    }
  }

  async readBlob(path: string): Promise<Blob> {
    return (await this.file(path, false)).getFile();
  }

  async writeBlob(path: string, data: Blob): Promise<void> {
    const w = await (await this.file(path, true)).createWritable();
    await w.write(data);
    await w.close();
  }

  async remove(path: string): Promise<void> {
    const p = parts(path);
    try {
      const d = await this.dir(p.slice(0, -1), false);
      await d.removeEntry(p.at(-1) ?? '', { recursive: true });
    } catch (e) {
      if (!isNotFound(e)) throw e;
    }
  }
}

/** The brand-kit store in browser storage (OPFS), next to projects/. Null when the browser has none. */
export async function openKitStore(): Promise<DirectoryKitStore | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
  try {
    return new DirectoryKitStore(await navigator.storage.getDirectory());
  } catch {
    return null;
  }
}
