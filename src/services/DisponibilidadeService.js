import { GraphQLError } from "graphql";
import { prisma } from "../lib/prisma.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function erro(mensagem, code = "BAD_USER_INPUT") {
    return new GraphQLError(mensagem, {
        extensions: { code }
    });
}

function maiorBlocoLivre(assentos) {
    const grupos = new Map();

    for (const assento of assentos) {
        const chave = [
            assento.setorId,
            assento.fileira,
            assento.grupoContiguo
        ].join(":");

        if (!grupos.has(chave)) {
            grupos.set(chave, []);
        }

        grupos.get(chave).push(assento);
    }

    let maior = 0;

    for (const grupo of grupos.values()) {
        grupo.sort((a, b) => a.ordemNaFileira - b.ordemNaFileira);

        let sequencia = 0;
        let ordemAnterior = null;

        for (const assento of grupo) {
            if (!assento.livre) {
                sequencia = 0;
            } else if (ordemAnterior !== null && assento.ordemNaFileira === ordemAnterior + 1) {
                sequencia++;
            } else {
                sequencia = 1;
            }

            if (assento.livre) {
                maior = Math.max(maior, sequencia);
            }

            ordemAnterior = assento.ordemNaFileira;
        }
    }

    return maior;
}

export async function consultarDisponibilidade({ sessaoId, setorId }) {
    if (!UUID.test(sessaoId)) {
        throw erro("sessaoId inválido.");
    }

    if (setorId && !UUID.test(setorId)) {
        throw erro("setorId inválido.");
    }

    const instanteConsulta = new Date();

    const sessao = await prisma.sessao.findUnique({
        where: { id: sessaoId },
        select: {
            id: true,
            mapa: {
                select: {
                    setores: {
                        select: {
                            id: true,
                            assentos: {
                                select: {
                                    id: true,
                                    setorId: true,
                                    fileira: true,
                                    ordemNaFileira: true,
                                    grupoContiguo: true
                                }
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

    if (setorId && !setores.some((setor) => setor.id === setorId)) {
        throw erro("Setor não pertence ao mapa desta sessão.");
    }

    const assentos = setores
        .filter((setor) => !setorId || setor.id === setorId)
        .flatMap((setor) => setor.assentos);

    const capacidade = assentos.length;

    if (capacidade === 0) {
        return {
            sessaoId,
            capacidade: 0,
            livres: 0,
            bloqueados: 0,
            vendidos: 0,
            percentualOcupacao: 0,
            maiorBlocoContiguoLivre: 0
        };
    }

    const estados = await prisma.assentoSessao.findMany({
        where: {
            sessaoId,
            assentoId: {
                in: assentos.map((assento) => assento.id)
            }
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
    });

    const estadosPorAssento = new Map(estados.map((registro) => [registro.assentoId, registro]));

    let livres = 0;
    let bloqueados = 0;
    let vendidos = 0;

    const assentosClassificados = assentos.map((assento) => {
        const registro = estadosPorAssento.get(assento.id);
        const vendido = registro?.estado === "VENDIDO";

        const bloqueado =
            registro?.estado === "BLOQUEADO" &&
            registro.bloqueioAtual?.situacao === "ATIVO" &&
            registro.bloqueioAtual.expiraEm > instanteConsulta;

        const livre = !vendido && !bloqueado;

        if (vendido) {
            vendidos++;
        } else if (bloqueado) {
            bloqueados++;
        } else {
            livres++;
        }

        return { ...assento, livre };
    });

    const percentualOcupacao = capacidade > 0 ? Number((
        ((vendidos + bloqueados) / capacidade) *
        100).toFixed(2)) : 0;

    return {
        sessaoId,
        capacidade,
        livres,
        bloqueados,
        vendidos,
        percentualOcupacao,
        maiorBlocoContiguoLivre: maiorBlocoLivre(assentosClassificados)
    };
}
