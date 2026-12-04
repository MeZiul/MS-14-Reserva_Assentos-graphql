import { GraphQLError } from "graphql";
import { prisma } from "../lib/prisma.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function erro(mensagem, code = "BAD_USER_INPUT") {
    return new GraphQLError(mensagem, {
        extensions: { code }
    });
}

function validarData(valor, campo) {
    if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(valor)) {
        throw erro(`${campo} deve ser uma data ISO 8601 com fuso horário.`);
    }

    const data = new Date(valor);

    if (Number.isNaN(data.getTime())) {
        throw erro(`${campo} contém uma data inválida.`);
    }

    return data;
}

export async function consultarVendas({ de, ate, localId }, usuario) {
    if (usuario.papel !== "PROMOTOR") {
        throw erro("A consulta de vendas exige o papel PROMOTOR.", "FORBIDDEN");
    }

    if (localId != null && !UUID.test(localId)) {
        throw erro("localId inválido.");
    }

    const dataInicio = validarData(de, "de");
    const dataFim = validarData(ate, "ate");

    if (dataInicio > dataFim) {
        throw erro("de não pode ser posterior a ate.");
    }

    const filtros = {
        canceladaEm: null,

        confirmadaEm: {
            gte: dataInicio,
            lte: dataFim
        },

        bloqueioOrigem: {
            sessao: {
                mapa: {
                    local: {
                        donoId: usuario.id,
                        ...(localId && { id: localId })
                    }
                }
            }
        }
    };

    const resultado = await prisma.reserva.aggregate({
        where: filtros,

        _count: {
            _all: true
        },

        _sum: {
            valorTotal: true
        },

        _avg: {
            valorTotal: true
        }
    });

    const totalReservas = resultado._count._all;

    const receitaTotal = Number(resultado._sum.valorTotal?.toFixed(2) ?? "0.00");

    const ticketMedio = Number(resultado._avg.valorTotal?.toFixed(2) ?? "0.00");

    return {
        de: dataInicio.toISOString(),
        ate: dataFim.toISOString(),
        localId: localId ?? null,
        totalReservas,
        receitaTotal,
        ticketMedio
    };
}