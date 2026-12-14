// Where project folders live. Paths given here are relative and use "/".
// MemoryStorage is for tests; FolderStorage wraps a folder the operator picked
// with the File System Access API (showDirectoryPicker) in Chrome or Edge.

import { normaliseRelativePath } from './paths';

export interface ProjectStorage {
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  exists(path: string): Promise<boolean>;
}

function checked(path: string): string[] {
  const r = normaliseRelativePath(path);
  if (!r.ok) throw new Error(r.error);
  return r.path.split('/');
}

export class MemoryStorage implements ProjectStorage {
  readonly files = new Map<string, string>();

  async readText(path: string): Promise<string> {
    const key = checked(path).join('/');
    const text = this.files.get(key);
    if (text === undefined) throw new Error(`File not found: ${key}`);
    return text;
  }

  async writeText(path: string, text: string): Promise<void> {
    this.files.set(checked(path).join('/'), text);
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(checked(path).join('/'));
  }
}

// The parts of the File System Access API this module uses. A real
// FileSystemDirectoryHandle satisfies them; tests can pass a small fake.
export interface WritableLike {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}
export interface FileHandleLike {
  getFile(): Promise<{ text(): Promise<string> }>;
  createWritable(): Promise<WritableLike>;
}
export interface DirectoryHandleLike {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandleLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError');
}

export class FolderStorage implements ProjectStorage {
  constructor(private readonly root: DirectoryHandleLike) {}

  private async dirFor(parts: readonly string[], create: boolean): Promise<DirectoryHandleLike> {
    let dir = this.root;
    for (const name of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(name, { create });
    return dir;
  }

  async readText(path: string): Promise<string> {
    const parts = checked(path);
    const dir = await this.dirFor(parts, false);
    const file = await dir.getFileHandle(parts.at(-1) ?? '');
    return (await file.getFile()).text();
  }

  /** createWritable writes to a temporary file that replaces the old one on close(), so a crash keeps the old file. */
  async writeText(path: string, text: string): Promise<void> {
    const parts = checked(path);
    const dir = await this.dirFor(parts, true);
    const file = await dir.getFileHandle(parts.at(-1) ?? '', { create: true });
    const writable = await file.createWritable();
    await writable.write(text);
    await writable.close();
  }

  async exists(path: string): Promise<boolean> {
    const parts = checked(path);
    try {
      const dir = await this.dirFor(parts, false);
      await dir.getFileHandle(parts.at(-1) ?? '');
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }
}

/** Storage on a folder from showDirectoryPicker({ mode: 'readwrite' }). Also proves the real handle fits DirectoryHandleLike. */
export function folderStorage(handle: FileSystemDirectoryHandle): FolderStorage {
  return new FolderStorage(handle);
}
