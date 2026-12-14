import { describe, expect, it } from 'vitest';
import {
  FolderStorage,
  loadProject,
  MemoryStorage,
  migrateProject,
  newProject,
  normaliseRelativePath,
  parseProjectText,
  PROJECT_FILE,
  saveProject,
  serialiseProject,
  type DirectoryHandleLike,
  type FileHandleLike,
  type ProjectInput,
} from '../src/project';

const NOW = new Date('2026-12-14T10:00:00.000Z');

const SAMPLE: ProjectInput = {
  version: 1,
  name: 'Selam Cafe — December',
  templateId: 'cafe-promo-01',
  brand: { name: 'Selam Cafe', primary: '#c0392b', font: 'Noto Sans Ethiopic', logoMediaId: 'logo', phone: '0911 23 45 67' },
  media: [
    { id: 'm1', path: 'media/clip-01.mp4', kind: 'video', originalName: 'VID_2026.mp4', durationS: 12.5, width: 1080, height: 1920 },
    { id: 'logo', path: 'media/logo.png', kind: 'image' },
    { id: 'vo', path: 'media/voice.m4a', kind: 'audio' },
  ],
  slots: {
    clip1: { kind: 'media', mediaId: 'm1', focus: { x: 0.4, y: 0.3 }, trimStartS: 1.5 },
    headline: { kind: 'text', value: 'ሰላም ካፌ፤ ትኩስ ቡና' },
    logo: { kind: 'media', mediaId: 'logo' },
  },
  transition: { id: 'slide-up', duration: 0.4 },
  captions: { version: 1, language: 'am', style: 'karaoke', cues: [{ id: 'c1', start: 0, end: 2, text: 'እንኳን ደህና መጡ።' }] },
  mix: {
    durationS: 30,
    tracks: [{ id: 'voice', role: 'voice', source: { kind: 'file', path: 'media/voice.m4a' }, startS: 0 }],
  },
};

describe('paths', () => {
  it('normalises Windows paths and dot segments', () => {
    expect(normaliseRelativePath('media\\clips\\a.mp4')).toEqual({ ok: true, path: 'media/clips/a.mp4' });
    expect(normaliseRelativePath('./media//a.mp4')).toEqual({ ok: true, path: 'media/a.mp4' });
    expect(normaliseRelativePath('media/x/../a.mp4')).toEqual({ ok: true, path: 'media/a.mp4' });
    expect(normaliseRelativePath('media/ቡና.png')).toEqual({ ok: true, path: 'media/ቡና.png' });
  });

  it('rejects absolute paths, URLs, escapes and bad characters', () => {
    for (const bad of ['C:\\Users\\yonas\\a.mp4', 'c:/a.mp4', '/Users/yonas/a.mp4', '\\\\server\\share\\a.mp4', 'https://x.com/a.mp4', 'file:///a.mp4', '../a.mp4', 'media/../../a.mp4', 'a?.mp4', '', '.']) {
      expect(normaliseRelativePath(bad).ok, bad).toBe(false);
    }
  });
});

