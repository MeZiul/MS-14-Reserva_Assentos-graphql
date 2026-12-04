
import { prisma } from "../lib/prisma.js";
import { listarSessoes } from "../services/SessaoService.js";
import { consultarDisponibilidade } from "../services/DisponibilidadeService.js";
import { consultarOcupacaoPorSetor } from "../services/OcupacaoService.js";
import { exigirAutenticacao } from "../lib/autenticacao.js";
import { listarBloqueiosAtivos } from "../services/BloqueioService.js";
import { consultarVendas } from "../services/VendaService.js";
import { DateTimeScalar } from "./scalars/DateTime.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const resolvers = {
    DateTime: DateTimeScalar,

    Query: {
        saude: () => "MS-B GraphQL funcionando",

        totalSessoes: () => prisma.sessao.count(),

        sessao: (_, { id }) => {
            if (!UUID.test(id)) return null;

            return prisma.sessao.findUnique({
                where: { id },
                include: {
                    mapa: {
                        include: {
                            local: true
                        }
                    }
                }
            });
        },

        sessoes: (_, args) => listarSessoes(args),
        disponibilidade: (_, args) => consultarDisponibilidade(args),
        ocupacaoPorSetor: (_, { sessaoId }) => consultarOcupacaoPorSetor(sessaoId),
        bloqueiosAtivos: (_, args, context) => {
            const usuario = exigirAutenticacao(context);
            return listarBloqueiosAtivos(args, usuario);
        },
        vendas: (_, args, context) => {
            const usuario = exigirAutenticacao(context);
            return consultarVendas(args, usuario);
        }
    },

    Sessao: {
        inicioEm: (sessao) => sessao.inicioEm.toISOString(),

        esgotadaEm: (sessao) => sessao.esgotadaEm?.toISOString() ?? null,

        local: async (sessao) => {
            if (sessao.mapa?.local) return sessao.mapa.local;

            const registro = await prisma.sessao.findUnique({
                where: { id: sessao.id },
                select: {
                    mapa: {
                        select: {
                            local: true
                        }
                    }
                }
            });

            return registro?.mapa?.local ?? null;
        },

        mapa: async (sessao) => {
            if (sessao.mapa) return sessao.mapa;

            const registro = await prisma.sessao.findUnique({
                where: { id: sessao.id },
                select: {
                    mapa: true
                }
            });

            return registro?.mapa ?? null;
        },

        capacidade: async (sessao, _, context) => {
            const dados = await context.obterDisponibilidade(sessao.id);

            return dados.capacidade;
        },

        vendidos: async (sessao, _, context) => {
            const dados = await context.obterDisponibilidade(sessao.id);

            return dados.vendidos;
        },

        bloqueados: async (sessao, _, context) => {
            const dados = await context.obterDisponibilidade(sessao.id);

            return dados.bloqueados;
        },

        livres: async (sessao, _, context) => {
            const dados = await context.obterDisponibilidade(sessao.id);

            return dados.livres;
        }
    },

    Bloqueio: {
        criadoEm: (bloqueio) => bloqueio.criadoEm.toISOString(),

        expiraEm: (bloqueio) => bloqueio.expiraEm.toISOString(),

        segundosRestantes: (bloqueio) => Math.max(0, Math.ceil(
            (bloqueio.expiraEm.getTime() - Date.now()) / 1000
        )),

        assentos: (bloqueio) => bloqueio.assentosAtuais.map(
            (registro) => registro.assento
        )
    }

};
