export type View = 'Home' | 'Library' | 'Player' | 'Settings' | 'Help' | 'Exit' | 'Updates';

export type MediaKind = 'mp3' | 'mp4';

export interface MediaItem {
  id: string;
  key: string;
  name: string;
  stem: string;
  ext: MediaKind;
  file?: File;
  objectUrl?: string;
  lrcFile?: File;
  coverFile?: File;
  coverUrl?: string;
  dir: string;
}

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface TrackMeta {
  title: string;
  artist: string;
  lyrics: LyricLine[];
  artUrl: string | null;
  revokeArt?: boolean;
}

export interface ProfileData {
  favorites: string[];
  queue: string[];
  resume: [string, number] | null;
}

export interface OrderState {
  items: number[];
  pos: number;
  repeat: 0 | 1 | 2;
  mixed: boolean;
}
