import https from "node:https";
import { performance } from "node:perf_hooks";

import { assinarPayload } from "./assinatura.js";
import { criarLookupSeguro, validarDestinoWebhook } from "./destinoSeguro.js";

const TIMEOUT_MS = 5000;
const LIMITE_RESPOSTA_BYTES = 16 * 1024;
const LIMITE_PAYLOAD_BYTES = 256 * 1024;

//Envia uma única tentativa de webhook, não realiza retentativas nem grava no banco
export async function enviarWebhookHttp({ url, evento, payload, segredo }, { requestFn = https.request, lookupFn = criarLookupSeguro() } = {}) {
    const destino = validarDestinoWebhook(url);

    if (typeof evento !== "string" || !evento || typeof segredo !== "string" || !segredo || payload === null || typeof payload !== "object") {
        throw new Error("Dados do webhook inválidos.");
    }

    const corpo = JSON.stringify(payload);

    if (typeof corpo !== "string") {
        throw new Error("Payload inválido.");
    }

    const tamanho = Buffer.byteLength(corpo, "utf8");

    if (tamanho > LIMITE_PAYLOAD_BYTES) {
        throw new Error("Payload excede o tamanho permitido.");
    }

    const assinatura = assinarPayload(corpo, segredo);
    const inicio = performance.now();

    return new Promise((resolve) => {
        let finalizado = false;

        function finalizar(resultado) {
            if (finalizado) return;
            finalizado = true;

            resolve({ ...resultado, duracaoMs: Math.round(performance.now() - inicio) });
        }

        const requisicao = requestFn(destino, {
            method: "POST",

            // Evita reutilizar uma conexão de outro destino
            agent: false,

            // O DNS é validado durante a conexão
            lookup: lookupFn,

            // TLS permanece validado pelo Node.js
            rejectUnauthorized: true,

            headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Content-Length": tamanho,
                "X-Signature": assinatura,
                "X-Webhook-Event": evento
            }
        },
            (resposta) => {
                const codigoResposta = resposta.statusCode ?? null;

                let tamanhoResposta = 0;
                const partes = [];

                resposta.on("data", (parte) => {
                    const buffer = Buffer.isBuffer(parte) ? parte : Buffer.from(parte);

                    tamanhoResposta += buffer.length;

                    if (tamanhoResposta > LIMITE_RESPOSTA_BYTES) {
                        finalizar({
                            sucesso: false,
                            codigoResposta,
                            corpoResposta: null,
                            erro: "Resposta excede o limite permitido."
                        });

                        resposta.destroy();
                        return;
                    }

                    partes.push(buffer);
                });

                resposta.on("end", () => {
                    const corpoResposta = Buffer.concat(partes)
                        .toString("utf8");

                    const sucesso = codigoResposta >= 200 && codigoResposta < 300;

                    finalizar({
                        sucesso,
                        codigoResposta,
                        corpoResposta,
                        erro: sucesso ? null : `Destino respondeu HTTP ${codigoResposta}.`
                    });
                });

                resposta.on("error", (erro) => {
                    finalizar({
                        sucesso: false,
                        codigoResposta,
                        corpoResposta: null,
                        erro: erro.message
                    });
                });
            }
        );

        const temporizador = setTimeout(() => {
            requisicao.destroy(new Error("Tempo limite da entrega excedido."));
        }, TIMEOUT_MS);

        // O temporizador cobre também a resolução DNS
        requisicao.on("close", () => {
            clearTimeout(temporizador);
        });

        requisicao.on("error", (erro) => {
            clearTimeout(temporizador);

            finalizar({
                sucesso: false,
                codigoResposta: null,
                corpoResposta: null,
                erro: erro.message
            });
        });

        requisicao.end(corpo);
    });
}
