import type { LyricLine, MediaItem, TrackMeta } from './types';

const MAX_LRC_BYTES = 256 * 1024;
const MAX_COVER_BYTES = 6 * 1024 * 1024;
const MAX_ID3_BYTES = 6 * 1024 * 1024;

export function emptyTrack(title = ''): TrackMeta {
  return {
    title,
    artist: '',
    lyrics: [],
    artUrl: null,
    revokeArt: false,
  };
}

function parseTimestamp(tag: string): number | null {
  const colon = tag.indexOf(':');
  if (colon < 0) return null;
  const mStr = tag.slice(0, colon);
  const rest = tag.slice(colon + 1);
  if (!/^\d+$/.test(mStr)) return null;
  const m = Number.parseInt(mStr, 10);
  const dot = rest.indexOf('.');
  const sStr = dot >= 0 ? rest.slice(0, dot) : rest;
  const frac = dot >= 0 ? rest.slice(dot + 1) : '';
  if (!/^\d+$/.test(sStr) || frac.length > 3 || !/^\d*$/.test(frac)) return null;
  const s = Number.parseInt(sStr, 10);
  if (s >= 60) return null;
  const fracVal = frac.length > 0 ? Number.parseInt(frac, 10) : 0;
  const ms = fracVal * 10 ** (3 - frac.length);
  return m * 60000 + s * 1000 + ms;
}

export function parseLrc(input: string): LyricLine[] {
  const rows: LyricLine[] = [];
  let offset = 0;
  const cleaned = input.replace(/^\uFEFF/, '');
  for (const rawLine of cleaned.split(/\r?\n/)) {
    let line = rawLine.trim();
    const times: number[] = [];
    while (line.startsWith('[')) {
      const close = line.indexOf(']');
      if (close < 0) break;
      const tag = line.slice(1, close);
      if (tag.startsWith('offset:')) {
        const parsed = Number.parseInt(tag.slice(7).trim(), 10);
        if (Number.isFinite(parsed)) offset = parsed;
      }
      const t = parseTimestamp(tag);
      if (t !== null) times.push(t);
      line = line.slice(close + 1);
      if (times.length >= 16) break;
    }
    const text = Array.from(line.trim()).slice(0, 256).join('');
    for (const timeMs of times) {
      if (rows.length < 4096) {
        rows.push({ timeMs, text });
      }
    }
  }
  for (const row of rows) {
    row.timeMs = Math.max(0, row.timeMs - offset);
  }
  rows.sort((a, b) => a.timeMs - b.timeMs);
  return rows;
}

export function currentLyricIndex(lyrics: LyricLine[], ms: number): number | null {
  let lo = 0;
  let hi = lyrics.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lyrics[mid].timeMs <= ms) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo > 0 ? lo - 1 : null;
}

function decodeText(bytes: Uint8Array, encoding: number): string {
  try {
    if (encoding === 0) {
      return new TextDecoder('latin1').decode(bytes).replace(/\0+$/g, '').trim();
    }
    if (encoding === 1) {
      if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(bytes.subarray(2)).replace(/\0+$/g, '').trim();
      }
      if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(bytes.subarray(2)).replace(/\0+$/g, '').trim();
      }
      return new TextDecoder('utf-16le').decode(bytes).replace(/\0+$/g, '').trim();
    }
    if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(bytes).replace(/\0+$/g, '').trim();
    }
    return new TextDecoder('utf-8').decode(bytes).replace(/\0+$/g, '').trim();
  } catch {
    return '';
  }
}

function readSynchsafe(view: DataView, offset: number): number {
  const b0 = view.getUint8(offset);
  const b1 = view.getUint8(offset + 1);
  const b2 = view.getUint8(offset + 2);
  const b3 = view.getUint8(offset + 3);
  if ((b0 | b1 | b2 | b3) & 0x80) return -1;
  return (b0 << 21) | (b1 << 14) | (b2 << 7) | b3;
}

interface ParsedId3 {
  title: string;
  artist: string;
  artUrl: string | null;
}

