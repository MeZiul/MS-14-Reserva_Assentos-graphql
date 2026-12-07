
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";

import { enviarWebhookHttp } from "../webhooks/transporteHttp.js";
import { verificarAssinatura } from "../webhooks/assinatura.js";

function simularRequisicao(codigoResposta) {
    const requestFn = vi.fn((url, opcoes, callback) => {
        const requisicao = new EventEmitter();

        requisicao.end = (corpo) => {
            const resposta = new EventEmitter();
            resposta.statusCode = codigoResposta;
            resposta.destroy = vi.fn();

            queueMicrotask(() => {
                callback(resposta);
                resposta.emit("data", Buffer.from("Recebido"));
                resposta.emit("end");
                requisicao.emit("close");
            });

            requisicao.corpo = corpo;
        };

        requisicao.destroy = vi.fn();

        return requisicao;
    });

    return requestFn;
}

const dados = {
    url: "https://webhook.site/receber",
    evento: "RESERVA_CONFIRMADA",
    payload: {
        evento: "reserva.confirmada",
        reservaId: "123"
    },
    segredo: "segredo-de-teste"
};

describe("Transporte HTTP dos Webhooks", () => {
    it("deve enviar o payload com assinatura válida", async () => {
        const requestFn = simularRequisicao(200);

        const resultado = await enviarWebhookHttp(dados, { requestFn });

        expect(resultado.sucesso).toBe(true);
        expect(resultado.codigoResposta).toBe(200);

        const [url, opcoes] = requestFn.mock.calls[0];

        expect(url.protocol).toBe("https:");
        expect(opcoes.method).toBe("POST");
        expect(opcoes.lookup).toBeTypeOf("function");

        const corpo = JSON.stringify(dados.payload);

        expect(verificarAssinatura(corpo, dados.segredo, opcoes.headers["X-Signature"])).toBe(true);
    });

    it("deve registrar falha em resposta HTTP 500", async () => {
        const requestFn = simularRequisicao(500);

        const resultado = await enviarWebhookHttp(dados, { requestFn });

        expect(resultado.sucesso).toBe(false);
        expect(resultado.codigoResposta).toBe(500);
        expect(resultado.erro).toContain("HTTP 500");
    });

    it("não deve seguir redirecionamentos", async () => {
        const requestFn = simularRequisicao(302);

        const resultado = await enviarWebhookHttp(dados, { requestFn });

        expect(resultado.sucesso).toBe(false);
        expect(resultado.codigoResposta).toBe(302);
        expect(requestFn).toHaveBeenCalledTimes(1);
    });

    it("deve rejeitar destinos HTTP", async () => {
        const requestFn = vi.fn();

        await expect(enviarWebhookHttp(
            {
                ...dados,
                url: "http://localhost/webhook"
            },
            { requestFn }
        )).rejects.toThrow();

        expect(requestFn).not.toHaveBeenCalled();
    });
});
