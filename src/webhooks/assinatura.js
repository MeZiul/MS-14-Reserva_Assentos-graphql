import { createHmac, timingSafeEqual } from "node:crypto";

export function assinarPayload(payload, segredo) {
    return createHmac("sha256", segredo)
        .update(payload, "utf8")
        .digest("hex");
}

export function verificarAssinatura(payload, segredo, assinaturaRecebida) {
    if (typeof assinaturaRecebida !== "string" || !/^[a-f0-9]{64}$/i.test(assinaturaRecebida)) {
        return false;
    }

    const assinaturaEsperada = Buffer.from(assinarPayload(payload, segredo), "hex");

    const assinaturaInformada = Buffer.from(assinaturaRecebida, "hex");

    return timingSafeEqual(assinaturaEsperada, assinaturaInformada);
}
