import { lookup } from "node:dns";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";

const DOMINIOS_BLOQUEADOS = [
    "localhost",
    "local",
    "internal",
    "test",
    "invalid",
    "example",
    "onion"
];

export function ipEhPublico(endereco) {
    try {
        let ip = ipaddr.parse(endereco);

        if (ip.kind() === "ipv6" && ip.isIPv4MappedAddress()) {
            ip = ip.toIPv4Address();
        }

        return ip.range() === "unicast";
    } catch {
        return false;
    }
}

export function validarDestinoWebhook(valor) {
    if (typeof valor !== "string" || valor.length === 0 || valor.length > 2048) {
        throw new Error("URL do webhook inválida.");
    }

    let url;

    try {
        url = new URL(valor);
    } catch {
        throw new Error("URL do webhook inválida.");
    }

    if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.hash ||
        (url.port && url.port !== "443")
    ) {
        throw new Error("O webhook exige HTTPS na porta 443, sem credenciais ou fragmentos.");
    }

    const hostname = url.hostname.toLowerCase();

    if (
        !hostname ||
        isIP(hostname.replace(/^\[|\]$/g, "")) !== 0 ||
        !/^[a-z0-9.-]+$/.test(hostname) ||
        hostname.startsWith(".") ||
        hostname.endsWith(".") ||
        hostname.includes("..")
    ) {
        throw new Error("O destino deve utilizar um domínio público válido.");
    }

    const bloqueado = DOMINIOS_BLOQUEADOS.some((dominio) =>
        hostname === dominio || hostname.endsWith(`.${dominio}`)
    );

    if (bloqueado || !hostname.includes(".")) {
        throw new Error("Domínios locais ou reservados não são permitidos.");
    }

    return url;
}

/**
 * Valida os endereços DNS durante a conexão.
 *
 * Rejeita todo o destino caso algum IP retornado
 * seja privado, reservado ou não classificável.
 */
export function criarLookupSeguro(resolver = lookup) {
    return (hostname, opcoes, callback) => {
        resolver(hostname, { all: true }, (erro, enderecos) => {
            if (erro) {
                callback(erro);
                return;
            }

            if (
                !Array.isArray(enderecos) ||
                enderecos.length === 0 ||
                enderecos.some(
                    ({ address }) => !ipEhPublico(address)
                )
            ) {
                callback(new Error("Destino DNS não permitido: endereço não público."));
                return;
            }

            const familia = opcoes?.family;

            const candidatos = familia ? enderecos.filter(({ family }) => family === familia) : enderecos;

            if (candidatos.length === 0) {
                callback(new Error("Nenhum endereço DNS compatível."));
                return;
            }

            if (opcoes?.all) {
                callback(null, candidatos);
                return;
            }

            const escolhido = candidatos[0];

            callback(null, escolhido.address, escolhido.family);
        });
    };
}
