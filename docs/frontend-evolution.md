# Evolução do contrato para o frontend

Solicitações de 02/12/2026. **Status: planejado, não implementado no NestJS.** As telas e interações abaixo já estão simuladas no protótipo local. [OpenAPI atual](openapi.yaml) continua descrevendo o contrato atualmente implementado.

## Pendências do responsável logado

Nova tela `/pendencias`, disponível para quem pode atender chamados, com somente a lista de trabalho atribuída à pessoa autenticada. Inclui `open`, `in_progress` e `pending`. Não confundir “pendência de atendimento” com o estado `pending`, que significa espera.

Exclui chamados sem responsável, de outros responsáveis, resolvidos, encerrados e cancelados. Um chamado aberto pelo atendente para si só entra nessa lista se também for atribuído a ele. A abertura de chamados continua disponível para atendentes; solicitante e responsável são relações independentes.

Contrato proposto: `GET /tickets/my-pending?page=1&pageSize=20` → resposta paginada de chamados. O servidor obtém o responsável da sessão, aplica permissões, filial/equipe e os três estados **antes de contar e paginar**. Não aceitar `assignedToId` do cliente nem listar toda a base para filtrar no navegador. Registrar essa rota estática antes de `GET /tickets/:ticketId`. Ordenar por criação decrescente e ID decrescente, como na lista atual.

## Criação de usuário por perfil

O formulário passa a exigir perfil de acesso. O frontend seleciona a rota correspondente; o backend atribui exatamente o papel fixado pela rota, sem aceitar `role` ou `roles` no corpo.

| Rota planejada         | Papel criado | Quem pode executar, além das permissões efetivas |
| ---------------------- | ------------ | ------------------------------------------------ |
| `POST /user/requester` | `user`       | Gestor ou administrador                          |
| `POST /user/agent`     | `agent`      | Gestor ou administrador                          |
| `POST /user/manager`   | `manager`    | Administrador                                    |
| `POST /user/admin`     | `admin`      | Administrador                                    |

Corpo comum: `{ name, email, password, branches: UUID[] }`, com os limites já existentes. O servidor deve validar autorização para o perfil alvo e para cada filial. Gestores só podem conceder suas próprias filiais; administradores seguem o escopo administrativo. Criar a credencial, o usuário, o papel e os vínculos na mesma transação. Nunca aceitar um papel mais alto por parâmetro extra. Duplicidade de e-mail retorna 409.

Hoje `POST /auth/sign-up` cria somente `user`; não existe criação por papel. Preservar esse comportamento na implementação atual. Ao adicionar as rotas planejadas, manter essa rota como compatibilidade para `user`, sem usá-la para provisionar atendentes/gestores. Mudança posterior de papel não faz parte desta proposta.

## Seleção de membros sem UUID visível

O modal de equipe contém duas colunas: **Na equipe** e **Usuários disponíveis**. A coluna de disponíveis permite pesquisar por nome ou e-mail e selecionar uma ou mais pessoas. Seleções permanecem enquanto a pesquisa muda. Após adicionar, a pessoa sai de disponíveis e entra em membros. Remoção mantém a regra que impede retirar quem tem chamados ativos atribuídos.

Contrato dedicado: `GET /support-teams/:teamId/available-users?search=&page=1&pageSize=20`. Resposta:

```json
{
  "items": [
    {
      "id": "00000000-0000-4000-8000-000000000005",
      "name": "Luiza Martins",
      "email": "luiza.martins@example.com",
      "roles": ["agent"]
    }
  ],
  "page": 1,
  "pageSize": 20,
  "totalItems": 1,
  "totalPages": 1
}
```

`search` tem até 200 caracteres. A busca deve considerar nome e e-mail por correspondência parcial sem distinção de maiúsculas/minúsculas. Como o e-mail está criptografado, a implementação deve definir uma estratégia de pesquisa autorizada; não presumir um `ILIKE` sobre o valor cifrado. Filtrar o conjunto permitido e elegível antes da contagem/paginação. Até existir índice apropriado, uma busca no conjunto autorizado precisa manter a paginação correta e ter limites de custo documentados.

