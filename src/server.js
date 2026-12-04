import "dotenv/config";
import { createServer } from "node:http";
import { createYoga, createSchema } from "graphql-yoga";
import { prisma } from "./lib/prisma.js";
import { typeDefs } from "./graphql/schema.js";
import { resolvers } from "./graphql/resolvers.js";
import { autenticarRequisicao } from "./lib/autenticacao.js";
import { criarDisponibilidadeCache } from "./graphql/helpers/disponibilidadeCache.js";

const yoga = createYoga({
    schema: createSchema({
        typeDefs,
        resolvers
    }),

    graphqlEndpoint: "/graphql",

    context: async ({ request }) => ({
        autenticacao: await autenticarRequisicao(request),

        obterDisponibilidade: criarDisponibilidadeCache()
    })
});


const servidor = createServer(yoga);
const porta = Number(process.env.PORT || 4000);

servidor.listen(porta, () => {
    console.log(`MS-B GraphQL iniciado na porta ${porta}`);
    console.log(`GraphiQL: http://localhost:${porta}/graphql`);
});

async function encerrar() {
    servidor.close();
    await prisma.$disconnect();
}

process.on("SIGINT", encerrar);
process.on("SIGTERM", encerrar);