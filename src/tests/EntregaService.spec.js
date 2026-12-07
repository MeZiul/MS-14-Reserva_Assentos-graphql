import {describe,expect,it,vi} from "vitest";

import { entregarEventoWebhook } from "../webhooks/EntregaService.js";

function criarAmbiente({
  ativo = true,
  eventos = ["RESERVA_CONFIRMADA"],
  respostas = [],
} = {}) {
  const registros = [];

  const banco = {
    webhook: {
      findUnique: vi.fn(async () => ({
        id: "webhook-teste",
        ativo,
        eventos,
        url: "https://destino.example.net/webhook",
        segredo: "segredo-de-teste",
      })),
    },

    entregaWebhook: {
      create: vi.fn(async ({ data }) => {
        const registro = {
          id: `entrega-${registros.length + 1}`,
          ...data,
        };

        registros.push(registro);
        return registro;
      }),

      update: vi.fn(async ({ where, data }) => {
        const registro = registros.find(
          (item) => item.id === where.id
        );

        Object.assign(registro, data);
        return { ...registro };
      }),
    },
  };

  const enviar = vi.fn();

  for (const resposta of respostas) {
    enviar.mockResolvedValueOnce(resposta);
  }

  return {
    banco,
    enviar,
    registros,
    esperar: vi.fn(async () => {}),
  };
}

const eventoTeste = {
  webhookId: "webhook-teste",
  evento: "RESERVA_CONFIRMADA",
  payload: {
    reservaId: "reserva-teste",
  },
};

describe("EntregaService", () => {
  it("conclui na primeira tentativa", async () => {
    const ambiente = criarAmbiente({
      respostas: [{
        sucesso: true,
        codigoResposta: 200,
        corpoResposta: "OK",
        duracaoMs: 12,
        erro: null,
      }],
    });

    const resultado = await entregarEventoWebhook(
      eventoTeste,
      ambiente
    );

    expect(resultado.sucesso).toBe(true);
    expect(resultado.tentativas).toBe(1);

    expect(ambiente.enviar).toHaveBeenCalledTimes(1);
    expect(ambiente.registros[0].situacao).toBe(
      "SUCESSO"
    );
  });

  it("repete após falha e depois conclui", async () => {
    const ambiente = criarAmbiente({
      respostas: [
        {
          sucesso: false,
          codigoResposta: 500,
          erro: "HTTP 500",
        },
        {
          sucesso: true,
          codigoResposta: 200,
          corpoResposta: "OK",
        },
      ],
    });

    const resultado = await entregarEventoWebhook(
      eventoTeste,
      ambiente
    );

    expect(resultado.sucesso).toBe(true);
    expect(resultado.tentativas).toBe(2);

    expect(ambiente.registros.map(
      (registro) => registro.situacao
    )).toEqual(["FALHA", "SUCESSO"]);

    expect(ambiente.esperar).toHaveBeenCalledTimes(1);
  });

  it("encerra após três falhas", async () => {
    const ambiente = criarAmbiente({
      respostas: Array.from({ length: 3 }, () => ({
        sucesso: false,
        codigoResposta: 503,
        erro: "HTTP 503",
      })),
    });

    const resultado = await entregarEventoWebhook(
      eventoTeste,
      ambiente
    );

    expect(resultado.sucesso).toBe(false);
    expect(resultado.tentativas).toBe(3);
    expect(ambiente.enviar).toHaveBeenCalledTimes(3);
    expect(ambiente.esperar).toHaveBeenCalledTimes(2);

    expect(
      ambiente.registros.every(
        (registro) => registro.situacao === "FALHA"
      )
    ).toBe(true);
  });

  it("não envia para webhook inativo", async () => {
    const ambiente = criarAmbiente({
      ativo: false,
    });

    await expect(
      entregarEventoWebhook(eventoTeste, ambiente)
    ).rejects.toThrow("inexistente ou inativo");

    expect(ambiente.enviar).not.toHaveBeenCalled();
  });

  it("não envia evento não assinado", async () => {
    const ambiente = criarAmbiente({
      eventos: ["BLOQUEIO_EXPIRADO"],
    });

    await expect(
      entregarEventoWebhook(eventoTeste, ambiente)
    ).rejects.toThrow("não está inscrito");

    expect(ambiente.enviar).not.toHaveBeenCalled();
  });

  it("mantém o mesmo eventoId nas tentativas", async () => {
    const ambiente = criarAmbiente({
      respostas: [
        { sucesso: false, codigoResposta: 500 },
        { sucesso: true, codigoResposta: 200 },
      ],
    });

    const resultado = await entregarEventoWebhook(
      eventoTeste,
      ambiente
    );

    expect(resultado.eventoId).toBeTruthy();

    expect(
      new Set(
        ambiente.registros.map(
          (registro) => registro.eventoId
        )
      ).size
    ).toBe(1);
  });
});
