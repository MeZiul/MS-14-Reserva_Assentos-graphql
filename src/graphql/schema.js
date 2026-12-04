export const typeDefs = `
  scalar DateTime
  type Local {
    id: ID!
    nome: String!
    endereco: String
  }

  type Mapa {
    id: ID!
    nome: String!
    capacidadeTotal: Int!
    versaoLayout: Int!
    local: Local!
  }

  enum SituacaoSessao {
    AGENDADA
    VENDAS_ABERTAS
    ESGOTADA
    REALIZADA
    CANCELADA
  }

  type Sessao {
    id: ID!
    inicioEm: DateTime!
    situacao: SituacaoSessao!
    prazoBloqueioSegundos: Int!
    versao: Int!
    mapa: Mapa!
    local: Local!
    capacidade: Int!
    vendidos: Int!
    bloqueados: Int!
    livres: Int!
    esgotadaEm: DateTime
  }

  type PaginaInfo {
    temProxima: Boolean!
    cursorFinal: String
  }

  type SessaoAresta {
    cursor: String!
    no: Sessao!
  }

  type SessaoConnection {
    arestas: [SessaoAresta!]!
    paginacao: PaginaInfo!
    total: Int!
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

  type Setor {
    id: ID!
    nome: String!
    ordemExibicao: Int!
    categoria: String
  }

  type OcupacaoSetor {
    setor: Setor!
    capacidade: Int!
    livres: Int!
    vendidos: Int!
    bloqueados: Int!
    percentualOcupacao: Float!
    receita: Float
    precoMedio: Float
  }

  type Assento {
    id: ID!
    fileira: String!
    numero: Int!
  }

  enum SituacaoBloqueio {
    ATIVO
    CONFIRMADO
    EXPIRADO
    LIBERADO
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

  type BloqueioAresta {
    cursor: String!
    no: Bloqueio!
  }

  type BloqueioConnection {
    arestas: [BloqueioAresta!]!
    paginacao: PaginaInfo!
    total: Int!
  }
  
  type RelatorioVendas {
    de: DateTime!
    ate: DateTime!
    localId: ID
    totalReservas: Int!
    receitaTotal: Float!
    ticketMedio: Float!
  }

  type Query {
    saude: String!
    totalSessoes: Int!

    sessao(id: ID!): Sessao

    sessoes(
      localId: ID
      de: DateTime
      ate: DateTime
      situacao: SituacaoSessao
      primeiros: Int = 20
      cursor: String
    ): SessaoConnection!


    disponibilidade(
      sessaoId: ID!
      setorId: ID
    ): Disponibilidade!

    ocupacaoPorSetor(sessaoId: ID!): [OcupacaoSetor!]!

    bloqueiosAtivos(
      sessaoId: ID!
      primeiros: Int = 50
      cursor: String
    ): BloqueioConnection!

    vendas(
      de: DateTime!
      ate: DateTime!
      localId: ID
    ): RelatorioVendas!
  }
`;
