# Como integrar o auto-update 100% em Rust no repositório público `kaiaum01/KPlayer-Rust`

Este ambiente web (Node.js) não possui compilador Rust/ARM64. Para ativar no binário nativo do R36S:

1. Copie `updater.rs` para `rust/src/updater.rs`.
2. Em `rust/Cargo.toml`, adicione (e rode `cargo build` no runner para atualizar `Cargo.lock`):
   ```toml
   ureq = { version = "2", default-features = false, features = ["tls", "json"] }
   sha2 = "0.10"
   zip = { version = "2", default-features = false, features = ["deflate"] }
   ```
3. Em `rust/src/main.rs`:
   - Declare `mod updater;`
   - Dispare `updater::check_manifest(updater::MANIFEST_URL)` em uma `std::thread::spawn` (igual ao `track.rs`) ao abrir o app ou ao acionar **Opções → Verificar atualização**.
   - Quando retornar `Ok(Some(manifest))`, exiba o aviso no console e, se o usuário confirmar, execute `updater::download_and_install(&manifest, Path::new("."), &cancel, |pct| ...)` e peça para reabrir o app (ou saia retornando código especial para o lançador reiniciar `./kplayer-rust`).
4. Substitua/adicione `.github/workflows/alpha-auto-update.yml` no repositório **público** `kaiaum01/KPlayer-Rust`. A cada `push` em `main` ou tag `v4.*-alpha.*`, o GitHub Actions publica o novo ZIP, `.sha256` e `alpha-manifest.json` na prerelease `alpha-latest` (separada do K Player em C estável).

Observação: o auto-update preserva `midias/`, `library-v2.json`, `swap-ab`, `static-banner` e `no-auto-update`. Se um jogo estiver rodando ou não houver Wi-Fi, ele apenas ignora e mantém a versão atual.
