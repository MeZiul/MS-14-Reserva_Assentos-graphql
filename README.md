# WS-14 · MS-B — GraphQL + Webhooks

Microserviço **MS-B** do projeto **WS-14 — API de Reserva de Assentos**.
Web Services · 4º semestre · CST em Análise e Desenvolvimento de Sistemas · IFRO Campus Vilhena · 2026/2.

| | |
|---|---|
| **RFP de referência** | [WS-14 — API de Reserva de Assentos](docs/RFP.md) |
| **Microserviço** | MS-B — GraphQL + Webhooks |
| **Tecnologias** | GraphQL · Webhooks assinados · Prisma |
| **Eixo do projeto** | Concorrência |
| **Repositórios do projeto** | [`ms-a-rest`](../ms-a-rest) · `ms-b-graphql` (este) · [`ms-c-websocket`](../ms-c-websocket) |

> **Documento de referência**
>
> O RFP completo está versionado neste repositório em [`docs/RFP.md`](docs/RFP.md).
> Ele descreve **o que** o serviço deve fazer, não **como** implementar — as decisões de projeto
> são responsabilidade de quem desenvolve e fazem parte da avaliação.

---

## Responsabilidade deste repositório

Consulta de disponibilidade, ocupação e vendas por setor; notificação de bloqueio expirado e sessão esgotada.

---

## MS-B — GraphQL e Webhooks

Serviço de consulta e integração. O GraphQL existe aqui porque as perguntas sobre ocupação são combinatórias — por setor, por faixa de preço, por janela de horário, com ou sem o detalhe assento a assento. Em REST isso viraria dezenas de endpoints ou uma resposta gigante que ninguém aproveita inteira.

### 6.1 Schema GraphQL mínimo

```
type Query {
  sessao(id: ID!): Sessao
  sessoes(
    localId: ID
    de: DateTime
    ate: DateTime
    situacao: SituacaoSessao
    primeiros: Int = 20
    cursor: String
  ): SessaoConnection!

  disponibilidade(sessaoId: ID!, setorId: ID): Disponibilidade!
  ocupacaoPorSetor(sessaoId: ID!): [OcupacaoSetor!]!
  vendas(de: DateTime!, ate: DateTime!, localId: ID): RelatorioVendas!
  bloqueiosAtivos(sessaoId: ID!, primeiros: Int = 50, cursor: String): BloqueioConnection!
  webhooks: [Webhook!]!
}

type Mutation {
  registrarWebhook(url: String!, eventos: [EventoTipo!]!): Webhook!
  removerWebhook(id: ID!): Boolean!
  reenviarEntrega(entregaId: ID!): EntregaWebhook!
}

type Sessao {
  id: ID!
  local: Local!
  mapa: Mapa!
  inicioEm: DateTime!
  situacao: SituacaoSessao!
  capacidade: Int!
  vendidos: Int!
  bloqueados: Int!
  livres: Int!
  esgotadaEm: DateTime
}

type Disponibilidade {
  sessaoId: ID!
  capacidade: Int!
  livres: Int!
  bloqueados: Int!
  vendidos: Int!
  percentualOcupacao: Float!
  maiorBlocoContiguoLivre: Int!
}

type OcupacaoSetor {
  setor: Setor!
  capacidade: Int!
  vendidos: Int!
  bloqueados: Int!
  receita: Float!
  precoMedio: Float!
}

type Bloqueio {
  id: ID!
  sessao: Sessao!
  assentos: [Assento!]!
  criadoEm: DateTime!
  expiraEm: DateTime!
  segundosRestantes: Int!
  prorrogacoes: Int!
  situacao: SituacaoBloqueio!
}

type BloqueioConnection {
  arestas: [BloqueioAresta!]!
  paginacao: PaginaInfo!
  total: Int!
}

type BloqueioAresta { cursor: String!, no: Bloqueio! }
type PaginaInfo { temProxima: Boolean!, cursorFinal: String }

enum SituacaoSessao { AGENDADA, VENDAS_ABERTAS, ESGOTADA, REALIZADA, CANCELADA }
enum SituacaoBloqueio { ATIVO, CONFIRMADO, EXPIRADO, LIBERADO }
enum EventoTipo {
  BLOQUEIO_EXPIRADO
  RESERVA_CONFIRMADA
  RESERVA_CANCELADA
  SESSAO_ESGOTADA
  SESSAO_DISPONIVEL_NOVAMENTE
}
```

