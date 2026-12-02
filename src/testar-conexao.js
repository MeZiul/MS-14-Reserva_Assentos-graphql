import { prisma } from "./lib/prisma.js";

async function main() {
  try {
    await prisma.$connect();

    console.log("Conexão com PostgreSQL estabelecida.");

    const totalSessoes = await prisma.sessao.count();

    console.log(`Total de sessões cadastradas: ${totalSessoes}`);
  } catch (erro) {
    console.error("Erro ao consultar o PostgreSQL:",erro);

    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

await main();
