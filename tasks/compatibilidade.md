# Alpha 1 · Compatibilidade

Referência funcional do projeto em C — [K Player 3.3.0](https://github.com/kaiaum01/KPlayer/releases/tag/v3.3.0). Os commits posteriores até `d2942a9` continuam como referência para os próximos marcos. O código da Alpha tem histórico independente.

| Ambiente | Verificação | Situação |
| --- | --- | --- |
| Runner Linux ARM64 Debian 12 | SDL3 3.4.22 com KMS/DRM, Wayland, ALSA e PulseAudio | Backends compilados. Dependem dos drivers instalados no console. |
| SDL3 com drivers dummy | MP3, MP4, pausa, retomada, busca de um segundo, fila PCM e renderização | Aprovado em [ARM64](https://github.com/kaiaum01/KPlayer-Rust/actions/runs/51237742225). MP3 de 3.000 ms e MP4 de 3.018 ms com áudio simulado. |
| dArkOS no R36S | PortMaster, tela, botões físicos, saída ALSA | Pendente |
| Arch R no R36S | Inicialização, Wayland, saída PulseAudio, controles | Pendente |
| Comparação com C | Cinco aberturas, memória, uso de CPU e sessão longa | Pendente |

O maior requisito de glibc medido é 2.35 para o FFmpeg e 2.34 para o aplicativo e a SDL3. A compatibilidade com as bibliotecas e dispositivos do firmware ainda precisa ser verificada.

## Teste de bancada

1. Anotar o modelo do console, revisão do painel, firmware, versão de glibc e cartão. Usar a mesma música MP3 e o mesmo vídeo MP4 H.264 com AAC na versão C e na Alpha.
2. Abrir o port três vezes seguidas. Conferir tela, navegação e inversão A/B. Testar START, SELECT, L1/R1 e uma reconexão de controle externo se disponível.
3. Tocar o MP3 e confirmar áudio no alto-falante. Pausar por 10 segundos, retomar, avançar e voltar. Verificar se há som residual na troca.
4. Abrir vídeo, conferir sincronia e voltar à lista. Sair com A e testar o som de outro aplicativo em seguida.
5. Testar cartão sem mídias, arquivo inválido e início offline. Guardar as mensagens relevantes de `kplayer-rust/log.txt` sem caminhos pessoais.
6. Registrar os resultados por firmware antes de considerar os itens 01 a 06 concluídos no aparelho.

## Decisões da Alpha

O FFmpeg pré-compilado da 3.3.0 depende de glibc 2.38. A Alpha recompila a versão 6.1.4 no Debian 12 e restringe os protocolos a arquivos e pipes. Não há dependência de uma instalação do K Player estável. A avaliação do libVLC fica para o próximo marco.

O player usa um processo para áudio e outro para vídeo em MP4, cada um com uma fila limitada. O relógio acompanha os bytes consumidos pelo SDL. Medir no console o custo das duas leituras e o atraso ao trocar de posição. A saída de teste não mede latência física.
