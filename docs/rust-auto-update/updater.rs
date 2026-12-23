//! Auto-update 100% em Rust para o K Player Rust (R36S ARM64).
//!
//! - Consulta o repositório público `kaiaum01/KPlayer-Rust` (releases Alpha / prereleases)
//! - Compara versões semânticas (ex.: `4.0.0-alpha.3` < `4.0.0-alpha.4` < `4.0.0`)
//! - Valida URL HTTPS, baixa o ZIP com limite de tamanho e timeout
//! - Confere SHA-256 em Rust puro (`sha2`)
//! - Extrai em Rust puro (`zip`) bloqueando path traversal (`..`, caminhos absolutos, symlinks)
//! - Faz backup e troca atômica preservando `midias/`, `library-v2.json`, `swap-ab` e `static-banner`
//! - Nunca altera o canal estável em C (`kaiaum01/KPlayer`)
//!
//! Dependências sugeridas para `rust/Cargo.toml`:
//! ```toml
//! ureq = { version = "2", default-features = false, features = ["tls"] }
//! sha2 = "0.10"
//! zip = { version = "2", default-features = false, features = ["deflate"] }
//! ```

use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    cmp::Ordering,
    fs::{self, File},
    io::{self, Read, Write},
    path::{Component, Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering as AtomicOrdering},
        Arc,
    },
    time::Duration,
};
use zip::ZipArchive;

#[allow(dead_code)]
pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
#[allow(dead_code)]
pub const REPO: &str = "kaiaum01/KPlayer-Rust";
pub const MANIFEST_URL: &str =
    "https://github.com/kaiaum01/KPlayer-Rust/releases/download/alpha-latest/alpha-manifest.json";

const MAX_MANIFEST_BYTES: u64 = 64 * 1024;
const MAX_ZIP_BYTES: u64 = 128 * 1024 * 1024;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const READ_TIMEOUT: Duration = Duration::from_secs(20);
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(120);

const PRESERVED_ENTRIES: &[&str] = &[
    "midias",
    "library-v2.json",
    "swap-ab",
    "static-banner",
    "no-auto-update",
];

