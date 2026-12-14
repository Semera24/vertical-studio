// Media cache keyed by content hash, in the Origin Private File System (OPFS).
// Layout: media-cache/<hash>/<name>, e.g. media-cache/v1-f-…/probe.json or
// …/proxy-540x960.mp4. OPFS is private to this site and survives reloads; the
// browser may clear it under storage pressure, so everything here must be
// rebuildable from the original files.

import { isContentHash } from './hash';

export const CACHE_DIR = 'media-cache';

// The parts of the File System Access API used here. FileSystemDirectoryHandle
// (OPFS or a picked folder) satisfies them; MemoryDirectory is for tests.
export interface CacheWritable {
  write(data: Blob | string): Promise<void>;
  close(): Promise<void>;
}
export interface CacheFileHandle {
  getFile(): Promise<Blob>;
  createWritable(): Promise<CacheWritable>;
}
export interface CacheDirectoryHandle {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<CacheDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<CacheFileHandle>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
}

const NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,99}$/;

function notFound(what: string): Error {
  const error = new Error(`${what} not found`);
  error.name = 'NotFoundError';
  return error;
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError');
}

/** In-memory directory with the same behaviour as OPFS for the calls above. */
export class MemoryDirectory implements CacheDirectoryHandle {
  readonly dirs = new Map<string, MemoryDirectory>();
  readonly files = new Map<string, Blob>();

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<MemoryDirectory> {
    let dir = this.dirs.get(name);
    if (!dir) {
      if (!options?.create) throw notFound(name);
      dir = new MemoryDirectory();
      this.dirs.set(name, dir);
    }
    return dir;
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<CacheFileHandle> {
    if (!this.files.has(name)) {
      if (!options?.create) throw notFound(name);
      this.files.set(name, new Blob([]));
    }
    return {
      getFile: async () => this.files.get(name) ?? new Blob([]),
      createWritable: async () => {
        const parts: Array<Blob | string> = [];
        return {
          write: async (data) => void parts.push(data),
          // Like OPFS: the new content replaces the old only on close().
          close: async () => void this.files.set(name, new Blob(parts)),
        };
      },
    };
  }

  async removeEntry(name: string, options?: { recursive?: boolean }): Promise<void> {
    const dir = this.dirs.get(name);
    if (dir) {
      if (!options?.recursive && (dir.dirs.size > 0 || dir.files.size > 0)) throw new Error(`${name} is not empty`);
      this.dirs.delete(name);
      return;
    }
    if (!this.files.delete(name)) throw notFound(name);
  }
}

export class MediaCache {
  constructor(private readonly root: CacheDirectoryHandle) {}

  private static check(hash: string, name?: string): void {
    if (!isContentHash(hash)) throw new Error(`Not a content hash: ${hash}`);
    if (name !== undefined && !NAME_PATTERN.test(name)) throw new Error(`Bad cache entry name: ${name}`);
  }

  private async entryDir(hash: string, create: boolean): Promise<CacheDirectoryHandle> {
    const top = await this.root.getDirectoryHandle(CACHE_DIR, { create });
    return top.getDirectoryHandle(hash, { create });
  }

  async put(hash: string, name: string, data: Blob | string): Promise<void> {
    MediaCache.check(hash, name);
    const dir = await this.entryDir(hash, true);
    const file = await dir.getFileHandle(name, { create: true });
    const w = await file.createWritable();
    await w.write(data);
    await w.close();
  }

  /** The stored entry, or null if there is none. */
  async get(hash: string, name: string): Promise<Blob | null> {
    MediaCache.check(hash, name);
    try {
      const dir = await this.entryDir(hash, false);
      return await (await dir.getFileHandle(name)).getFile();
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async has(hash: string, name: string): Promise<boolean> {
    return (await this.get(hash, name)) !== null;
  }

  async putJson(hash: string, name: string, value: unknown): Promise<void> {
    await this.put(hash, name, JSON.stringify(value));
  }

  /** Parsed JSON, or null if missing or unreadable (a broken entry is treated as missing). */
  async getJson(hash: string, name: string): Promise<unknown> {
    const blob = await this.get(hash, name);
    if (!blob) return null;
    try {
      return JSON.parse(await blob.text());
    } catch {
      return null;
    }
  }

  /** Removes everything stored for one file. */
  async remove(hash: string): Promise<void> {
    MediaCache.check(hash);
    try {
      const top = await this.root.getDirectoryHandle(CACHE_DIR);
      await top.removeEntry(hash, { recursive: true });
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }
}

/** The cache in this browser's OPFS. Throws a clear error where OPFS is missing. */
export async function openOpfsCache(): Promise<MediaCache> {
  if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.getDirectory !== 'function') {
    throw new Error('This browser has no private file storage (OPFS), so clips cannot be cached. Use a current Chrome or Edge.');
  }
  return new MediaCache(await navigator.storage.getDirectory());
}
