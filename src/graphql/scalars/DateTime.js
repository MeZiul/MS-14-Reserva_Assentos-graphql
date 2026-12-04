import { GraphQLScalarType, GraphQLError, Kind } from "graphql";

function converterData(valor) {
    if (valor instanceof Date) {
        if (Number.isNaN(valor.getTime())) {
            throw new GraphQLError("Data inválida.");
        }

        return valor.toISOString();
    }

    if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(valor)) {
        throw new GraphQLError("DateTime exige uma data ISO 8601 com fuso horário.");
    }

    const data = new Date(valor);

    if (Number.isNaN(data.getTime())) {
        throw new GraphQLError("Data inválida.");
    }

    return data.toISOString();
}

export const DateTimeScalar = new GraphQLScalarType({
    name: "DateTime",

    description: "Data e hora no formato ISO 8601 com fuso horário.",

    serialize(valor) {
        return converterData(valor);
    },

    parseValue(valor) {
        return converterData(valor);
    },

    parseLiteral(ast) {
        if (ast.kind !== Kind.STRING) {
            throw new GraphQLError("DateTime deve ser uma string.");
        }

        return converterData(ast.value);
    }
});