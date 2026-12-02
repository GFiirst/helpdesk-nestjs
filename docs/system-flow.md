# Fluxo de atendimento do helpdesk

O atendimento começa com a abertura de um chamado, passa pela fila de uma equipe e termina quando a solução é confirmada. Este guia explica quem participa, como os estados mudam e como o prazo de SLA acompanha o atendimento.

As rotas de autenticação, filiais, saúde, cadastros e atendimento estão implementadas. O contrato das operações está no [OpenAPI](openapi.yaml), marcado com `x-implementation-status: implemented`. Os relacionamentos estão na [DBML](helpdesk.dbml).

## Evolução planejada para o frontend

A revisão visual de 02/12/2026 está em [frontend-evolution.md](frontend-evolution.md), com o contrato separado em [openapi-proposed.yaml](openapi-proposed.yaml). **Essas novas rotas e limites ainda não estão implementados.** O OpenAPI principal continua representando a API atual.

A proposta acrescenta a lista pessoal de pendências, criação de usuários com papel definido por rota, pesquisa de pessoas elegíveis para equipes e seleção de solicitantes sem UUID visível. Descrições passam a ter limites planejados de 5.000 caracteres para chamados e 1.000 para equipes/categorias, em criação e atualização. A revisão de filiais também prevê `address` em campo único de até 500 caracteres, retorno nas listagens e consulta Google Maps no frontend. A lista visual mostra nomes clicáveis e endereços, sem link Maps; a modal reúne mapa e edição, com `PATCH /branches/:branchId` planejado para salvar as alterações. A sidebar passa a respeitar a altura útil da tela e reúne perfil/logout no rodapé. A modal Meu perfil antecipa `GET/PATCH /users/me` para autoedição de nome, e-mail e senha opcional, sem alteração de papéis; o contrato detalha nova entrada e invalidação de sessões ao mudar credenciais. Nenhum código, DTO, entidade ou migration é alterado por esta documentação.

Atendentes já podem abrir chamados para si no contrato atual. A condição de solicitante é independente da atribuição como responsável. A criação atual em `/auth/sign-up` atribui apenas `user`; os demais perfis serão contemplados pelas rotas futuras `/user/agent`, `/user/manager` e `/user/admin`, além de `/user/requester` para solicitantes.

## Pessoas e organização

| Conceito          | Responsabilidade                               | Exemplo                                       |
| ----------------- | ---------------------------------------------- | --------------------------------------------- |
| Solicitante       | Pessoa que precisa de ajuda                    | Ana abriu o chamado                           |
| Atendente         | Pessoa responsável pelo atendimento atual      | Bruno assumiu o chamado                       |
| Equipe            | Fila e grupo de atendentes                     | Infraestrutura                                |
| Filial            | Unidade que recebe o atendimento               | Centro                                        |
| Departamento      | Setor da pessoa, compartilhado entre filiais   | Financeiro                                    |
| Categoria         | Assunto do chamado; pode sugerir uma equipe    | Rede                                          |
| Papel e permissão | Definem quais operações a pessoa pode executar | Criar usuário, encaminhar ou resolver chamado |

Uma pessoa pode ser solicitante em um chamado e atendente em outro. Pertencer a uma equipe não concede, sozinho, acesso aos chamados: a operação também precisa de autorização. Departamento e filial não são a equipe de suporte.

## Acesso ao sistema

1. Um usuário autorizado cria a conta em `POST /auth/sign-up`, informando nome, e-mail, senha e filiais.
2. A pessoa entra por `POST /auth/login`. A API envia os cookies HttpOnly `access_token` e `refresh_token`.
3. O cliente envia os cookies nas próximas requisições. `GET /auth/validate` permite consultar o usuário autenticado.
4. Quando o acesso expira, `POST /auth/refresh` usa o cookie de renovação para emitir outro acesso. Se a sessão não puder ser renovada, é necessário entrar novamente.
5. `POST /auth/logout` revoga a sessão atual e limpa os cookies.

A criação de conta exige permissão; não é um cadastro público. Recuperação e troca de senha usam `POST /auth/forgot-password` e `POST /auth/reset-password`.

