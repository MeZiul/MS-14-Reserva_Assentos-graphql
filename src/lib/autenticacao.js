import { createHash } from "node:crypto";
import { GraphQLError } from "graphql";
import { prisma } from "./prisma.js";

function naoAutenticado() {
    return new GraphQLError("Autenticação necessária.", {
        extensions: { code: "UNAUTHENTICATED" }
    });
}

export async function autenticarRequisicao(request) {
    const authorization = request.headers.get("authorization");

    if (!authorization) {
        return null;
    }

    const match = /^Bearer (ws14_[a-f0-9]{64})$/.exec(
        authorization.trim()
    );

    if (!match) {
        throw naoAutenticado();
    }

    const hash = createHash("sha256")
        .update(match[1], "utf8")
        .digest("hex");

    const chave = await prisma.chaveApi.findUnique({
        where: { hash },
        include: {
            dono: {
                select: {
                    id: true,
                    nome: true,
                    papel: true
                }
            }
        }
    });

    if (!chave || !chave.ativa || chave.revogadaEm !== null || !chave.dono) {
        throw naoAutenticado();
    }

    const atualizacao = await prisma.chaveApi.updateMany({
        where: {
            id: chave.id,
            ativa: true,
            revogadaEm: null
        },
        data: {
            ultimoUsoEm: new Date()
        }
    });

    if (atualizacao.count !== 1) {
        throw naoAutenticado();
    }

    return {
        usuario: chave.dono,
        chaveApi: {
            id: chave.id,
            escopo: chave.escopo
        }
    };
}

export function exigirAutenticacao(context) {
    if (!context?.autenticacao?.usuario) {
        throw naoAutenticado();
    }

    return context.autenticacao.usuario;
}
