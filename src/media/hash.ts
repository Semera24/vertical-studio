// Content hash used as the cache key for probe results and proxies.
//
// SAFE CHOICE (docs/questions.md, "Media content hash"): files up to 16 MiB are
// hashed whole. Bigger files hash their size plus three 4 MiB samples (start,
// middle, end), so a 2 GB phone clip is not loaded into memory on the 8 GB Mac.
// Two different camera files that agree in size and in all three samples would
// share a key; that is very unlikely for camera files, but possible. The key
// says which method made it ("f" whole, "s" sampled), so the rule can change
// later without mixing old and new keys.

export const FULL_HASH_LIMIT = 16 * 1024 * 1024;
export const SAMPLE_BYTES = 4 * 1024 * 1024;
const VERSION = 'v1';

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The byte ranges that are hashed, as [start, end) pairs. */
export function hashRanges(size: number): Array<[number, number]> {
  if (size <= FULL_HASH_LIMIT) return [[0, size]];
  const mid = Math.floor(size / 2 - SAMPLE_BYTES / 2);
  return [
    [0, SAMPLE_BYTES],
    [mid, mid + SAMPLE_BYTES],
    [size - SAMPLE_BYTES, size],
  ];
}

/** "v1-f-<sha256>" or "v1-s-<sha256>"; only [a-z0-9-], so it is safe as a folder name. */
export async function contentHash(blob: Blob): Promise<string> {
  const ranges = hashRanges(blob.size);
  const mode = ranges.length === 1 ? 'f' : 's';
  const parts: BlobPart[] = [`${VERSION}|${mode}|${blob.size}|`];
  for (const [start, end] of ranges) parts.push(await blob.slice(start, end).arrayBuffer());
  const data = await new Blob(parts).arrayBuffer();
  return `${VERSION}-${mode}-${hex(await crypto.subtle.digest('SHA-256', data))}`;
}

export const HASH_PATTERN = /^v1-[fs]-[0-9a-f]{64}$/;

export function isContentHash(value: string): boolean {
  return HASH_PATTERN.test(value);
}