Regras de elegibilidade: usuário existente e não excluído, com autorização de suporte, fora da equipe e com interseção de filial compatível com o escopo de administração do operador. “Disponível” significa elegível para inclusão, não online ou sem trabalho. A consulta exige autorização para editar membros da equipe, sem fornecer um diretório público de pessoas. Retornar somente `id`, `name`, `email` e `roles`; não expor credenciais, hash, tokens ou campos pessoais adicionais.

Continuar adicionando por `PUT /support-teams/:teamId/members/:userId` e removendo por `DELETE` na mesma rota. O backend deve revalidar elegibilidade ao adicionar, mesmo que a pessoa tenha aparecido na pesquisa. A inclusão de várias pessoas usa uma operação por pessoa; mostrar resultados parciais e permitir tentar novamente só as que falharam. Não existe promessa de transação em lote.

O identificador continua nos dados técnicos, como chave e parâmetro HTTP. **Não mostrar UUIDs de usuários em textos, opções, placeholders ou mensagens da interface.** Exibir nome e e-mail para distinguir homônimos.

Para abertura em nome de outra pessoa, a proposta adicional `GET /users/requesters?branchId=UUID&search=&page=1&pageSize=20` retorna o mesmo formato mínimo. Exige `ticket_on_behalf`, valida filial e filtra solicitantes pertencentes a ela. Não é uma listagem geral irrestrita de usuários. O protótipo troca o UUID digitado por seleção nominal após escolher a filial; pesquisa e paginação de servidor ficam para a integração.

## Limites de descrição

| Recurso   | Limite planejado | Onde validar          |
| --------- | ---------------- | --------------------- |
| Chamado   | 5.000 caracteres | Criação e atualização |
| Equipe    | 1.000 caracteres | Criação e atualização |
| Categoria | 1.000 caracteres | Criação e atualização |

Descrições de chamados continuam obrigatórias e não podem conter apenas espaços. Equipe/categoria permanecem opcionais; atualização pode usar `null` conforme o contrato atual. Implementar `MaxLength` correspondente nos DTOs de criação e atualização e `maxLength` no OpenAPI. Responder 400 acima do limite, sem truncar silenciosamente.

O frontend usa `maxlength`, informa o máximo abaixo do campo e atualiza o contador. Ele também valida antes de enviar. O backend permanece como autoridade de validação. Os limites não se aplicam automaticamente a comentários, justificativas ou soluções, que são campos diferentes. Dados anteriores acima do limite precisam de avaliação antes de uma futura restrição física no banco; esta proposta não altera dados nem migrations.

## Ajustes visuais

Criar/editar equipe usa placeholders como “Ex.: Infraestrutura” e “Ex.: Responsável por redes, computadores e impressoras das filiais.” Placeholders complementam os rótulos.

Clique/toque em campos, botões e links não aplica contorno extra de foco. As bordas normais dos componentes permanecem. Navegação por Tab mantém a indicação de foco para identificar o controle ativo com teclado. O botão de fechar de todas as modais tem área de 48 × 48 px e símbolo de 32 px, com nome acessível “Fechar diálogo”.

## Filiais com endereço e Google Maps

A tabela mostra **nome da filial** clicável e **endereço**, sem UUID ou link do Maps na lista. Clicar no nome abre a modal **Detalhes da filial** com nome e endereço preenchidos, área de mapa e ação **Salvar alterações**. Os campos podem ser editados nessa mesma modal; Cancelar ou fechar descarta as mudanças não salvas. O cadastro contém nome e um único campo **Endereço completo**, como no exemplo visual fornecido: rua, número, bairro, cidade e UF juntos. Não incluir capacidade de alunos, que pertence ao sistema da referência e não ao helpdesk.

