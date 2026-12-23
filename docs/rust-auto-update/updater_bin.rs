//! Utilitário autônomo em Rust para atualizar o K Player Rust no R36S.
//!
//! Uso:
//!   ./kplayer-updater          -> verifica, baixa, valida SHA-256 e instala
//!   ./kplayer-updater --check  -> apenas verifica se há versão nova
//!   ./kplayer-updater --version -> mostra a versão local

mod updater;

use std::{
    env, fs,
    path::PathBuf,
    sync::{atomic::AtomicBool, Arc},
};

fn app_dir() -> PathBuf {
    env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(PathBuf::from))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn read_local_version(dir: &PathBuf) -> String {
    fs::read_to_string(dir.join("version.txt"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| updater::CURRENT_VERSION.to_string())
}

fn main() {
    let dir = app_dir();
    let local_version = read_local_version(&dir);
    let args: Vec<String> = env::args().skip(1).collect();

    if args.iter().any(|a| a == "--version") {
        println!("{local_version}");
        return;
    }

    if dir.join("no-auto-update").exists() {
        eprintln!("[updater] Desativado por no-auto-update.");
        return;
    }

    let check_only = args.iter().any(|a| a == "--check");
    let manifest_url =
        env::var("KP_RUST_MANIFEST_URL").unwrap_or_else(|_| updater::MANIFEST_URL.to_string());

    eprintln!("[updater] Versão local: {local_version}. Verificando GitHub...");
    match updater::check_manifest_against(&manifest_url, &local_version) {
        Ok(None) => {
            eprintln!("[updater] K Player Rust já está na versão mais recente.");
        }
        Ok(Some(manifest)) => {
            eprintln!("[updater] Nova versão encontrada: {}", manifest.version);
            if check_only {
                println!("{}", manifest.version);
                return;
            }
            let cancel = Arc::new(AtomicBool::new(false));
            let mut last_step = 0u8;
            match updater::download_and_install(&manifest, &dir, &cancel, |pct| {
                if pct >= last_step + 25 || pct == 100 {
                    last_step = pct;
                    eprintln!("[updater] Baixando... {pct}%");
                }
            }) {
                Ok(()) => {
                    let _ = fs::write(dir.join("version.txt"), format!("{}\n", manifest.version));
                    eprintln!("[updater] Atualizado para {}.", manifest.version);
                }
                Err(err) => {
                    eprintln!("[updater] Atualização abortada (versão atual mantida): {err}");
                }
            }
        }
        Err(err) => {
            eprintln!("[updater] Sem atualização agora: {err}");
        }
    }
}
