
import { prisma } from "../lib/prisma.js";
import { listarSessoes } from "../services/SessaoService.js";
import { consultarDisponibilidade } from "../services/DisponibilidadeService.js";
import { consultarOcupacaoPorSetor } from "../services/OcupacaoService.js";
import { exigirAutenticacao } from "../lib/autenticacao.js";
import { listarBloqueiosAtivos } from "../services/BloqueioService.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const resolvers = {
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
    },

    Sessao: {
        inicioEm: (sessao) => sessao.inicioEm.toISOString()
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
