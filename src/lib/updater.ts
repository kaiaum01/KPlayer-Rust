export const APP_VERSION = '4.0.0-alpha.3';
export const DEFAULT_REPO = 'kaiaum01/KPlayer-Rust';
const UPDATE_CFG_KEY = 'kplayer-rust.update-cfg';
const FETCH_TIMEOUT_MS = 8000;

export interface UpdateConfig {
  repo: string;
  manifestUrl: string;
  autoCheck: boolean;
}

export type UpdateCheckResult =
  | {
      status: 'idle';
    }
  | {
      status: 'checking';
    }
  | {
      status: 'up-to-date';
      current: string;
      latest: string;
      checkedAt: number;
    }
  | {
      status: 'available';
      current: string;
      latest: string;
      url: string;
      sha256?: string;
      notes?: string;
      publishedAt?: string;
      checkedAt: number;
    }
  | {
      status: 'unavailable';
      reason: string;
      checkedAt: number;
    };

export function readUpdateConfig(): UpdateConfig {
  const fallback: UpdateConfig = {
    repo: DEFAULT_REPO,
    manifestUrl: '',
    autoCheck: true,
  };
  try {
    const raw = window.localStorage.getItem(UPDATE_CFG_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UpdateConfig>;
    return {
      repo:
        typeof parsed.repo === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(parsed.repo.trim())
          ? parsed.repo.trim()
          : DEFAULT_REPO,
      manifestUrl: typeof parsed.manifestUrl === 'string' ? parsed.manifestUrl.trim() : '',
      autoCheck: typeof parsed.autoCheck === 'boolean' ? parsed.autoCheck : true,
    };
  } catch {
    return fallback;
  }
}

export function saveUpdateConfig(cfg: UpdateConfig): boolean {
  try {
    window.localStorage.setItem(UPDATE_CFG_KEY, JSON.stringify(cfg));
    return true;
  } catch {
    return false;
  }
}

function parseSemver(raw: string): { core: [number, number, number]; pre: string[] } | null {
  const cleaned = raw.trim().replace(/^v/i, '');
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!match) return null;
  return {
    core: [
      Number.parseInt(match[1], 10),
      Number.parseInt(match[2], 10),
      Number.parseInt(match[3], 10),
    ],
    pre: match[4] ? match[4].split('.') : [],
  };
}

/** Returns > 0 if a > b, < 0 if a < b, 0 if equal. */
export function compareVersions(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return a.localeCompare(b);

  for (let i = 0; i < 3; i++) {
    if (pa.core[i] !== pb.core[i]) {
      return pa.core[i] > pb.core[i] ? 1 : -1;
    }
  }

  // Release without prerelease is newer than prerelease
  if (pa.pre.length === 0 && pb.pre.length > 0) return 1;
  if (pa.pre.length > 0 && pb.pre.length === 0) return -1;

  const len = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < len; i++) {
    const sa = pa.pre[i];
    const sb = pb.pre[i];
    if (sa === undefined) return -1;
    if (sb === undefined) return 1;
    const na = /^\d+$/.test(sa);
    const nb = /^\d+$/.test(sb);
    if (na && nb) {
      const diff = Number.parseInt(sa, 10) - Number.parseInt(sb, 10);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (na !== nb) {
      return na ? -1 : 1;
    } else if (sa !== sb) {
      return sa > sb ? 1 : -1;
    }
  }
  return 0;
}

function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

