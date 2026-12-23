# K Player para R36S em Rust e SDL3

## Resultado esperado

Refazer o aplicativo nativo do R36S, preservando o tema Console Blade, os controles, a biblioteca e a reprodução dentro e fora do app. O primeiro pacote de teste deve abrir pelo menu Ports, tocar um MP3 do cartão, pausar, retomar e sair devolvendo o áudio ao sistema.

Base de comparação: versão pública 3.3.0 e código de `origin/main` em `d2942a9`. Antes de começar, incorporar os quatro commits que a cópia local ainda não tem. Conferir as mudanças de metadados, monitoramento e controle remoto ao montar a lista de funções. O Android e a interface web continuam projetos clientes, com os protocolos atuais preservados.

## Decisões propostas

| Parte | Como migrar | Motivo |
| --- | --- | --- |
| Distribuição | Cargo em `rust/`, lançador `KPlayer Rust.sh` e diretório `kplayer-rust/`. Gerar artefatos de teste em fluxo separado, sem tocar no manifesto estável. | Permite iniciar a versão C no mesmo cartão a qualquer momento. |
| Plataforma | Compilar para `aarch64-unknown-linux-gnu` com bibliotecas compatíveis com cada firmware. Conferir a versão real de SDL3, glibc, vídeo e áudio em cada aparelho. | Uma atualização do firmware não garante a mesma biblioteca em todas as imagens. |
| Interface | Rust com a [crate sdl3](https://docs.rs/sdl3/latest/sdl3/). Usar a thread principal para eventos e desenho, fontes e sprites atuais, coordenadas lógicas 640 × 480 e escala para 1:1 e 16:9. | Reaproveita o visual conhecido e permite comparar capturas. |
| Gráficos | Começar com o renderizador 2D da SDL3 e alternativa por software. Avaliar Vulkan depois, por aparelho, medindo tempo de quadro e consumo. | A abertura e a reprodução devem funcionar mesmo sem Vulkan. |
| Reprodução | Manter libVLC para mídia local e transmissões e o caminho FFmpeg já usado pelo YouTube. Concentrar chamadas externas e código Rust inseguro em adaptadores pequenos. | Isola problemas de codecs e facilita comparar a reprodução com a versão C. |
| Áudio | Uma saída ativa por sessão. Testar a saída direta do VLC e a ponte PCM com SDL3 AudioStream separadamente. Limitar o áudio pendente e esvaziar a fila ao buscar ou trocar de faixa. | O app atual usa SDL_QueueAudio no player, no miniplayer e no YouTube. A [migração oficial da SDL3](https://wiki.libsdl.org/SDL3/README-migration) descreve a mudança da API de áudio. |
| Serviços | Reutilizar inicialmente os scripts Python de YouTube, rádio, podcasts, IPTV, Wi-Fi e atualização. Documentar formatos e códigos de saída. Substituir um serviço por vez quando houver teste equivalente. | Evita mudar autenticação, fontes de conteúdo e interface simultaneamente. |

## Organização em Rust

- **core** mantém fila, posição, volume, repetição e modos de reprodução. Só esse módulo decide qual é a próxima faixa. Pode ser testado sem SDL.
- **ui** converte comandos físicos em ações e desenha o estado. A leitura do cartão, a rede e a decodificação ficam fora da thread de desenho.
- **media** executa comandos de reprodução e devolve eventos identificados por sessão. Uma resposta atrasada não pode trocar a capa ou o título da faixa atual.
- **storage** lê os arquivos antigos, mantém cache limitado de capas e grava alterações de forma atômica. Durante a beta usa uma cópia dos dados. Nunca importa credenciais para testes automatizados.
- **platform** trata controle, bateria, brilho, saídas de áudio e diferenças de firmware. **services** chama os auxiliares e aplica limites de tempo, cancelamento e tratamento de erros.
- **background** recebe uma cópia da fila e confirma que assumiu o áudio. Preservar inicialmente o protocolo de `source/system_handoff.h` e `source/kp_overlay_shared.h`. Evitar dois serviços disputando o mesmo dispositivo ou socket.

## Ordem de entrega

| Marco | Entrega que pode ser testada | Critério para avançar |
| --- | --- | --- |
| 1 · Prova no aparelho | Iniciar, tocar MP3 e sair. Testar cedo um vídeo de referência e a devolução do áudio ao sistema. | Som audível e controles responsivos em três aberturas consecutivas por firmware testado. |
| 2 · Biblioteca e música | Início, SD1/SD2, metadados, fila, letras, capas, favoritos, visualizador e retomada. | A mesma coleção gera a mesma fila. Reiniciar preserva a faixa e a posição. |
| 3 · Vídeo e rede | Vídeos, legendas, rádio, podcast offline, IPTV e YouTube com ativação e playlists. | Testar perda de Wi-Fi, cancelamento, troca de mídia e sincronização de áudio e vídeo. |
| 4 · Segundo plano | Minimizar, ouvir enquanto joga e voltar à fila. Testar painel em SDL2, SDL3, OpenGL/EGL e Vulkan. | Registrar áudio, painel e atalhos separadamente por jogo e arquitetura. Não anunciar compatibilidade sem teste. |
| 5 · Demais funções | Arquivos, Wi-Fi, controle remoto, clima, notícias, futebol, IA, casa inteligente, temas e diagnóstico. | Cada fluxo da referência tem teste equivalente ou uma limitação documentada. |
| 6 · Candidato estável | Importação reversível, atualização, recuperação e pacote final. | Testar instalação limpa, migração da 3.3.0, interrupção da atualização e retorno à versão anterior. |

## Riscos e critérios de publicação

1. **SDL3 ausente ou incompatível.** Testar uma biblioteca privada no pacote beta, sem trocar as bibliotecas do sistema. Confirmar KMS/DRM ou Wayland conforme o firmware.
2. **Miniplayer.** O painel atual em C intercepta SDL2 e EGL. Aplicativos Vulkan e processos de 32 bits precisam de validação própria. Se o painel falhar, preservar o áudio e desativar a sobreposição naquele processo. Não ativar injeção global durante a prova inicial.
3. **Desempenho.** Comparar no mesmo console, cartão, firmware, brilho e acervo. Medir cinco aberturas, mediana até o primeiro comando, pico de RAM, CPU em pausa e tocando, tempo de busca e quadros perdidos. Investigar regressões superiores a 10% antes da promoção. Esse limite é uma meta proposta.
4. **Dados.** Verificar cópias de `settings.cfg`, `favorites.cfg`, `resume.cfg`, histórico, listas e pastas de mídia. Testar cartão cheio e arquivo inválido. Manter originais até o usuário validar a importação.
5. **Estabilidade.** Rodar duas horas de reprodução e 50 trocas de faixa, conferir vazamentos, áudio duplicado e travamentos. Registrar firmware, modelo e resultado. A prévia no PC não comprova som no R36S.

Manter a versão C como padrão até passar nos testes acima e revisar a matriz de funções com o usuário. A numeração pública será decidida na promoção. A [lista de tarefas](todo.md) define a sequência de execução.