function parseId3v2(buffer: ArrayBuffer): ParsedId3 | null {
  if (buffer.byteLength < 10) return null;
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return null;
  const version = bytes[3];
  if (version !== 3 && version !== 4) return null;
  const tagSize = readSynchsafe(view, 6);
  if (tagSize <= 0 || tagSize > MAX_ID3_BYTES) return null;

  const flags = bytes[5];
  let offset = 10;
  const end = Math.min(bytes.length, 10 + tagSize);

  // Skip extended header if present
  if ((flags & 0x40) !== 0 && offset + 4 <= end) {
    const extSize =
      version === 4 ? readSynchsafe(view, offset) : view.getUint32(offset, false);
    if (extSize > 0) {
      offset += version === 4 ? extSize : extSize + 4;
    }
  }

  let title = '';
  let artist = '';
  let artUrl: string | null = null;

  while (offset + 10 <= end) {
    const id = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    if (id === '\0\0\0\0' || !/^[A-Z0-9]{4}$/.test(id)) break;
    const frameSize =
      version === 4 ? readSynchsafe(view, offset + 4) : view.getUint32(offset + 4, false);
    if (frameSize <= 0 || offset + 10 + frameSize > end) break;
    const dataStart = offset + 10;
    const dataEnd = dataStart + frameSize;
    const payload = bytes.subarray(dataStart, dataEnd);

    if (id === 'TIT2' && payload.length > 1) {
      const value = decodeText(payload.subarray(1), payload[0]);
      if (value) title = value;
    } else if (id === 'TPE1' && payload.length > 1) {
      const value = decodeText(payload.subarray(1), payload[0]);
      if (value) artist = value;
    } else if (id === 'APIC' && !artUrl && payload.length > 4) {
      const enc = payload[0];
      let p = 1;
      let mimeEnd = p;
      while (mimeEnd < payload.length && payload[mimeEnd] !== 0) mimeEnd++;
      const mimeRaw = new TextDecoder('latin1').decode(payload.subarray(p, mimeEnd)).trim();
      p = mimeEnd + 1;
      if (p < payload.length) {
        p += 1; // picture type
        if (enc === 1 || enc === 2) {
          while (p + 1 < payload.length && !(payload[p] === 0 && payload[p + 1] === 0)) {
            p += 2;
          }
          p += 2;
        } else {
          while (p < payload.length && payload[p] !== 0) p++;
          p += 1;
        }
        if (p < payload.length) {
          const imgBytes = payload.subarray(p);
          if (imgBytes.length > 16 && imgBytes.length <= MAX_COVER_BYTES) {
            const mime =
              mimeRaw === 'image/png' || mimeRaw === 'image/jpeg'
                ? mimeRaw
                : imgBytes[0] === 0x89 && imgBytes[1] === 0x50
                  ? 'image/png'
                  : 'image/jpeg';
            const blobCopy = new Uint8Array(imgBytes.length);
            blobCopy.set(imgBytes);
            artUrl = URL.createObjectURL(new Blob([blobCopy], { type: mime }));
          }
        }
      }
    }

    offset = dataEnd;
  }

  return { title, artist, artUrl };
}

export async function loadTrackMeta(item: MediaItem): Promise<TrackMeta> {
  const track: TrackMeta = {
    title: item.stem,
    artist: '',
    lyrics: [],
    artUrl: item.coverUrl ?? null,
    revokeArt: false,
  };

  if (item.ext !== 'mp3') {
    return track;
  }

  if (item.lrcFile && item.lrcFile.size <= MAX_LRC_BYTES) {
    try {
      const text = await item.lrcFile.text();
      track.lyrics = parseLrc(text);
    } catch {
      // Ignore unreadable lyric file
    }
  }

  if (!track.artUrl && item.coverFile && item.coverFile.size <= MAX_COVER_BYTES) {
    track.artUrl = URL.createObjectURL(item.coverFile);
    track.revokeArt = true;
  }

  if (item.file) {
    try {
      const slice = item.file.slice(0, Math.min(item.file.size, MAX_ID3_BYTES + 10));
      const buffer = await slice.arrayBuffer();
      const id3 = parseId3v2(buffer);
      if (id3) {
        if (id3.title) track.title = id3.title;
        if (id3.artist) track.artist = id3.artist;
        if (!track.artUrl && id3.artUrl) {
          track.artUrl = id3.artUrl;
          track.revokeArt = true;
        } else if (id3.artUrl) {
          URL.revokeObjectURL(id3.artUrl);
        }
      }
    } catch {
      // Keep filename fallback
    }
  }

  return track;
}

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
