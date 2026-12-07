
import { afterEach, describe, expect, it } from "vitest";
import { once } from "node:events";
import { criarReceptorDemo } from "../webhooks/receptorDemo.js";
import { assinarPayload } from "../webhooks/assinatura.js";

const segredo = "segredo-utilizado-apenas-nos-testes";

const servidores = [];

async function iniciarReceptor() {
    const servidor = criarReceptorDemo({ segredo });

    servidor.listen(0, "127.0.0.1");
    await once(servidor, "listening");

    servidores.push(servidor);

    const endereco = servidor.address();

    return `http://127.0.0.1:${endereco.port}`;
}

afterEach(async () => {
    await Promise.all(
        servidores.splice(0).map((servidor) => new Promise((resolve) => servidor.close(resolve)))
    );
});

describe("Receptor de demonstração", () => {
    it("responde à verificação de saúde", async () => {
        const baseUrl = await iniciarReceptor();
        const resposta = await fetch(`${baseUrl}/saude`);
        const dados = await resposta.json();

        expect(resposta.status).toBe(200);
        expect(dados.status).toBe("ok");
    });

    it("recebe evento com assinatura válida", async () => {
        const baseUrl = await iniciarReceptor();
        const corpo = JSON.stringify({
            eventoId: "evento-teste-1",
            evento: "RESERVA_CONFIRMADA",
            emitidoEm: new Date().toISOString()
        });

        const resposta = await fetch(`${baseUrl}/webhook`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Signature": assinarPayload(corpo, segredo)
            },
            body: corpo
        });

        const dados = await resposta.json();

        expect(resposta.status).toBe(200);
        expect(dados.recebido).toBe(true);
        expect(dados.eventoId).toBe("evento-teste-1");
    });

    it("rejeita assinatura inválida", async () => {
        const baseUrl = await iniciarReceptor();

        const resposta = await fetch(`${baseUrl}/webhook`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Signature": "assinatura-invalida"
            },
            body: JSON.stringify({ evento: "RESERVA_CONFIRMADA" })
        });

        expect(resposta.status).toBe(401);
    });

    it("rejeita payload adulterado", async () => {
        const baseUrl = await iniciarReceptor();

        const original = JSON.stringify({ evento: "RESERVA_CONFIRMADA" });

        const adulterado = JSON.stringify({ evento: "RESERVA_CANCELADA" });

        const resposta = await fetch(`${baseUrl}/webhook`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Signature": assinarPayload(original, segredo)
            },
            body: adulterado
        });

        expect(resposta.status).toBe(401);
    });
});
