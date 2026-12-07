import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { enviarWebhookHttp } from "./transporteHttp.js";

const MAX_TENTATIVAS = 3;
const INTERVALO_MS = 1000;

const esperarIntervalo = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function entregarEventoWebhook(
    {
        webhookId,
        evento,
        payload,
        eventoId = randomUUID(),
        tentativaInicial = 1
    },
    {
        banco = prisma,
        enviar = enviarWebhookHttp,
        esperar = esperarIntervalo,
        intervaloMs = INTERVALO_MS
    } = {}
) {
    if (
        !webhookId ||
        !evento ||
        !payload ||
        typeof payload !== "object" ||
        Array.isArray(payload) ||
        !Number.isInteger(tentativaInicial) ||
        tentativaInicial < 1
    ) {
        throw new Error("Dados do evento inválidos.");
    }

    const webhook = await banco.webhook.findUnique({ where: { id: webhookId } });

    if (!webhook || !webhook.ativo) {
        throw new Error("Webhook inexistente ou inativo.");
    }

    if (!webhook.eventos.includes(evento)) {
        throw new Error("O webhook não está inscrito neste evento.");
    }

    const corpoEvento = {
        ...payload,
        eventoId,
        evento,
        emitidoEm: payload.emitidoEm ?? new Date().toISOString()
    };

    const historico = [];

    for (let indice = 0; indice < MAX_TENTATIVAS; indice++) {
        const tentativa = tentativaInicial + indice;

        const configuracao = await banco.webhook.findUnique({
            where: { id: webhookId },
            select: {
                ativo: true,
                url: true,
                segredo: true,
                eventos: true
            }
        });

        if (!configuracao?.ativo || !configuracao.eventos.includes(evento)) {
            break;
        }

        const registro = await banco.entregaWebhook.create({
            data: {
                webhookId,
                eventoId,
                evento,
                payload: corpoEvento,
                tentativa,
                situacao: "PENDENTE"
            }
        });

        const iniciadoEm = new Date();
        let resultado;

        try {
            resultado = await enviar({
                url: configuracao.url,
                evento,
                payload: corpoEvento,
                segredo: configuracao.segredo
            });
        } catch (error) {
            resultado = {
                sucesso: false,
                codigoResposta: null,
                corpoResposta: null,
                duracaoMs: null,
                erro: error.message
            };
        }

        const sucesso = resultado.sucesso === true;

        const entrega = await banco.entregaWebhook.update({
            where: { id: registro.id },
            data: {
                situacao: sucesso ? "SUCESSO" : "FALHA",
                codigoResposta: resultado.codigoResposta ?? null,
                corpoResposta: resultado.corpoResposta?.slice(0, 16384) ?? null,
                duracaoMs: resultado.duracaoMs ?? null,
                erro: resultado.erro?.slice(0, 2000) ?? null,
                tentadoEm: iniciadoEm,
                entregueEm: sucesso ? new Date() : null
            }
        });

        historico.push(entrega);

        if (sucesso) {
            return {
                eventoId,
                sucesso: true,
                tentativas: historico.length,
                historico
            };
        }

        if (indice < MAX_TENTATIVAS - 1) {
            await esperar(intervaloMs);
        }
    }

    return {
        eventoId,
        sucesso: false,
        tentativas: historico.length,
        historico
    };
}
