# Execução da migração para Rust e SDL3

[Plano e critérios de publicação](plan.md). Os caminhos em `rust/` são propostos. Cada linha é uma entrega testável. Registrar o resultado e o firmware antes de marcar a tarefa. As verificações com Cargo passam a valer após a criação do projeto.

## 1. Primeira reprodução

- [ ] **01 · Referência.** Atualizar a base local e criar `tasks/compatibilidade.md`. Registrar firmware, arquitetura, SDL3 instalada, vídeo, áudio e medições da versão C. Reproduzir o mesmo MP3 e MP4 de teste em cada console disponível.
- [ ] **02 · Janela ARM64** (01). Criar `rust/Cargo.toml`, `rust/src/main.rs` e lançador separado. Testar a abertura em 640 × 480 pelo menu Ports e saída sem alterar a instalação 3.3.0.
- [ ] **03 · Controle** (02). Em `platform/input.rs`, mapear direcional, A/B, START, SELECT e ombros. Conferir inversão A/B, reconexão e repetição sem duplicar comandos.

**Revisão A** — Compilar com `cargo build --release --target aarch64-unknown-linux-gnu` dentro de `rust/`. Conferir as dependências do binário e registrar uma captura do aparelho.

- [ ] **04 · Áudio** (03). Em `media/vlc.rs`, tocar, pausar e retomar uma faixa. Confirmar som no alto-falante, saída limpa e reprodução posterior em outro aplicativo.
- [ ] **05 · Ponte PCM** (04). Em `media/audio.rs`, testar SDL3 AudioStream com amostras conhecidas. Verificar pausa, descarte após busca e recuperação se o dispositivo estiver ocupado.
- [ ] **06 · Vídeo e pacote** (04–05). Em `media/video.rs`, desenhar um MP4 de teste e medir sincronização. Criar fluxo de artefatos ARM64 separado, sem publicar no canal estável.

**Revisão B** — Repetir o primeiro marco do plano em dArkOS e Arch R. Marcar como pendente qualquer firmware indisponível.

## 2. Biblioteca e música

- [ ] **07 · Biblioteca** (06). Em `storage/library.rs`, testar duas raízes, arquivos repetidos, nomes acentuados, cartão ausente e 4.096 faixas. Conferir se a navegação continua responsiva.
- [ ] **08 · Fila e retomada** (07). Em `core/queue.rs` e `storage/resume.rs`, portar os casos de `tests/test_native.c`. Testar aleatório, repetição, favoritos e retomada após reinício.
- [ ] **09 · Interface** (08). Em `ui/home.rs` e `ui/music.rs`, aplicar Console Blade, capas, letras e visualizador. Comparar com `docs/images/v3.3.0/` e revisar foco em 4:3, 1:1 e 16:9.

**Revisão C** — Executar `cargo test`, conferir navegação offline e comparar RAM e inicialização com 01.

## 3. Vídeo e serviços

- [ ] **10 · Player de vídeo** (06, 09). Validar avanço, legendas, proporção, velocidade e retomada com arquivos locais.
- [ ] **11 · Rádio e podcast** (09). Integrar os auxiliares atuais. Validar reconexão à mesma estação, listagem de episódios e execução offline de um download.
- [ ] **12 · IPTV e YouTube** (10–11). Conferir fontes separadas, busca, vídeo e música. Testar login por código, playlists e saída da conta sem gravar tokens nos logs.

**Revisão D** — Desligar o Wi-Fi durante carregamento, cancelar e iniciar uma música local. Verificar que a resposta anterior não toma o controle.

## 4. Segundo plano

- [ ] **13 · Transferência de áudio** (08, 12). Em `background/handoff.rs`, testar fila maior que o limite, faixa atual, posição, pausa, volume e falha do serviço. Evitar duas saídas simultâneas.
- [ ] **14 · Painel** (13). Conferir L3 + R3 no RetroArch 32/64 e no GZDoom. Anotar o renderizador real e validar que o jogo recebe os controles após fechar o painel.

**Revisão E** — Testar uma sessão de jogo com o painel desativado e outra com ele ativo nas combinações suportadas.

## 5. Funções restantes

- [ ] **15 · Arquivos** (09). Com mídia de teste, conferir cópia, PDF, extração de ZIP e transferência Wi-Fi protegida por PIN. Validar controle remoto e encerramento da sessão.
- [ ] **16 · Início conectado** (12). Restaurar clima, notícias, futebol, K IA e Casa Smart. Conferir falhas independentes e início utilizável sem rede.
- [ ] **17 · Preferências** (14–16). Testar temas, idiomas, proteção de tela, diagnóstico, troca A/B, backup e restauração em dados de teste.

**Revisão F** — Revisar a matriz com o usuário, identificar funções ausentes e abrir uma tarefa para cada regressão antes da versão estável.

## 6. Distribuição

- [ ] **18 · Migração reversível** (17). Instalar ao lado da 3.3.0, importar uma cópia dos dados e voltar ao app C. Comparar os arquivos originais antes e depois.
- [ ] **19 · Recuperação** (18). Em canal de teste, simular ZIP inválido, cartão cheio e interrupção da instalação e da restauração. Confirmar a abertura da versão anterior.
- [ ] **20 · Candidato** (19). Executar formatação, Clippy, testes Rust, testes Python e compilação ARM64. Validar o ZIP, SHA-256, licenças, duas horas de reprodução e 50 trocas de faixa.

**Revisão final** — Registrar resultados, limitações e instruções para voltar à versão C. Decidir com o usuário a versão e a data de publicação.
