import { describe, it, expect } from "vitest";
import { assinarPayload, verificarAssinatura, } from "../webhooks/assinatura.js";

describe("Assinatura HMAC dos Webhooks", () => {
    const segredo = "segredo-de-teste";
    const payload = JSON.stringify({
        evento: "reserva.confirmada",
        reservaId: "123"
    });

    it("deve gerar uma assinatura SHA-256", () => {
        const assinatura = assinarPayload(payload, segredo);

        expect(assinatura).toMatch(/^[a-f0-9]{64}$/);
    });

    it("deve validar uma assinatura correta", () => {
        const assinatura = assinarPayload(payload, segredo);

        expect(verificarAssinatura(payload, segredo, assinatura)
        ).toBe(true);
    });

    it("deve rejeitar payload adulterado", () => {
        const assinatura = assinarPayload(payload, segredo);

        const adulterado = JSON.stringify({
            evento: "reserva.cancelada",
            reservaId: "123"
        });

        expect(verificarAssinatura(adulterado, segredo, assinatura)
        ).toBe(false);
    });

    it("deve rejeitar uma assinatura inválida", () => {
        expect(verificarAssinatura(payload, segredo, "invalida")
        ).toBe(false);
    });

    it("deve rejeitar uma assinatura de outro segredo", () => {
        const assinatura = assinarPayload(payload, "outro-segredo");

        expect(verificarAssinatura(payload, segredo, assinatura)
        ).toBe(false);
    });
});