Contrato planejado: `POST /branches/create` recebe `{ name, address }`. `address` é obrigatório para novas filiais, recebe trim, não aceita somente espaços e tem no máximo 500 caracteres. A validação deve estar no DTO, com resposta 400 sem truncamento. As regras atuais de autorização e unicidade de nome permanecem.

Edição planejada: `PATCH /branches/:branchId` recebe `{ name?, address? }`, com ao menos um campo reconhecido. Quando informado, nome é não vazio e tem até 200 caracteres; endereço é não vazio e tem até 500. Aplicar trim, rejeitar `null`/campos desconhecidos e responder 400 a payload vazio ou inválido. Campos omitidos são preservados; atualizar apenas nome de registro legado não inventa endereço. A modal envia nome e endereço preenchidos. Responder com a filial atualizada, preservando o ID e os vínculos dos chamados/usuários.

Aplicar à edição a mesma autorização administrativa e vínculo com filial administrativa exigidos hoje para criar/listar todas. Verificar existência (404), nome duplicado em outra filial (409), sem tratar o nome da própria filial como duplicata. Enquanto a autorização depender de `ADMIN_BRANCH` por nome, impedir a renomeação dessa filial administrativa com 409; seu endereço pode ser atualizado. A rota é uma proposta, ainda não implementada.

`GET /branches`, `GET /branches/all` e a resposta de criação passam a incluir `address`. O ID continua como chave técnica para vínculos, sem aparecer na tabela. Filiais antigas podem retornar `address: null`, exibido como “Endereço não informado”. Planejar coluna `address varchar(500)` inicialmente anulável e preenchimento dos dados legados antes de considerar `NOT NULL`; não inventar endereços nem alterar silenciosamente os dados existentes. A seleção explícita dos services de filiais também precisa incluir o campo. Nesta entrega, isso é somente documentação, sem migration ou alteração no NestJS.

O protótipo mostra o estado vazio do mapa até digitar um endereço. Depois de 600 ms sem digitação, oferece consulta pelo [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started), que não exige chave: `https://www.google.com/maps/search/?api=1&query=ENDERECO_CODIFICADO`. A consulta Maps fica dentro da modal de detalhes/cadastro; não aparece na tabela.

