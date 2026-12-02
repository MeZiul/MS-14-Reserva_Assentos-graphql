import { GraphQLError } from "graphql";
import { prisma } from "../lib/prisma.js";

const UUID =/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function erroEntrada(mensagem) {
  return new GraphQLError(mensagem, {
    extensions: { code: "BAD_USER_INPUT" }
  });
}

function validarData(valor, campo) {
  if (valor == null) return undefined;

  if (typeof valor !== "string" ||!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(valor)) {
    throw erroEntrada(`${campo} deve ser uma data ISO 8601 com fuso.`);
  }

  const data = new Date(valor);

  if (Number.isNaN(data.getTime())) {
    throw erroEntrada(`${campo} contém uma data inválida.`);
  }

  return data;
}

export async function listarSessoes({
  localId,
  de,
  ate,
  situacao,
  primeiros = 20,
  cursor
}) {
  if (!Number.isInteger(primeiros) || primeiros < 1 || primeiros > 100) {
    throw erroEntrada("primeiros deve estar entre 1 e 100.");
  }

  if (localId && !UUID.test(localId)) {
    throw erroEntrada("localId inválido.");
  }

  if (cursor && !UUID.test(cursor)) {
    throw erroEntrada("cursor inválido.");
  }

  const dataInicio = validarData(de, "de");
  const dataFim = validarData(ate, "ate");

  if (dataInicio && dataFim && dataInicio > dataFim) {
    throw erroEntrada("de não pode ser posterior a ate.");
  }

  const filtros = {
    ...(localId && {
      mapa: {
        localId
      }
    }),
    ...(situacao && { situacao }),
    ...((dataInicio || dataFim) && {
      inicioEm: {
        ...(dataInicio && { gte: dataInicio }),
        ...(dataFim && { lte: dataFim })
      }
    })
  };

  const [total, registros] = await prisma.$transaction([
    prisma.sessao.count({
      where: filtros
    }),

    prisma.sessao.findMany({
      where: {
        AND: [
          filtros,
          ...(cursor ? [{ id: { gt: cursor } }] : [])
        ]
      },
      include: {
        mapa: {
          include: {
            local: true
          }
        }
      },
      orderBy: {
        id: "asc"
      },
      take: primeiros + 1
    })
  ]);

  const temProxima = registros.length > primeiros;
  const pagina = registros.slice(0, primeiros);

  const arestas = pagina.map((sessao) => ({
    cursor: sessao.id,
    no: sessao
  }));

  return {
    arestas,
    paginacao: {
      temProxima,
      cursorFinal: arestas.at(-1)?.cursor ?? null
    },
    total
  };
}