describe('project schema and migration', () => {
  it('round-trips a project through save and load unchanged', async () => {
    const storage = new MemoryStorage();
    const saved = await saveProject(storage, SAMPLE, NOW);
    expect(saved.createdAt).toBe('2026-12-14T10:00:00.000Z');
    const loaded = await loadProject(storage);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.project).toEqual(saved);
      expect(loaded.migratedFrom).toBe(1);
      // Saving the loaded project again gives the same text (stable for git diffs and copying).
      expect(serialiseProject(loaded.project)).toBe(storage.files.get(PROJECT_FILE));
    }
  });

  it('keeps createdAt and moves updatedAt on later saves', async () => {
    const storage = new MemoryStorage();
    const first = await saveProject(storage, SAMPLE, NOW);
    const second = await saveProject(storage, first, new Date('2026-12-15T08:00:00.000Z'));
    expect(second.createdAt).toBe(first.createdAt);
    expect(second.updatedAt).toBe('2026-12-15T08:00:00.000Z');
  });

  it('stores Windows-style paths with "/" so the folder opens on the Mac', async () => {
    const storage = new MemoryStorage();
    const project = { ...SAMPLE, media: [{ id: 'm1', path: 'media\\clips\\clip-01.mp4', kind: 'video' as const }], slots: {}, brand: undefined };
    const saved = await saveProject(storage, project, NOW);
    expect(saved.media[0]?.path).toBe('media/clips/clip-01.mp4');
    expect(storage.files.get(PROJECT_FILE)).toContain('"path": "media/clips/clip-01.mp4"');
  });

  it('rejects absolute media paths, also inside the mix plan', () => {
    expect(() => serialiseProject({ ...SAMPLE, media: [{ id: 'm1', path: 'C:\\Users\\yonas\\Videos\\a.mp4', kind: 'video' }], slots: {}, brand: undefined })).toThrow(/absolute Windows path/);
    const badMix = { ...SAMPLE, mix: { durationS: 30, tracks: [{ id: 'm', role: 'music' as const, source: { kind: 'file' as const, path: '/Users/yonas/song.mp3' }, startS: 0 }] } };
    expect(() => serialiseProject(badMix)).toThrow(/absolute path/);
  });

  it('rejects a project from a newer app version with a clear message', () => {
    const r = parseProjectText(JSON.stringify({ ...SAMPLE, version: 2 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('saved by a newer version of the app');
  });

  it('rejects broken JSON, a missing version, and unknown media ids', () => {
    expect(parseProjectText('{').ok).toBe(false);
    const noVersion = parseProjectText(JSON.stringify({ ...SAMPLE, version: undefined }));
    expect(noVersion.ok).toBe(false);
    const unknown = parseProjectText(JSON.stringify({ ...SAMPLE, slots: { clip1: { kind: 'media', mediaId: 'nope' } } }));
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error).toContain('unknown media "nope"');
  });

  it('runs migration steps in order (stub table)', () => {
    const steps = {
      1: (p: Record<string, unknown>) => ({ ...p, version: 2, a: 1 }),
      2: (p: Record<string, unknown>) => ({ ...p, version: 3, b: 2 }),
    };
    const r = migrateProject({ version: 1 }, 3, steps);
    expect(r).toEqual({ ok: true, data: { version: 3, a: 1, b: 2 }, from: 1 });
    expect(migrateProject({ version: 1 }, 3, {}).ok).toBe(false);
  });

  it('a new project is valid', () => {
    expect(() => serialiseProject(newProject('Test', 'cafe-promo-01'))).not.toThrow();
  });
});

// ---- A fake File System Access folder, to test FolderStorage without a browser ----

class FakeDir implements DirectoryHandleLike {
  dirs = new Map<string, FakeDir>();
  files = new Map<string, string>();

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandleLike> {
    let d = this.dirs.get(name);
    if (!d) {
      if (!options?.create) throw Object.assign(new Error(`no dir ${name}`), { name: 'NotFoundError' });
      d = new FakeDir();
      this.dirs.set(name, d);
    }
    return d;
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike> {
    if (!this.files.has(name)) {
      if (!options?.create) throw Object.assign(new Error(`no file ${name}`), { name: 'NotFoundError' });
      this.files.set(name, '');
    }
    return {
      getFile: async () => ({ text: async () => this.files.get(name) ?? '' }),
      createWritable: async () => {
        let buffer = '';
        return {
          write: async (data: string) => {
            buffer += data;
          },
          // Like the real API: the file changes only on close.
          close: async () => {
            this.files.set(name, buffer);
          },
        };
      },
    };
  }
}

describe('folder storage', () => {
  it('saves and loads project.json in a picked folder', async () => {
    const root = new FakeDir();
    const storage = new FolderStorage(root);
    const saved = await saveProject(storage, SAMPLE, NOW);
    expect(root.files.has('project.json')).toBe(true);
    const loaded = await loadProject(storage);
    expect(loaded.ok && loaded.project).toEqual(saved);
  });

  it('creates sub-folders and reports missing files', async () => {
    const root = new FakeDir();
    const storage = new FolderStorage(root);
    await storage.writeText('cache\\thumbs\\a.txt', 'x');
    expect(root.dirs.get('cache')?.dirs.get('thumbs')?.files.get('a.txt')).toBe('x');
    expect(await storage.exists('cache/thumbs/a.txt')).toBe(true);
    expect(await storage.exists('cache/none.txt')).toBe(false);
    expect(await storage.exists('nowhere/none.txt')).toBe(false);
    const empty = await loadProject(storage);
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toContain('no project.json');
  });

  it('refuses paths outside the folder', async () => {
    const storage = new FolderStorage(new FakeDir());
    await expect(storage.writeText('../escape.txt', 'x')).rejects.toThrow(/outside the project folder/);
    await expect(new MemoryStorage().readText('C:\\x.txt')).rejects.toThrow();
  });
});
