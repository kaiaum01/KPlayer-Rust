# K Player Rust · 4.0.0 Alpha 2

Player local experimental para R36S ARM64. A Alpha 2 abre a biblioteca, toca MP3 e exibe MP4 com áudio. Esta é uma instalação paralela ao K Player 3.3.0. Não importa dados, não ativa o miniplayer global e não altera o canal estável.

[Execução ARM64 e download da Alpha 2](https://github.com/kaiaum01/KPlayer-Rust/actions/runs/51240141688)

| Biblioteca | Player de música |
| --- | --- |
| ![Biblioteca, favoritos e fila](docs/alpha2/library.png) | ![Faixa de demonstração com capa e letra](docs/alpha2/player0.png) |

Capturas geradas com dados de demonstração no Linux ARM64. [Teste de vídeo](docs/alpha2/player1.png).

## Novidades

Use ←/→ na biblioteca para trocar entre Biblioteca, Favoritos e Fila. X marca ou desmarca um favorito. Y inclui ou remove um item da fila. Para ouvir a fila na ordem escolhida, abra a aba Fila e confirme a primeira faixa.

B inicia do começo. START retoma a última posição registrada quando a faixa correspondente está selecionada. O player salva a cada 15 segundos, ao pausar e ao voltar à lista. O perfil local fica em `kplayer-rust/library-v2.json`.

Na reprodução, ↑ alterna a ordem aleatória e ↓ alterna entre repetir uma faixa, a lista ou desligar a repetição. X alterna o favorito. A lista atual fica estável até uma nova seleção na biblioteca.

Para `Faixa.mp3`, use `Faixa.lrc` com tempos como `[00:12.50]` e uma capa `Faixa.jpg`, `Faixa.png` ou `cover.jpg`. O player também lê título, artista e capa em ID3v2. A imagem externa tem prioridade. Use imagens até 2048 × 2048 e 6 MiB.

## Como instalar

1. Em **Actions → Alpha 2 ARM64**, abra uma execução concluída com sucesso. Baixe o artefato `Alpha2-R36S` e extraia o ZIP de instalação que está dentro dele.
2. Copie `KPlayer Rust.sh` e a pasta `kplayer-rust/` lado a lado para `/roms/ports/`, `/roms2/ports/` ou `/storage/roms/ports/`, conforme o firmware.
3. Coloque um MP3 em `kplayer-rust/midias/`. O aplicativo também lê as pastas `bgmusic`, `music` e `videos` nas três raízes de ROMs. Não segue links simbólicos na varredura. A biblioteca desta versão tem limite de 4.096 itens.
4. Abra **Ports → KPlayer Rust** e selecione uma faixa. Para remover a Alpha, guarde as mídias pessoais antes de remover apenas o lançador e a pasta desta versão.

## Controles

| Botão | Biblioteca | Reprodução |
| --- | --- | --- |
| ↑ / ↓ | Escolher arquivo | Aleatório / repetição |
| B | Abrir | Pausar ou retomar |
| A | Sair | Parar e voltar à biblioteca |
| START | Retomar ou abrir | Pausar ou retomar |
| SELECT | Inverter A e B | Inverter A e B |
| L1 / R1 | Voltar ou avançar 5 itens | Anterior ou próxima |
| X | Favoritar | Favoritar |
| Y | Adicionar ou remover da fila | — |
| ← / → | Trocar de aba | Voltar ou avançar 10 segundos |

A inversão fica salva na pasta da Alpha. No teclado, use as setas, Enter, Backspace, Tab, F1, X, Y e Q/E. Esc encerra o aplicativo.

## O que testar

Veja a [matriz de compatibilidade](tasks/compatibilidade.md). Se o aplicativo voltar ao menu, procure `ports/kplayer-rust/log.txt`. Remova informações pessoais antes de compartilhar o trecho relevante.

## Arquitetura

A biblioteca, os controles lógicos, o desenho da tela, a fila de áudio e o controle dos decodificadores ficam em Rust. Uma ponte C pequena chama a API da SDL3. O pacote inclui sua própria SDL3 e usa FFmpeg 6.1.4 compilado somente para arquivos locais e uma fonte extraída da versão 3.3.0 verificada por SHA-256. A saída de áudio recebe PCM estéreo de 44,1 kHz em SDL3 AudioStream. Para MP4, o vídeo de teste usa 480 × 270 a 20 quadros por segundo com o áudio como relógio.

O primeiro alvo de vídeo é MP4 H.264 com AAC. Vídeos sem faixa de áudio, streaming, legendas, importação de playlists e aceleração Vulkan ficam para outras etapas. A busca além do fim pode encerrar a faixa. O desempenho de vídeos pesados depende do hardware.

## Compilação reproduzível

O fluxo [Alpha 2 ARM64](.github/workflows/alpha.yml) descreve a instalação de dependências em Linux ARM64, a compilação da SDL3, os testes e o empacotamento. Para compilar no mesmo ambiente, use `bash tools/sdl.sh` e `bash tools/ffmpeg.sh`, entre em `rust/` e execute `cargo test` e `cargo build --release`. Na raiz, rode `bash tools/package.sh`. Defina `LD_LIBRARY_PATH=/opt/kp-sdl/lib` para os testes. O fluxo não publica releases nem altera o K Player em C.

[Plano de migração](tasks/plan.md) · [Tarefas](tasks/todo.md) · [Versão estável](https://github.com/kaiaum01/KPlayer)