## Permissões e escopo implementados

A autenticação por cookie e o limite global de requisições também se aplicam às novas rotas. As permissões são cadastradas em `src/permissions/permissions.map.ts` e sincronizadas pelo seeder quando `SEED_DATABASE_ON_STARTUP=true` (padrão fora de testes). Ambientes com o seeder desabilitado precisam provisionar essas permissões antes de liberar as rotas aos usuários.

| Papel padrão | Acesso                                                                                                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user`       | Consulta catálogos ativos; abre chamados nas próprias filiais; consulta e participa dos próprios chamados. Edita os dados em `open`, reabre, cancela e confirma a solução conforme o estado. |
| `agent`      | Também atende chamados das equipes das quais é membro, nas filiais às quais está vinculado; atribui, altera prioridade e usa notas internas nesse escopo.                                    |
| `manager`    | Também administra catálogos e membros, atende filas das próprias filiais e abre chamados em nome de outros usuários da filial.                                                               |
| `admin`      | Administração geral, com acesso às filas de todas as filiais. A confirmação manual de solução continua sendo do solicitante.                                                                 |

O acesso usa as permissões concedidas ao papel, não somente seu nome. `ticket_support` permite operações de suporte, `ticket_assignment` controla encaminhamento, `ticket_priority` controla prioridade, `ticket_on_behalf` permite abrir para outra pessoa e `ticket_internal` controla conteúdo interno. Para suporte, permissão e escopo devem ser satisfeitos juntos; ser membro de uma equipe, sozinho, não autoriza operações. Solicitantes continuam consultando os próprios chamados caso mudem de filial.

Listagens usam `page=1` e `pageSize=20` por padrão, com tamanho máximo de 100, e retornam `items`, `page`, `pageSize`, `totalItems` e `totalPages`. Filtros de autorização, conteúdo interno e atraso são aplicados antes da paginação. Equipes, categorias e políticas também têm consulta individual por identificador; apenas administradores do respectivo catálogo consultam inativos.

### Contexto do usuário e visibilidade

`CurrentUserService`, em `src/auth/current-user`, tem escopo de requisição. Ele fornece `userId`, `branchIds`, `teamIds`, `ability`, `isAdmin`, `can` e `require`, usando exclusivamente o usuário validado pelo `AuthGuard`. A autenticação carrega papéis, permissões, filiais e vínculos de equipe do banco a cada requisição. Os services de atendimento e catálogos recebem esse contexto por injeção; os controllers mantêm `@CheckPolicies` e não precisam repassar `request.user`.

`TicketVisibilityService.apply` acrescenta o escopo autorizado às consultas antes dos filtros do cliente, contagem e paginação. O mesmo service verifica o acesso por identificador e a participação como suporte, incluindo a leitura de notas internas, histórico e anexos. Pertencer à equipe e à filial são condições conjuntas para atendentes; gestores consultam filas das próprias filiais. O solicitante conserva a consulta dos próprios chamados.

O contexto de uma requisição não é compartilhado com outra. Mudanças de permissões, filial ou equipe passam a valer na próxima autenticação da requisição. O encerramento automático usa `TicketAutoCloseService` e `TicketClosureService`, independentes do contexto HTTP, e continua registrando o ator do sistema como nulo.

## Preparação do atendimento

Antes de usar o fluxo de chamados, um administrador cadastra as equipes, vincula os atendentes e organiza as categorias. Uma categoria pode ter uma equipe padrão, usada como sugestão na abertura.

O administrador também pode cadastrar políticas de SLA, como “Alta prioridade com solução em oito horas”. SLA é opcional: um chamado pode ser aberto sem prazo combinado.

| Cadastro           | Rotas disponíveis                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Equipes            | `GET /support-teams`, `POST /support-teams`, `PATCH /support-teams/{teamId}`                                                             |
| Membros            | `GET /support-teams/{teamId}/members`, `PUT /support-teams/{teamId}/members/{userId}`, `DELETE /support-teams/{teamId}/members/{userId}` |
| Categorias         | `GET /ticket-categories`, `POST /ticket-categories`, `PATCH /ticket-categories/{categoryId}`                                             |
| Políticas de prazo | `GET /sla-policies`, `POST /sla-policies`, `PATCH /sla-policies/{policyId}`                                                              |

`isActive=false` impede novas utilizações do cadastro; `deletedAt` representa exclusão lógica. Vínculos de chamados antigos permanecem preservados. Alterar a equipe padrão de uma categoria não redistribui chamados existentes.

## Caminho principal do chamado

```mermaid
flowchart TD
    A[Solicitante abre chamado] --> B[Chamado aberto]
    B --> C[Encaminhar para equipe]
    C --> D[Definir atendente]
    D --> E[Iniciar atendimento]
    E --> F{Precisa aguardar algo?}
    F -->|Sim| G[Aguardando com motivo]
    G -->|Retomar atendimento| E
    F -->|Não| H[Registrar e comunicar solução]
    H --> I{Solicitante confirma?}
    I -->|Sim| J[Encerrar chamado]
    I -->|Problema continua| K[Reabrir com justificativa]
    K --> E
    H -->|Prazo de encerramento automático, se configurado| J
