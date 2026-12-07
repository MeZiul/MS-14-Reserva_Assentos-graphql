import { GraphQLError } from "graphql";
import { prisma } from "../lib/prisma.js";
import { entregarEventoWebhook } from "../webhooks/EntregaService.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function erro(mensagem, code = "BAD_USER_INPUT") {
    return new GraphQLError(mensagem, {
        extensions: { code }
    });
}

export async function reenviarEntregaWebhook(entregaId, usuario, context, {
    banco = prisma,
    entregar = entregarEventoWebhook
} = {}) {
    if (usuario.papel !== "PROMOTOR") {
        throw erro("Acesso não autorizado.", "FORBIDDEN");
    }

    if (context.autenticacao?.chaveApi?.escopo !== "LEITURA_ESCRITA") {
        throw erro("A operação exige uma API Key com escopo LEITURA_ESCRITA.", "FORBIDDEN");
    }

    if (!UUID.test(entregaId)) {
        throw erro("entregaId inválido.");
    }

    const entrega = await banco.entregaWebhook.findFirst({
        where: {
            id: entregaId,
            webhook: {
                donoId: usuario.id
            }
        },
        include: {
            webhook: {
                select: {
                    ativo: true,
                    eventos: true
                }
            }
        }
    });

    if (!entrega) {
        throw erro("Entrega não encontrada.", "NOT_FOUND");
    }

    if (!entrega.webhook.ativo) {
        throw erro("O webhook está desativado.", "FORBIDDEN");
    }

    if (!entrega.webhook.eventos.includes(entrega.evento)) {
        throw erro("O webhook não está inscrito neste evento.", "FORBIDDEN");
    }

    const ultima = await banco.entregaWebhook.findFirst({
        where: {
            webhookId: entrega.webhookId,
            eventoId: entrega.eventoId
        },
        orderBy: {
            tentativa: "desc"
        }
    });

    if (!ultima || ultima.situacao !== "FALHA") {
        throw erro("Somente eventos cuja última tentativa falhou podem ser reenviados.", "CONFLICT");
    }

    const jaEntregue = await banco.entregaWebhook.findFirst({
        where: {
            webhookId: entrega.webhookId,
            eventoId: entrega.eventoId,
            situacao: "SUCESSO"
        },
        select: { id: true }
    });

    if (jaEntregue) {
        throw erro("Este evento já foi entregue com sucesso.", "CONFLICT");
    }

    const resultado = await entregar({
        webhookId: entrega.webhookId,
        eventoId: entrega.eventoId,
        evento: entrega.evento,
        payload: entrega.payload,
        tentativaInicial: ultima.tentativa + 1
    });

    const novaEntrega = resultado.historico.at(-1);

    if (!novaEntrega) {
        throw erro("Nenhuma tentativa de reenvio foi realizada.", "CONFLICT");
    }

    return novaEntrega;
}