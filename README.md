# K Player Rust · 4.0.0 Alpha 3

O início Console Blade reúne o banner e o miniplayer acima de oito atalhos. A Alpha 3 é um pacote de teste para mídia local no R36S ARM64. O início usa fotos locais e a hora do sistema. Não consulta previsão do tempo ou notícias.

[Build privado da Alpha 3](https://github.com/kaiaum01/KPlayer-Rust/actions/runs/51241460972) · [Build da Alpha 2](https://github.com/kaiaum01/KPlayer-Rust/actions/runs/51240141688)

| Console Blade | Miniplayer com música |
| --- | --- |
| ![Atalhos do início](docs/alpha3/home.png) | ![Música no início](docs/alpha3/mini0.png) |
| **Vídeo no início** | **Capa e letra sincronizada** |
| ![Vídeo de teste no miniplayer](docs/alpha3/mini1.png) | ![Música de demonstração](docs/alpha3/player0.png) |

Capturas de demonstração do binário ARM64 com drivers simulados. A reprodução em segundo plano funciona dentro do aplicativo. A integração sobre jogos está prevista para outra etapa.

## Navegação

- Direcional para mover o foco. Suba a partir dos atalhos para chegar ao banner ou miniplayer.
- B abre o item. No banner, B troca a imagem. A rotação automática é de cinco minutos.
- A no player abre o início e mantém a reprodução. No início, START pausa ou retoma e L1/R1 troca de faixa. Y para a reprodução. Para abrir o player, escolha o miniplayer ou Retomar.
- Você pode navegar nas listas enquanto a mídia toca. B em outra faixa inicia uma nova lista. A na biblioteca retorna ao início.
- SELECT no início abre Opções. Use ←/→ para ativar ou desativar a rotação e o botão de confirmação para inverter A/B.
- A no início abre a confirmação de saída. O áudio termina quando você fecha o app.

## Biblioteca

Use ←/→ na biblioteca para trocar entre Biblioteca, Favoritos e Fila. X marca ou desmarca um favorito. Y inclui ou remove um item da fila. Para ouvir a fila na ordem escolhida, abra a aba Fila e confirme a primeira faixa.

B inicia do começo. START retoma a última posição registrada quando a faixa correspondente está selecionada. O player salva a cada 15 segundos, ao pausar e ao voltar à lista. O perfil local fica em `kplayer-rust/library-v2.json`.

Na reprodução, ↑ alterna a ordem aleatória e ↓ alterna entre repetir uma faixa, a lista ou desligar a repetição. X alterna o favorito. A lista atual fica estável até uma nova seleção na biblioteca.

Para `Faixa.mp3`, use `Faixa.lrc` com tempos como `[00:12.50]` e uma capa `Faixa.jpg`, `Faixa.png` ou `cover.jpg`. O player também lê título, artista e capa em ID3v2. A imagem externa tem prioridade. Use imagens até 2048 × 2048 e 6 MiB.

## Como instalar

O ZIP da Alpha 3 é separado do [build da Alpha 2](https://github.com/kaiaum01/KPlayer-Rust/actions/runs/51240141688). Os dois usam a mesma pasta de testes. Para atualizar, faça uma cópia de segurança e mescle os arquivos sem apagar `library-v2.json` nem `midias/`. A instalação do K Player em C continua separada.

1. Em **Actions → Alpha 3 ARM64**, abra uma execução concluída com sucesso. Baixe o artefato `Alpha3-R36S` e extraia o ZIP de instalação que está dentro dele.
2. Copie `KPlayer Rust.sh` e a pasta `kplayer-rust/` lado a lado para `/roms/ports/`, `/roms2/ports/` ou `/storage/roms/ports/`, conforme o firmware.
3. Coloque um MP3 em `kplayer-rust/midias/`. O aplicativo também lê as pastas `bgmusic`, `music` e `videos` nas três raízes de ROMs. Não segue links simbólicos na varredura. A biblioteca desta versão tem limite de 4.096 itens.
4. Abra **Ports → KPlayer Rust** e selecione uma faixa. Para remover a Alpha, guarde as mídias pessoais antes de remover apenas o lançador e a pasta desta versão.

## Controles

| Botão | Biblioteca | Reprodução |
| --- | --- | --- |
| ↑ / ↓ | Escolher arquivo | Aleatório / repetição |
| B | Abrir | Pausar ou retomar |
| A | Início | Início sem parar |
| START | Retomar ou abrir se nada estiver tocando | Pausar ou retomar |
| SELECT | Inverter A e B | Inverter A e B |
| L1 / R1 | Voltar ou avançar 5 itens | Anterior ou próxima |
| X | Favoritar | Favoritar |
| Y | Adicionar ou remover da fila | Parar |
| ← / → | Trocar de aba | Voltar ou avançar 10 segundos |

A inversão fica salva na pasta da Alpha. No teclado, use as setas, Enter, Backspace, Tab, F1, X, Y e Q/E. Esc encerra o aplicativo.

## O que testar

Veja a [matriz de compatibilidade](tasks/compatibilidade.md). Se o aplicativo voltar ao menu, procure `ports/kplayer-rust/log.txt`. Remova informações pessoais antes de compartilhar o trecho relevante.

## Arquitetura

A biblioteca, os controles lógicos, o desenho da tela, a fila de áudio e o controle dos decodificadores ficam em Rust. Uma ponte C pequena chama a API da SDL3. O pacote inclui sua própria SDL3 e usa FFmpeg 6.1.4 compilado somente para arquivos locais e uma fonte extraída da versão 3.3.0 verificada por SHA-256. A saída de áudio recebe PCM estéreo de 44,1 kHz em SDL3 AudioStream. Para MP4, o vídeo de teste usa 480 × 270 a 20 quadros por segundo com o áudio como relógio.

O primeiro alvo de vídeo é MP4 H.264 com AAC. Vídeos sem faixa de áudio, streaming, legendas, importação de playlists e aceleração Vulkan ficam para outras etapas. A busca além do fim pode encerrar a faixa. O desempenho de vídeos pesados depende do hardware.

## Compilação reproduzível

O fluxo [Alpha 3 ARM64](.github/workflows/alpha.yml) descreve a instalação de dependências em Linux ARM64, a compilação da SDL3, os testes e o empacotamento. Para compilar no mesmo ambiente, use `bash tools/sdl.sh` e `bash tools/ffmpeg.sh`, entre em `rust/` e execute `cargo test` e `cargo build --release`. Na raiz, rode `bash tools/package.sh`. Defina `LD_LIBRARY_PATH=/opt/kp-sdl/lib` para os testes. O fluxo não publica releases nem altera o K Player em C.

[Guia para agentes de desenvolvimento](AGENTS.md) · [Plano de migração](tasks/plan.md) · [Tarefas](tasks/todo.md) · [Versão estável](https://github.com/kaiaum01/KPlayer)