#[derive(Debug, Clone, Deserialize)]
pub struct Manifest {
    pub version: String,
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    #[allow(dead_code)]
    pub notes: String,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub enum UpdateEvent {
    Checking,
    UpToDate(String),
    Available(Manifest),
    Downloading { version: String, percent: u8 },
    Installed(String),
    Failed(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Semver {
    core: [u64; 3],
    pre: Vec<String>,
}

fn parse_semver(raw: &str) -> Option<Semver> {
    let trimmed = raw.trim().strip_prefix('v').or_else(|| raw.trim().strip_prefix('V')).unwrap_or(raw.trim());
    let (core_str, pre_str) = match trimmed.split_once('-') {
        Some((c, p)) => (c, Some(p)),
        None => (trimmed, None),
    };
    let mut parts = core_str.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts.next()?.parse().ok()?;
    let pre = pre_str
        .map(|s| s.split('.').map(ToOwned::to_owned).collect())
        .unwrap_or_default();
    Some(Semver {
        core: [major, minor, patch],
        pre,
    })
}

pub fn compare_versions(a: &str, b: &str) -> Ordering {
    let (Some(pa), Some(pb)) = (parse_semver(a), parse_semver(b)) else {
        return a.cmp(b);
    };
    if pa.core != pb.core {
        return pa.core.cmp(&pb.core);
    }
    match (pa.pre.is_empty(), pb.pre.is_empty()) {
        (true, false) => return Ordering::Greater,
        (false, true) => return Ordering::Less,
        _ => {}
    }
    for (sa, sb) in pa.pre.iter().zip(pb.pre.iter()) {
        if sa == sb {
            continue;
        }
        match (sa.parse::<u64>(), sb.parse::<u64>()) {
            (Ok(na), Ok(nb)) => return na.cmp(&nb),
            (Ok(_), Err(_)) => return Ordering::Less,
            (Err(_), Ok(_)) => return Ordering::Greater,
            (Err(_), Err(_)) => return sa.cmp(sb),
        }
    }
    pa.pre.len().cmp(&pb.pre.len())
}

fn is_allowed_https_url(url: &str) -> bool {
    url.starts_with("https://github.com/kaiaum01/KPlayer-Rust/")
        || url.starts_with("https://objects.githubusercontent.com/")
        || url.starts_with("https://release-assets.githubusercontent.com/")
}

fn is_valid_sha256(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

fn is_safe_relative(path: &Path) -> bool {
    if path.is_absolute() {
        return false;
    }
    path.components()
        .all(|c| matches!(c, Component::Normal(_)))
}

fn hex_encode(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

pub fn check_manifest(manifest_url: &str) -> Result<Option<Manifest>, String> {
    check_manifest_against(manifest_url, CURRENT_VERSION)
}

pub fn check_manifest_against(
    manifest_url: &str,
    local_version: &str,
) -> Result<Option<Manifest>, String> {
    if !is_allowed_https_url(manifest_url) {
        return Err("URL de atualização não permitida".into());
    }
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(CONNECT_TIMEOUT)
        .timeout_read(READ_TIMEOUT)
        .build();
    let resp = agent
        .get(manifest_url)
        .set("User-Agent", "KPlayer-Rust-Updater")
        .set("Cache-Control", "no-cache")
        .call()
        .map_err(|e| format!("Sem acesso ao GitHub: {e}"))?;

    let mut body = Vec::new();
    resp.into_reader()
        .take(MAX_MANIFEST_BYTES + 1)
        .read_to_end(&mut body)
        .map_err(|e| format!("Falha ao ler manifesto: {e}"))?;
    if body.len() as u64 > MAX_MANIFEST_BYTES {
        return Err("Manifesto acima do limite permitido".into());
    }

    let manifest: Manifest =
        serde_json::from_slice(&body).map_err(|e| format!("Manifesto inválido: {e}"))?;
    if !is_allowed_https_url(&manifest.url) {
        return Err("Link do pacote fora do repositório autorizado".into());
    }
    if !is_valid_sha256(&manifest.sha256) {
        return Err("SHA-256 inválido no manifesto".into());
    }
    if compare_versions(&manifest.version, local_version) == Ordering::Greater {
        Ok(Some(manifest))
    } else {
        Ok(None)
    }
}

pub fn download_and_install(
    manifest: &Manifest,
    app_dir: &Path,
    cancel: &Arc<AtomicBool>,
    mut on_progress: impl FnMut(u8),
) -> Result<(), String> {
    if !is_allowed_https_url(&manifest.url) || !is_valid_sha256(&manifest.sha256) {
        return Err("Manifesto inválido".into());
    }
    if app_dir.join("no-auto-update").exists() {
        return Err("Auto-update desativado localmente".into());
    }

    let ports_dir = app_dir
        .parent()
        .ok_or_else(|| "Diretório pai inválido".to_string())?;
    let work_dir = app_dir.join(".update-tmp");
    let _ = fs::remove_dir_all(&work_dir);
    fs::create_dir_all(&work_dir).map_err(|e| e.to_string())?;
    let result = (|| -> Result<(), String> {
        let zip_path = work_dir.join("update.zip");
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(CONNECT_TIMEOUT)
            .timeout(DOWNLOAD_TIMEOUT)
            .build();
        let resp = agent
            .get(&manifest.url)
            .set("User-Agent", "KPlayer-Rust-Updater")
            .call()
            .map_err(|e| format!("Falha no download: {e}"))?;

        let total = resp
            .header("Content-Length")
            .and_then(|s| s.parse::<u64>().ok())
            .unwrap_or(0);
        if total > MAX_ZIP_BYTES {
            return Err("Pacote maior que o limite permitido".into());
        }

        let mut reader = resp.into_reader().take(MAX_ZIP_BYTES + 1);
        let mut out = File::create(&zip_path).map_err(|e| e.to_string())?;
        let mut hasher = Sha256::new();
        let mut buf = [0u8; 32 * 1024];
        let mut downloaded: u64 = 0;
        let mut last_pct: u8 = 0;

        loop {
            if cancel.load(AtomicOrdering::Relaxed) {
                return Err("Atualização cancelada".into());
            }
            let n = reader.read(&mut buf).map_err(|e| format!("Erro no download: {e}"))?;
            if n == 0 {
                break;
            }
            downloaded += n as u64;
            if downloaded > MAX_ZIP_BYTES {
                return Err("Pacote excedeu o tamanho máximo".into());
            }
            hasher.update(&buf[..n]);
            out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            if total > 0 {
                let pct = ((downloaded * 100) / total).min(100) as u8;
                if pct != last_pct {
                    last_pct = pct;
                    on_progress(pct);
                }
            }
        }
        out.sync_all().map_err(|e| e.to_string())?;
        drop(out);

        let actual_sha = hex_encode(&hasher.finalize());
        if !actual_sha.eq_ignore_ascii_case(&manifest.sha256) {
            return Err("SHA-256 não confere. Atualização abortada.".into());
        }

        let extract_dir = work_dir.join("extracted");
        extract_zip_safely(&zip_path, &extract_dir)?;

        let new_app = extract_dir.join("kplayer-rust");
        let new_launcher = extract_dir.join("KPlayer Rust.sh");
        if !new_app.join("kplayer-rust").is_file() || !new_launcher.is_file() {
            return Err("ZIP não contém os arquivos esperados do K Player Rust".into());
        }

        // Backup mínimo para rollback se algo falhar na troca
        let backup_dir = app_dir.join(".backup");
        let _ = fs::remove_dir_all(&backup_dir);
        fs::create_dir_all(&backup_dir).map_err(|e| e.to_string())?;
        if app_dir.join("kplayer-rust").is_file() {
            let _ = fs::copy(app_dir.join("kplayer-rust"), backup_dir.join("kplayer-rust"));
        }
        if ports_dir.join("KPlayer Rust.sh").is_file() {
            let _ = fs::copy(
                ports_dir.join("KPlayer Rust.sh"),
                backup_dir.join("KPlayer Rust.sh"),
            );
        }

        // Copia preservando midias/, perfil e flags locais
        copy_tree_preserving(&new_app, app_dir)?;

        let staged_launcher = ports_dir.join("KPlayer Rust.sh.new");
        fs::copy(&new_launcher, &staged_launcher).map_err(|e| e.to_string())?;
        set_executable(&staged_launcher)?;
        fs::rename(&staged_launcher, ports_dir.join("KPlayer Rust.sh"))
            .map_err(|e| e.to_string())?;
        set_executable(&app_dir.join("kplayer-rust"))?;
        if app_dir.join("kp-ffmpeg").is_file() {
            set_executable(&app_dir.join("kp-ffmpeg"))?;
        }
        Ok(())
    })();

    let _ = fs::remove_dir_all(&work_dir);
    result
}

fn extract_zip_safely(zip_path: &Path, dst: &Path) -> Result<(), String> {
    let file = File::open(zip_path).map_err(|e| e.to_string())?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("ZIP inválido: {e}"))?;
    fs::create_dir_all(dst).map_err(|e| e.to_string())?;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = entry.enclosed_name().map(PathBuf::from) else {
            return Err("Entrada insegura no ZIP".into());
        };
        if !is_safe_relative(&rel) {
            return Err("Caminho inválido no ZIP".into());
        }
        // Recusa links simbólicos dentro do pacote
        if entry
            .unix_mode()
            .is_some_and(|mode| (mode & 0o170000) == 0o120000)
        {
            return Err("Symlink recusado no ZIP".into());
        }
        let target = dst.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&target).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out = File::create(&target).map_err(|e| e.to_string())?;
            io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn copy_tree_preserving(src: &Path, dst: &Path) -> Result<(), String> {
    for entry in fs::read_dir(src).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        if PRESERVED_ENTRIES.contains(&name_str.as_ref()) {
            continue;
        }
        let from = entry.path();
        let to = dst.join(&name);
        let kind = entry.file_type().map_err(|e| e.to_string())?;
        if kind.is_dir() {
            fs::create_dir_all(&to).map_err(|e| e.to_string())?;
            copy_tree_preserving(&from, &to)?;
        } else if kind.is_file() {
            let staged = to.with_extension("kpnew");
            fs::copy(&from, &staged).map_err(|e| e.to_string())?;
            if let Ok(f) = File::open(&staged) {
                let _ = f.sync_all();
            }
            fs::rename(&staged, &to).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[cfg(unix)]
fn set_executable(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    let mut perms = fs::metadata(path).map_err(|e| e.to_string())?.permissions();
    perms.set_mode(0o755);
    fs::set_permissions(path, perms).map_err(|e| e.to_string())
}

#[cfg(not(unix))]
fn set_executable(_path: &Path) -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_ordering() {
        assert_eq!(compare_versions("4.0.0-alpha.4", "4.0.0-alpha.3"), Ordering::Greater);
        assert_eq!(compare_versions("4.0.0", "4.0.0-alpha.9"), Ordering::Greater);
        assert_eq!(compare_versions("v4.0.0-alpha.3", "4.0.0-alpha.3"), Ordering::Equal);
        assert_eq!(compare_versions("4.0.0-alpha.2", "4.0.0-alpha.10"), Ordering::Less);
    }

    #[test]
    fn url_and_sha_guards() {
        assert!(is_allowed_https_url(MANIFEST_URL));
        assert!(!is_allowed_https_url("https://github.com/kaiaum01/KPlayer/releases/latest"));
        assert!(!is_allowed_https_url("http://github.com/kaiaum01/KPlayer-Rust/a.zip"));
        assert!(is_valid_sha256(&"a".repeat(64)));
        assert!(!is_valid_sha256("1234"));
    }

    #[test]
    fn path_safety() {
        assert!(is_safe_relative(Path::new("kplayer-rust/kplayer-rust")));
        assert!(!is_safe_relative(Path::new("../escape")));
        assert!(!is_safe_relative(Path::new("/etc/passwd")));
    }

    #[test]
    fn preserves_user_files() {
        let base = std::env::temp_dir().join(format!("kp-upd-test-{}", std::process::id()));
        let src = base.join("src");
        let dst = base.join("dst");
        fs::create_dir_all(&src).unwrap();
        fs::create_dir_all(&dst).unwrap();
        fs::write(src.join("kplayer-rust"), b"new").unwrap();
        fs::write(src.join("library-v2.json"), b"bad").unwrap();
        fs::write(dst.join("library-v2.json"), b"keep").unwrap();
        copy_tree_preserving(&src, &dst).unwrap();
        assert_eq!(fs::read(dst.join("kplayer-rust")).unwrap(), b"new");
        assert_eq!(fs::read(dst.join("library-v2.json")).unwrap(), b"keep");
        let _ = fs::remove_dir_all(&base);
    }
}
