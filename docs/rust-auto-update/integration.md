# Como usar o auto-update 100% em Rust no repositório público `kaiaum01/KPlayer-Rust`

O pacote `.github/workflows/alpha-auto-update.yml` foi preparado para resolver o erro `tools/sdl.sh: No such file or directory` e gerar automaticamente uma edição ARM64 estável com atualizador **100% em Rust** (`kplayer-updater`).

## O que o workflow faz automaticamente

1. Faz checkout com histórico completo (`fetch-depth: 0`).
2. Se `tools/sdl.sh` ou `rust/Cargo.toml` não estiverem no commit atual (`HEAD`), recupera `rust/`, `tools/` e `ports/` do último commit Rust encontrado no histórico do repositório.
3. Copia `docs/rust-auto-update/updater.rs` e `docs/rust-auto-update/updater_bin.rs` para `rust/src/` e adiciona `ureq` (`tls`/rustls), `sha2`, `zip` e o binário `kplayer-updater` em `rust/Cargo.toml`.
4. Compila SDL3 e FFmpeg ARM64, roda `cargo test` e `cargo build --release` (gerando `kplayer-rust` e `kplayer-updater`).
5. Empacota o ZIP com `tools/package.sh`, adiciona `kplayer-updater` + `version.txt`, insere `./kplayer-updater || true` no lançador `KPlayer Rust.sh` (antes de abrir o player, sem nunca travar a abertura caso esteja offline), recalcula `SHA-256` e publica `alpha-manifest.json` na prerelease `alpha-latest` do repositório público `kaiaum01/KPlayer-Rust`.

## Segurança e dados

- **Preserva** `midias/`, `library-v2.json`, `swap-ab`, `static-banner` e `no-auto-update`.
- **Não altera** o K Player em C estável (`kaiaum01/KPlayer`).
- Para desativar o auto-update em um cartão específico, basta criar um arquivo vazio `kplayer-rust/no-auto-update`.
