import { describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { reenviarEntregaWebhook } from "../webhooks/ReenvioWebhookService";

const usuario = {
    id: randomUUID(),
    papel: "PROMOTOR"
};

const context = {
    autenticacao: {
        chaveApi: {
            escopo: "LEITURA_ESCRITA"
        }
    }
};

function criarAmbiente({
    situacao = "FALHA",
    ativo = true,
    donoCorreto = true,
    jaEntregue = false
} = {}) {
    const entregaId = randomUUID();
    const webhookId = randomUUID();
    const eventoId = randomUUID();

    const entrega = {
        id: entregaId,
        webhookId,
        eventoId,
        evento: "RESERVA_CONFIRMADA",
        payload: { reservaId: randomUUID() },
        tentativa: 3,
        situacao,
        webhook: {
            ativo,
            eventos: ["RESERVA_CONFIRMADA"]
        }
    };

    const banco = {
        entregaWebhook: {
            findFirst: vi.fn(async ({ where }) => {
                if (where.id) {
                    return donoCorreto ? entrega : null;
                }

                if (where.situacao === "SUCESSO") {
                    return jaEntregue ? { id: randomUUID() } : null;
                }

                return entrega;
            })
        }
    };

    const entregar = vi.fn(async (dados) => ({
        eventoId: dados.eventoId,
        sucesso: true,
        historico: [
            {
                id: randomUUID(),
                eventoId,
                tentativa: dados.tentativaInicial,
                situacao: "SUCESSO"
            }
        ]
    }));

    return { banco, entregar, entregaId };
}

describe("ReenvioWebhookService", () => {
    it("reenvia uma entrega que falhou", async () => {
        const ambiente = criarAmbiente();

        const resultado = await reenviarEntregaWebhook(ambiente.entregaId, usuario, context, ambiente);

        expect(resultado.tentativa).toBe(4);
        expect(resultado.situacao).toBe("SUCESSO");
        expect(ambiente.entregar).toHaveBeenCalledTimes(1);
    });

    it("impede acesso a entrega de outro promotor", async () => {
        const ambiente = criarAmbiente({ donoCorreto: false });

        await expect(reenviarEntregaWebhook(ambiente.entregaId, usuario, context, ambiente)
        ).rejects.toMatchObject({ extensions: { code: "NOT_FOUND" } });

        expect(ambiente.entregar).not.toHaveBeenCalled();
    });

    it("impede reenvio de webhook inativo", async () => {
        const ambiente = criarAmbiente({ ativo: false });

        await expect(reenviarEntregaWebhook(ambiente.entregaId, usuario, context, ambiente)
        ).rejects.toMatchObject({ extensions: { code: "FORBIDDEN" } });
    });

    it("impede reenvio de evento já entregue", async () => {
        const ambiente = criarAmbiente({ jaEntregue: true });

        await expect(reenviarEntregaWebhook(ambiente.entregaId, usuario, context, ambiente)
        ).rejects.toMatchObject({ extensions: { code: "CONFLICT" } });
    });

    it("impede reenvio com chave somente leitura", async () => {
        const ambiente = criarAmbiente();

        await expect(reenviarEntregaWebhook(ambiente.entregaId, usuario, {
            autenticacao: {
                chaveApi: { escopo: "LEITURA" }
            }
        }, ambiente)
        ).rejects.toMatchObject({ extensions: { code: "FORBIDDEN" } });

        expect(ambiente.entregar).not.toHaveBeenCalled();
    });

    it("impede reenvio por comprador", async () => {
        const ambiente = criarAmbiente();

        await expect(reenviarEntregaWebhook(ambiente.entregaId,
            { ...usuario, papel: "COMPRADOR" }, context, ambiente
        )).rejects.toMatchObject({ extensions: { code: "FORBIDDEN" } });
    });

    it("impede reenvio quando a última tentativa teve sucesso", async () => {
        const ambiente = criarAmbiente({ situacao: "SUCESSO" });

        await expect(reenviarEntregaWebhook(ambiente.entregaId, usuario, context, ambiente)
        ).rejects.toMatchObject({ extensions: { code: "CONFLICT" } });
    });
});