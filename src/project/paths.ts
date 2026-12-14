// Relative media paths, the same on Windows and macOS. Stored with "/" only.

export type PathResult = { ok: true; path: string } | { ok: false; error: string };

/**
 * Normalises a path that must stay inside the project (or library) folder:
 * backslashes become "/", "./" and empty parts are dropped, and "a/../b"
 * becomes "b". Rejects absolute paths (C:\…, /…, \\server\…), URLs, and paths
 * that climb out of the folder with "..".
 */
export function normaliseRelativePath(input: string): PathResult {
  const raw = input.trim();
  if (raw.length === 0) return { ok: false, error: 'Path is empty.' };
  if (/^[a-zA-Z]:/.test(raw)) return { ok: false, error: `"${input}" is an absolute Windows path; media paths must be relative to the project folder.` };
  if (/^[\\/]/.test(raw)) return { ok: false, error: `"${input}" is an absolute path; media paths must be relative to the project folder.` };
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) return { ok: false, error: `"${input}" is a URL; media must be files in the project folder.` };
  const parts: string[] = [];
  for (const part of raw.replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (parts.length === 0) return { ok: false, error: `"${input}" points outside the project folder.` };
      parts.pop();
      continue;
    }
    if (/[<>:"|?*\u0000-\u001f]/.test(part)) return { ok: false, error: `"${input}" has a character that Windows does not allow in file names.` };
    parts.push(part);
  }
  if (parts.length === 0) return { ok: false, error: `"${input}" does not name a file.` };
  return { ok: true, path: parts.join('/') };
}

export function isRelativePath(input: string): boolean {
  return normaliseRelativePath(input).ok;
}
