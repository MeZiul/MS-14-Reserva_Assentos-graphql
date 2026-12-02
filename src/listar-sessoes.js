import { prisma } from "./lib/prisma.js";

try {
    const sessoes = await prisma.chaveApi.findMany({
        select: {
            id: true
        }
    });

    console.table(sessoes);
} catch (erro) {
    console.error("Erro ao listar sessões:", erro);
    process.exitCode = 1;
} finally {
    await prisma.$disconnect();
}
