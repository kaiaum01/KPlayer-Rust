import type { MediaItem } from './types';

const MAX_LIBRARY_ITEMS = 4096;
const FOLDER_COVERS = ['cover.jpg', 'cover.png', 'folder.jpg', 'front.jpg'];

function splitPath(file: File): { dir: string; name: string; stem: string; ext: string } {
  const rel = file.webkitRelativePath || file.name;
  const slash = rel.lastIndexOf('/');
  const dir = slash >= 0 ? rel.slice(0, slash) : '';
  const name = slash >= 0 ? rel.slice(slash + 1) : rel;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  return { dir, name, stem, ext };
}

export function ingestLocalFiles(existing: MediaItem[], incoming: File[]): {
  items: MediaItem[];
  added: number;
  attached: number;
} {
  const lrcByKey = new Map<string, File>();
  const coverByKey = new Map<string, File>();
  const folderCover = new Map<string, File>();

  const next = [...existing];
  const byKey = new Map<string, number>();
  next.forEach((item, idx) => byKey.set(item.key, idx));

  let added = 0;
  let attached = 0;

  for (const file of incoming) {
    const { dir, name, stem, ext } = splitPath(file);
    const stemKey = `${dir}/${stem}`.toLowerCase();

    if (ext === 'lrc') {
      lrcByKey.set(stemKey, file);
      continue;
    }
    if (ext === 'jpg' || ext === 'jpeg' || ext === 'png') {
      coverByKey.set(stemKey, file);
      if (FOLDER_COVERS.includes(name.toLowerCase())) {
        folderCover.set(dir.toLowerCase(), file);
      }
      continue;
    }
    if (ext !== 'mp3' && ext !== 'mp4') {
      continue;
    }
    if (next.length >= MAX_LIBRARY_ITEMS) {
      break;
    }

    const key = file.webkitRelativePath || file.name;
    if (byKey.has(key)) {
      continue;
    }

    const item: MediaItem = {
      id: `${key}-${file.size}-${file.lastModified}`,
      key,
      name,
      stem,
      ext,
      file,
      objectUrl: URL.createObjectURL(file),
      dir,
    };
    byKey.set(key, next.length);
    next.push(item);
    added += 1;
  }

  for (let i = 0; i < next.length; i++) {
    const item = next[i];
    const stemKey = `${item.dir}/${item.stem}`.toLowerCase();
    const matchedLrc = lrcByKey.get(stemKey);
    const matchedCover =
      coverByKey.get(stemKey) ?? folderCover.get(item.dir.toLowerCase());

    if (matchedLrc || matchedCover) {
      next[i] = {
        ...item,
        lrcFile: matchedLrc ?? item.lrcFile,
        coverFile: matchedCover ?? item.coverFile,
      };
      attached += 1;
    }
  }

  next.sort((a, b) => a.key.localeCompare(b.key, 'pt-BR'));
  return { items: next, added, attached };
}
