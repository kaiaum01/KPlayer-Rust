# K Player Rust

Nova implementação do K Player para o R36S em Rust e SDL3. O projeto está em planejamento. Ainda não há binário de teste.

## Primeiro marco

Abrir pelo menu Ports, tocar um MP3 do cartão, pausar e retomar com os botões do console e sair liberando o áudio para o sistema.

- [Arquitetura e plano de migração](tasks/plan.md)
- [Tarefas e critérios de teste](tasks/todo.md)
- [K Player original e versões estáveis](https://github.com/kaiaum01/KPlayer)

Os caminhos de código C, os commits de referência e as capturas mencionados nos planos pertencem ao repositório original. A nova implementação ficará em `rust/` neste repositório. Os testes usarão um lançador e uma pasta separados no cartão.