- Resolvers acessando o banco via Prisma.
- Paginação por cursor — não devolver a coleção inteira, nem mesmo em `bloqueiosAtivos`.
- O campo `segundosRestantes` é calculado no momento da consulta, nunca persistido.
- Tratamento de erro no padrão do GraphQL, sem vazar stack trace.

### 6.2 Eventos de webhook

| Evento | Disparado quando |
|---|---|
| `bloqueio.expirado` | O prazo terminou sem confirmação e os assentos voltaram ao mercado |
| `reserva.confirmada` | Um bloqueio virou venda definitiva |
| `reserva.cancelada` | Uma reserva confirmada foi desfeita e os lugares foram devolvidos |
| `sessao.esgotada` | O último assento livre da sessão saiu do mercado |
| `sessao.disponivel_novamente` | Uma sessão esgotada voltou a ter lugar livre por expiração ou cancelamento |
| `sessao.cancelada` | O promotor cancelou a sessão e todas as reservas foram invalidadas |

#### Requisitos de entrega do webhook

- **Assinatura do payload:** header `X-Signature` com HMAC do corpo, para o receptor validar a origem.
- **Tentativas de entrega:** em caso de falha, repetir a entrega até três vezes em sequência, com espera curta e fixa entre elas. Esgotadas as tentativas, a entrega é marcada como falha e fica disponível para reenvio manual pela mutation `reenviarEntrega`. Registrar cada tentativa.
- **Histórico de entregas:** guardar código de resposta, corpo e duração de cada tentativa, consultável via GraphQL.
- **Endpoint receptor de demonstração:** uma rota própria que recebe o webhook e registra o recebimento, para permitir a demonstração ponta a ponta sem depender de terceiros.

---

## Contexto do produto

Cinemas, teatros, casas de show, companhias aéreas e empresas de ônibus vendem o mesmo tipo de coisa: um lugar específico, numerado, que só pode pertencer a uma pessoa. Quando um espetáculo popular abre vendas, milhares de compradores entram no mapa de assentos ao mesmo tempo e muitos deles clicam *exatamente na mesma poltrona* no mesmo segundo. O sistema precisa escolher um vencedor e informar aos demais, imediatamente, que aquele lugar já não está disponível.

A dificuldade não está em gravar a reserva — está no intervalo entre a escolha e o pagamento. O comprador seleciona os assentos, digita os dados do cartão, confere o valor, erra o CVV, tenta de novo. Durante esses minutos o lugar não pode ser vendido a outra pessoa, mas também não pode ficar preso para sempre: se o comprador fechar o navegador, o assento tem que voltar ao mercado sozinho, sem que ninguém precise intervir. Esse **bloqueio temporário que expira por conta própria** é o coração do produto.

Some-se a isso a irregularidade do mundo real. Salas não são grades perfeitas: existem corredores, fileiras com quantidades diferentes de poltronas, lugares para cadeirantes e acompanhantes, cabines, camarotes e assentos com visão obstruída que valem menos. E há a regra que mais causa insatisfação quando falha: um grupo de quatro pessoas quer sentar junto, e o serviço precisa conseguir bloquear quatro poltronas adjacentes **de forma atômica** — ou todas, ou nenhuma. Reservar três e falhar na quarta é pior do que recusar o pedido inteiro.

Construir uma **API de reserva de assentos** consumida por bilheterias, sites de venda e aplicativos parceiros (B2B). O serviço é a autoridade sobre o que está livre, o que está bloqueado e o que está vendido em cada sessão, e garante que dois pedidos concorrentes jamais resultem na mesma poltrona vendida duas vezes.

### Operações mínimas obrigatórias

| Operação | Descrição | Efeito no assento |
|---|---|---|
| `mapa` | Devolve a planta da sessão com o estado atual de cada lugar | nenhum (leitura) |
| `bloquear` | Cria um bloqueio temporário sobre um conjunto de assentos, com prazo de expiração | `livre` → `bloqueado` |
| `bloquear adjacentes` | Solicita N lugares contíguos na mesma fileira, deixando o serviço escolher quais | `livre` → `bloqueado` (tudo ou nada) |
| `prorrogar` | Estende o prazo de um bloqueio ativo, dentro de um limite máximo | mantém `bloqueado` |
| `confirmar` | Converte o bloqueio em reserva definitiva após o pagamento | `bloqueado` → `vendido` |
| `liberar` | Cancela o bloqueio por desistência explícita do comprador | `bloqueado` → `livre` |
| `expirar` | Liberação automática quando o prazo do bloqueio termina | `bloqueado` → `livre` |
| `cancelar reserva` | Desfaz uma venda já confirmada, devolvendo o lugar ao mercado | `vendido` → `livre` |

