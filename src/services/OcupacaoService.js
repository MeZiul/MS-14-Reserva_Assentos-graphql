import { GraphQLError } from "graphql";
import { prisma } from "../lib/prisma.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function erro(mensagem, code = "BAD_USER_INPUT") {
    return new GraphQLError(mensagem, {
        extensions: { code }
    });
}

export async function consultarOcupacaoPorSetor(sessaoId) {
    if (!UUID.test(sessaoId)) {
        throw erro("sessaoId inválido.");
    }

    const instanteConsulta = new Date();

    const sessao = await prisma.sessao.findUnique({
        where: { id: sessaoId },
        select: {
            mapa: {
                select: {
                    setores: {
                        orderBy: { ordemExibicao: "asc" },
                        select: {
                            id: true,
                            nome: true,
                            categoria: true,
                            ordemExibicao: true,
                            assentos: {
                                select: { id: true }
                            }
                        }
                    }
                }
            }
        }
    });

    if (!sessao) {
        throw erro("Sessão não encontrada.", "NOT_FOUND");
    }

    const setores = sessao.mapa.setores;
    const todosAssentos = setores.flatMap((setor) => setor.assentos.map((assento) => assento.id));

    const estados = todosAssentos.length
        ? await prisma.assentoSessao.findMany({
            where: {
                sessaoId,
                assentoId: { in: todosAssentos }
            },
            select: {
                assentoId: true,
                estado: true,
                bloqueioAtual: {
                    select: {
                        situacao: true,
                        expiraEm: true
                    }
                }
            }
        })
        : [];

    const estadosPorAssento = new Map(estados.map((estado) => [estado.assentoId, estado]));

    return setores.map((setor) => {
        const capacidade = setor.assentos.length;
        let livres = 0;
        let bloqueados = 0;
        let vendidos = 0;

        for (const assento of setor.assentos) {
            const registro = estadosPorAssento.get(assento.id);

            if (registro?.estado === "VENDIDO") {
                vendidos++;
            } else if (
                registro?.estado === "BLOQUEADO" &&
                registro.bloqueioAtual?.situacao === "ATIVO" &&
                registro.bloqueioAtual.expiraEm > instanteConsulta
            ) {
                bloqueados++;
            } else {
                livres++;
            }
        }

        const percentualOcupacao = capacidade === 0 ? 0 : Number((
            ((vendidos + bloqueados) / capacidade) * 100
        ).toFixed(2));

        return {
            setor: {
                id: setor.id,
                nome: setor.nome,
                categoria: setor.categoria,
                ordemExibicao: setor.ordemExibicao
            },
            capacidade,
            livres,
            vendidos,
            bloqueados,
            percentualOcupacao,
            receita: null,
            precoMedio: null
        };
    });
}
