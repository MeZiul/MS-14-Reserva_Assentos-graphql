import "dotenv/config";
import { createServer } from "node:http";
import { verificarAssinatura } from "./assinatura.js";

const LIMITE_CORPO = 256 * 1024;

export function criarReceptorDemo({ segredo = process.env.WEBHOOK_DEMO_SECRET } = {}) {
    if (!segredo || typeof segredo !== "string") {
        throw new Error("WEBHOOK_DEMO_SECRET não configurado.");
    }

    return createServer((req, res) => {
        const responder = (status, dados) => {
            res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(dados));
        };

        if (req.method === "GET" && req.url === "/saude") {
            return responder(200, {
                status: "ok",
                servico: "receptor-webhook-demo"
            });
        }

        if (req.method !== "POST" || req.url !== "/webhook") {
            return responder(404, { erro: "Rota não encontrada." });
        }

        const partes = [];
        let tamanho = 0;
        let excedeuLimite = false;

        req.on("data", (parte) => {
            tamanho += parte.length;

            if (tamanho > LIMITE_CORPO) {
                excedeuLimite = true;
                partes.length = 0;
                return;
            }

            if (!excedeuLimite) {
                partes.push(parte);
            }
        });

        req.on("end", () => {
            if (excedeuLimite) {
                return responder(413, { erro: "Payload excede o limite permitido." });
            }

            const corpo = Buffer.concat(partes).toString("utf8");
            const assinatura = req.headers["x-signature"];

            if (typeof assinatura !== "string" || !verificarAssinatura(corpo, segredo, assinatura)) {
                return responder(401, { erro: "Assinatura inválida." });
            }

            let evento;

            try {
                evento = JSON.parse(corpo);
            } catch {
                return responder(400, {
                    erro: "JSON inválido.",
                });
            }

            if (!evento || typeof evento !== "object" || Array.isArray(evento)) {
                return responder(400, { erro: "Payload deve ser um objeto JSON." });
            }

            console.log("[WEBHOOK RECEBIDO]", {
                eventoId: evento.eventoId,
                evento: evento.evento,
                emitidoEm: evento.emitidoEm
            });

            return responder(200, {
                recebido: true,
                eventoId: evento.eventoId ?? null
            });
        });

        req.on("error", () => {
            if (!res.headersSent) {
                responder(400, { erro: "Erro ao receber requisição." });
            }
        });
    });
}

if (process.argv[1] &&
    import.meta.url === new URL(`file:///${process.argv[1].replaceAll("\\", "/")}`
    ).href) {
    const servidor = criarReceptorDemo();

    servidor.listen(4001, "127.0.0.1", () => {
        console.log("Receptor de demonstração: http://127.0.0.1:4001");
    });
}
