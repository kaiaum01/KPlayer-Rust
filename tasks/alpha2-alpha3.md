# Alpha 2 e Alpha 3 · Resultados de bancada

Os builds foram gerados em processos independentes no repositório privado. Os ZIPs usam o mesmo lançador. Instale somente uma versão Rust por pasta de ports. Antes de retornar à Alpha 2, guarde uma cópia do perfil e das mídias da Alpha 3.

| Etapa | Verificação |
| --- | --- |
| [Alpha 2](https://github.com/kaiaum01/KPlayer-Rust/actions/runs/51240141688) | Sete testes unitários. Leitura de JPEG externo, arte ID3 embutida, título, letra com marcações de tempo, restauração do perfil e fila. |
| [Alpha 3](https://github.com/kaiaum01/KPlayer-Rust/actions/runs/51241460972) | Oito testes unitários. Navegação no início, rotação do banner, filtros por tipo de arquivo e retorno do miniplayer ao player completo. |
| Vídeo | Confirmar área lógica 640 × 480 em saídas 640 × 480, 720 × 720 e 1280 × 720, preservando a proporção com barras. |
| Ambos | MP3 e MP4 de teste, amostras PCM, quadros, pausa, retomada, busca, integridade do ZIP e binários ARM64. |

## Verificação pendente no console

- Testar som, controles físicos e inversão A/B em dArkOS e Arch R.
- Abrir o mesmo cartão em cada versão. Favoritar uma faixa, alterar a fila e sair depois de 20 segundos. Reabrir e pressionar START.
- Na Alpha 3, voltar ao início, abrir outra lista sem trocar a mídia e verificar o som. Voltar pelo miniplayer e parar com Y.
- Conferir o consumo de RAM, a temperatura, a saída física de áudio e o tempo de abertura com uma coleção grande. As capturas de teste usam áudio e vídeo simulados.

As versões de teste não usam o canal de atualização do aplicativo em C.
