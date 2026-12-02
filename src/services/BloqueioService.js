import { GraphQLError } from "graphql";
import { prisma } from "../lib/prisma.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function erro(mensagem, code = "BAD_USER_INPUT") {
    return new GraphQLError(mensagem, {
        extensions: { code }
    });
}

export async function listarBloqueiosAtivos({ sessaoId, primeiros = 50, cursor }, usuario) {
    if (!UUID.test(sessaoId)) {
        throw erro("sessaoId inválido.");
    }

    if (cursor && !UUID.test(cursor)) {
        throw erro("cursor inválido.");
    }

    if (!Number.isInteger(primeiros) || primeiros < 1 || primeiros > 100) {
        throw erro("primeiros deve estar entre 1 e 100.");
    }

    if (!["COMPRADOR", "PROMOTOR"].includes(usuario.papel)) {
        throw erro("Acesso não autorizado.", "FORBIDDEN");
    }

    const agora = new Date();

    const filtros = {
        sessaoId,
        situacao: "ATIVO",
        expiraEm: { gt: agora },

        ...(usuario.papel === "COMPRADOR"
            ? { compradorId: usuario.id }
            : {
                sessao: {
                    mapa: {
                        local: {
                            donoId: usuario.id
                        }
                    }
                }
            })
    };

    const [total, registros] = await prisma.$transaction([
        prisma.bloqueio.count({
            where: filtros
        }),

        prisma.bloqueio.findMany({
            where: {
                AND: [
                    filtros,
                    ...(cursor ? [{ id: { gt: cursor } }] : [])
                ]
            },
            include: {
                sessao: {
                    include: {
                        mapa: {
                            include: {
                                local: true
                            }
                        }
                    }
                },
                assentosAtuais: {
                    select: {
                        assento: {
                            select: {
                                id: true,
                                fileira: true,
                                numero: true
                            }
                        }
                    }
                }
            },
            orderBy: { id: "asc" },
            take: primeiros + 1
        })
    ]);

    const temProxima = registros.length > primeiros;
    const pagina = registros.slice(0, primeiros);

    const arestas = pagina.map((bloqueio) => ({
        cursor: bloqueio.id,
        no: bloqueio
    }));

    return {
        total,
        arestas,
        paginacao: {
            temProxima,
            cursorFinal: arestas.at(-1)?.cursor ?? null
        }
    };
}