interface ManifestPayload {
  version?: string;
  url?: string;
  sha256?: string;
  notes?: string;
  publishedAt?: string;
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubRelease {
  tag_name?: string;
  html_url?: string;
  body?: string;
  published_at?: string;
  draft?: boolean;
  assets?: GitHubReleaseAsset[];
}

export async function checkForUpdate(
  cfg: UpdateConfig,
  externalSignal?: AbortSignal
): Promise<UpdateCheckResult> {
  const checkedAt = Date.now();
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'unavailable', reason: 'Sem conexão de rede', checkedAt };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort);

  try {
    if (cfg.manifestUrl) {
      if (!isSafeHttpsUrl(cfg.manifestUrl)) {
        return {
          status: 'unavailable',
          reason: 'URL do manifesto deve usar HTTPS',
          checkedAt,
        };
      }
      const res = await fetch(cfg.manifestUrl, {
        signal: controller.signal,
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        return {
          status: 'unavailable',
          reason: `Manifesto indisponível (HTTP ${res.status})`,
          checkedAt,
        };
      }
      const data = (await res.json()) as ManifestPayload;
      if (typeof data.version !== 'string' || typeof data.url !== 'string' || !isSafeHttpsUrl(data.url)) {
        return {
          status: 'unavailable',
          reason: 'Manifesto inválido',
          checkedAt,
        };
      }
      const sha256 =
        typeof data.sha256 === 'string' && /^[a-fA-F0-9]{64}$/.test(data.sha256.trim())
          ? data.sha256.trim().toLowerCase()
          : undefined;
      if (compareVersions(data.version, APP_VERSION) > 0) {
        return {
          status: 'available',
          current: APP_VERSION,
          latest: data.version.trim(),
          url: data.url,
          sha256,
          notes: typeof data.notes === 'string' ? data.notes.slice(0, 200) : undefined,
          publishedAt: typeof data.publishedAt === 'string' ? data.publishedAt : undefined,
          checkedAt,
        };
      }
      return {
        status: 'up-to-date',
        current: APP_VERSION,
        latest: data.version.trim(),
        checkedAt,
      };
    }

    // Never point at the stable C repository by accident
    const repo = cfg.repo.trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
      return { status: 'unavailable', reason: 'Repositório inválido', checkedAt };
    }
    if (repo.toLowerCase() === 'kaiaum01/kplayer') {
      return {
        status: 'unavailable',
        reason: 'Use um canal separado do K Player em C',
        checkedAt,
      };
    }

    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=5`, {
      signal: controller.signal,
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });

    if (res.status === 404) {
      return {
        status: 'unavailable',
        reason: 'Nenhuma release publicada neste repositório',
        checkedAt,
      };
    }
    if (res.status === 403) {
      return {
        status: 'unavailable',
        reason: 'Limite da API do GitHub atingido',
        checkedAt,
      };
    }
    if (!res.ok) {
      return {
        status: 'unavailable',
        reason: `Falha ao consultar GitHub (HTTP ${res.status})`,
        checkedAt,
      };
    }

    const releases = (await res.json()) as GitHubRelease[];
    const valid = Array.isArray(releases)
      ? releases.filter((r) => !r.draft && typeof r.tag_name === 'string')
      : [];
    if (valid.length === 0) {
      return {
        status: 'unavailable',
        reason: 'Nenhuma release publicada neste canal',
        checkedAt,
      };
    }

    valid.sort((a, b) => compareVersions(b.tag_name ?? '', a.tag_name ?? ''));
    const latest = valid[0];
    const latestTag = (latest.tag_name ?? '').trim();
    const zipAsset = latest.assets?.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('.zip') &&
        typeof a.browser_download_url === 'string' &&
        isSafeHttpsUrl(a.browser_download_url)
    );
    const url = zipAsset?.browser_download_url ?? latest.html_url ?? '';
    if (!url || !isSafeHttpsUrl(url)) {
      return { status: 'unavailable', reason: 'Release sem link seguro', checkedAt };
    }

    if (compareVersions(latestTag, APP_VERSION) > 0) {
      return {
        status: 'available',
        current: APP_VERSION,
        latest: latestTag,
        url,
        notes: typeof latest.body === 'string' ? latest.body.trim().slice(0, 200) : undefined,
        publishedAt: typeof latest.published_at === 'string' ? latest.published_at : undefined,
        checkedAt,
      };
    }
    return {
      status: 'up-to-date',
      current: APP_VERSION,
      latest: latestTag,
      checkedAt,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'unavailable', reason: 'Tempo esgotado ao verificar', checkedAt };
    }
    return { status: 'unavailable', reason: 'Não foi possível verificar agora', checkedAt };
  } finally {
    window.clearTimeout(timeout);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}
