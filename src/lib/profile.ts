import type { OrderState, ProfileData } from './types';

const PROFILE_KEY = 'kplayer-rust.library-v2';
const SWAP_KEY = 'kplayer-rust.swap-ab';
const STATIC_BANNER_KEY = 'kplayer-rust.static-banner';
const MAX_PROFILE_BYTES = 8 * 1024 * 1024;

export function movement(index: number, delta: number, count: number): number {
  if (count === 0) return 0;
  return ((index + delta) % count + count) % count;
}

export function mapButton(raw: number, swap: boolean): number {
  if (!swap) return raw;
  if (raw === 5) return 6;
  if (raw === 6) return 5;
  return raw;
}

export function navigateHomeGrid(focus: number, key: number): number {
  switch (key) {
    case 1: // Up
      if (focus < 4) return focus < 2 ? 8 : 9;
      if (focus < 8) return focus - 4;
      return focus;
    case 2: // Down
      if (focus >= 8) return focus === 8 ? 0 : 3;
      if (focus < 4) return focus + 4;
      return focus;
    case 3: // Left
    case 4: // Right
      if (focus >= 8) return focus === 8 ? 9 : 8;
      return Math.floor(focus / 4) * 4 + movement(focus % 4, key === 3 ? -1 : 1, 4);
    default:
      return focus;
  }
}

export function emptyProfile(): ProfileData {
  return {
    favorites: [],
    queue: [],
    resume: null,
  };
}

export function readProfile(): { profile: ProfileData; locked: boolean } {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return { profile: emptyProfile(), locked: false };
    if (raw.length > MAX_PROFILE_BYTES) {
      return { profile: emptyProfile(), locked: true };
    }
    const parsed = JSON.parse(raw) as Partial<ProfileData>;
    const favorites = Array.isArray(parsed.favorites)
      ? parsed.favorites.filter((x): x is string => typeof x === 'string')
      : [];
    const queue = Array.isArray(parsed.queue)
      ? parsed.queue.filter((x): x is string => typeof x === 'string')
      : [];
    let resume: [string, number] | null = null;
    if (
      Array.isArray(parsed.resume) &&
      parsed.resume.length === 2 &&
      typeof parsed.resume[0] === 'string' &&
      typeof parsed.resume[1] === 'number' &&
      Number.isFinite(parsed.resume[1]) &&
      parsed.resume[1] >= 0
    ) {
      resume = [parsed.resume[0], Math.floor(parsed.resume[1])];
    }
    return {
      profile: { favorites, queue, resume },
      locked: false,
    };
  } catch {
    return { profile: emptyProfile(), locked: true };
  }
}

export function saveProfile(profile: ProfileData): boolean {
  try {
    const serialized = JSON.stringify(profile);
    if (serialized.length > MAX_PROFILE_BYTES) return false;
    window.localStorage.setItem(PROFILE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

export function readFlag(key: 'swap' | 'staticBanner'): boolean {
  try {
    return window.localStorage.getItem(key === 'swap' ? SWAP_KEY : STATIC_BANNER_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeFlag(key: 'swap' | 'staticBanner', enabled: boolean): boolean {
  try {
    const storageKey = key === 'swap' ? SWAP_KEY : STATIC_BANNER_KEY;
    if (enabled) {
      window.localStorage.setItem(storageKey, '1');
    } else {
      window.localStorage.removeItem(storageKey);
    }
    return true;
  } catch {
    return false;
  }
}

export function toggleProfileItem(
  profile: ProfileData,
  fileKey: string,
  queue: boolean
): { next: ProfileData; added: boolean } {
  if (queue) {
    const idx = profile.queue.indexOf(fileKey);
    if (idx >= 0) {
      const nextQueue = [...profile.queue];
      nextQueue.splice(idx, 1);
      return { next: { ...profile, queue: nextQueue }, added: false };
    }
    return { next: { ...profile, queue: [...profile.queue, fileKey] }, added: true };
  }
  const favSet = new Set(profile.favorites);
  if (favSet.has(fileKey)) {
    favSet.delete(fileKey);
    return { next: { ...profile, favorites: Array.from(favSet) }, added: false };
  }
  favSet.add(fileKey);
  return { next: { ...profile, favorites: Array.from(favSet) }, added: true };
}

export function profilePage(profile: ProfileData, fileKeys: string[], tab: number): number[] {
  if (tab === 1) {
    const favSet = new Set(profile.favorites);
    const out: number[] = [];
    for (let i = 0; i < fileKeys.length; i++) {
      if (favSet.has(fileKeys[i])) out.push(i);
    }
    return out;
  }
  if (tab === 2) {
    const out: number[] = [];
    for (const qKey of profile.queue) {
      const idx = fileKeys.indexOf(qKey);
      if (idx >= 0) out.push(idx);
    }
    return out;
  }
  return fileKeys.map((_, i) => i);
}

export function emptyOrder(): OrderState {
  return { items: [], pos: 0, repeat: 0, mixed: false };
}

export function beginOrder(visible: number[], index: number): OrderState {
  return {
    items: [...visible],
    pos: index,
    repeat: 0,
    mixed: false,
  };
}

export function mixOrder(order: OrderState, original: number[], seedInput: number): OrderState {
  if (order.items.length === 0) return order;
  const currentId = order.items[order.pos];
  if (order.mixed) {
    const restored = [...original];
    const nextPos = Math.max(0, restored.indexOf(currentId));
    return {
      ...order,
      items: restored,
      pos: nextPos,
      mixed: false,
    };
  }
  const items = [...order.items];
  [items[0], items[order.pos]] = [items[order.pos], items[0]];
  let seed = BigInt(Math.floor(seedInput) >>> 0);
  const mult = 6364136223846793005n;
  for (let i = items.length - 1; i >= 2; i--) {
    seed = (seed * mult + 1n) & 0xffffffffffffffffn;
    const j = 1 + Number((seed >> 32n) % BigInt(i));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return {
    ...order,
    items,
    pos: 0,
    mixed: true,
  };
}

export function stepOrder(
  order: OrderState,
  delta: number,
  natural: boolean
): { next: OrderState; id: number | null } {
  if (order.items.length === 0) return { next: order, id: null };
  if (natural && order.repeat === 1) {
    return { next: order, id: order.items[order.pos] };
  }
  if (natural && order.pos + 1 >= order.items.length && order.repeat !== 2) {
    return { next: order, id: null };
  }
  const nextPos = movement(order.pos, delta, order.items.length);
  return {
    next: { ...order, pos: nextPos },
    id: order.items[nextPos],
  };
}
