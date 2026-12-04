import { GraphQLError } from "graphql";
import { prisma } from "../lib/prisma.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function erro(mensagem, code = "BAD_USER_INPUT") {
    return new GraphQLError(mensagem, {
        extensions: { code }
    });
}

export async function listarEntregasWebhook({ webhookId, primeiros = 20, cursor }, usuario) {
    if (usuario.papel !== "PROMOTOR") {
        throw erro("Acesso não autorizado.", "FORBIDDEN");
    }

    if (!UUID.test(webhookId)) {
        throw erro("webhookId inválido.");
    }

    if (cursor && !UUID.test(cursor)) {
        throw erro("cursor inválido.");
    }

    if (!Number.isInteger(primeiros) || primeiros < 1 || primeiros > 100) {
        throw erro("primeiros deve estar entre 1 e 100.");
    }

    const webhook = await prisma.webhook.findFirst({
        where: {
            id: webhookId,
            donoId: usuario.id
        },
        select: { id: true }
    });

    if (!webhook) {
        throw erro("Webhook não encontrado.", "NOT_FOUND");
    }

    const filtros = {
        webhookId: webhook.id
    };

    const [total, registros] = await prisma.$transaction([
        prisma.entregaWebhook.count({
            where: filtros
        }),

        prisma.entregaWebhook.findMany({
            where: {
                AND: [
                    filtros,
                    ...(cursor ? [{ id: { gt: cursor } }] : [])
                ]
            },

            orderBy: {
                id: "asc"
            },

            take: primeiros + 1
        })
    ]);

    const temProxima = registros.length > primeiros;
    const pagina = registros.slice(0, primeiros);

    const arestas = pagina.map((entrega) => ({
        cursor: entrega.id,
        no: entrega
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
