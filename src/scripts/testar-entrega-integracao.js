
import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { reenviarEntregaWebhook } from "../webhooks/ReenvioWebhookService.js";
import { entregarEventoWebhook } from "../webhooks/EntregaService.js";

let webhookId = null;

async function executar() {
    // Localiza um promotor para ser proprietário dos registros temporários deste teste
    const promotor = await prisma.usuario.findFirst({
        where: { papel: "PROMOTOR" },
        select: {
            id: true,
            papel: true
        }
    });

    if (!promotor) {
        throw new Error("Nenhum usuário PROMOTOR encontrado para o teste.");
    }

    // Cria um webhook exclusivo do teste
    const webhook = await prisma.webhook.create({
        data: {
            donoId: promotor.id,
            nome: undefined,
            url: "https://webhook.example.net/receber",
            segredo: randomBytes(32).toString("hex"),
            eventos: ["RESERVA_CONFIRMADA"],
            ativo: true
        }
    });

    webhookId = webhook.id;

    console.log("Webhook temporário criado:", webhook.id);

    // Simula três falhas HTTP, sem acessar a rede
    const respostaFalha = async () => ({
        sucesso: false,
        codigoResposta: 503,
        corpoResposta: "Serviço indisponível",
        duracaoMs: 15,
        erro: "HTTP 503"
    });

    const primeiraExecucao = await entregarEventoWebhook(
        {
            webhookId,
            evento: "RESERVA_CONFIRMADA",
            payload: {
                reservaId: "reserva-teste-integracao"
            }
        },
        {
            enviar: respostaFalha,
            esperar: async () => { },
            intervaloMs: 0
        }
    );

    assert.equal(primeiraExecucao.sucesso, false);
    assert.equal(primeiraExecucao.tentativas, 3);

    const tentativasIniciais =
        await prisma.entregaWebhook.findMany({
            where: { webhookId },
            orderBy: { tentativa: "asc" }
        });

    assert.deepEqual(tentativasIniciais.map((item) => item.tentativa), [1, 2, 3]);

    assert.ok(tentativasIniciais.every((item) => item.situacao === "FALHA"));

    console.log("Três falhas registradas no PostgreSQL.");

    // Reenvio com transporte simulado de sucesso.
    const entregaReenviada = await reenviarEntregaWebhook(tentativasIniciais[2].id, promotor,
        {
            autenticacao: {
                chaveApi: {
                    escopo: "LEITURA_ESCRITA"
                }
            }
        },
        {
            entregar: (dados) =>
                entregarEventoWebhook(dados, {
                    enviar: async () => ({
                        sucesso: true,
                        codigoResposta: 200,
                        corpoResposta: "OK",
                        duracaoMs: 10,
                        erro: null
                    }),
                    esperar: async () => { },
                    intervaloMs: 0
                })
        }
    );

    assert.equal(entregaReenviada.tentativa, 4);
    assert.equal(entregaReenviada.situacao, "SUCESSO");

    const historico = await prisma.entregaWebhook.findMany({
        where: { webhookId },
        orderBy: { tentativa: "asc" },
        select: {
            eventoId: true,
            tentativa: true,
            situacao: true,
            codigoResposta: true
        }
    });

    assert.equal(historico.length, 4);
    assert.equal(new Set(historico.map((item) => item.eventoId)).size, 1);

    console.table(historico);

    console.log("Integração validada com sucesso.");
}

try {
    await executar();
} catch (erro) {
    console.error("Falha na integração:", erro);
    process.exitCode = 1;
} finally {
    // Remove somente os registros temporários criados por esta execução
    if (webhookId) {
        await prisma.entregaWebhook.deleteMany({ where: { webhookId } });

        await prisma.webhook.delete({ where: { id: webhookId } });

        console.log("Dados temporários removidos.");
    }

    await prisma.$disconnect();
}