import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { GraphQLError } from "graphql";
import { prisma } from "../lib/prisma.js";

const EVENTOS_PERMITIDOS = new Set([
    "BLOQUEIO_EXPIRADO",
    "RESERVA_CONFIRMADA",
    "RESERVA_CANCELADA",
    "SESSAO_ESGOTADA",
    "SESSAO_DISPONIVEL_NOVAMENTE",
    "SESSAO_CANCELADA"
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const camposPublicos = {
    id: true,
    donoId: true,
    url: true,
    eventos: true,
    ativo: true,
    criadoEm: true,
    revogadoEm: true
};

function erro(mensagem, code = "BAD_USER_INPUT") {
    return new GraphQLError(mensagem, {
        extensions: { code }
    });
}

function exigirPromotor(usuario) {
    if (usuario.papel !== "PROMOTOR") {
        throw erro("Apenas promotores podem gerenciar webhooks.", "FORBIDDEN");
    }
}

function exigirEscrita(context) {
    const escopo = context.autenticacao?.chaveApi?.escopo;

    if (escopo !== "LEITURA_ESCRITA") {
        throw erro("É necessária uma chave de API com escopo LEITURA_ESCRITA.", "FORBIDDEN");
    }
}

function validarUrlWebhook(valor) {
    if (typeof valor !== "string" || valor.length > 2048) {
        throw erro("URL do webhook inválida.");
    }

    let url;

    try {
        url = new URL(valor);
    } catch {
        throw erro("URL do webhook inválida.");
    }

    if (
        url.protocol !== "https:" ||
        !url.hostname ||
        url.username ||
        url.password ||
        url.hash ||
        (url.port && url.port !== "443")
    ) {
        throw erro("O webhook exige uma URL HTTPS pública, sem credenciais ou fragmentos.");
    }

    const hostname = url.hostname.toLowerCase();

    if (
        hostname === "localhost" ||
        hostname.endsWith(".localhost") ||
        hostname.endsWith(".local") ||
        hostname.endsWith(".internal") ||
        !hostname.includes(".") ||
        isIP(hostname.replace(/^\[|\]$/g, "")) !== 0
    ) {
        throw erro("O destino do webhook deve ser público.");
    }

    return url.toString();
}

export async function registrarWebhook({ url, eventos }, usuario, context) {
    exigirPromotor(usuario);
    exigirEscrita(context);

    if (
        !Array.isArray(eventos) ||
        eventos.length === 0 ||
        eventos.length > EVENTOS_PERMITIDOS.size ||
        eventos.some((evento) => !EVENTOS_PERMITIDOS.has(evento))
    ) {
        throw erro("Informe uma lista válida de eventos.");
    }

    const eventosUnicos = [...new Set(eventos)];
    const urlValidada = validarUrlWebhook(url);

    // Segredo usado futuramente para assinatura HMAC.
    const segredo = randomBytes(32).toString("hex");

    const webhook = await prisma.webhook.create({
        data: {
            donoId: usuario.id,
            url: urlValidada,
            eventos: eventosUnicos,
            segredo
        },
        select: camposPublicos
    });

    // O segredo é devolvido somente na criação.
    return { ...webhook, segredo };
}

export async function listarWebhooks(usuario) {
    exigirPromotor(usuario);

    return prisma.webhook.findMany({
        where: {
            donoId: usuario.id
        },
        select: camposPublicos,
        orderBy: {
            criadoEm: "desc"
        }
    });
}

export async function removerWebhook(id, usuario, context) {
    exigirPromotor(usuario);
    exigirEscrita(context);

    if (!UUID.test(id)) {
        throw erro("ID do webhook inválido.");
    }

    const resultado = await prisma.webhook.updateMany({
        where: {
            id,
            donoId: usuario.id,
            ativo: true
        },
        data: {
            ativo: false,
            revogadoEm: new Date()
        }
    });

    return resultado.count === 1;
}