> **Escopo do pagamento**
>
> Este serviço **não processa pagamentos**. O cliente informa um comprovante ou referência externa no momento de confirmar. O que está sendo avaliado é o controle do estado do assento sob concorrência — não a integração com adquirentes.

---

## Marcos de entrega que envolvem este repositório

| Aula | Marco | O que deve estar funcionando |
|---|---|---|
| **24** | MS-B — GraphQL | Disponibilidade, ocupação por setor e relatório de vendas com filtros e paginação por cursor |
| **28** | MS-B — Webhooks | Disparo assinado, tentativas de entrega e reenvio manual, histórico e endpoint receptor de demonstração |
| **35** | Integração | Os três serviços operando juntos, teste de rajada simultânea e documentação final |
| **40** | Apresentação | Demonstração funcional ponta a ponta, incluindo disputa real pelo mesmo assento |

Os marcos completos do projeto estão na seção 11 do [RFP](docs/RFP.md).

---

## Stack obrigatória

Definida pela ementa da disciplina. Desvios precisam de autorização prévia do professor.

| Camada | Tecnologia |
|---|---|
| Runtime | Node.js |
| API REST | Express |
| Persistência | Prisma ORM sobre PostgreSQL |
| Autenticação | BetterAuth com adapter Prisma |
| Validação | Zod |
| Documentação | Open-API 3.x + Swagger UI |
| GraphQL | Servidor GraphQL à escolha, com resolvers sobre Prisma |
| WebSocket | `ws` ou Socket.IO |
| Ambiente | Docker Compose subindo a aplicação e o PostgreSQL |
| Versionamento | Git — repositório com commits ao longo do semestre, não um envio único |

---

## Como executar

> Preencher durante o desenvolvimento. O RFP exige que o serviço suba **com um comando,
> a partir deste README, em máquina limpa**.

```bash
cp .env.example .env      # variáveis de ambiente
docker compose up -d      # aplicação + PostgreSQL
npx prisma migrate deploy # migrations
npm run seed              # massa de teste
```

| Item | Onde |
|---|---|
| Playground GraphQL | `http://localhost:PORTA/graphql` |
| Receptor de webhook de demonstração | a documentar |

---

## Entregáveis e regras

1. **Repositório Git** com os três microserviços e histórico de commits.
2. **Especificação Open-API** versionada no repositório e servida via Swagger UI.
3. **Docker Compose** que sobe aplicação e banco.
4. **README** com instruções de instalação, variáveis de ambiente, comandos de migration e seed, e a justificativa da estratégia de controle de concorrência adotada.
5. **Massa de teste** (seed) com pelo menos um mapa irregular — corredores, fileiras de tamanhos diferentes e lugares para cadeirante — suficiente para demonstrar todas as funcionalidades.
6. **Script de rajada simultânea** que dispara pedidos concorrentes sobre o mesmo assento e imprime o resultado de cada um.
7. **Apresentação** com demonstração funcional ponta a ponta.

> **Independência entre projetos**
>
> Cada serviço é avaliado **isoladamente**. Toda entrada externa precisa ser demonstrável pelo Swagger, por `curl` ou por massa de teste própria. Integração com o projeto de colega, se houver, é **bônus opcional** e jamais pode ser pré-requisito da apresentação.

- Trabalho **individual**. Discussão entre colegas é bem-vinda; código compartilhado, não.
- Repositório Git com histórico distribuído ao longo do semestre. Commit único na véspera é penalizado.
- Uso de assistentes de IA é permitido, mas o aluno precisa **explicar qualquer trecho** do próprio código quando questionado na apresentação.
- Bibliotecas de terceiros são livres para a tarefa-fim (gerar comprovante, desenhar o mapa no cliente de demonstração). O que não pode é terceirizar a arquitetura do serviço nem o controle de concorrência.
- O serviço deve subir com um comando, a partir do README, em máquina limpa.

---

RFP WS-14 · API de Reserva de Assentos · Web Services (WS) — 4º semestre · CST em Análise e Desenvolvimento de Sistemas · IFRO Campus Vilhena · período letivo 2026/2