```

### Abertura

O solicitante informa título, descrição e filial em `POST /tickets`. Categoria, equipe, prioridade e política de SLA podem ser informadas conforme a autorização. Sem prioridade explícita, o valor inicial é `medium`.

O chamado nasce em `open`. A equipe pode vir da categoria ou ser escolhida explicitamente. Ainda não é necessário ter atendente. A filial fica registrada no chamado e não muda quando a pessoa muda de filial.

Exemplo de corpo da abertura, com identificadores ilustrativos de cadastros existentes:

```json
{
  "title": "Computador sem acesso à rede",
  "description": "Não consigo acessar os sistemas internos desde esta manhã.",
  "branchId": "11111111-1111-4111-8111-111111111111",
  "categoryId": "22222222-2222-4222-8222-222222222222",
  "priority": "high",
  "slaPolicyId": "33333333-3333-4333-8333-333333333333"
}
```

Omitir `slaPolicyId` cria o chamado sem SLA. Abrir em nome de outra pessoa, usando `requesterId`, exige permissão específica.

### Encaminhamento e início

Um operador autorizado usa `PATCH /tickets/{ticketId}/assignment` para escolher equipe e atendente. O atendente deve pertencer à equipe. Assumir o chamado significa informar o próprio identificador como responsável; iniciar o trabalho é outra operação, `POST /tickets/{ticketId}/start`.

O início exige equipe e atendente válidos e muda o estado para `in_progress`. Encaminhar para uma equipe sem definir atendente mantém o chamado na fila.

Se uma transferência remover o atendente de um chamado em andamento ou em espera, o chamado volta para `open`. Eventual pausa por espera do solicitante termina e ajusta o prazo. A troca de responsável fica no histórico.

### Conversa e espera

Solicitante e suporte conversam em `POST /tickets/{ticketId}/comments`. Mensagens públicas são visíveis aos participantes autorizados. Notas com `isInternal=true` ficam restritas ao suporte autorizado.

Quando precisa aguardar algo, o atendente usa `POST /tickets/{ticketId}/wait` com motivo e justificativa:

| Motivo               | Significado                             | Pausa o SLA |
| -------------------- | --------------------------------------- | ----------- |
| `awaiting_requester` | Falta informação ou ação do solicitante | Sim         |
| `awaiting_supplier`  | Depende de um fornecedor                | Não         |
| `scheduled_work`     | Execução ficou agendada                 | Não         |

O estado passa para `pending`. O suporte pode retomar por `POST /tickets/{ticketId}/resume`. Uma resposta pública do solicitante enquanto está sendo aguardado também retoma automaticamente o atendimento. Nos dois casos, o estado volta para `in_progress` e o motivo de espera é limpo.

### Solução e confirmação

O suporte usa `POST /tickets/{ticketId}/resolve`, informando a solução. A API deve publicar essa solução na conversa, preencher `resolvedAt` e mudar o estado para `resolved`.

“Resolvido” significa que o suporte apresentou uma solução. O solicitante ainda pode:

- Confirmar por `POST /tickets/{ticketId}/close`, encerrando o chamado.
- Reabrir por `POST /tickets/{ticketId}/reopen`, explicando por que o problema continua. Suporte autorizado também pode reabrir em seu nome.

Reabrir exige equipe e atendente válidos, devolve o chamado para `in_progress` e preserva a solução anterior no histórico. Uma mensagem isolada em um chamado resolvido não o reabre.

Com `TICKET_AUTO_CLOSE_HOURS` maior que zero, o sistema preenche `autoCloseAt` ao resolver e verifica chamados elegíveis a cada minuto, em lotes de até 100. O valor é um número inteiro de horas corridas; `0` (padrão) desabilita novos agendamentos. O fechamento automático registra ator nulo no histórico e revalida o estado sob bloqueio. Esse prazo é separado do SLA de solução.

### Cancelamento e nova solicitação

Solicitante ou suporte autorizado pode cancelar chamados em `open`, `in_progress` ou `pending`, usando `POST /tickets/{ticketId}/cancel` com justificativa.

Chamados `closed` e `cancelled` ficam somente para consulta. Uma demanda posterior usa um novo chamado, podendo informar `relatedTicketId` para apontar para o anterior.

## Estados e operações

| Estado atual                       | Operação                                             | Próximo estado |
| ---------------------------------- | ---------------------------------------------------- | -------------- |
| `open`                             | Iniciar atendimento com equipe e atendente           | `in_progress`  |
| `in_progress`                      | Aguardar com motivo                                  | `pending`      |
| `pending`                          | Retomar ou receber resposta do solicitante aguardado | `in_progress`  |
| `pending`                          | Trocar motivo de espera                              | `pending`      |
| `in_progress` ou `pending`         | Transferência que remove o atendente                 | `open`         |
| `in_progress` ou `pending`         | Registrar solução                                    | `resolved`     |
| `resolved`                         | Reabrir com justificativa                            | `in_progress`  |
| `resolved`                         | Confirmar solução ou atingir encerramento automático | `closed`       |
| `open`, `in_progress` ou `pending` | Cancelar com justificativa                           | `cancelled`    |

O cliente usa as operações próprias do fluxo. `PATCH /tickets/{ticketId}` altera título, descrição e categoria; não permite mudar diretamente o estado, o responsável ou o prazo. O solicitante edita esses dados apenas em `open`; suporte autorizado pode editá-los em estados não terminais.

## Prazo de SLA e pausas

A política de SLA define quanto tempo há para resolver o chamado. Por exemplo, oito horas correspondem a 480 minutos corridos, contando noites, fins de semana e feriados.

Na abertura, o chamado copia o prazo da política e calcula `slaDueAt`. A política deve estar ativa e corresponder à prioridade inicial. Editar a política depois ou mudar a prioridade do chamado não modifica o prazo copiado.

Cada pausa pertence a um chamado, em `ticket_sla_pause`. A mesma política pode atender vários chamados, mas cada chamado tem seus próprios intervalos.

```mermaid
flowchart LR
    P[Política de oito horas] --> A[Chamado de Ana]
    P --> B[Chamado de Carlos]
    A --> A1[Pausa de 11h a 13h]
    A --> A2[Pausa aguardando confirmação]
    B --> B1[Seus próprios períodos de pausa]