Para mapa incorporado na própria modal, a integração usa o modo `place` da [Maps Embed API](https://developers.google.com/maps/documentation/embed/embedding-map), que exige chave. Preencher `googleMapsEmbedApiKey` em `docs/prototipo/config.js` e servir por HTTP numa origem autorizada para habilitar a prévia real. Usar chave de navegador restrita à API e às origens permitidas; nenhuma chave foi fornecida ou incluída nesta entrega. Sem chave, o protótipo oferece a consulta externa, sem simular um mapa geográfico.

O endereço é escapado na interface e codificado na URL. A modal mantém o link externo junto ao mapa como alternativa. Internet e configuração do provedor são necessárias para a integração real; o cadastro de texto não depende do carregamento do mapa, de geocodificação ou da obtenção de coordenadas. Não persistir HTML de iframe, URLs arbitrárias ou a chave do Maps no registro da filial.

## Sidebar e edição do próprio perfil

A aplicação ocupa a altura útil do viewport, descontando a faixa de protótipo. Em desktop, o conteúdo principal rola de forma independente da sidebar. O menu rola quando suas opções não cabem, mantendo o bloco de conta no rodapé. Em alturas muito pequenas, permitir rolagem da própria sidebar para conservar acesso aos controles. Em telas estreitas, preservar a navegação horizontal e o bloco de conta abaixo dela, sem ocultar perfil ou logout.

O rodapé mostra avatar, nome, papel e ícone de sair com nome acessível. Clicar no perfil abre **Meu perfil**, com dois blocos conforme a referência: **Dados do usuário** (nome, e-mail, nova senha opcional e confirmação) e **Papéis** (somente consulta). O botão **Salvar dados** fica no primeiro bloco; **Fechar** fica no rodapé da modal. A confirmação permanece desabilitada até preencher nova senha. Senha vazia mantém a atual; senha preenchida exige confirmação igual. Papéis não podem ser alterados por essa tela.

Contrato proposto, ainda não implementado:

| Operação          | Dados                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `GET /users/me`   | `{ id, name, email, roles }` do usuário da sessão                                                       |
| `PATCH /users/me` | `{ name?, email?, newPassword? }` → `{ profile: { id, name, email, roles }, reauthenticationRequired }` |

São operações do próprio usuário autenticado, disponíveis para todos os papéis, sem exigir permissão administrativa de criar/editar outras pessoas. Obter o usuário do contexto autenticado; não aceitar ID alvo, `roles`, filiais ou permissões no payload. Rejeitar campos desconhecidos e payload vazio. Não existe formulário de alteração de papel neste fluxo.

Nome: trim, não vazio, até 200 caracteres. E-mail: trim, normalização para minúsculas, formato válido e até 255 caracteres; verificar unicidade entre credenciais ativas, excluindo a própria credencial. Preservar a criptografia do e-mail e o hash de busca usados pelo backend atual. Duplicidade retorna 409, sem modificar nome ou senha parcialmente. Nova senha: de 5 a 100 caracteres, sem trim; omitir o campo quando estiver vazio. `confirmPassword` é uma validação do frontend, não um campo da API. Nunca retornar nem registrar senha ou hash na resposta/logs.

Salvar alterações de nome mantém a sessão e atualiza o rodapé e o perfil retornado. A modal continua aberta com confirmação de sucesso. Alterar e-mail ou senha exige nova entrada, informada no formulário: retornar `reauthenticationRequired=true`, limpar os cookies e revogar as sessões da credencial. Planejar verificação de autenticação recente para essas alterações; o horário deve vir do login original, não ser renovado por refresh.

O guard atual valida o JWT e carrega o usuário, mas não compara uma versão de credencial/sessão. Antes de prometer revogação imediata dos tokens de acesso já emitidos, implementar um mecanismo como `authVersion` na credencial e no token, validado no guard. Revogar somente refresh tokens não invalida automaticamente um access token ainda válido. Essas mudanças de autenticação e persistência são requisitos futuros; nenhum guard ou entidade foi alterado nesta entrega.

O protótipo atualiza nome/e-mail fictícios somente em memória, atualiza as iniciais do avatar e simula o retorno à entrada ao mudar credenciais. Nenhuma senha é armazenada ou enviada. Fechar sem salvar descarta os valores digitados; recarregar restaura os dados originais de demonstração. A modal não implementa a verificação real de autenticação recente.

## Critérios para a futura implementação

- Verificar pendências sem vazamento entre responsáveis, filiais ou equipes; validar total/paginação com os filtros no servidor.
- Testar todas as rotas de criação por papel, rejeitando destinos sem autorização e campos de papel no payload.
- Testar busca/seleção com homônimos, nenhum resultado, múltiplas páginas, pessoa já adicionada e falha parcial nas inclusões.
- Testar descrições no limite e acima do limite nas operações de criação e atualização; preservar os dados digitados ao receber 400.
- Testar que atendente abre chamado para si, e que ser solicitante não o coloca automaticamente como responsável.

- Testar abertura da modal pelo nome, edição de nome/endereço, cancelamento sem salvar, nome próprio sem falso conflito, nome duplicado, preservação dos vínculos, endereço obrigatório/limite de 500 e indisponibilidade do Maps.

- Testar perfil em todos os papéis, rejeição de papéis/ID alvo, senha opcional, confirmação, e-mail próprio/duplicado, atomicidade e invalidação efetiva de sessões ao mudar credenciais.
- Conferir sidebar em telas baixas/estreitas, menu com overflow, conteúdo longo, rodapé e teclado.

O contrato planejado está em [openapi-proposed.yaml](openapi-proposed.yaml). O frontend mantém a referência correspondente em `docs/evolucao-api.md` e as telas em `docs/prototipo/`. O [OpenAPI atual](openapi.yaml) permanece separado para não apresentar essas mudanças como já implementadas.
