
import { describe, expect, it } from "vitest";
import { criarLookupSeguro, ipEhPublico, validarDestinoWebhook } from "../webhooks/destinoSeguro.js";

describe("Segurança dos destinos de webhook", () => {
    it("aceita endereços IP públicos", () => {
        expect(ipEhPublico("8.8.8.8")).toBe(true);
        expect(ipEhPublico("1.1.1.1")).toBe(true);
    });

    it("rejeita endereços privados e locais", () => {
        for (const ip of [
            "127.0.0.1",
            "10.0.0.1",
            "192.168.1.1",
            "172.16.0.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "::1",
            "fc00::1",
            "fe80::1",
            "::ffff:127.0.0.1"
        ]) {
            expect(ipEhPublico(ip)).toBe(false);
        }
    });

    it("aceita URLs HTTPS públicas", () => {
        const url = validarDestinoWebhook("https://webhook.site/teste");

        expect(url.protocol).toBe("https:");
        expect(url.hostname).toBe("webhook.site");
    });

    it("rejeita HTTP e destinos locais", () => {
        for (const url of [
            "http://webhook.site/teste",
            "https://localhost/webhook",
            "https://servidor.internal/webhook",
            "https://127.0.0.1/webhook",
            "https://192.168.1.1/webhook",
            "https://exemplo.com:8443/webhook",
            "https://usuario:senha@webhook.site/",
        ]) {
            expect(() =>
                validarDestinoWebhook(url)
            ).toThrow();
        }
    });

    it("rejeita DNS que resolve para IP privado", async () => {
        const resolverSimulado = (_, __, callback) => {
            callback(null, [{ address: "192.168.1.10", family: 4 }]);
        };

        const lookupSeguro = criarLookupSeguro(resolverSimulado);

        await expect(new Promise((resolve, reject) => {
            lookupSeguro("destino.example.net", {},
                (erro, endereco) => {
                    if (erro) reject(erro);
                    else resolve(endereco);
                }
            );
        })
        ).rejects.toThrow("Destino DNS não permitido");
    });

    it("rejeita DNS misto, público e privado", async () => {
        const resolverSimulado = (_, __, callback) => {
            callback(null, [
                { address: "8.8.8.8", family: 4 },
                { address: "10.0.0.5", family: 4 },
            ]);
        };

        const lookupSeguro = criarLookupSeguro(resolverSimulado);

        await expect(new Promise((resolve, reject) => {
            lookupSeguro("destino.example.net", {},
                (erro, endereco) => {
                    if (erro) reject(erro);
                    else resolve(endereco);
                }
            );
        })).rejects.toThrow("Destino DNS não permitido");
    });

    it("aceita DNS com endereços públicos", async () => {
        const resolverSimulado = (_, __, callback) => {
            callback(null, [
                { address: "8.8.8.8", family: 4 }
            ]);
        };

        const lookupSeguro = criarLookupSeguro(resolverSimulado);

        const endereco = await new Promise((resolve, reject) => {
            lookupSeguro("destino.example.net", {},
                (erro, resultado) => {
                    if (erro) reject(erro);
                    else resolve(resultado);
                }
            );
        });

        expect(endereco).toBe("8.8.8.8");
    });
});