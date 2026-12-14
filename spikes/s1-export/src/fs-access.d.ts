// The File System Access directory picker ships in Chrome and Edge but is not in
// TypeScript's DOM library. Declared optional so the page must feature-detect it.
interface DirectoryPickerOptions {
  id?: string;
  mode?: 'read' | 'readwrite';
}

interface Window {
  showDirectoryPicker?: (options?: DirectoryPickerOptions) => Promise<FileSystemDirectoryHandle>;
}
