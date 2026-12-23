# K Player Rust · Guia para agentes de desenvolvimento

## Comece aqui

O projeto é uma reescrita gradual do [K Player em C](https://github.com/kaiaum01/KPlayer) para o console R36S ARM64. O objetivo é preservar a experiência Console Blade, os controles, a coleção e o áudio durante a navegação. Trabalhe no repositório privado **kaiaum01/KPlayer-Rust**. O repositório original é referência funcional e tem um canal de publicação próprio.

1. Confira `git remote -v`, `git status -sb` e `git log -5 --oneline`. Preserve mudanças locais de outros colaboradores. Se alguém estiver trabalhando em paralelo, combine os arquivos de cada tarefa e use uma branch separada quando conveniente.
2. Leia [README.md](README.md), [resultados de bancada](tasks/alpha2-alpha3.md) e [tarefas](tasks/todo.md). O [plano inicial](tasks/plan.md) contém propostas. Use o código e os testes da versão atual para distinguir o que já existe.
3. Responda ao usuário em português do Brasil. Explique o que está mudando e entregue cada Alpha separadamente, com o respectivo build e limitações. O usuário pediu pacotes separados.
4. Para navegar ou automatizar páginas, prefira o MCP Obscura quando disponível e compatível, salvo preferência explícita do usuário.

## Ponto de retomada · 4.0.0 Alpha 3

A última tarefa foi concluir o início Console Blade, validar a área útil da SDL3 em três proporções e manter a mídia tocando ao voltar para o início. Os dois ZIPs foram gerados, baixados e verificados com SHA-256. Os testes usam Linux ARM64 e dispositivos simulados. **Falta validação física no R36S.**

| Marco | Entrega comprovada no build | Referência |
| --- | --- | --- |
| Alpha 1 | Biblioteca local, player MP3 e MP4 com áudio, controles e pacote paralelo | [Build](https://github.com/kaiaum01/KPlayer-Rust/actions/runs/51237742225) |
| Alpha 2 | Capas externas e ID3v2, título e artista, letras LRC, favoritos, fila, aleatório, repetição e retomada | [e097103 · 7 testes](https://github.com/kaiaum01/KPlayer-Rust/actions/runs/51240141688) |
| Alpha 3 | Banner local por horário, rotação a cada 5 min, miniplayer de áudio e vídeo no app, filtros e oito atalhos | [dfeed14 · 8 testes](https://github.com/kaiaum01/KPlayer-Rust/actions/runs/51241460972) |

O miniplayer atual funciona **dentro do app**. Sair do processo encerra o áudio. A sobreposição em jogos, Vulkan, login YouTube, streaming, previsão do tempo e notificações do sistema ainda não fazem parte desta implementação. O banner usa imagens locais. Não reproduza funções com dados fictícios no modo normal.

## Mapa do código

| Caminho | Responsabilidade e cuidados |
| --- | --- |
| `rust/src/main.rs` | Entrada, busca nos cartões, App, navegação, troca de faixa e testes `--smoke`. O estado de tela é independente de `playing`. Voltar ao início mantém o decodificador em execução. |
| `rust/src/home.rs` | View, foco no direcional, hora, bateria, Wi-Fi e rotação. Evite consultar o hardware em cada quadro. |
| `rust/src/ui.rs` e `rust/src/blade.rs` | Framebuffer RGB24, fontes, biblioteca, player, banner e atalhos. Compare com [as capturas](docs/alpha3/). Preserve legibilidade, foco e textos em português. |
| `rust/src/profile.rs` | Favoritos, fila salva, ordem de reprodução e posição. A fila ativa é uma cópia da seleção. Alterar a biblioteca enquanto toca não deve trocar a faixa atual. |
| `rust/src/track.rs` | Leitura local de ID3, JPEG/PNG e LRC em segundo plano. Preserve os limites de tamanho e rejeite resultados de faixas antigas. |
| `rust/src/media.rs` | Processos FFmpeg e filas limitadas. PCM estéreo 44,1 kHz S16LE. Vídeo RGB24 480 × 270 a 20 fps. O áudio consumido é o relógio. Ao trocar de mídia, limpe a saída e encerre os processos anteriores. |
| `rust/src/platform/mod.rs`, `rust/src/platform/sdl.c`, `rust/build.rs` | Ponte C pequena entre Rust e SDL3. Eventos, janela e desenho ficam na thread principal. Documente novos contratos de memória e mantenha o código inseguro isolado. |
| `ports/KPlayer Rust.sh` | Integração com o menu Ports, PortMaster, bibliotecas e diretórios. O log fica em `ports/kplayer-rust/log.txt`. |
| `tools/` e `.github/workflows/alpha.yml` | Compilação SDL3, FFmpeg, empacotamento e testes. A rotina de pacote extrai fontes e fotos do ZIP 3.3.0 após verificar o hash. |

## Como compilar e testar

A referência de dependências é o [workflow ARM64](.github/workflows/alpha.yml). O ambiente usado foi Debian 12 ARM64, Rust 1.88.0, SDL 3.4.22 e FFmpeg 6.1.4. O FFmpeg antigo exigia glibc 2.38. Os binários da Alpha 3 exigem no máximo glibc 2.35. Confirme novamente se mudar a imagem de build.

No Windows, o fluxo já usado é GitHub Actions privado. Em Linux ARM64 com as dependências do workflow, use um checkout limpo e um ambiente de compilação descartável. Os scripts de dependências escrevem em `/opt` e `/tmp`. Use uma pasta `out/` limpa para não misturar dados pessoais com o ZIP.

```bash
bash tools/sdl.sh
bash tools/ffmpeg.sh
export LD_LIBRARY_PATH=/opt/kp-sdl/lib
cd rust
cargo fmt --check
cargo test --locked
cargo build --locked --release
cd ..
bash tools/package.sh
(cd out && sha256sum -c KPlayer-Rust-v4.0.0-alpha.3-R36S.zip.sha256)
```

- Se mudar dependências, atualize e versione `rust/Cargo.lock`. Se mudar a versão, confira também o lançador, a interface, os nomes do ZIP, do artefato, do workflow e o README.
- O script de pacote gera MP3/MP4 de teste, capa e letra e roda o binário com SDL dummy. A opção `--smoke` pressupõe as amostras de `tools/package.sh`. Os prints vêm do próprio framebuffer do app.
- Verifique o build do SHA correto, baixe o artefato e extraia o ZIP interno. Confirme SHA-256, executáveis ELF AArch64, permissões do lançador, imagens e ausência de dados pessoais. Não confunda um commit de documentação com o último build executável.
- A tela é lógica de 640 × 480 com barras em outras proporções. A Alpha 3 verificou 720 × 540 em 720 × 720 e 960 × 720 em 1280 × 720. Repita esses testes após mudar a renderização.

## Dados e regressões

- As Alphas 2 e 3 usam `KPlayer Rust.sh` e `kplayer-rust/`. Os ZIPs são separados, mas a instalação no mesmo cartão atualiza a mesma pasta de testes. Preserve `midias/`, `library-v2.json`, `swap-ab` e `static-banner`. Deixe a instalação em C e o auto-update estável intactos.
- O JSON guarda caminhos de mídia, favoritos, fila e uma posição de retomada. Teste leitura de perfil antigo e falha de gravação antes de mudar o formato. Use cópias e diretórios temporários. Não publique credenciais, logs pessoais ou dados dos cartões.
- Teste os controles padrão e a inversão. B confirma, A volta ao início, START pausa, Y para no player ou no início. Na biblioteca, X favorita e Y edita a fila. Em cada mudança, confira também o comportamento com a biblioteca vazia.
- O aplicativo usa FFmpeg local com protocolos limitados a arquivos e pipes. Para futuras mídias online, planeje um caminho separado, com limites de tempo, cancelamento e proteção das credenciais.

## Próximas tarefas sugeridas

1. Registrar em [compatibilidade](tasks/compatibilidade.md) um teste real em dArkOS e Arch R. Abrir três vezes, testar alto-falante, controles, pausa, retorno, sincronização, troca de cartão e saída para outro jogo. Medir tempo, memória e CPU.
2. Cobrir o fluxo de controles de ponta a ponta. Hoje o teste simula a navegação chamando métodos do app. Incluir falha de arquivo, fila grande e mudança rápida de faixa sem aplicar capa antiga.
3. Se o usuário autorizar a Alpha 4, começar pela reprodução de rede e rádio. Comparar com `source/radio.h` e `ports/kplayer/media_online.py` no projeto C. Concluir um fluxo funcional antes de portar podcast e IPTV. Não iniciar outra versão automaticamente.

## Ao encerrar uma tarefa

Atualize o ponto de retomada acima. Registre commit, link do build, funções alteradas, testes executados, limitações e próxima ação. Diferencie o que foi verificado no runner do que alguém realmente confirmou no aparelho. Deixe o estado da árvore Git claro para o próximo colaborador.