```

Uma pausa tem início em `startedAt` e fim em `endedAt`. Enquanto o fim está vazio, ela está aberta. Só pode existir uma pausa aberta por chamado com SLA.

- Aguardar o solicitante abre uma pausa `awaiting_requester`. Repetir o mesmo motivo não reinicia a pausa.
- Retomar o atendimento fecha a pausa e estende o vencimento pelo tempo parado. Isso também ocorre se o suporte resolver diretamente a partir dessa espera ou retirar a atribuição e devolver à fila.
- Resolver abre uma pausa `awaiting_closure`, aguardando confirmação. Se reabrir, o tempo resolvido é acrescentado ao vencimento, sem reiniciar a contagem.
- Encerrar ou cancelar fecha a pausa sem aumentar o vencimento. No encerramento, o atraso é avaliado pela data da solução, não pela data da confirmação.

Sem SLA, os mesmos estados e operações continuam disponíveis, mas não são criados registros de pausa. A consulta de intervalos é `GET /tickets/{ticketId}/sla-pauses`; não há rota para editar pausas manualmente.

### Exemplo de atendimento com pausa e reabertura

Ana abre um chamado com prazo de oito horas. Todos os horários abaixo pertencem ao mesmo dia e fuso.

| Horário | Acontecimento                                        | Vencimento                               |
| ------- | ---------------------------------------------------- | ---------------------------------------- |
| 09h     | Abriu o chamado                                      | 17h                                      |
| 11h     | Suporte aguarda informação de Ana e abre pausa       | 17h, contagem suspensa                   |
| 13h     | Ana responde; fecha pausa de duas horas              | 19h                                      |
| 16h     | Suporte registra solução; abre pausa de confirmação  | 19h, avaliação fica em 16h               |
| 18h     | Ana reabre; fecha pausa de confirmação de duas horas | 21h                                      |
| 20h     | Suporte registra nova solução                        | 21h, resolvido dentro do prazo           |
| 20h30   | Ana confirma o encerramento                          | 21h, mantém avaliação da solução das 20h |

### Como identificar atraso

O campo de resposta `isOverdue` é calculado conforme a situação:

| Situação               | Comparação                           |
| ---------------------- | ------------------------------------ |
| Ativo sem pausa        | Data atual maior que `slaDueAt`      |
| Ativo com pausa aberta | Início da pausa maior que `slaDueAt` |
| Resolvido ou encerrado | `resolvedAt` maior que `slaDueAt`    |
| Sem SLA ou cancelado   | `false`                              |

Se um chamado já estava atrasado ao pausar, continua atrasado. Estourar o prazo sinaliza atraso e não bloqueia o atendimento.

## Anexos e histórico

Arquivos são enviados em `POST /tickets/{ticketId}/attachments`. Com `commentId`, o arquivo pertence à mensagem e herda sua visibilidade. Sem comentário, o arquivo fica diretamente no chamado e é visível aos participantes autorizados. Arquivos internos devem pertencer a uma nota interna.

O anexo guarda nome original, MIME, extensão normalizada sem ponto (como `png`), tamanho, autor e `storageKey`. O conteúdo fica no armazenamento; `storageKey` identifica o arquivo físico e não é exposto na resposta. A entidade herda `BaseEntity`, com datas de criação, atualização e exclusão lógica. Anexos excluídos ficam fora da listagem e do download normais.

O download por `GET /tickets/{ticketId}/attachments/{attachmentId}/download` verifica o acesso ao chamado e à mensagem. O arquivo não pode apontar para um comentário de outro chamado.

`GET /tickets/{ticketId}/history` consulta a linha do tempo: abertura, trocas de equipe e atendente, prioridade, estados, solução, reabertura e pausas. Eventos internos e seus dados são filtrados para o solicitante. `audit_log` registra alterações técnicas; `ticket_history` explica o atendimento.

A mudança do chamado, a abertura ou fechamento de uma pausa, o ajuste do vencimento e os eventos correspondentes devem ser gravados na mesma transação. Assim, uma falha não deixa o estado e o prazo divergentes, nem contabiliza uma pausa duas vezes.

## Verificação da implementação

`npm run build` compila a aplicação e `npm test -- --runInBand` executa os testes unitários. `npm run test:e2e -- --runInBand` precisa de um PostgreSQL de teste com as migrations aplicadas, `NODE_ENV=test` e as variáveis de autenticação e criptografia configuradas, como no CI. A suíte cria contas e cadastros de teste; use um banco dedicado. As requisições de integração usam um limite elevado de chamadas para permitir a execução de todo o fluxo na mesma janela; a aplicação mantém seu limite global.

Os testes cobrem autorização, validação de payloads, cadastros, atribuição, transições, esperas concorrentes, compensação de SLA, reabertura, encerramento automático, conversa, visibilidade interna, anexos criptografados e exclusão lógica. Conteúdo e metadados de anexos que falham na transação não são disponibilizados; arquivos já gravados são removidos após rollback.
